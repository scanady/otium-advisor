import { ageAt, firstRetiree, freedomMonth, monthAtAge, project, shiftRetirement, type Result } from "@kumiren/engine";
import type { DecisionMetrics, IncomeStream, Plan } from "@kumiren/engine/plan";
import { meetsBars } from "./answer";
import { nowMonthOf } from "./helpers";
import { band, compareMetrics, decisionMetrics } from "./objective";

/*
 * The choices that cost nothing to live with: when each of you claims Social Security, the order you draw on accounts,
 * and how far to fill a bracket with Roth conversions. Nobody works longer, saves more or goes without, so the search is
 * free to try them all.
 *
 * Claiming is judged across the market runs. Tax is judged on the steady path: the runs shrink the tax on a conversion
 * with savings but not the tax it saves later, which would flatter converting, so a better chance is never credited to a
 * tax choice. A worse one still rules it out.
 */

type Claim = Extract<IncomeStream, { kind: "social-security" }>;
export type Claims = Record<string, number>;
export type TaxChoice = Pick<Plan["tax"], "order" | "convertTo">;

const steady = (plan: Plan, today: Date): Result => project(plan, { today, runs: 0, skipEarliest: true });
export const withClaims = (plan: Plan, c: Claims): Plan => ({ ...plan, income: plan.income.map((i) => (i.kind === "social-security" && c[i.id] !== undefined ? { ...i, claimAge: c[i.id] } : i)) });
export const withTax = (plan: Plan, t: TaxChoice): Plan => ({ ...plan, tax: { ...plan.tax, order: t.order, convertTo: t.convertTo } });

export const claimsOf = (plan: Plan): Claim[] => plan.income.filter((i): i is Claim => i.kind === "social-security" && !!plan.people[i.person]);

/** The whole ages someone can still claim at; the one they have when they've claimed, or are 70. */
export function claimAges(plan: Plan, c: Claim, today: Date): number[] {
  const age = ageAt(plan.people[c.person], nowMonthOf(today));
  if (age >= 70 || c.claimAge <= age) return [c.claimAge];
  return Array.from({ length: 9 }, (_, i) => 62 + i).filter((a) => a >= age);
}

/** Every order and bracket worth weighing. A bracket under 12% holds too little to be worth doing each year; above 35% nobody's heirs pay more. */
export const TAX_CHOICES: TaxChoice[] = (["conventional", "proportional"] as const).flatMap((order) => [null, 0.12, 0.22, 0.24, 0.32, 0.35].map((convertTo) => ({ order, convertTo })));

/**
 * The best claiming ages by the household's objective: from the usual pairs, then a year at a time in every
 * direction until nothing near is better. Trying every pair instead finds the one that suits these particular market runs:
 * on six fresh sets of runs, what it preferred did worse than what this finds.
 */
export function bestClaims(plan: Plan, today: Date): { claims: Claims; metrics: DecisionMetrics; tried: number } {
  const all = claimsOf(plan);
  const ages = new Map(all.map((c) => [c.id, claimAges(plan, c, today)]));
  const seen = new Map<string, { claims: Claims; metrics: DecisionMetrics }>();
  const price = (claims: Claims) => {
    const key = all.map((c) => claims[c.id]).join("-");
    if (!seen.has(key)) seen.set(key, { claims, metrics: decisionMetrics(withClaims(plan, claims), today) });
    return seen.get(key)!;
  };
  const near = (c: Claim, want: number) => ages.get(c.id)!.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
  const starts: Claims[] = [Object.fromEntries(all.map((c) => [c.id, c.claimAge]))];
  const [x, y] = [...all].sort((a, b) => b.amount - a.amount);
  if (x) for (const [hi, lo] of [[62, 62], [67, 67], [70, 70], [70, 67], [70, 62]]) starts.push({ [x.id]: near(x, hi), ...(y && { [y.id]: near(y, lo) }) });
  const better = (a: { metrics: DecisionMetrics }, b: { metrics: DecisionMetrics }) => compareMetrics(a.metrics, b.metrics, plan.objective) < 0;
  let best = starts.map(price).reduce((a, b) => (better(b, a) ? b : a));
  for (let moved = true; moved; ) {
    moved = false;
    const steps = all.flatMap((c) => [-1, 1].map((d) => ({ ...best.claims, [c.id]: best.claims[c.id] + d })));
    if (all.length > 1) steps.push(...[[-1, 1], [1, -1], [1, 1], [-1, -1]].map(([a, b]) => ({ ...best.claims, [x.id]: best.claims[x.id] + a, [y.id]: best.claims[y.id] + b })));
    for (const s of steps.filter((s) => all.every((c) => ages.get(c.id)!.includes(s[c.id])))) {
      const p = price(s);
      if (better(p, best)) {
        best = p;
        moved = true;
      }
    }
  }
  return { ...best, tried: seen.size };
}

/** The best order and conversions on the steady path: the most of the core funded, then the most to heirs after every tax. */
export function bestTax(plan: Plan, today: Date): TaxChoice {
  const now: TaxChoice = { order: plan.tax.order, convertTo: plan.tax.convertTo };
  const ranked = [now, ...TAX_CHOICES].map((t) => ({ t, r: steady(withTax(plan, t), today) })).sort((a, b) => band(b.r.onPlan.coreCoverage) - band(a.r.onPlan.coreCoverage) || b.r.toHeirs - a.r.toHeirs);
  const floor = band(decisionMetrics(plan, today).needsHold) - 1;
  return (ranked.find(({ t }) => (t.order === now.order && t.convertTo === now.convertTo) || band(decisionMetrics(withTax(plan, t), today).needsHold) >= floor) ?? { t: now }).t;
}

const freeOf = (plan: Plan): Free => ({ claims: Object.fromEntries(claimsOf(plan).map((c) => [c.id, c.claimAge])), tax: { order: plan.tax.order, convertTo: plan.tax.convertTo } });

/** What the search found, for the decisions to offer. */
export interface Free {
  claims: Claims;
  tax: TaxChoice;
}
export const withFree = (plan: Plan, f: Free): Plan => withTax(withClaims(plan, f.claims), f.tax);

/** The best of each choice on the plan as it stands: what each decision offers, taken on its own. */
export const searchFree = (plan: Plan, today: Date): Free => ({ claims: bestClaims(plan, today).claims, tax: bestTax(plan, today) });

/** Fewer months than this is not worth calling sooner. */
const MEANINGFUL_MONTHS = 2;
/** The earliest freedom that meets both bars once the free choices are at their best, when that is clearly sooner than `alone`, the earliest without them. */
export function soonerWith(plan: Plan, today: Date, alone: number | null): (Free & { shift: number }) | null {
  const best = bestFree(plan, today);
  const first = earliestMeeting(best, today);
  if (first === null) return null;
  // What is best can change once the date has moved: worked out again there, and kept when it is sooner still.
  const there = withFree(plan, freeOf(bestFree(shiftRetirement(best, first, today), today)));
  const again = earliestMeeting(there, today);
  const [p, shift] = again !== null && again < first ? [there, again] : [best, first];
  return shift > 0 && (alone === null || alone - shift >= MEANINGFUL_MONTHS) ? { ...freeOf(p), shift } : null;
}

/** The plan with both choices at their best, each worked out again on the other until neither moves. */
export function bestFree(plan: Plan, today: Date): Plan {
  let p = plan;
  for (let i = 0; i < 4; i++) {
    const next = withClaims(p, bestClaims(p, today).claims);
    const q = withTax(next, bestTax(next, today));
    if (JSON.stringify([q.income, q.tax]) === JSON.stringify([p.income, p.tax])) return q;
    p = q;
  }
  return p;
}

/** The earliest freedom that meets both bars, as months from the plan's own date; null when none does. */
export function earliestMeeting(plan: Plan, today: Date): number | null {
  const now = nowMonthOf(today);
  const lead = plan.people[firstRetiree(plan.people)];
  const at = freedomMonth(plan);
  if (at <= now) return null;
  const ok = (m: number) => meetsBars(decisionMetrics(shiftRetirement(plan, m, today), today), plan.objective);
  let [lo, hi] = [now - at, monthAtAge(lead, 80) - at];
  if (hi < lo || !ok(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
