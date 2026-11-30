import { describe, expect, it } from "vitest";
import { evaluateLevers, project, socialSecurityFactor, withContribution } from "./engine";
import { samplePlan, type Plan } from "./plan";

const today = new Date(2026, 10, 1);
const run = (plan: Plan, runs = 0) => project(plan, { today, runs });

/** Start and final real balance when the freedom period starts with exactly the required nest egg. */
function endBalanceWhenFunded(plan: Plan): { start: number; end: number } {
  const funded = run(withContribution(plan, run(plan).requiredMonthly ?? 0));
  return { start: funded.projectedAtFreedom, end: funded.years.at(-1)!.endBalance };
}

describe("project", () => {
  it("saving the required monthly amount lands exactly on the nest egg", () => {
    const plan = samplePlan();
    const r = run(plan);
    expect(run(withContribution(plan, r.requiredMonthly!)).projectedAtFreedom).toBeCloseTo(r.requirement.nestEgg, 0);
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
    const a = project(base, { today, runs: 0 });
    const b = project(richer, { today, runs: 0 });
    expect(b.requiredMonthly!).toBeGreaterThan(a.requiredMonthly!);
    if (a.earliestFreedom !== null && b.earliestFreedom !== null) expect(b.earliestFreedom).toBeGreaterThanOrEqual(a.earliestFreedom);
  });

  it("income only counts from the freedom date", () => {
    const withEarlyIncome: Plan = {
      ...samplePlan(),
      income: [{ id: "x", kind: "other", name: "Rental", source: "rental", amount: 50_000, start: { type: "year", year: 2026 }, end: { type: "end" } }],
    };
    const r = run(withEarlyIncome);
    expect(r.years.filter((y) => y.phase === "saving").every((y) => y.income === 0)).toBe(true);
    expect(r.incomeAtFreedom).toBeCloseTo(50_000, 6);
  });

  it("tiers cover built-in costs before needs before wants before wishes", () => {
    const r = run(samplePlan());
    const [base, need, want, wish] = r.tiers;
    expect(base.tier).toBe("base");
    expect(base.cumulativeNestEgg).toBeLessThan(need.cumulativeNestEgg);
    expect(need.cumulativeNestEgg).toBeLessThan(want.cumulativeNestEgg);
    expect(want.cumulativeNestEgg).toBeLessThanOrEqual(wish.cumulativeNestEgg);
    expect(wish.cumulativeNestEgg).toBeCloseTo(r.requirement.nestEgg, 0);
    expect(base.covered).toBeGreaterThanOrEqual(need.covered);
  });

  it("cost lines (excluding fees) add up to the nest egg", () => {
    for (const mode of ["spend", "preserve"] as const) {
      const r = run({ ...samplePlan(), legacy: { mode, target: 0 } });
      const total = r.costs.filter((c) => c.group !== "fees").reduce((a, c) => a + c.nestEggShare, 0);
      expect(total / r.requirement.nestEgg).toBeCloseTo(1, 3);
    }
  });

  it("built-in costs and fees raise the nest egg, and switching them off lowers it", () => {
    const base = samplePlan();
    const bare: Plan = { ...base, baseline: base.baseline.map((b) => ({ ...b, enabled: false })), assumptions: { ...base.assumptions, fees: 0 } };
    expect(run(bare).requirement.nestEgg).toBeLessThan(run(base).requirement.nestEgg);
    const medicare = run(base).costs.find((c) => c.id === "health-medicare")!;
    expect(medicare.averageAnnual).toBeGreaterThan(0);
    expect(medicare.firstYear).toBe(0); // nobody is 65 in the first year of freedom
  });

  it("every-N-years goals cost the same per year on average as spread goals", () => {
    const base = samplePlan();
    const spread: Plan = { ...base, goals: base.goals.map((g) => (g.id === "g-car" ? { ...g, amount: g.amount / 8, everyYears: 1 } : g)) };
    const a = run(base).requirement.nestEgg;
    const b = run(spread).requirement.nestEgg;
    expect(Math.abs(a - b) / b).toBeLessThan(0.02);
  });
});

describe("odds", () => {
  it("are deterministic, and fully funding needs makes them more likely to last than the whole plan", () => {
    const plan = samplePlan();
    const a = project(plan, { today, runs: 400 }).odds;
    const b = project(plan, { today, runs: 400 }).odds;
    expect(a.lasts).toBe(b.lasts);
    expect(a.needsLast).toBeGreaterThanOrEqual(a.lasts);
  });

  it("saving more never lowers the odds", () => {
    const plan = samplePlan();
    const a = project(plan, { today, runs: 400 }).odds.lasts;
    const b = project(withContribution(plan, 15_000), { today, runs: 400 }).odds.lasts;
    expect(b).toBeGreaterThanOrEqual(a);
  });
});

describe("social security", () => {
  it("pays 70% at 62, 100% at 67 and 124% at 70", () => {
    expect(socialSecurityFactor(62)).toBeCloseTo(0.7, 6);
    expect(socialSecurityFactor(67)).toBe(1);
    expect(socialSecurityFactor(70)).toBeCloseTo(1.24, 6);
  });
});

describe("levers", () => {
  it("working longer and saving more both help", () => {
    const impacts = evaluateLevers(samplePlan(), undefined, today);
    const byId = Object.fromEntries(impacts.map((i) => [i.lever.id, i]));
    expect(byId["work-longer"].dFunded).toBeGreaterThan(0);
    expect(byId["save-more"].dFunded).toBeGreaterThan(0);
  });
});
