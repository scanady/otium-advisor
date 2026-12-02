import { LEVER_RUNS, project } from "./engine";
import type { Assumptions, Plan } from "./plan";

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

interface Snap {
  funded: number;
  lasts: number;
  monthly: number | null;
}

const snap = (p: Plan, today: Date): Snap => {
  const r = project(p, { runs: LEVER_RUNS, skipEarliest: true, today });
  return { funded: r.fundedRatio, lasts: r.odds.lasts, monthly: r.requiredMonthly };
};

export interface Sensitivity {
  funded: number;
  lasts: number;
  monthly: number | null;
}

/** How much each assumption moves the answers if it turns out one point worse. About ten full projections: run it off the main thread. */
export function sensitivities(plan: Plan, today: Date): Partial<Record<AssumptionKey, Sensitivity>> {
  const base = snap(plan, today);
  // The worked-out tax doesn't read the typed rate, so its sensitivity compares a flat rate with one a point higher.
  const flat = { ...plan, assumptions: { ...plan.assumptions, withdrawalTaxAuto: false } };
  const out: Partial<Record<AssumptionKey, Sensitivity>> = {};
  for (const key of Object.keys(WORSE) as AssumptionKey[]) {
    const from = key === "withdrawalTax" ? flat : plan;
    const b = key === "withdrawalTax" ? snap(flat, today) : base;
    const s = snap({ ...from, assumptions: { ...from.assumptions, [key]: from.assumptions[key] + WORSE[key] } }, today);
    out[key] = {
      funded: (s.funded - b.funded) * 100,
      lasts: (s.lasts - b.lasts) * 100,
      monthly: s.monthly !== null && b.monthly !== null ? s.monthly - b.monthly : null,
    };
  }
  return out;
}
