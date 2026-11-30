import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { samplePlan, type Plan } from "./plan";

const today = new Date(2026, 10, 1);

/** Final real balance when the freedom period starts with exactly the required nest egg. */
function endBalanceWhenFunded(plan: Plan): { start: number; end: number } {
  const r = project(plan, today);
  const fundedPlan: Plan = { ...plan, savings: { ...plan.savings, monthlyContribution: r.requiredMonthly ?? 0 } };
  const funded = project(fundedPlan, today);
  return { start: funded.projectedAtFreedom, end: funded.years.at(-1)!.endBalance };
}

describe("project", () => {
  it("saving the required monthly amount lands exactly on the nest egg", () => {
    const plan = samplePlan();
    const r = project(plan, today);
    const funded = project({ ...plan, savings: { ...plan.savings, monthlyContribution: r.requiredMonthly! } }, today);
    expect(funded.projectedAtFreedom).toBeCloseTo(r.requirement.nestEgg, 0);
  });

  it("spend-down mode ends near zero", () => {
    const { end } = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "spend", target: 0 } });
    expect(Math.abs(end)).toBeLessThan(1);
  });

  it("legacy-target mode ends at the target in today's dollars", () => {
    const { end } = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "target", target: 1_000_000 } });
    expect(end).toBeCloseTo(1_000_000, 0);
  });

  it("preserve mode ends with the starting principal intact", () => {
    const { start, end } = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "preserve", target: 0 } });
    expect(end).toBeCloseTo(start, 0);
  });

  it("raising a goal raises the required saving and never moves freedom earlier", () => {
    const base = samplePlan();
    const richer: Plan = { ...base, goals: base.goals.map((g) => (g.id === "g-big" ? { ...g, count: 4 } : g)) };
    const a = project(base, today);
    const b = project(richer, today);
    expect(b.requiredMonthly!).toBeGreaterThan(a.requiredMonthly!);
    if (a.earliestFreedom !== null && b.earliestFreedom !== null) expect(b.earliestFreedom).toBeGreaterThanOrEqual(a.earliestFreedom);
  });

  it("income only counts from the freedom date", () => {
    const base = samplePlan();
    const withEarlyIncome: Plan = {
      ...base,
      income: [{ id: "x", name: "Rental", amount: 50_000, start: { type: "year", year: 2026 }, end: { type: "end" } }],
    };
    const r = project(withEarlyIncome, today);
    expect(r.years.filter((y) => y.phase === "saving").every((y) => y.income === 0)).toBe(true);
    expect(r.incomeAtFreedom).toBeCloseTo(50_000, 6);
  });
});
