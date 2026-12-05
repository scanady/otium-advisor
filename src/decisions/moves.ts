import { retireMonth, yearOfMonth, type LeverImpact } from "../engine";
import { itemName } from "./answer";
import { nowMonthOf } from "./helpers";
import { decisionsFor } from "./registry";
import type { DecisionMetrics, MarketFunds, Plan } from "../plan";
import type { PricedOptions } from "./view";

/*
 * "What you can do now": moves the advisor already prices (a date, a saving, a goal or what you
 * leave, a spending rule), ranked by what they do in a worse market, each with that effect in
 * words and where it is decided. Only options the projection prices: nothing is invented here.
 */

/** The decisions whose options are moves: the freedom date and saving, goals and what you leave, the spending rule. */
const MOVE_KEYS = ["freedom-date", "purchase-timing", "legacy", "guardrail"];
/** The one Decide item that gathers the goals the two of you see differently. */
export const GOALS_ID = "goals";

const isMove = (key: string) => MOVE_KEYS.includes(key) || key.startsWith("goal-priority:");

export interface Move {
  /** The decision it belongs to. */
  key: string;
  /** The option, by id. */
  option: string;
  label: string;
  /** What it does in a worse market: "needs short 2041 → 2047", "needs whole". */
  effect: string;
  /** Where it is decided: the Decide item (`#/decide/<itemId>`); "goals" for the goal priorities. */
  itemId: string;
}

/** What a move is called in a short column: a goal left out names the goal after "Leave out:" (a goal named with a verb would not read as a sentence), and "keep <date>" (the date it already has) is dropped. */
function labelOf(plan: Plan, key: string, label: string): string {
  if (key.startsWith("goal-priority:")) {
    const goal = plan.goals.find((g) => g.id === key.slice("goal-priority:".length));
    return `Leave out: ${goal?.name.trim() || "this goal"}`;
  }
  return label.replace(/, keep [A-Z][a-z]{2} \d{4}$/, "");
}

/** The first thing a worse market cuts, with the year it bites: "Small trips cut 2039", "what you leave short 2040". */
function cutWords(w: MarketFunds): string | null {
  const first = w.cuts[0];
  if (!first || w.from === null) return null;
  return first.id === "@leave" ? `${itemName(first)} short ${yearOfMonth(w.from)}` : `${itemName(first)} cut ${yearOfMonth(w.from)}`;
}

/** Where a worse market stands, as the state its effect is told in: needs short from a year, or what is cut first and from when. */
function stateOf(w: MarketFunds): string {
  if (!w.needs) return w.needsFrom === null ? "needs short" : `needs short ${yearOfMonth(w.needsFrom)}`;
  return cutWords(w) ?? "needs whole";
}

/** What a move does in a worse market against the plan as it stands. */
export function effectOf(base: DecisionMetrics, move: DecisionMetrics): string {
  const [was, now] = [base.worse, move.worse];
  if (!was.needs && !now.needs) return `${stateOf(was)} → ${now.needsFrom === null ? "later" : yearOfMonth(now.needsFrom)}`;
  if (!was.needs) return cutWords(now) ? `needs whole, ${cutWords(now)}` : "needs whole";
  const [a, b] = [cutWords(was), cutWords(now)];
  if (!b) return "nothing cut";
  const [nameA, nameB] = [a?.replace(/ (cut|short) \d+$/, ""), b.replace(/ (cut|short) \d+$/, "")];
  return nameA === nameB ? `${a} → ${yearOfMonth(now.from!)}` : `${a} → ${b}`;
}

/** The month a market first falls short: of needs, when they are the ones short, else of the first cut. Never, when nothing is. */
const firstShort = (w: MarketFunds) => (w.needs ? w.from : w.needsFrom) ?? Infinity;
const yearOf = (m: number) => (m === Infinity ? Infinity : yearOfMonth(m));

/** Negative when `a` does better in a worse market than `b`: needs met, then the core, then the later the first cut bites, then the more it funds. */
export function compareWorse(a: MarketFunds, b: MarketFunds): number {
  if (a.needs !== b.needs) return a.needs ? -1 : 1;
  if (a.core !== b.core) return a.core ? -1 : 1;
  const [fa, fb] = [firstShort(a), firstShort(b)];
  if (fa !== fb) return fb < fa ? -1 : 1;
  return b.funds - a.funds;
}

/** Whether `a` does better in a worse market than `b` by enough to say so: a bar met, or the first cut a year later, or a goal more funded. */
function improves(a: MarketFunds, b: MarketFunds): boolean {
  if (a.needs !== b.needs) return a.needs;
  if (a.core !== b.core) return a.core;
  const [fa, fb] = [yearOf(firstShort(a)), yearOf(firstShort(b))];
  return fa > fb || a.funds - b.funds >= 1;
}

/**
 * Whether a move's saving is within reach. A limit the household set is the ceiling. Without one: three times what
 * is saved now, and half of take-home pay when everyone still working has given theirs. Saving no more than today
 * is always within reach.
 */
function savesWithinReach(plan: Plan, to: Plan, today: Date): boolean {
  const [now, then] = [plan.savings.monthlyContribution, to.savings.monthlyContribution];
  if (then <= now) return true;
  const limit = plan.objective.maxMonthlySaving;
  if (limit !== null) return then <= limit;
  const working = plan.people.filter((p) => retireMonth(p) > nowMonthOf(today));
  const pay = working.length && working.every((p) => p.workIncome > 0) ? working.reduce((n, p) => n + p.workIncome, 0) / 12 : null;
  return then <= now * 3 && (pay === null || then - now <= pay / 2);
}

/** An option is a move when it changes something: a goal's priority only counts when it leaves the goal out. */
const isMoveOption = (key: string, id: string) => !key.startsWith("goal-priority:") || id === "skip";

/**
 * Up to `limit` moves, best first: for each decision, the option Decide itself puts forward (the advisor's suggestion,
 * or the best compromise when nothing meets both bars) when it does better in a worse market than the plan as it
 * stands, otherwise that decision's option that does best there. So Overview names the same move Decide opens on.
 * Empty until the options are priced.
 */
export function whatYouCanDo(plan: Plan, priced: PricedOptions | null, today: Date, limit = 3): Move[] {
  return rankedMoves(plan, priced, today, limit).map(({ apply: _apply, ...move }) => move);
}

/** A move that can be tried: the change itself, to lay over any plan. */
export interface TryMove extends Move {
  apply: (plan: Plan) => Plan;
}

function rankedMoves(plan: Plan, priced: PricedOptions | null, today: Date, limit: number): TryMove[] {
  if (!priced) return [];
  const found: { move: TryMove; worse: MarketFunds }[] = [];
  for (const d of decisionsFor(plan, today)) {
    const at = priced[d.key];
    if (!at || !isMove(d.key)) continue;
    const current = d.options.find((o) => o.current);
    const base = current && at[current.id];
    if (!base) continue;
    const eligible = d.options.filter((o) => o.apply && !o.current && !o.ruledOut && !o.needsCap && isMoveOption(d.key, o.id) && at[o.id] && savesWithinReach(plan, o.apply(plan), today) && improves(at[o.id].worse, base.worse));
    const advice = d.advise(d.options.map((o) => ({ option: o, metrics: at[o.id] ?? null })), plan.objective);
    const pick = advice.recommended ?? advice.shortfall?.compromise ?? null;
    const best = eligible.find((o) => o.id === pick) ?? [...eligible].sort((x, y) => compareWorse(at[x.id].worse, at[y.id].worse))[0];
    if (best) found.push({ move: { key: d.key, option: best.id, label: labelOf(plan, d.key, best.label), effect: effectOf(base, at[best.id]), itemId: d.key.startsWith("goal-priority:") ? GOALS_ID : d.key, apply: best.apply! }, worse: at[best.id].worse });
  }
  return found
    .sort((a, b) => compareWorse(a.worse, b.worse))
    .slice(0, limit)
    .map((f) => f.move);
}

/** The engine levers a decision's moves already cover, so Explore doesn't list the same change twice. */
const COVERED_LEVERS: Record<string, string[]> = {
  "freedom-date": ["work-longer", "save-more"],
  "purchase-timing": ["delay-purchase"],
  legacy: ["legacy-half"],
};
/** Below this many points of core funded a lever changes too little to suggest. */
const MIN_FUNDED_POINTS = 0.5;

/**
 * What Explore lists to try: the same moves as `whatYouCanDo` (Decide's own pick per decision, first), then the levers
 * no decision's move stands for, by their effect on the core funded.
 */
export function exploreMoves(plan: Plan, priced: PricedOptions | null, today: Date, levers: LeverImpact[], limit: number): { picks: TryMove[]; more: LeverImpact[] } {
  const picks = rankedMoves(plan, priced, today, limit);
  const covered = new Set(picks.flatMap((m) => COVERED_LEVERS[m.key] ?? []));
  const more = levers.filter((l) => Math.abs(l.dFunded) >= MIN_FUNDED_POINTS && !covered.has(l.lever.id)).slice(0, limit);
  return { picks, more };
}
