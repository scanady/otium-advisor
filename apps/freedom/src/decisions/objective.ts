import { answerOf, LEVER_RUNS, project, type Funding, type MarketPick, type Result } from "@kumiren/engine";
import { chancePercent, duration, estimate, fundedPercent, monthLabel } from "@kumiren/engine/format";
import type { DecisionMetrics, MarketFunds, MetricItem, Objective, Plan } from "@kumiren/engine/plan";
import { addsOf, BETTER, chanceSentence, coreFunded, cutsText, listNames, meetsBars, needsHeld, planSentence, WORSE } from "./answer";
import type { Advice, Evaluated } from "./types";

const item = (f: Funding): MetricItem => ({ id: f.id, name: f.name, funded: f.funded });

function marketFunds(pick: MarketPick): MarketFunds {
  return {
    needs: pick.needs,
    core: pick.core,
    funds: Number(pick.needs) + pick.funding.reduce((n, x) => n + x.funded, 0),
    cuts: pick.cuts.map(item),
    adds: pick.adds.map(item),
    leave: pick.leave && { amount: pick.leave.amount, planned: pick.leave.planned },
    from: pick.cutsFrom,
    needsFrom: pick.needsFrom,
  };
}

/** An option's figures, priced with the market histories (the same ones the headline uses). */
export const decisionMetrics = (plan: Plan, today: Date, runs = LEVER_RUNS): DecisionMetrics => metricsOf(project(plan, { today, runs, skipEarliest: true }));

/**
 * What a projection says about an option: the freedom answer's two dimensions, with the projection's
 * own worked-out tax and what heirs receive. The projection must have run its market histories.
 */
export function metricsOf(r: Result): DecisionMetrics {
  const { onPlan, markets } = answerOf(r);
  const m = markets!;
  return {
    coreOnPlan: onPlan.coreCoverage,
    needsOnPlan: onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 1,
    // First cut first: the reverse of pay order.
    planCuts: onPlan.layers.filter((l) => l.layer !== "needs").flatMap((l) => l.items).filter((i) => i.funded < 1).reverse().map(item),
    wishesOnPlan: onPlan.wishes?.funded ?? null,
    coreHolds: m.coreHolds,
    needsHold: m.needsHold,
    worse: marketFunds(m.worse),
    better: marketFunds(m.better),
    freedom: r.timeline.freedom,
    legacy: r.toHeirs,
    cutShare: r.odds.cutShare,
    taxRate: r.taxRate,
  };
}

/* ----------------------------------------------------------- the objective */

const SAME_SHARE = 0.01;

/**
 * Shares are compared in whole-point bands, so near-ties count as ties and the order stays
 * transitive (a pairwise "within a point" test isn't: a≈b and b≈c while a≠c).
 */
export const band = (x: number) => Math.round(x / SAME_SHARE);
export const differs = (x: number, y: number) => band(x) !== band(y);

/** Whether `a` and `b` stand differently on the bars: how much of the core the plan funds, or how often needs hold. */
export const closenessDiffers = (a: DecisionMetrics, b: DecisionMetrics) => differs(a.coreOnPlan, b.coreOnPlan) || differs(a.needsHold, b.needsHold);

/** Funds in a worse market, in goals: a difference of a hundredth of a goal is a tie. */
const fundsDiffer = (a: DecisionMetrics, b: DecisionMetrics) => Math.abs(a.worse.funds - b.worse.funds) >= SAME_SHARE;

/**
 * Negative when `a` is better, in the advisor's order (PRODUCT.md, "The freedom answer"):
 * 1. meets both bars; 2. (if neither does) comes closest: the core funded on plan, then needs holding
 * in the worse market; 3. funds the most in the worse market; 4. sooner freedom date;
 * 5. adds the most in the better market; then the most left for heirs after tax.
 */
export function compareMetrics(a: DecisionMetrics, b: DecisionMetrics, obj: Objective): number {
  const ma = meetsBars(a, obj);
  const mb = meetsBars(b, obj);
  if (ma !== mb) return ma ? -1 : 1;
  if (!ma) {
    if (differs(a.coreOnPlan, b.coreOnPlan)) return band(b.coreOnPlan) - band(a.coreOnPlan);
    if (differs(a.needsHold, b.needsHold)) return band(b.needsHold) - band(a.needsHold);
  }
  if (fundsDiffer(a, b)) return b.worse.funds - a.worse.funds;
  if (a.freedom !== b.freedom) return a.freedom - b.freedom;
  if (Math.abs(addsOf(a.better) - addsOf(b.better)) >= SAME_SHARE) return addsOf(b.better) - addsOf(a.better);
  return b.legacy - a.legacy;
}

/** Which bar an option misses, as sentences: "Only 92% of the core is funded on your plan. Needs last to the end in only 78% of market runs." */
export function missedWords(m: DecisionMetrics, obj: Objective): string {
  const parts: string[] = [];
  if (m.needsOnPlan < 1 - 1e-9) parts.push(`Built-in costs and needs are only ${fundedPercent(m.needsOnPlan)} funded on your plan.`);
  else if (!coreFunded(m)) parts.push(`Only ${fundedPercent(m.coreOnPlan)} of the core is funded on your plan.`);
  if (!needsHeld(m, obj)) parts.push(`Needs last to the end in only ${chancePercent(m.needsHold)} of market runs.`);
  return parts.join(" ");
}

/** The two bars, as the household set them, in two sentences. */
export const barsText = (obj: Objective) => `Your bars: freedom funded on your plan. Needs lasting to the end in at least ${chancePercent(obj.needsHold)} of market runs.`;

/** Where an option stands on both bars, in two sentences: "On your plan, freedom is funded. Needs last to the end in 91% of market runs." */
export const standingText = (m: DecisionMetrics) => `${planSentence(m)} ${chanceSentence(m)}`;

/** Why `best` beats `next` on the objective, and what `next` has going for it. */
export function explain(best: Evaluated, next: Evaluated | undefined, obj: Objective): Omit<Advice, "recommended"> {
  const b = best.metrics!;
  const bars = meetsBars(b, obj);
  if (!next?.metrics) return { reason: bars ? `It meets both bars. ${standingText(b)}` : `It falls short of your bars. ${barsText(obj)} ${standingText(b)}`, flip: null };
  const n = next.metrics;
  const name = `"${next.option.label}"`;
  const nBars = meetsBars(n, obj);
  let reason: string;
  if (bars && !nBars) reason = `It meets both bars. ${standingText(b)} ${name} falls short. ${missedWords(n, obj)}`;
  else if (!bars && closenessDiffers(b, n)) reason = `Nothing here meets both bars. ${barsText(obj)} This comes closest. ${standingText(b)}`;
  else if (fundsDiffer(b, n)) reason = `${bars ? "It meets both your bars, and so does the next best. " : ""}In ${WORSE} it ${cutsText(b.worse, n.worse)}. In ${WORSE}, ${name} ${cutsText(n.worse, b.worse)}.`;
  else if (b.freedom !== n.freedom) reason = `It funds as much as ${name} in ${WORSE}, with freedom ${duration(n.freedom - b.freedom)} sooner, in ${monthLabel(b.freedom)}.`;
  else if (Math.abs(addsOf(b.better) - addsOf(n.better)) >= SAME_SHARE) reason = `It funds as much, on the same date, and in ${BETTER} it adds ${b.better.adds.length ? listNames(b.better.adds) : "nothing"}. ${name} adds ${n.better.adds.length ? listNames(n.better.adds) : "nothing"}.`;
  else reason = Math.abs(b.legacy - n.legacy) > Math.max(10_000, b.legacy * 0.01) ? `It's level with ${name} on the bars, the worse market and the date, and leaves heirs about ${estimate(b.legacy)} after their tax. ${name} leaves ${estimate(n.legacy)}.` : `It's level with ${name} on everything the plan measures; either is sound, and this one edges it.`;

  let flip: string | null = null;
  if (n.freedom < b.freedom && nBars) flip = `If an earlier date matters more, ${name} gets you there ${duration(b.freedom - n.freedom)} sooner and in ${WORSE} ${cutsText(n.worse, b.worse)}.`;
  else if (n.legacy > b.legacy * 1.02 + 10_000) flip = `If leaving more matters more, ${name} leaves heirs about ${estimate(n.legacy - b.legacy)} more.`;
  else if (fundsDiffer(n, b) && n.worse.funds > b.worse.funds) flip = `${name} funds more in ${WORSE} but falls short. ${missedWords(n, obj)}`;
  else if (addsOf(n.better) > addsOf(b.better) + SAME_SHARE) flip = `${name} adds more in ${BETTER}: ${listNames(n.better.adds)}.`;
  else flip = `The next best is ${name}.`;
  return { reason, flip };
}

/** Recommends the best option on the objective, among those that can be: not ruled out, and not waiting on a saving limit nobody has given. */
export function byObjective(ev: Evaluated[], obj: Objective): Advice {
  const priced = ev.filter((e) => e.metrics && !e.option.ruledOut && !e.option.needsCap);
  if (!priced.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const sorted = [...priced].sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj));
  const best = sorted[0];
  const { reason, flip } = explain(best, sorted[1], obj);
  return { recommended: best.option.id, reason, flip: best.option.caveat ? `${best.option.caveat} ${flip ?? ""}`.trim() : flip };
}

/** How much closer to the bars counts as a real difference when nothing meets them. */
const MATERIALLY_CLOSER = 0.05;

/**
 * The household's preference, in order, held to the bars: the first option that meets both.
 * When none does, the preference stands unless another is materially closer, since the gap is
 * then bigger than this choice.
 */
export function firstMeeting(ev: Evaluated[], obj: Objective, order: string[], kept: (e: Evaluated) => string): Advice {
  const ranked = order.map((id) => ev.find((e) => e.option.id === id)).filter((e): e is Evaluated => !!e?.metrics);
  if (!ranked.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const first = ranked[0];
  const label = (e: Evaluated) => `"${e.option.label}"`;
  const okay = ranked.find((e) => meetsBars(e.metrics!, obj));
  if (okay === first) return { recommended: first.option.id, reason: kept(first), flip: null };
  if (okay) {
    return {
      recommended: okay.option.id,
      reason: `${label(first)} falls short. ${missedWords(first.metrics!, obj)} ${label(okay)} meets both bars. ${standingText(okay.metrics!)}`,
      flip: `If ${label(first)} matters more, close the gap with the freedom date or saving instead.`,
    };
  }
  const closest = [...ranked].sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj))[0];
  const gap = (x: DecisionMetrics) => x.coreOnPlan + x.needsHold;
  if (closest !== first && gap(closest.metrics!) - gap(first.metrics!) >= MATERIALLY_CLOSER) {
    return {
      recommended: closest.option.id,
      reason: `Nothing here meets both bars. ${barsText(obj)} ${label(closest)} comes closest. ${standingText(closest.metrics!)} For ${label(first)}: ${standingText(first.metrics!)}`,
      flip: "The gap is bigger than this choice: the freedom date and saving are where to close it.",
    };
  }
  return {
    recommended: first.option.id,
    reason: `Neither choice meets both bars. ${barsText(obj)} ${standingText(first.metrics!)} This choice won't decide that; go with your preference.`,
    flip: "Close the gap with the freedom date and saving.",
  };
}
