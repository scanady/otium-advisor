import { chancePercent, estimate, fundedPercent } from "@kumiren/engine/format";
import type { DecisionMetrics, MarketFunds, MetricItem, Objective } from "@kumiren/engine/plan";

/*
 * What the household asks of an option, as two bars (PRODUCT.md, "The freedom answer"):
 *   1. On your plan, the core is funded: the "we can feel good" bar.
 *   2. In the worse market, needs are still met: the "we understand the risk" bar; its level is
 *      `objective.needsHold`, the share of market histories in which built-in costs and needs hold.
 */

const EPS = 1e-9;

/** Bar 1: the steady path funds the whole core. */
export const coreFunded = (m: DecisionMetrics) => m.coreOnPlan >= 1 - EPS;
/** Bar 2: built-in costs and needs hold in at least the household's share of markets. */
export const needsHeld = (m: DecisionMetrics, obj: Objective) => m.needsHold >= obj.needsHold - EPS;
/** Both bars. */
export const meetsBars = (m: DecisionMetrics, obj: Objective) => coreFunded(m) && needsHeld(m, obj);

/** What the two named markets are called; how rare each is is said once, where they are introduced and defined. */
export const WORSE = "a worse market";
export const BETTER = "a better market";

/** What you leave is one of the items cut, under this id. */
const LEAVE = "@leave";

/** A goal, or what you leave, as a name inside a sentence. */
export const itemName = (i: MetricItem) => (i.id === LEAVE ? "what you leave" : i.name.trim() || "an unnamed goal");

/** "Small trips", "Small trips and Car", "Small trips, Car and 2 more". */
export function listNames(items: MetricItem[], show = 2): string {
  const names = items.map(itemName);
  if (names.length <= show) return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
  const rest = names.length - show;
  return `${names.slice(0, show).join(", ")} and ${rest} more`;
}

/**
 * What you'd leave in a market, always against the aim (what you set out to leave): "leave $1.4M of the $2M you aim to leave".
 * Meeting the aim says nothing, unless `other` (the market it is set beside) falls short: then "leave the full $2M".
 * Two markets that end within 2% of the aim of each other say nothing. Null when there is nothing to say.
 */
export function leaveClause(f: MarketFunds, other?: MarketFunds): string | null {
  if (!f.leave || f.leave.planned <= 0) return null;
  const aim = f.leave.planned;
  const met = (x: MarketFunds) => !x.leave || x.leave.amount >= aim * 0.995;
  if (met(f)) return other && !met(other) ? `leave the full ${estimate(aim)}` : null;
  if (other?.leave && Math.abs(f.leave.amount - other.leave.amount) <= 0.02 * aim) return null;
  return `leave ${estimate(Math.max(0, f.leave.amount))} of the ${estimate(aim)} you aim to leave`;
}

/** The goals a market cuts, by name; what you leave is said by its amount against the aim (`leaveClause`). */
const goalCuts = (f: MarketFunds) => f.cuts.filter((x) => x.id !== LEAVE);

/** What a market cuts, in a sentence: "cuts Small trips and Car; leave $1.4M of the $2M you aim to leave", or "cuts nothing". `other` is the market it is set beside. */
export function cutsText(f: MarketFunds, other?: MarketFunds): string {
  const goals = goalCuts(f);
  const parts = [goals.length ? `cuts ${listNames(goals)}` : "", leaveClause(f, other) ?? ""].filter(Boolean);
  return parts.length ? parts.join("; ") : "cuts nothing";
}

/** How much more `a` funds in a worse market than `b`, as a predicate after "it": "keeps Small trips and $190,000 more of what you leave", "keeps $190,000 more of what you leave"; null when it funds no more. */
export function worseGap(a: MarketFunds, b: MarketFunds): string | null {
  const keeps = b.cuts.filter((x) => x.id !== LEAVE && !a.cuts.some((y) => y.id === x.id));
  const more = a.leave && b.leave ? a.leave.amount - b.leave.amount : 0;
  const parts = [keeps.length ? listNames(keeps) : "", a.leave && more > a.leave.planned * 0.01 ? `${estimate(more)} more of what you leave` : ""].filter(Boolean);
  return parts.length ? `keeps ${parts.join(" and ")}` : null;
}

/** How much an option adds in a better market, as a count of goals (what you leave counts by the share kept). */
export const addsOf = (f: MarketFunds) => f.adds.reduce((n, x) => n + x.funded, 0);

/** Where an option stands on your plan, a sentence of its own: "On your plan, freedom is funded." Coverage is never in the same line as a chance. */
export const planSentence = (m: DecisionMetrics) => `On your plan, ${coreFunded(m) ? "freedom is funded" : `the core is ${fundedPercent(m.coreOnPlan)} funded`}.`;

/** The chance, worded as one: "Needs last to the end in 78% of market runs." */
export const chanceSentence = (m: DecisionMetrics) => `Needs last to the end in ${chancePercent(m.needsHold)} of market runs.`;

/** The same chance inside a sentence. */
export const needsLastWords = (m: DecisionMetrics) => `needs last to the end in ${chancePercent(m.needsHold)} of market runs`;

/** One cell of the price columns: "core ✓", "cuts Small trips", "+ Big trips"; `sub` is a second line. */
export interface Cell {
  text: string;
  sub?: string;
  /** good: nothing short; short: a bar is missed; plain: neither */
  tone: "good" | "short" | "plain";
}

/** On plan: the core funded, with the wishes beneath; else what the steady path cuts. */
export function planCell(m: DecisionMetrics): Cell {
  if (coreFunded(m)) {
    const w = m.wishesOnPlan;
    return { text: "core ✓", sub: w === null ? undefined : w >= 1 - EPS ? "wishes ✓" : `wishes ${fundedPercent(w)} funded`, tone: "good" };
  }
  // Built-in costs and needs aren't even funded: nothing beyond them is, so naming goals would say less than the truth.
  if (m.needsOnPlan < 1 - EPS) return { text: "needs not funded", sub: `core ${fundedPercent(m.coreOnPlan)} funded`, tone: "short" };
  const cuts = m.planCuts.length ? `cuts ${listNames(m.planCuts)}` : `core ${fundedPercent(m.coreOnPlan)} funded`;
  return { text: cuts, sub: m.planCuts.length ? `core ${fundedPercent(m.coreOnPlan)} funded` : undefined, tone: "short" };
}

/** Worse market: the core and what it cuts. Needs missed in this one market is a miss of the bar only when the household asked for more than the share of markets that hold. */
export function worseCell(m: DecisionMetrics, obj: Objective): Cell {
  const w = m.worse;
  const goals = goalCuts(w);
  const cuts = goals.length ? `cuts ${listNames(goals)}` : undefined;
  if (!w.needs) return { text: "needs not met", sub: cuts, tone: needsHeld(m, obj) ? "plain" : "short" };
  if (w.core) return { text: "core ✓", sub: cuts, tone: "good" };
  return { text: cuts ?? leaveClause(w) ?? "cuts nothing", sub: cuts ? (leaveClause(w) ?? undefined) : undefined, tone: "short" };
}

/**
 * The "needs last to the end" column: the bar itself, as the share of market runs in which needs last, with one verdict
 * against the household's bar. What the one worse market cuts is shown beneath it, never as a second verdict.
 */
export function needsCell(m: DecisionMetrics, obj: Objective): Cell {
  const held = needsHeld(m, obj);
  return { text: `${held ? "✓" : "✗"} ${chancePercent(m.needsHold)} of runs`, tone: held ? "good" : "plain" };
}

/** Better market: the wishes it adds. */
export function betterCell(m: DecisionMetrics): Cell {
  const b = m.better;
  if (!b.core) {
    const goals = goalCuts(b);
    return { text: goals.length ? `cuts ${listNames(goals)}` : (leaveClause(b) ?? "cuts nothing"), sub: goals.length ? (leaveClause(b) ?? undefined) : undefined, tone: "short" };
  }
  if (b.adds.length) return { text: `+ ${listNames(b.adds)}`, tone: "good" };
  return { text: "nothing more", tone: "plain" };
}

/** What a market does differently from the same market on the plan it is weighed against: the goals it newly cuts or keeps, newly adds or drops. */
export function marketChange(from: MarketFunds, to: MarketFunds, market: "worse" | "better"): { text: string; good: boolean }[] {
  const has = (xs: MetricItem[], x: MetricItem) => xs.some((y) => y.id === x.id);
  const [lostFrom, gainedFrom] = market === "worse" ? [to.cuts.filter((x) => !has(from.cuts, x)), from.cuts.filter((x) => !has(to.cuts, x))] : // What the plan itself now funds is no loss: only what this market now cuts.
    [from.adds.filter((x) => !has(to.adds, x) && has(to.cuts, x)), to.adds.filter((x) => !has(from.adds, x))];
  const out: { text: string; good: boolean }[] = [];
  if (lostFrom.length) out.push({ text: `${market === "worse" ? "also cuts" : "no longer adds"} ${listNames(lostFrom)}`, good: false });
  if (gainedFrom.length) out.push({ text: `${market === "worse" ? "no longer cuts" : "adds"} ${listNames(gainedFrom)}`, good: true });
  return out;
}
