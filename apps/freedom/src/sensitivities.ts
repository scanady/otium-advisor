import { LEVER_RUNS, project } from "@kumiren/engine";
import type { Month } from "@kumiren/engine";
import type { Assumptions, Plan } from "@kumiren/engine/plan";

export type AssumptionKey = Exclude<keyof Assumptions, "withdrawalTaxAuto" | "costGrowth">;

/** The change each assumption's sensitivity tests, in fraction points; for inflation it can help or hurt. */
export const WORSE: Record<AssumptionKey, number> = {
  returnBefore: -0.01,
  returnAfter: -0.01,
  volatilityBefore: 0.01,
  volatilityAfter: 0.01,
  inflation: 0.01,
  withdrawalTax: 0.01,
  gainsTax: 0.05,
  fees: 0.0075,
};

/** What each assumption is called on the Assumptions page and wherever the answers are traced back to them. */
export const ASSUMPTION_LABEL: Record<AssumptionKey, string> = {
  returnBefore: "Return while saving",
  returnAfter: "Return in freedom",
  volatilityBefore: "Swings while saving",
  volatilityAfter: "Swings in freedom",
  inflation: "Inflation",
  withdrawalTax: "Tax on withdrawals",
  gainsTax: "Tax on gains when you sell",
  fees: "Investment and advice fees",
};

/** The answers a change is measured on, from the same 1,000 market histories as the headline. */
export interface Snap {
  /** Share of the core (built-in costs, needs, wants, what you leave) your plan funds, at most 1: past that is room to spare, not funding. */
  coreCoverage: number;
  /** Share of the market runs in which built-in costs and needs last to the end; NaN until they run. */
  needsHold: number;
  monthly: number | null;
  nestEgg: number;
  earliest: Month | null;
  /** The month the money runs out on the steady path, or null if it lasts. */
  depletion: Month | null;
  /** What a year of freedom costs on average, in today's dollars. */
  annualCost: number;
  /** The nest egg freedom needs, and the income that comes in during its first year. */
  needed: number;
  income: number;
}

export const snap = (p: Plan, today: Date, earliest = false): Snap => {
  const r = project(p, { runs: LEVER_RUNS, skipEarliest: !earliest, today });
  return { coreCoverage: r.onPlan.coreCoverage, needsHold: r.odds.markets?.needsHold ?? NaN, monthly: r.requiredMonthly, nestEgg: r.projectedAtFreedom, earliest: r.earliestFreedom, depletion: r.depletion, annualCost: r.averageAnnualCost, needed: r.requirement.nestEgg, income: r.incomeAtFreedom };
};

/** How far one answer moves between two snaps, in the units the page shows: points of 100, dollars, months. */
export interface Sensitivity {
  /** Points of core funded on your plan. */
  coreCoverage: number;
  /** Points of chance that needs last to the end across the market runs. */
  needsHold: number;
  monthly: number | null;
  nestEgg: number;
  /** Months later (negative: sooner) the earliest freedom lands; "none" when it slips out of reach; null when it isn't worked out or was out of reach already. */
  earliest: number | "none" | null;
  /** When the money runs out on the steady path, before and after; null is "it lasts". */
  runsOut: { was: Month | null; now: Month | null };
  /** What a year of freedom costs, more or less than before. */
  annualCost: number;
  /** The nest egg needed, and the first year's income, more or less than before. */
  needed: number;
  income: number;
}

export const difference = (b: Snap, s: Snap): Sensitivity => ({
  coreCoverage: (s.coreCoverage - b.coreCoverage) * 100,
  needsHold: (s.needsHold - b.needsHold) * 100,
  monthly: s.monthly !== null && b.monthly !== null ? s.monthly - b.monthly : null,
  nestEgg: s.nestEgg - b.nestEgg,
  earliest: b.earliest === null ? null : s.earliest === null ? "none" : s.earliest - b.earliest,
  runsOut: { was: b.depletion, now: s.depletion },
  annualCost: s.annualCost - b.annualCost,
  needed: s.needed - b.needed,
  income: s.income - b.income,
});

/** How much each assumption moves the answers if it turns out one point worse. About ten full projections: run it off the main thread. */
export function sensitivities(plan: Plan, today: Date, earliest = false): Partial<Record<AssumptionKey, Sensitivity>> {
  const base = snap(plan, today, earliest);
  // The worked-out tax doesn't read the typed rate, so its sensitivity compares a flat rate with one a point higher.
  const flat = { ...plan, assumptions: { ...plan.assumptions, withdrawalTaxAuto: false } };
  const out: Partial<Record<AssumptionKey, Sensitivity>> = {};
  for (const key of Object.keys(WORSE) as AssumptionKey[]) {
    const from = key === "withdrawalTax" ? flat : plan;
    const b = key === "withdrawalTax" ? snap(flat, today, earliest) : base;
    const s = snap({ ...from, assumptions: { ...from.assumptions, [key]: from.assumptions[key] + WORSE[key] } }, today, earliest);
    out[key] = difference(b, s);
  }
  return out;
}
