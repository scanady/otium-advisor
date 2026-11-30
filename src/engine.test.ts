import { describe, expect, it } from "vitest";
import { evaluateLevers, freedomMonth, monthAtAge, project, retireMonth, socialSecurityFactor, withContribution } from "./engine";
import { normalizePlan, samplePlan, type Plan, type When } from "./plan";

const today = new Date(2026, 10, 1);
const run = (plan: Plan, runs = 0) => project(plan, { today, runs });

/** The sample with both people stopping work in the same month as Alex, and no pay after. */
function together(plan: Plan): Plan {
  const first = retireMonth(plan.people[0]);
  return {
    ...plan,
    people: plan.people.map((p) => {
      const months = first - monthAtAge(p, 0);
      return { ...p, retireAge: months / 12, workIncome: 0 };
    }),
  };
}

/** Start and final real balance when the freedom period starts with exactly the required nest egg. */
function endBalanceWhenFunded(plan: Plan): { start: number; end: number } {
  const funded = run(withContribution(plan, run(plan).requiredMonthly ?? 0));
  return { start: funded.projectedAtFreedom, end: funded.years.at(-1)!.endBalance };
}

describe("project", () => {
  it("saving the required monthly amount lands exactly on the nest egg", () => {
    const plan = samplePlan();
    const funded = run(withContribution(plan, run(plan).requiredMonthly!));
    expect(funded.projectedAtFreedom).toBeCloseTo(funded.requirement.nestEgg, 0);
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
      ...together(samplePlan()),
      income: [{ id: "x", kind: "other", name: "Rental", source: "rental", payout: "yearly", amount: 50_000, start: { type: "year", year: 2026 }, end: { type: "end" } }],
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

describe("lump sums", () => {
  const pension = (start: When): Plan["income"][number] => ({
    id: "lump",
    kind: "other",
    name: "",
    source: "pension",
    payout: "once",
    amount: 300_000,
    start,
    end: { type: "end" },
  });

  it("a lump sum at freedom cuts the nest egg by the amount and isn't counted as yearly income", () => {
    const spend: Plan = { ...samplePlan(), legacy: { mode: "spend", target: 0 } };
    const base = run(spend);
    const withLump = run({ ...spend, income: [...spend.income, pension({ type: "freedom" })] });
    expect(base.requirement.nestEgg - withLump.requirement.nestEgg).toBeCloseTo(300_000, 0);
    expect(withLump.incomeAtFreedom).toBeCloseTo(base.incomeAtFreedom, 6);
    const total = withLump.costs.filter((c) => c.group !== "fees").reduce((sum, c) => sum + c.nestEggShare, 0);
    expect(total / withLump.requirement.nestEgg).toBeCloseTo(1, 3);
  });

  it("a lump sum before freedom is added to savings and grows", () => {
    const base = run(samplePlan());
    const early = run({ ...samplePlan(), income: [...samplePlan().income, pension({ type: "year", year: 2028 })] });
    expect(early.projectedAtFreedom - base.projectedAtFreedom).toBeGreaterThan(300_000);
    expect(early.requirement.nestEgg).toBeCloseTo(base.requirement.nestEgg, 0);
  });
});

describe("retiring at different times", () => {
  it("freedom starts when the first person stops working", () => {
    const plan = samplePlan();
    expect(freedomMonth(plan)).toBe(Math.min(...plan.people.map(retireMonth)));
    const later = { ...plan, people: plan.people.map((p, i) => (i === 0 ? { ...p, retireAge: 70 } : p)) };
    expect(freedomMonth(later)).toBe(retireMonth(later.people[1]));
  });

  it("a partner who keeps working, earning and saving shrinks the nest egg", () => {
    const both = run(together(samplePlan()));
    const staggered = run(samplePlan());
    expect(staggered.timeline.freedom).toBe(both.timeline.freedom);
    expect(staggered.requirement.nestEgg).toBeLessThan(both.requirement.nestEgg);
    expect(staggered.incomeAtFreedom).toBeGreaterThan(both.incomeAtFreedom);
  });

  it("pay stops when the later person stops working", () => {
    const plan = samplePlan();
    const r = run({ ...plan, income: [] });
    const jordanStops = retireMonth(plan.people[1]);
    const after = r.years.filter((y) => y.year > Math.floor(jordanStops / 12));
    expect(after.every((y) => y.income === 0)).toBe(true);
    expect(r.years.some((y) => y.income > 0)).toBe(true);
  });

  it("plans with one shared freedom date keep everyone stopping in that month", () => {
    const { people, ...rest } = samplePlan();
    const old = { ...rest, people: people.map(({ retireAge: _r, workIncome: _w, ...p }) => p), freedom: { person: 0, age: 59.5 } } as unknown as Plan;
    const migrated = normalizePlan(old);
    const months = migrated.people.map(retireMonth);
    expect(months[0]).toBe(monthAtAge(people[0], 59.5));
    expect(Math.abs(months[1] - months[0])).toBeLessThanOrEqual(1);
    expect(migrated.people.every((p) => p.workIncome === 0)).toBe(true);
    expect("freedom" in migrated).toBe(false);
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
