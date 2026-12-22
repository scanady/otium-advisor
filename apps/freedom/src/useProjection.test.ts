import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { project, withContribution } from "@kumiren/engine";
import { applyDerived } from "./derive";
import { readPlanFile } from "./persist";
import { samplePlan, type Plan } from "@kumiren/engine/plan";
import { withMarkets } from "./useProjection";

const today = new Date(2026, 11, 1);

/** What the page now does: the steady path at once, the market figures from a separate call, merged. */
function split(plan: Plan) {
  const steady = project(plan, { today, runs: 0, skipEarliest: true });
  const { odds, earliestFreedom } = project(plan, { today });
  return withMarkets(steady, { odds, earliestFreedom });
}

describe("useProjection's merge", () => {
  const plans: [string, Plan][] = [["sample", applyDerived(samplePlan(), samplePlan(), today)]];
  try {
    const file = readPlanFile(readFileSync(".sample/plan.json", "utf8")).plan;
    plans.push(["sample file", applyDerived(file, file, today)]);
  } catch {
    // The sample file is only there on a dev machine.
  }
  for (const [name, plan] of plans) {
    it(`gives exactly one full call's figures: ${name}`, () => {
      for (const p of [plan, withContribution(plan, plan.savings.monthlyContribution + 1_250)]) {
        const full = project(p, { today });
        const merged = split(p);
        expect(merged).toEqual(full);
        expect(merged.requiredMonthly).toBe(full.requiredMonthly);
        expect(merged.odds).toEqual(full.odds);
        expect(merged.earliestFreedom).toBe(full.earliestFreedom);
        expect(Object.keys(merged).sort()).toEqual(Object.keys(full).sort());
      }
    });
  }
});
