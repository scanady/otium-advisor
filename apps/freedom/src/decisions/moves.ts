import { project, retireMonth, yearOfMonth, type LeverImpact } from "@kumiren/engine";
import { fundedPercent } from "@kumiren/engine/format";
import { planShortYear } from "../narrative";
import { itemName } from "./answer";
import { isSpendingOption, nowMonthOf } from "./helpers";
import { decisionsFor } from "./registry";
import type { DecisionMetrics, MarketFunds, Plan } from "@kumiren/engine/plan";
import type { Option } from "./types";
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

/** A shift of fewer years than this in when a worse market first falls short is not worth calling an improvement. */
export const MEANINGFUL_YEARS = 2;
/** Fewer points of the core funded on your plan than this is not worth calling an improvement. */
export const MEANINGFUL_POINTS = 1;

/** How much better a move does than the plan as it stands: what a caller weighs before it colours the move as good news. */
export interface Gain {
  /** How many years later a worse market first falls short (of needs, else of the first cut); `Infinity` when it no longer does. */
  years: number;
  /** Points more of the core funded on your plan; negative when less. */
  points: number;
}

/** Whether a gain is big enough to say so. Under it a move still shows what it changes, never as a gain. */
export const isGain = (g: Gain) => g.years >= MEANINGFUL_YEARS || g.points >= MEANINGFUL_POINTS;

export interface Move {
  /** The decision it belongs to. */
  key: string;
  /** The option, by id. */
  option: string;
  label: string;
  /** What it does in a worse market, in plain words that follow "In a worse market, ": "the money runs out in 2047, not 2041", "needs last to the end". */
  effect: string;
  /**
   * When the plan itself already runs short, the same move on your plan in the year the page states the plan runs out
   * ("the money runs out in 2062, not 2039"), which is the effect to show then: a worse market's year is another event.
   * Null when the plan holds.
   */
  onPlan: string | null;
  /** How much better it does than the plan as it stands. */
  gain: Gain;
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

/** When the money runs out, said as the change it is: "the money runs out in 2047, not 2041"; a shift too small to matter says so. */
function runsOutWords(from: number | null, to: number | null): string {
  if (to === null) return from === null ? "the money lasts to the end" : `the money lasts to the end, not out in ${from}`;
  if (from === null) return `the money runs out in ${to}`;
  if (to - from >= MEANINGFUL_YEARS) return `the money runs out in ${to}, not ${from}`;
  return to === from ? `the money still runs out in ${to}` : `the money barely changes: out in ${to}, not ${from}`;
}

/** The first thing a worse market cuts and the year it bites; null when it cuts nothing. */
function firstCut(w: MarketFunds): { name: string; year: number } | null {
  const first = w.cuts[0];
  return first && w.from !== null ? { name: itemName(first), year: yearOfMonth(w.from) } : null;
}

/** What a move does in a worse market against the plan as it stands, in words that follow "In a worse market, ". */
export function effectOf(base: DecisionMetrics, move: DecisionMetrics): string {
  const [was, now] = [base.worse, move.worse];
  const year = (m: number | null) => (m === null ? null : yearOfMonth(m));
  if (!was.needs && !now.needs) return runsOutWords(year(was.needsFrom), year(now.needsFrom));
  const b = firstCut(now);
  if (!was.needs) return b ? `needs last to the end, and cuts start with ${b.name} in ${b.year}` : "needs last to the end";
  const a = firstCut(was);
  if (!b) return "nothing is cut";
  if (!a || a.name !== b.name) return a ? `cuts start with ${b.name} in ${b.year}, not ${a.name} in ${a.year}` : `cuts start with ${b.name} in ${b.year}`;
  return b.year - a.year >= MEANINGFUL_YEARS ? `cuts start with ${a.name} in ${b.year}, not ${a.year}` : `cuts still start with ${a.name} in ${b.year}`;
}

/** The month a market first falls short: of needs, when they are the ones short, else of the first cut. Never, when nothing is. */
const firstShort = (w: MarketFunds) => (w.needs ? w.from : w.needsFrom) ?? Infinity;
const yearOf = (m: number) => (m === Infinity ? Infinity : yearOfMonth(m));

/** How much better `move` does than `base` in a worse market and on the plan's own steady path. */
export function gainOf(base: DecisionMetrics, move: DecisionMetrics): Gain {
  const [was, now] = [yearOf(firstShort(base.worse)), yearOf(firstShort(move.worse))];
  return { years: was === now ? 0 : now - was, points: (move.coreOnPlan - base.coreOnPlan) * 100 };
}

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

/** Leaving a goal out is never suggested for a need: needs must happen, and the plan never cuts them. Whether it is one is for the two of you to say, on Goals. */
const dropsNeed = (plan: Plan, key: string) => key.startsWith("goal-priority:") && plan.goals.some((g) => `goal-priority:${g.id}` === key && g.priority === "need");

/** An option is a move when it changes something: a goal's priority only counts when it leaves the goal out. */
const isMoveOption = (key: string, id: string) => !key.startsWith("goal-priority:") || id === "skip";

/**
 * Up to `limit` moves, best first: for each decision, the option Decide itself puts forward (the advisor's suggestion,
 * or the best compromise when nothing meets both bars) when it does better in a worse market than the plan as it
 * stands, otherwise that decision's option that does best there. So Overview names the same move Decide opens on.
 * A plan whose core is short also gets a way to spend less (a cut to wants, or a combination with one) among the moves:
 * that is priced on your plan, where it funds the core, not only in a worse market.
 * Empty until the options are priced.
 */
export function whatYouCanDo(plan: Plan, priced: PricedOptions | null, today: Date, limit = 3): Move[] {
  return rankedMoves(plan, priced, today, limit).map(({ apply: _apply, facts: _facts, ...move }) => move);
}

/** A move that can be tried: the change itself, to lay over any plan. */
export interface TryMove extends Move {
  /** Where it takes the plan, the same three facts for every move: they can be ranked by eye. */
  facts: { freedom: number; core: number; needsHold: number };
  apply: (plan: Plan) => Plan;
}

/**
 * The move on your plan, when the plan itself runs short: the year the plan runs out (the one the page states, from the
 * steady path) and the year it does with the move laid over it.
 */
function onPlanWords(plan: Plan, move: TryMove, today: Date): string | null {
  const steady = (p: Plan) => planShortYear(project(p, { today, runs: 0, skipEarliest: true }));
  const was = steady(plan);
  return was === null ? null : runsOutWords(was, steady(move.apply(plan)));
}

function rankedMoves(plan: Plan, priced: PricedOptions | null, today: Date, limit: number): TryMove[] {
  if (!priced) return [];
  const found: { move: TryMove; worse: MarketFunds; planShort: boolean; spending: boolean }[] = [];
  for (const d of decisionsFor(plan, today)) {
    const at = priced[d.key];
    if (!at || !isMove(d.key) || dropsNeed(plan, d.key)) continue;
    const current = d.options.find((o) => o.current);
    const base = current && at[current.id];
    if (!base) continue;
    const usable = d.options.filter((o) => o.apply && !o.current && !o.ruledOut && !o.needsCap && isMoveOption(d.key, o.id) && at[o.id] && savesWithinReach(plan, o.apply(plan), today));
    // Spending less is a move on its own: it funds the core on your plan, which a worse market's first cut may not show.
    const spends = (o: Option) => isSpendingOption(o.id);
    const eligible = usable.filter((o) => !spends(o) && improves(at[o.id].worse, base.worse));
    const lessSpending = usable.filter((o) => spends(o) && (improves(at[o.id].worse, base.worse) || (at[o.id].coreOnPlan - base.coreOnPlan) * 100 >= MEANINGFUL_POINTS));
    const advice = d.advise(d.options.map((o) => ({ option: o, metrics: at[o.id] ?? null })), plan.objective);
    const pick = advice.recommended ?? advice.shortfall?.compromise ?? null;
    // The decision's own pick, else its best option in a worse market: once among the ways to move the date and the saving, once among the ways to spend less.
    for (const list of [eligible, lessSpending]) {
      const best = list.find((o) => o.id === pick) ?? [...list].sort((x, y) => compareWorse(at[x.id].worse, at[y.id].worse))[0];
      if (!best) continue;
      const spending = list === lessSpending;
      const [was, now] = [base.coreOnPlan, at[best.id].coreOnPlan];
      // What a cut to wants does is on your plan: a worse market's first cut may not move, so the effect says both.
      const effect = effectOf(base, at[best.id]) + (spending && (now - was) * 100 >= MEANINGFUL_POINTS ? `; on your plan the core goes from ${fundedPercent(was)} to ${fundedPercent(now)} funded` : "");
      const move: TryMove = { key: d.key, option: best.id, label: labelOf(plan, d.key, best.label), effect, onPlan: null, gain: gainOf(base, at[best.id]), itemId: d.key.startsWith("goal-priority:") ? GOALS_ID : d.key, apply: best.apply!, facts: { freedom: at[best.id].freedom, core: at[best.id].coreOnPlan, needsHold: at[best.id].needsHold } };
      found.push({ move, worse: at[best.id].worse, planShort: base.needsOnPlan < 0.995, spending });
    }
  }
  // A plan that is short has spending on the table among its moves, however the worse market ranks it.
  const ranked = found.sort((a, b) => compareWorse(a.worse, b.worse));
  const shown = ranked.slice(0, limit);
  const spend = ranked.find((f) => f.spending);
  if (spend && !shown.includes(spend) && limit > 1) shown[limit - 1] = spend;
  // The steady projections for "on your plan" are worked out only for the moves that are shown, and only when the plan runs short.
  return shown.map((f) => (f.planShort ? { ...f.move, onPlan: onPlanWords(plan, f.move, today) } : f.move));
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
