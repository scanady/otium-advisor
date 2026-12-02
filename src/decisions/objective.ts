import { LEVER_RUNS, project } from "../engine";
import { duration, estimate, monthLabel, percent } from "../format";
import type { DecisionMetrics, Objective, Plan } from "../plan";
import type { Advice, Evaluated } from "./types";

/** An option's figures: the projection charges its own worked-out tax and says what heirs receive. */
export function decisionMetrics(plan: Plan, today: Date, runs = LEVER_RUNS): DecisionMetrics {
  const r = project(plan, { today, runs, skipEarliest: true });
  return { fundedRatio: r.fundedRatio, lasts: r.odds.lasts, needsLast: r.odds.needsLast, freedom: r.timeline.freedom, legacy: r.toHeirs, cutShare: r.odds.cutShare, taxRate: r.taxRate };
}

/* ----------------------------------------------------------- the objective */

const SAME_SHARE = 0.01;

export const safe = (m: DecisionMetrics, obj: Objective) => m.needsLast >= obj.needsSafe - 1e-9;
export const funded = (m: DecisionMetrics) => Math.min(1, m.fundedRatio);

/**
 * Shares are compared in whole-point bands, so near-ties count as ties and the order stays
 * transitive (a pairwise "within a point" test isn't: a≈b and b≈c while a≠c).
 */
export const band = (x: number) => Math.round(x / SAME_SHARE);
export const differs = (x: number, y: number) => band(x) !== band(y);

/**
 * Negative when `a` is better: needs safe in at least the objective's share of market histories;
 * then (if neither is) the higher chance needs last; then the most of everything funded; then the
 * earliest freedom; then the money lasting more often; then the most left for heirs after tax.
 */
export function compareMetrics(a: DecisionMetrics, b: DecisionMetrics, obj: Objective): number {
  const sa = safe(a, obj);
  const sb = safe(b, obj);
  if (sa !== sb) return sa ? -1 : 1;
  if (!sa && differs(a.needsLast, b.needsLast)) return band(b.needsLast) - band(a.needsLast);
  if (differs(funded(a), funded(b))) return band(funded(b)) - band(funded(a));
  if (a.freedom !== b.freedom) return a.freedom - b.freedom;
  if (differs(a.lasts, b.lasts)) return band(b.lasts) - band(a.lasts);
  return b.legacy - a.legacy;
}

export const pct = (n: number) => percent(Math.max(0, Math.min(n, 1)));

/** Why `best` beats `next` on the objective, and what `next` has going for it. */
export function explain(best: Evaluated, next: Evaluated | undefined, obj: Objective): Omit<Advice, "recommended"> {
  const b = best.metrics!;
  const target = percent(obj.needsSafe);
  if (!next?.metrics) return { reason: safe(b, obj) ? `Needs are safe in ${percent(b.needsLast)} of market histories, above your ${target}.` : `Needs are safe in only ${percent(b.needsLast)} of market histories, short of your ${target}.`, flip: null };
  const n = next.metrics;
  const name = `"${next.option.label}"`;
  let reason: string;
  if (safe(b, obj) && !safe(n, obj)) reason = `It keeps needs safe in ${percent(b.needsLast)} of market histories, above your ${target}; ${name} manages ${percent(n.needsLast)}.`;
  else if (!safe(b, obj) && differs(b.needsLast, n.needsLast)) reason = `Nothing here keeps needs safe in ${target} of market histories. This comes closest, at ${percent(b.needsLast)}.`;
  else if (differs(funded(b), funded(n))) reason = `${safe(b, obj) ? "Needs are safe either way. " : ""}It pays for ${pct(funded(b))} of your goals, against ${pct(funded(n))} for ${name}.`;
  else if (b.freedom !== n.freedom) reason = `It funds as much as ${name}, with freedom ${duration(n.freedom - b.freedom)} sooner, in ${monthLabel(b.freedom)}.`;
  else if (differs(b.lasts, n.lasts)) reason = `It funds as much, on the same date, and everything is funded in ${percent(b.lasts)} of market histories against ${percent(n.lasts)}.`;
  else reason = Math.abs(b.legacy - n.legacy) > Math.max(10_000, b.legacy * 0.01) ? `It's level with ${name} on safety, funding and date, and leaves heirs about ${estimate(b.legacy)} after their tax, against ${estimate(n.legacy)}.` : `It's level with ${name} on everything the plan measures; either is sound, and this one edges it.`;

  let flip: string | null = null;
  if (n.freedom < b.freedom && safe(n, obj)) flip = `If an earlier date matters more than full funding, ${name} gets you there ${duration(b.freedom - n.freedom)} sooner and pays for ${pct(funded(n))} of your goals.`;
  else if (n.legacy > b.legacy * 1.02 + 10_000) flip = `If leaving more matters more, ${name} leaves heirs about ${estimate(n.legacy - b.legacy)} more.`;
  else if (funded(n) > funded(b) + SAME_SHARE) flip = `${name} pays for more (${pct(funded(n))}) but leaves needs less safe (${percent(n.needsLast)}).`;
  else flip = `The next best is ${name}.`;
  return { reason, flip };
}

/** Recommends the best option on the objective, among those not ruled out. */
export function byObjective(ev: Evaluated[], obj: Objective): Advice {
  const priced = ev.filter((e) => e.metrics && !e.option.ruledOut);
  if (!priced.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const sorted = [...priced].sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj));
  const best = sorted[0];
  const { reason, flip } = explain(best, sorted[1], obj);
  return { recommended: best.option.id, reason, flip: best.option.caveat ? `${best.option.caveat} ${flip ?? ""}`.trim() : flip };
}

/** How much safer counts as a real difference when nothing is safe. */
const MATERIALLY_SAFER = 0.05;

/**
 * The household's preference, in order, held to the objective: the first option that keeps needs
 * safe. When none does, the preference stands unless another is materially safer, since the gap
 * is then bigger than this choice.
 */
export function firstSafe(ev: Evaluated[], obj: Objective, order: string[], kept: (e: Evaluated) => string): Advice {
  const ranked = order.map((id) => ev.find((e) => e.option.id === id)).filter((e): e is Evaluated => !!e?.metrics);
  if (!ranked.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const target = percent(obj.needsSafe);
  const first = ranked[0];
  const label = (e: Evaluated) => `"${e.option.label}"`;
  const okay = ranked.find((e) => safe(e.metrics!, obj));
  if (okay === first) return { recommended: first.option.id, reason: kept(first), flip: null };
  if (okay) {
    return {
      recommended: okay.option.id,
      reason: `${label(first)} leaves needs safe in only ${percent(first.metrics!.needsLast)} of market histories, below your ${target}. ${label(okay)} brings that to ${percent(okay.metrics!.needsLast)}.`,
      flip: `If ${label(first)} matters more, close the gap with the freedom date or saving instead.`,
    };
  }
  const safest = [...ranked].sort((a, b) => b.metrics!.needsLast - a.metrics!.needsLast)[0];
  if (safest.metrics!.needsLast - first.metrics!.needsLast >= MATERIALLY_SAFER) {
    return {
      recommended: safest.option.id,
      reason: `Nothing here keeps needs safe in ${target} of market histories. ${label(safest)} comes closest, at ${percent(safest.metrics!.needsLast)}, against ${percent(first.metrics!.needsLast)} for ${label(first)}.`,
      flip: "The gap is bigger than this choice: the freedom date and saving are where to close it.",
    };
  }
  return {
    recommended: first.option.id,
    reason: `Needs aren't safe in ${target} of market histories whichever you choose (about ${percent(first.metrics!.needsLast)}), so this choice won't decide that; go with your preference.`,
    flip: "Close the gap with the freedom date and saving.",
  };
}
