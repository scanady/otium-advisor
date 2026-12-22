import { describe, expect, it } from "vitest";
import { describeChanges } from "../../../changes";
import { ASSUMPTION_PRESETS, samplePlan, type Plan } from "@kumiren/engine/plan";
import { assumptionChanges } from "./shared";

const withAssumptions = (p: Plan, patch: Partial<Plan["assumptions"]>): Plan => ({ ...p, assumptions: { ...p.assumptions, ...patch } });

describe("assumptionChanges", () => {
  const before = withAssumptions(samplePlan(), { withdrawalTaxAuto: true });

  it("counts a preset swap as the one change it is listed as", () => {
    const cautious = ASSUMPTION_PRESETS.find((p) => p.id === "cautious")!;
    const now = withAssumptions(before, cautious.values);
    expect(assumptionChanges(before, now)).toBe(1);
    expect(describeChanges(before, now).filter((l) => l.includes("market assumptions"))).toHaveLength(1);
  });

  it("ignores a tax rate the plan works out for itself", () => {
    expect(assumptionChanges(before, withAssumptions(before, { withdrawalTax: before.assumptions.withdrawalTax + 0.05 }))).toBe(0);
  });

  it("counts a tax rate someone chose, and fees", () => {
    const typed = withAssumptions(before, { withdrawalTaxAuto: false, withdrawalTax: before.assumptions.withdrawalTax + 0.05 });
    expect(assumptionChanges(before, typed)).toBe(1);
    expect(assumptionChanges(before, withAssumptions(typed, { fees: before.assumptions.fees + 0.01 }))).toBe(2);
  });
});
