import { describe, expect, it } from "vitest";
import { downsize, downsizeOf, cancelSale } from "./assets.ts";
import { assetWarnings, availableLevers, deathMonth, earlyDeathCheck, evaluateLevers, freedomMonth, incomeInTodaysDollars, incomeShare, shiftRetirement, HOME_EXCLUSION, monthAtAge, monthOf, project, retireMonth, socialSecurityFactor, spousalFactor, survivorFactor, survivorFullAge, SURVIVOR_SPENDING, taxFlows, withContribution, withEarlyDeath, type Result } from "./engine.ts";
import { newAsset, newIncome, newPolicy, DEFAULT_MORTGAGE, mortgagePayment, normalizePlan, samplePlan as basePlan, type Asset, type Mortgage, type Plan, type When } from "./plan.ts";

const today = new Date(2026, 10, 1);
const run = (plan: Plan, runs = 0) => project(plan, { today, runs });

/**
 * The sample at a flat 15% tax: these tests check the projection's own arithmetic (funding,
 * legacy, lump sums, sales), which a worked-out tax that depends on the plan would blur.
 * The worked-out tax is tested in tax.test.ts and model.test.ts.
 */
function samplePlan(): Plan {
  const p = basePlan();
  return { ...p, assumptions: { ...p.assumptions, withdrawalTax: 0.15, withdrawalTaxAuto: false } };
}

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
    const { end } = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "spend", target: 0, countAssets: true } });
    expect(Math.abs(end)).toBeLessThan(1);
  });

  it("legacy-target mode ends at the target in today's dollars, less what the assets leave", () => {
    const without = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "target", target: 1_000_000, countAssets: false } });
    expect(without.end).toBeCloseTo(1_000_000, 0);
    const plan: Plan = { ...samplePlan(), legacy: { mode: "target", target: 3_000_000, countAssets: true } };
    const left = run(plan).assetsLeft;
    expect(left).toBeGreaterThan(0);
    expect(endBalanceWhenFunded(plan).end).toBeCloseTo(3_000_000 - left, 0);
  });

  it("preserve mode ends with the starting principal intact", () => {
    const { start, end } = endBalanceWhenFunded({ ...samplePlan(), legacy: { mode: "preserve", target: 0, countAssets: true } });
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
      income: [{ id: "x", kind: "other", name: "Consulting", source: "work", payout: "yearly", amount: 50_000, indexed: true, start: { type: "year", year: 2026 }, end: { type: "end" } }],
    };
    const r = run(withEarlyIncome);
    expect(r.years.filter((y) => y.phase === "saving").every((y) => y.income === 0)).toBe(true);
    expect(r.incomeAtFreedom).toBeCloseTo(50_000, 6);
  });

  it("cost lines (excluding fees) add up to the nest egg", () => {
    for (const mode of ["spend", "preserve"] as const) {
      const r = run({ ...samplePlan(), legacy: { mode, target: 0, countAssets: true } });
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

  it("a pension fixed in dollars buys less each year; one that rises with inflation doesn't", () => {
    const withPension = (indexed: boolean): Plan => ({
      ...together(samplePlan()),
      income: [{ id: "p", kind: "other", name: "", source: "pension", payout: "yearly", amount: 30_000, indexed, start: { type: "freedom" }, end: { type: "end" } }],
    });
    const paid = (r: Result) => r.years.filter((y) => y.phase !== "saving" && y.income > 0).map((y) => y.income);
    const indexed = paid(run(withPension(true)));
    expect(indexed[10]).toBeCloseTo(indexed[1], 6);
    const fixed = paid(run(withPension(false)));
    const inflation = samplePlan().assumptions.inflation;
    expect(fixed[0]).toBeLessThan(30_000);
    expect(fixed[11] / fixed[1]).toBeCloseTo(Math.pow(1 + inflation, -10), 6);
    expect(run(withPension(false)).requirement.nestEgg).toBeGreaterThan(run(withPension(true)).requirement.nestEgg);
  });

  it("states a fixed pension in today's dollars, and leaves one that rises with inflation alone", () => {
    const pension = newIncome("pension");
    expect(incomeInTodaysDollars(pension, 12_000, 0, 120, 0, 0.03)).toBeCloseTo(12_000 / Math.pow(1.03, 10), 6);
    expect(incomeInTodaysDollars(pension, 12_000, 0, 0, 60, 0.03)).toBe(12_000);
    // A set rise counts from the first payment, not from today.
    expect(incomeInTodaysDollars({ ...pension, rise: 0.02 }, 12_000, 60, 120, 0, 0.03)).toBeCloseTo((12_000 * Math.pow(1.02, 5)) / Math.pow(1.03, 10), 6);
    expect(incomeInTodaysDollars({ ...pension, indexed: true }, 12_000, 0, 120, 0, 0.03)).toBe(12_000);
  });

  it("a pension stops when its owner dies, or drops to what the other keeps", () => {
    const base = together(samplePlan());
    const yearsAfter = (owner: 0 | 1 | "joint" | undefined, survivor?: number) => {
      const people = base.people.map((p, i) => ({ ...p, lifeExpectancy: i === 0 ? 75 : 95 }));
      const r = run({ ...base, people, income: [{ ...newIncome("pension"), id: "p", amount: 30_000, indexed: true, owner, survivor }] });
      return r.years.at(-2)!.income;
    };
    const full = yearsAfter(undefined);
    expect(full).toBeCloseTo(30_000, 0);
    expect(yearsAfter("joint", 0.5)).toBeCloseTo(full, 6);
    expect(yearsAfter(1)).toBeCloseTo(full, 6);
    expect(yearsAfter(0)).toBe(0);
    expect(yearsAfter(0, 0.5)).toBeCloseTo(full / 2, 6);
    // Work ends with the person, whatever a file says.
    const work = { ...newIncome("work"), owner: 0 as const, survivor: 1, end: { type: "end" as const } };
    expect(incomeShare(work, base.people, deathMonth(base.people[0]))).toBe(0);
    expect(incomeShare(work, base.people.slice(0, 1), deathMonth(base.people[0]))).toBe(1);
  });

  it("a goal grows at its kind's rate above inflation unless it sets its own", () => {
    const base = samplePlan();
    const withCare = (growth?: number): Plan => ({
      ...base,
      goals: [...base.goals, { ...base.goals[0], id: "care", name: "Dental and vision", category: "health", amount: 10_000, growth }],
    });
    const byKind = run(withCare()).requirement.nestEgg;
    const flat = run(withCare(0)).requirement.nestEgg;
    expect(byKind).toBeGreaterThan(flat);
    expect(run(withCare(base.assumptions.costGrowth.health)).requirement.nestEgg).toBeCloseTo(byKind, 6);
    const kindAtZero: Plan = { ...withCare(), assumptions: { ...base.assumptions, costGrowth: { ...base.assumptions.costGrowth, health: 0 } } };
    expect(run(kindAtZero).requirement.nestEgg).toBeCloseTo(flat, 6);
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
    indexed: false,
    start,
    end: { type: "end" },
  });

  it("a lump sum at freedom cuts the nest egg by the amount and isn't counted as yearly income", () => {
    const spend: Plan = { ...samplePlan(), legacy: { mode: "spend", target: 0, countAssets: true } };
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

describe("assets", () => {
  /** A spend-down plan with no assets but one, and no other legacy. */
  const withAsset = (a: Partial<Asset>, extra: Partial<Plan> = {}): Plan => ({
    ...samplePlan(),
    legacy: { mode: "spend", target: 0, countAssets: true },
    assets: [{ ...newAsset("property"), id: "a", value: 500_000, basis: 300_000, growth: 0, ...a }],
    goals: samplePlan().goals.filter((g) => !g.asset),
    ...extra,
  });
  const year = (y: number): When => ({ type: "year", year: y });

  it("a sale brings in the price less selling costs, the loan and tax on the gain", () => {
    const r = run(withAsset({ sale: { when: year(2030) }, sellingCosts: 0.1 }));
    const s = r.assets[0].sale!;
    expect(s.price).toBeCloseTo(500_000, 6);
    expect(s.costs).toBeCloseTo(50_000, 6);
    // Gain is measured in dollars of the day: the inflated net price less the original basis.
    const inflate = Math.pow(1.03, (s.month - (2026 * 12 + 10)) / 12);
    expect(s.tax).toBeCloseTo((0.15 * (450_000 * inflate - 300_000)) / inflate, 2);
    expect(s.net).toBeCloseTo(450_000 - s.tax, 6);
    expect(r.events.some((e) => e.kind === "sale")).toBe(true);
  });

  it("the home you live in sells with its gain tax-free up to the exclusion", () => {
    const noInflation = { assumptions: { ...samplePlan().assumptions, inflation: 0 } };
    const sell = (basis: number) => run(withAsset({ kind: "home", basis, sellingCosts: 0, sale: { when: year(2028) } }, noInflation)).assets[0].sale!;
    expect(sell(500_000 - 2 * HOME_EXCLUSION).tax).toBeCloseTo(0, 6);
    expect(sell(500_000 - 2 * HOME_EXCLUSION - 100_000).tax).toBeCloseTo(15_000, 6);
  });

  it("sale proceeds before freedom join savings; after freedom they shrink the nest egg one for one", () => {
    const keep = run(withAsset({}));
    const early = run(withAsset({ sale: { when: year(2028) }, basis: 500_000 }));
    expect(early.projectedAtFreedom - keep.projectedAtFreedom).toBeGreaterThan(early.assets[0].sale!.net);
    const atFreedom = run(withAsset({ sale: { when: { type: "freedom" } }, basis: 1_000_000 }));
    expect(keep.requirement.nestEgg - atFreedom.requirement.nestEgg).toBeCloseTo(atFreedom.assets[0].sale!.net, 0);
    const total = atFreedom.costs.filter((c) => c.group !== "fees").reduce((sum, c) => sum + c.nestEggShare, 0);
    expect(total / atFreedom.requirement.nestEgg).toBeCloseTo(1, 3);
  });

  it("loan payments count from freedom, fixed in dollars of the day, and the loan is repaid from a sale", () => {
    const loan = { balance: 300_000, rate: 0.05, monthlyPayment: 2_000 };
    const r = run(withAsset({ loan }));
    const line = r.costs.find((c) => c.id === "loan-a")!;
    expect(r.years.filter((y) => y.phase === "saving").every((y) => y.goalSpending === 0)).toBe(true);
    // $24,000 a year in dollars of the day is worth less in today's dollars by freedom.
    expect(line.firstYear).toBeGreaterThan(0);
    expect(line.firstYear).toBeLessThan(24_000 / Math.pow(1.03, 8));
    const sold = run(withAsset({ loan, sale: { when: year(2028) } })).assets[0].sale!;
    expect(sold.loan).toBeGreaterThan(200_000);
    expect(sold.loan).toBeLessThan(300_000);
  });

  it("upkeep tied to an asset stops when it's sold", () => {
    const upkeep = { ...samplePlan().goals[1], id: "u", asset: "a" };
    const kept = run(withAsset({}, { goals: [upkeep] }));
    const sold = run(withAsset({ sale: { when: { type: "age", person: 0, age: 75 } } }, { goals: [upkeep] }));
    const cost = (r: Result) => r.costs.find((c) => c.id === "u")!.averageAnnual;
    expect(cost(sold)).toBeLessThan(cost(kept) * 0.7);
  });

  it("downsizing sells the home, buys the next one as a need, and frees up money", () => {
    const base = samplePlan();
    const when: When = { type: "age", person: 0, age: 75 };
    const plan = downsize(base, "a-tampa", { when, price: 400_000, upkeep: 12_000 });
    expect(downsizeOf(plan, "a-tampa")).toEqual({ when, price: 400_000, upkeep: 12_000 });
    expect(plan.goals.filter((g) => g.priority === "need").length).toBe(base.goals.filter((g) => g.priority === "need").length + 2);
    const before = run(base);
    const after = run(plan);
    expect(after.requirement.nestEgg).toBeLessThan(before.requirement.nestEgg);
    expect(after.assets.find((a) => a.id === "a-tampa")!.sale).not.toBeNull();
    // Editing the downsize changes the same next home rather than adding another.
    const again = downsize(plan, "a-tampa", { when, price: 450_000, upkeep: 12_000 });
    expect(again.assets.length).toBe(plan.assets.length);
    expect(cancelSale(again, "a-tampa")).toEqual(base);
  });

  it("an asset bought by a goal that's left out is never owned", () => {
    const plan = samplePlan();
    const r = run({ ...plan, goals: plan.goals.filter((g) => g.id !== "g-nc-buy") });
    expect(r.assets.find((a) => a.id === "a-nc")!.leaves).toBeNull();
    expect(r.costs.find((c) => c.id === "g-nc-run")!.averageAnnual).toBe(0);
  });
});

describe("migrating plans saved before assets", () => {
  it("turns rental income into a property and ties a bought property to its goals", () => {
    const { assets: _a, ...rest } = samplePlan();
    const old = {
      ...rest,
      legacy: { mode: "preserve", target: 0 },
      goals: samplePlan().goals.map(({ asset: _x, ...g }) => g),
      income: [...rest.income, { id: "r", kind: "other", name: "", source: "rental", payout: "yearly", amount: 30_000, start: { type: "freedom" }, end: { type: "end" } }],
    } as unknown as Plan;
    const p = normalizePlan(old);
    expect(p.income.some((i) => i.id === "r")).toBe(false);
    expect(p.assets.find((a) => a.id === "r")).toMatchObject({ kind: "property", income: 30_000, name: "Rental property" });
    const nc = p.assets.find((a) => a.purchaseGoal === "g-nc-buy")!;
    expect(p.goals.filter((g) => g.asset === nc.id).map((g) => g.id).sort()).toEqual(["g-nc-buy", "g-nc-run"]);
    expect(p.legacy.countAssets).toBe(true);
    expect(normalizePlan(p)).toEqual(p);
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
  it("are deterministic, and the needs hold at least as often as the core of the plan", () => {
    const plan = samplePlan();
    const a = project(plan, { today, runs: 400 }).odds;
    const b = project(plan, { today, runs: 400 }).odds;
    expect(a.needsLast).toBe(b.needsLast);
    expect(a.needsLast).toBeGreaterThanOrEqual(a.markets!.coreHolds);
  });

  it("saving more never lowers the odds", () => {
    const plan = samplePlan();
    const a = project(plan, { today, runs: 400 }).odds.markets!.coreHolds;
    const b = project(withContribution(plan, 15_000), { today, runs: 400 }).odds.markets!.coreHolds;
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

describe("borrowing against the home and rentals", () => {
  const home = (a: Partial<Asset>): Plan => ({
    ...samplePlan(),
    legacy: { mode: "spend", target: 0, countAssets: true },
    policies: [],
    assets: [{ ...newAsset("home"), id: "h", value: 600_000, basis: 600_000, growth: 0, ...a }],
    goals: samplePlan().goals.filter((g) => !g.asset),
  });

  it("a reverse mortgage pays out without payments, and its balance comes off what the home leaves", () => {
    const kept = run(home({}));
    const borrow = { when: { type: "age", person: 0, age: 70 } as When, amount: 20_000, payout: "yearly" as const, years: 10, rate: 0.06 };
    const r = run(home({ borrow }));
    expect(r.requirement.nestEgg).toBeLessThan(kept.requirement.nestEgg);
    expect(r.assetsLeft).toBeLessThan(kept.assetsLeft);
    expect(r.costs.some((c) => c.id.startsWith("loan-"))).toBe(false);
  });

  it("a reverse mortgage never takes more than the home is worth", () => {
    const borrow = { when: { type: "freedom" } as When, amount: 60_000, payout: "yearly" as const, years: 30, rate: 0.08 };
    expect(run(home({ borrow, value: 200_000 })).assetsLeft).toBeCloseTo(0, 6);
  });

  it("depreciation claimed on a rental is taxed back at 25% when it sells", () => {
    const noInflation = { ...samplePlan().assumptions, inflation: 0 };
    const sell = (depreciated: number) =>
      run({ ...home({ kind: "property", basis: 400_000, sellingCosts: 0, depreciated, sale: { when: { type: "year", year: 2028 } } }), assumptions: noInflation }).assets[0].sale!.tax;
    // 200k gain at 15%; with 100k depreciation the basis drops to 300k: 100k at 25% plus 200k at 15%.
    expect(sell(0)).toBeCloseTo(30_000, 6);
    expect(sell(100_000)).toBeCloseTo(55_000, 6);
  });
});

describe("one of you dying early", () => {
  const plan = (): Plan => ({ ...samplePlan(), policies: [] });
  const death = { person: 0 as const, age: 55, spending: 0.7, pay: 160_000 };

  it("the survivor gets the larger Social Security benefit, and the other's stops", () => {
    const r = project(plan(), { today, runs: 0, earlyDeath: death });
    const income = (res: Result, year: number) => res.years.find((y) => y.year === year)!.income;
    // Both alive at 2070: both benefits. After Alex dies, Alex's $36,000 replaces Jordan's own $29,000 rather than adding to it.
    expect(income(run(plan()), 2070)).toBeCloseTo(65_000, -2);
    expect(income(r, 2070)).toBeCloseTo(36_000, -2);
    // After Alex dies at 96 in the plan as it stands (March 2072), Jordan's last years run on the larger benefit alone.
    expect(income(run(plan()), 2073)).toBeCloseTo(36_000, -2);
  });

  it("losing pay before freedom costs the plan, and life cover closes the gap", () => {
    const payless = project(plan(), { today, runs: 0, earlyDeath: { ...death, pay: 0 } });
    const withPay = project(plan(), { today, runs: 0, earlyDeath: death });
    expect(withPay.fundedRatio).toBeLessThan(payless.fundedRatio);
    const hard = { person: 0 as const, age: 52, spending: 1, pay: 300_000 };
    const check = earlyDeathCheck(plan(), hard, today);
    expect(check.survivor.fundedRatio).toBeLessThan(check.base.fundedRatio);
    expect(check.coverNeeded).toBeGreaterThan(0);
    const insured: Plan = { ...plan(), policies: [{ ...newPolicy(0), kind: "term", benefit: check.coverNeeded, ends: { type: "age", person: 0, age: 65 } }] };
    expect(project(insured, { today, runs: 0, earlyDeath: hard }).fundedRatio).toBeGreaterThanOrEqual(Math.min(1, check.base.fundedRatio) - 1e-6);
  });

  it("term cover that ends first pays nothing; a second-to-die policy counts toward the legacy", () => {
    const term = { ...newPolicy(0), benefit: 500_000, premium: 1_000, ends: { type: "age", person: 0, age: 60 } as When };
    const r = run({ ...plan(), policies: [term] });
    expect(r.policies[0].pays).toBeNull();
    const both = { ...newPolicy("both"), kind: "permanent" as const, benefit: 1_000_000, premium: 5_000 };
    const target: Plan = { ...plan(), legacy: { mode: "target", target: 2_000_000, countAssets: false }, policies: [both] };
    const t = run(target);
    expect(t.insuranceLeft).toBeGreaterThan(0);
    expect(t.savingsLegacyTarget).toBeCloseTo(2_000_000 - t.insuranceLeft, 0);
  });
});

describe("spouse, survivor, mix and guardrail", () => {
  it("reduces a spousal benefit taken at 62 to 65% and never raises it past 67", () => {
    expect(spousalFactor(62)).toBeCloseTo(0.65, 6);
    expect(spousalFactor(67)).toBe(1);
    expect(spousalFactor(70)).toBe(1);
  });

  it("pays a spouse with no record of their own half the other's full-age benefit, from 67", () => {
    const plan = samplePlan();
    const oneEarner = { ...plan, income: plan.income.filter((i) => i.kind !== "social-security" || i.person === 0) };
    const f = taxFlows(oneEarner, today);
    // January 2046: Alex (claimed at 67) gets 36,000 a year; Jordan, 67 since 2045, half of it.
    expect(f.socialSecurity[monthOf(2046, 1) - f.t.start] * 12).toBeCloseTo(36_000 + 18_000, 0);
    // Before Jordan is 67 (claiming then by default), only Alex is paid.
    expect(f.socialSecurity[monthOf(2044, 1) - f.t.start] * 12).toBeCloseTo(36_000, 0);
  });

  it("pays a survivor nothing before 60 and 71.5% at 60, rising to 100% at 67", () => {
    expect(survivorFactor(60)).toBeCloseTo(0.715, 6);
    expect(survivorFactor(67)).toBe(1);
    const plan = samplePlan();
    // Jordan has no record; Alex (36,000 a year from 67) lives to 60, dying in March 2037, before claiming.
    const early = { ...plan, income: plan.income.filter((i) => i.kind !== "social-security" || i.person === 0), people: plan.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 60 } : p)) };
    const f = taxFlows(early, today);
    const at = (y: number, m: number) => f.socialSecurity[monthOf(y, m) - f.t.start] * 12;
    // Jordan turns 60 in August 2038.
    expect(at(2038, 7)).toBe(0);
    expect(at(2038, 8)).toBeCloseTo(36_000 * 0.715, 0);
    // Living to 64 (dying in March 2041, Jordan 62 and 7 months): paid at once, reduced for that age.
    const later = { ...early, people: early.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 64 } : p)) };
    const g = taxFlows(later, today);
    expect(g.socialSecurity[monthOf(2041, 2) - g.t.start]).toBe(0);
    expect(g.socialSecurity[monthOf(2041, 4) - g.t.start] * 12).toBeCloseTo(36_000 * (1 - (0.285 * (4 + 5 / 12)) / 7), 0);
  });

  it("reduces a spousal top-up by age at entitlement, even when that was before today", () => {
    // Both born June 1960, long retired, both claimed at 62: 10,000 and 40,000 at full age.
    const plan = samplePlan();
    const people = plan.people.map((p) => ({ ...p, birthYear: 1960, birthMonth: 6, retireAge: 62 }));
    const income = [
      { id: "ss-0", kind: "social-security" as const, name: "", person: 0 as const, amount: 10_000, claimAge: 62 },
      { id: "ss-1", kind: "social-security" as const, name: "", person: 1 as const, amount: 40_000, claimAge: 62 },
    ];
    const f = taxFlows({ ...plan, people, income }, today);
    // 70% of each own benefit, plus (20,000 − 10,000) × 65% for a spouse entitled at 62.
    expect(f.socialSecurity[0] * 12).toBeCloseTo(7_000 + 28_000 + 6_500, 0);
  });

  it("caps a survivor benefit after an early claim without reducing it twice", () => {
    // Alex claimed 40,000 at 62 and dies at 65; Jordan, with no record, is 59 then and claims at 60.
    const plan = samplePlan();
    const people = plan.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 64 } : { ...p, birthYear: 1982, birthMonth: 3, retireAge: 59 }));
    const income = [{ id: "ss-0", kind: "social-security" as const, name: "", person: 0 as const, amount: 40_000, claimAge: 62 }];
    const f = taxFlows({ ...plan, people, income }, today);
    // min(40,000 × 71.5%, max(28,000 paid, 82.5% × 40,000)) = 28,600 a year.
    expect(f.socialSecurity[monthOf(2042, 4) - f.t.start] * 12).toBeCloseTo(28_600, 0);
  });

  it("pays a survivor benefit from full age even if their own claim waits until 70", () => {
    const plan = samplePlan();
    const people = plan.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 60 } : p));
    const income = [
      { id: "ss-0", kind: "social-security" as const, name: "", person: 0 as const, amount: 36_000, claimAge: 67 },
      { id: "ss-1", kind: "social-security" as const, name: "", person: 1 as const, amount: 5_000, claimAge: 70 },
    ];
    const f = taxFlows({ ...plan, people, income }, today);
    // Jordan turns 67 in August 2045.
    expect(f.socialSecurity[monthOf(2045, 9) - f.t.start] * 12).toBeCloseTo(36_000, 0);
  });

  it("pays a survivor's age-reduced share from 60 on, by their age when the benefit starts", () => {
    // Both born June 1980, both stopped work at 50; Alex's $36,000 (claim at 67) is the only record. Alex dies at the age given.
    const base = samplePlan();
    const born = { birthYear: 1980, birthMonth: 6 };
    const plan: Plan = {
      ...base,
      policies: [],
      people: base.people.map((p) => ({ ...p, ...born, retireAge: 50, workIncome: 0 })),
      income: base.income.filter((i) => i.kind !== "social-security" || i.person === 0).map((i) => (i.kind === "social-security" ? { ...i, amount: 36_000, claimAge: 67 } : i)),
    };
    const diesAt = (age: number) => {
      const f = taxFlows(withEarlyDeath(plan, { person: 0, age }), today);
      const jordan = withEarlyDeath(plan, { person: 0, age }).people[1];
      return { yearly: (m: number) => f.socialSecurity[m - f.t.start] * 12, jordan, death: deathMonth(withEarlyDeath(plan, { person: 0, age }).people[0]) };
    };
    // 55 at the death: nothing on Alex's record until Jordan is 60, then 71.5%.
    const at55 = diesAt(55);
    expect(at55.yearly(monthAtAge(at55.jordan, 60) - 1)).toBe(0);
    expect(at55.yearly(monthAtAge(at55.jordan, 60))).toBeCloseTo(36_000 * 0.715, 0);
    // 63: paid at once, on the straight line from 71.5% at 60 to 100% at 67 (4 of the 7 years short: 1 − 28.5% × 4 ÷ 7).
    const at63 = diesAt(63);
    expect(at63.yearly(at63.death - 1)).toBe(0);
    expect(at63.yearly(at63.death)).toBeCloseTo(36_000 * (1 - (0.285 * 4) / 7), 0);
    // 67 and over: the whole benefit.
    for (const age of [67, 72]) {
      const at = diesAt(age);
      expect(at.yearly(at.death)).toBeCloseTo(36_000, 0);
    }
  });

  it("keeps the survivor's age reduction in the early-death check", () => {
    // Alex (born 1976) dies at 56: Jordan (born 1978) is 54 then, so no survivor benefit until Jordan is 60.
    const plan = { ...samplePlan(), policies: [], income: samplePlan().income.filter((i) => i.kind !== "social-security" || i.person === 0) };
    const death = { person: 0 as const, age: 56, spending: 0.7, pay: 0 };
    const f = taxFlows(withEarlyDeath(plan, death), today);
    const jordan = plan.people[1];
    expect(f.socialSecurity[monthAtAge(jordan, 60) - 1 - f.t.start]).toBe(0);
    expect(f.socialSecurity[monthAtAge(jordan, 60) - f.t.start] * 12).toBeCloseTo(plan.income.find((i) => i.kind === "social-security")!.amount * 0.715, 0);
  });

  it("takes the survivor's full age from the SSA table by birth year", () => {
    // POMS RS 00615.003 B: 65 through 1939, 65 and 2 months a year more to 65 and 10 for 1944, 66 for 1945–1956, 66 and 2 months a year more to 66 and 10 for 1961, 67 from 1962.
    expect(survivorFullAge(1939)).toBe(65);
    expect(survivorFullAge(1940)).toBeCloseTo(65 + 2 / 12, 9);
    expect(survivorFullAge(1944)).toBeCloseTo(65 + 10 / 12, 9);
    expect(survivorFullAge(1950)).toBe(66);
    expect(survivorFullAge(1957)).toBeCloseTo(66 + 2 / 12, 9);
    expect(survivorFullAge(1961)).toBeCloseTo(66 + 10 / 12, 9);
    expect(survivorFullAge(1962)).toBe(67);
    expect(survivorFullAge(1985)).toBe(67);
    // The reduction is 28.5% at 60 whatever the full age, so each month early costs more when the span is shorter (POMS RS 00615.301 B).
    const fra = survivorFullAge(1958);
    expect(survivorFactor(60, fra)).toBeCloseTo(0.715, 9);
    expect(survivorFactor(fra, fra)).toBe(1);
    expect(survivorFactor(63, fra)).toBeCloseTo(1 - 0.285 * ((fra - 63) / (fra - 60)), 9);
    expect(survivorFactor(64, 67)).toBeCloseTo(1 - 0.285 * (3 / 7), 9);
  });

  it("pays a survivor born in 1958 the whole benefit from 66 and 4 months", () => {
    const base = samplePlan();
    const people = base.people.map((p, i) => (i === 0 ? { ...p, birthYear: 1955, birthMonth: 6, lifeExpectancy: 64 } : { ...p, birthYear: 1958, birthMonth: 6, retireAge: 60 }));
    const income = [{ id: "ss-0", kind: "social-security" as const, name: "", person: 0 as const, amount: 36_000, claimAge: 67 }];
    const f = taxFlows({ ...base, people, income, policies: [] }, today);
    const jordan = people[1];
    // Alex dies at 65, Jordan is 62 and 4 months: reduced 28.5% × (66⅓ − 62⅓) ÷ (66⅓ − 60).
    const died = deathMonth(people[0]);
    const share = 1 - 0.285 * ((survivorFullAge(1958) - (died - monthAtAge(jordan, 0)) / 12) / (survivorFullAge(1958) - 60));
    expect(f.socialSecurity[Math.max(died, f.t.freedom) - f.t.start] * 12).toBeCloseTo(36_000 * share, 0);
  });

  it("a guardrail makes the money last more often and never touches needs", () => {
    const plan = { ...samplePlan(), savings: { ...samplePlan().savings, balance: 2_600_000 } };
    const without = project(plan, { today, skipEarliest: true });
    const withRule = project({ ...plan, investing: { ...plan.investing, guardrail: { behind: 0.2, cut: 0.25 } } }, { today, skipEarliest: true });
    expect(withRule.odds.cutShare).toBeGreaterThan(without.odds.cutShare);
    expect(withRule.odds.needsLast).toBe(without.odds.needsLast);
    expect(withRule.odds.cutShare).toBeGreaterThan(0);
  });

  it("more stocks in freedom earns more on the steady path", () => {
    const plan = samplePlan();
    const more = { ...plan, investing: { ...plan.investing, stocksAfter: 0.8 } };
    expect(run(more).fundedRatio).toBeGreaterThan(run(plan).fundedRatio);
  });
});

describe("hostile figures", () => {
  /** One person, no income, built-in costs off, 0% return, no tax: every figure can be worked by hand. */
  function bare(): Plan {
    const p = samplePlan();
    return {
      ...p,
      people: [{ ...p.people[0], birthYear: 1966, birthMonth: 11, lifeExpectancy: 95, retireAge: 60, workIncome: 0 }],
      savings: { ...p.savings, balance: 1_000_000, monthlyContribution: 0 },
      assets: [],
      policies: [],
      income: [],
      baseline: p.baseline.map((b) => ({ ...b, enabled: false })),
      assumptions: { ...p.assumptions, returnBefore: 0, returnAfter: 0, withdrawalTax: 0, withdrawalTaxAuto: false, fees: 0 },
      legacy: { mode: "spend", target: 0, countAssets: false },
      goals: [{ ...p.goals[0], amount: 60_000, count: 1, start: { type: "freedom" }, end: { type: "end" }, asset: undefined, frequency: "recurring", everyYears: 1 }],
    };
  }

  it("runs the money out in the month hand arithmetic says", () => {
    const r = run(bare());
    // $1,000,000 at $5,000 a month lasts 200 months from today.
    expect(r.depletion).toBe(r.timeline.start + 200);
    expect(r.requirement.nestEgg).toBeCloseTo((60_000 * (r.timeline.end - r.timeline.freedom)) / 12, 4);
  });

  it("starts Social Security at 62 at the earliest, however the claim age was typed", () => {
    const claim = (claimAge: number): Plan => {
      const p = samplePlan();
      return { ...p, income: p.income.map((i) => (i.kind === "social-security" ? { ...i, claimAge } : i)) };
    };
    const early = taxFlows(claim(50), today).socialSecurity;
    const at62 = taxFlows(claim(62), today).socialSecurity;
    expect(Array.from(early)).toEqual(Array.from(at62));
    const late = taxFlows(claim(80), today).socialSecurity;
    expect(Array.from(late)).toEqual(Array.from(taxFlows(claim(70), today).socialSecurity));
  });

  it("keeps a flat withdrawal tax of 100% finite", () => {
    const p = samplePlan();
    const r = run({ ...p, assumptions: { ...p.assumptions, withdrawalTaxAuto: false, withdrawalTax: 1 } });
    for (const x of [r.requirement.nestEgg, r.requirement.legacyPV, r.incomePV, r.requiredMonthly!, ...r.goals.map((g) => g.nestEggShare)]) {
      expect(Number.isFinite(x)).toBe(true);
    }
  });

  it("counts an every-N-years goal at freedom only while it is running", () => {
    const base = bare();
    const car = { ...base.goals[0], id: "car", amount: 80_000, everyYears: 8 };
    const r = run({
      ...base,
      goals: [
        { ...car, id: "later", start: { type: "age", person: 0, age: 80 } },
        { ...car, id: "over", start: { type: "year", year: 2000 }, end: { type: "year", year: 2020 } },
        { ...car, id: "now" },
      ],
    });
    const at = (id: string) => r.goals.find((g) => g.id === id)!.annualAtFreedom;
    expect(at("later")).toBe(0);
    expect(at("over")).toBe(0);
    expect(at("now")).toBeCloseTo(10_000, 6);
  });

  it("is not funded when nothing is needed but savings are below zero", () => {
    const base = bare();
    const r = run({ ...base, savings: { ...base.savings, balance: -50_000 }, goals: [{ ...base.goals[0], amount: 0 }] });
    expect(r.requirement.nestEgg).toBe(0);
    expect(r.fundedRatio).toBeLessThan(1);
  });

  it("offers no earliest freedom date that isn't funded when pushing it out outlives the first to stop", () => {
    const p = samplePlan();
    const plan: Plan = {
      ...p,
      savings: { ...p.savings, balance: 400_000, monthlyContribution: 3_000 },
      people: [{ ...p.people[0], lifeExpectancy: 62 }, { ...p.people[1], lifeExpectancy: 95, retireAge: 65 }],
      assumptions: { ...p.assumptions, withdrawalTaxAuto: false },
    };
    const early = run(plan).earliestFreedom;
    if (early !== null) {
      const at = project(shiftRetirement(plan, early - freedomMonth(plan), today), { today, runs: 0, skipEarliest: true });
      expect(at.fundedRatio).toBeGreaterThanOrEqual(1);
    }
    expect(early).toBeNull();
  });
  it("ignores negative goal amounts and counts", () => {
    const base = bare();
    const r = run({ ...base, goals: [{ ...base.goals[0], amount: -60_000 }, { ...base.goals[0], id: "n", count: -2 }] });
    expect(r.requirement.nestEgg).toBe(0);
    for (const g of r.goals) expect(g.nestEggShare).toBe(0);
  });

  it("keeps market histories varying past 100 years instead of freezing the last month's shock", () => {
    const base = bare();
    const plan: Plan = {
      ...base,
      people: [{ ...base.people[0], birthYear: 2012, lifeExpectancy: 119, retireAge: 30 }],
      savings: { ...base.savings, balance: 1_000_000 },
      goals: [],
      assumptions: { ...base.assumptions, returnAfter: 0.04, volatilityAfter: 0.15 },
    };
    const r = project(plan, { today, runs: 400 });
    expect(r.years.length).toBeGreaterThan(100);
    const spread = (y: number) => Math.log(r.odds.p90[y] / r.odds.p10[y]);
    // Independent yearly shocks: the spread grows with the square root of the years, not twelve times faster.
    expect(spread(r.years.length - 1) / spread(95)).toBeLessThan(1.5);
  });
  it("saves the required monthly amount that really funds the plan when the tax is worked out", () => {
    for (const balance of [300_000, 1_400_000, 3_000_000]) {
      const p = basePlan();
      const plan: Plan = { ...p, savings: { ...p.savings, balance } };
      expect(plan.assumptions.withdrawalTaxAuto).toBe(true);
      const needed = run(plan).requiredMonthly!;
      const funded = run(withContribution(plan, needed));
      expect(Math.abs(funded.fundedRatio - 1)).toBeLessThan(0.005);
    }
  });
  it("moves only people still working when retirement shifts, and finds no date once freedom has begun", () => {
    const p = samplePlan();
    const plan: Plan = { ...p, people: [{ ...p.people[0], retireAge: 40, workIncome: 0 }, { ...p.people[1], retireAge: 60 }] };
    const shifted = shiftRetirement(plan, 12, today);
    expect(shifted.people[0].retireAge).toBe(40);
    expect(shifted.people[1].retireAge).toBe(61);
    expect(retireMonth(shifted.people[0])).toBe(retireMonth(plan.people[0]));
    expect(run(plan).earliestFreedom).toBeNull();
    const nobody: Plan = { ...plan, people: plan.people.map((x) => ({ ...x, retireAge: 40 })) };
    expect(shiftRetirement(nobody, 12, today)).toEqual(nobody);
  });

  it("treats a claim age that isn't a number as full retirement age", () => {
    const claim = (claimAge: number): Plan => {
      const p = samplePlan();
      return { ...p, income: p.income.map((i) => (i.kind === "social-security" ? { ...i, claimAge } : i)) };
    };
    expect(socialSecurityFactor(NaN)).toBe(1);
    expect(Array.from(taxFlows(claim(NaN), today).socialSecurity)).toEqual(Array.from(taxFlows(claim(67), today).socialSecurity));
  });
  it("offers to work longer only to people still working", () => {
    const p = samplePlan();
    const ids = (plan: Plan) => availableLevers(plan, today).map((l) => l.id);
    expect(ids(p)).toContain("work-longer");
    const oneRetired: Plan = { ...p, people: [{ ...p.people[0], retireAge: 40 }, p.people[1]] };
    const lever = availableLevers(oneRetired, today).find((l) => l.id === "work-longer")!;
    expect(lever.detail).toBe(`${p.people[1].name} stops at ${p.people[1].retireAge + 1}.`);
    expect(ids({ ...p, people: p.people.map((x) => ({ ...x, retireAge: 40 })) })).not.toContain("work-longer");
  });
});

describe("after the first planned death", () => {
  /** Living and travel only, plus Medicare as the one built-in cost: nothing else moves the spending. */
  function bare(): Plan {
    const plan = samplePlan();
    const goals = plan.goals.filter((g) => g.id === "g-living" || g.id === "g-small");
    const baseline = (plan.baseline ?? []).map((b) => ({ ...b, enabled: b.id === "health-medicare", growth: 0 }));
    return { ...plan, goals, baseline, assets: [], policies: [] };
  }

  it("cuts living and travel to the survivor's share from the month after, and the deceased's health costs end", () => {
    const plan = bare();
    const first = Math.min(...plan.people.map(deathMonth));
    const f = taxFlows(plan, today);
    const at = (m: number) => f.spending[m - f.t.start];
    const medicare = plan.baseline!.find((b) => b.id === "health-medicare")!.amount / 12;
    const goals = (90_000 + 5 * 2_000) / 12;
    expect(at(first - 1)).toBeCloseTo(goals + 2 * medicare, 4);
    expect(at(first)).toBeCloseTo(goals * SURVIVOR_SPENDING + medicare, 4);
    expect(at(first + 12)).toBeCloseTo(goals * SURVIVOR_SPENDING + medicare, 4);
  });

  it("charges the projection less than the same plan with the cut taken away", () => {
    const plan = bare();
    const cut = project(plan, { today, runs: 0 });
    const noCut = project(plan, { today, runs: 0, earlyDeath: { person: 0, age: plan.people[0].lifeExpectancy, spending: 1, pay: 0 } });
    expect(cut.requirement.nestEgg).toBeLessThan(noCut.requirement.nestEgg);
  });

  it("stops premiums on a policy insuring only the one who died", () => {
    const plan = bare();
    const first = Math.min(...plan.people.map(deathMonth));
    const withPolicy: Plan = { ...plan, policies: [{ ...newPolicy(), id: "p", insured: 0, kind: "permanent", benefit: 100_000, premium: 1_200, ends: null }] };
    const f = taxFlows(withPolicy, today);
    const base = taxFlows(plan, today);
    const extra = (m: number) => f.spending[m - f.t.start] - base.spending[m - base.t.start];
    expect(extra(first - 1)).toBeGreaterThan(0);
    expect(extra(first)).toBeCloseTo(0, 6);
  });

  it("leaves a single person's costs alone", () => {
    const plan = bare();
    const solo: Plan = { ...plan, people: [plan.people[0]], income: plan.income.filter((i) => i.kind !== "social-security" || i.person === 0) };
    const f = taxFlows(solo, today);
    const last = f.t.end - 1;
    expect(f.spending[last - 1 - f.t.start]).toBeCloseTo((90_000 + 10_000) / 12 + plan.baseline!.find((b) => b.id === "health-medicare")!.amount / 12, 4);
  });
});

describe("assets that cost money", () => {
  const warn = (a: Partial<Asset>, extra: Partial<Plan> = {}) => {
    const plan: Plan = { ...samplePlan(), assets: [{ ...newAsset("property"), id: "lake", name: "Lake house", value: 300_000, basis: 300_000, growth: 0, sellingCosts: 0.06, ...a }], ...extra };
    return { plan, result: run(plan), warnings: assetWarnings(plan, run(plan).assets) };
  };

  it("names an asset that leaves less than zero and what it takes from heirs", () => {
    const { result, warnings } = warn({ loan: { balance: 400_000, rate: 0.05, monthlyPayment: 100 } });
    const left = result.assets[0].leaves!;
    expect(left).toBeLessThan(0);
    const w = warnings.find((x) => x.heirs)!;
    expect(w.text).toContain("Lake house");
    expect(w.text).toContain("takes $");
    expect(w.text).toContain("heirs");
    // The same loan that never amortizes is called out as well.
    expect(warnings.some((x) => !x.heirs && x.text.includes("never gets paid off"))).toBe(true);
  });

  it("warns about a sale that brings in less than zero", () => {
    const { result, warnings } = warn({ loan: { balance: 400_000, rate: 0.04, monthlyPayment: 1_400 }, sale: { when: { type: "freedom" } } });
    expect(result.assets[0].sale!.net).toBeLessThan(0);
    expect(warnings.some((x) => x.text.startsWith("Selling Lake house costs you"))).toBe(true);
  });

  it("says nothing about an asset worth more than its loan", () => {
    expect(warn({ loan: { balance: 100_000, rate: 0.05, monthlyPayment: 2_000 } }).warnings).toEqual([]);
  });
});

describe("a home bought later", () => {
  const RETREAT = ["g-nc-buy", "g-nc-run"];
  /** The sample with this much saved, wants ahead of what they leave, and the retreat paid for this way. */
  const withSaved = (balance: number, mortgage?: Mortgage, change: (p: Plan) => Plan = (p) => p): Result => {
    const p = samplePlan();
    return run(change({ ...p, cutOrder: ["wish", "legacy", "want"], savings: { ...p.savings, balance }, assets: p.assets.map((a) => (a.id === "a-nc" ? { ...a, mortgage } : a)) }));
  };
  const pays = (r: Result, id: string) => !r.onPlan.leftOut.includes(id);
  const TERMS: Mortgage = { down: 0.2, rate: 0.065, years: 30 };

  it("is bought with its upkeep or not at all, whatever is saved", () => {
    const seen = new Set<string>();
    for (let b = 1_000_000; b <= 3_000_000; b += 200_000) {
      const r = withSaved(b);
      const bought = RETREAT.map((id) => pays(r, id));
      expect(new Set(bought).size).toBe(1);
      seen.add(String(bought[0]));
      for (const id of RETREAT) expect(r.onPlan.layers.flatMap((l) => l.items).find((i) => i.id === id)!.funded).toBe(Number(bought[0]));
    }
    expect([...seen].sort()).toEqual(["false", "true"]);
  });

  it("stays whole when its upkeep was given another priority", () => {
    const r = withSaved(1_000_000, undefined, (p) => ({ ...p, goals: p.goals.map((g) => (g.id === "g-nc-run" ? { ...g, priority: "need" } : g)) }));
    expect(RETREAT.map((id) => pays(r, id))).toEqual([false, false]);
  });

  it("costs nothing when it doesn't fit: the plan is the one without it, and its money goes on to the next goals", () => {
    for (const terms of [undefined, TERMS]) {
      const r = withSaved(1_500_000, terms);
      const without = withSaved(1_500_000, undefined, (p) => ({ ...p, goals: p.goals.filter((g) => g.asset !== "a-nc"), assets: p.assets.filter((a) => a.id !== "a-nc") }));
      expect(r.onPlan.leftOut).toEqual(expect.arrayContaining(RETREAT));
      expect(pays(r, "g-big")).toBe(true);
      expect(r.onPlan.path).toEqual(without.onPlan.path);
      expect(r.onPlan.leaving!.amount).toBe(without.onPlan.leaving!.amount);
    }
  });

  it("makes room for a later kind of goal too", () => {
    // What they leave goes first, so past the wants the money reaches the wishes.
    const r = withSaved(1_500_000, undefined, (p) => ({ ...p, cutOrder: ["legacy", "wish", "want"] }));
    expect(["g-nc-buy", "g-big", "g-small"].map((id) => pays(r, id))).toEqual([false, true, true]);
    expect(r.onPlan.wishes!.funded).toBe(1);
  });

  it("is whole in the good and bad markets as well", () => {
    for (const b of [1_400_000, 2_000_000, 2_600_000]) {
      const p = samplePlan();
      const { worse, better } = run({ ...p, cutOrder: ["wish", "legacy", "want"], savings: { ...p.savings, balance: b } }, 300).odds.markets!;
      for (const k of [worse, better]) expect(new Set(k.funding.filter((x) => RETREAT.includes(x.id)).map((x) => x.funded)).size).toBe(1);
    }
  });

  it("on a mortgage takes the down payment, then even payments, and can be within reach when cash isn't", () => {
    const cash = withSaved(1_880_000);
    const r = withSaved(1_880_000, TERMS);
    // Borrowing 520,000 at 6.5% over 30 years.
    expect(mortgagePayment(520_000, TERMS)).toBeCloseTo(3_286.75, 1);
    expect(mortgagePayment(360_000, { down: 0, rate: 0, years: 30 })).toBeCloseTo(1_000, 6);
    const cost = (x: Result, id: string) => x.costs.find((c) => c.id === id);
    expect(cost(r, "g-nc-buy")!.averageAnnual).toBeCloseTo(cost(cash, "g-nc-buy")!.averageAnnual * 0.2, 0);
    expect(cost(cash, "loan-a-nc")).toBeUndefined();
    expect(cost(r, "loan-a-nc")!.averageAnnual).toBeGreaterThan(0);
    const bought = (x: Result) => RETREAT.every((id) => pays(x, id));
    const reach = (terms?: Mortgage) => [1.6, 1.65, 1.7, 1.75, 1.8, 1.85, 1.9, 1.95].find((b) => bought(withSaved(b * 1e6, terms)))!;
    expect(reach(TERMS)).toBeLessThanOrEqual(reach());
  });
});

describe("a mortgage on a home bought later", () => {
  const cleaned = (mortgage: unknown, purchaseGoal: string | null = "g-nc-buy") => {
    const p = samplePlan();
    return normalizePlan(JSON.parse(JSON.stringify({ ...p, assets: p.assets.map((a) => (a.id === "a-nc" ? { ...a, mortgage, purchaseGoal } : a)) }))).assets.find((a) => a.id === "a-nc")!.mortgage;
  };
  it("is kept, falls back to our starting terms where one makes no sense, and is dropped where there is nothing to buy", () => {
    expect(cleaned({ down: 0.3, rate: 0.07, years: 15 })).toEqual({ down: 0.3, rate: 0.07, years: 15 });
    expect(cleaned({ down: 3, years: 90 })).toEqual(DEFAULT_MORTGAGE);
    expect(cleaned(undefined)).toBeUndefined();
    expect(cleaned({ down: 0.3, rate: 0.07, years: 15 }, null)).toBeUndefined();
  });
});

it("never makes a year look cheaper because the money runs out: the costs are priced as the nest egg is", () => {
  const p = samplePlan();
  const less = run(p);
  const more = run({ ...p, goals: p.goals.map((g) => (g.id === "g-living" ? { ...g, amount: g.amount * 1.5 } : g)) });
  const tax = (r: Result) => r.costs.find((c) => c.id === "tax")!.averageAnnual;
  expect(less.onPlan.coreCoverage).toBeLessThan(1);
  expect(tax(more)).toBeGreaterThan(tax(less));
  // The lines still add up to the nest egg they explain when the plan is far short of it.
  const far = run({ ...p, savings: { ...p.savings, balance: 300_000, monthlyContribution: 500 } });
  expect(Math.abs(far.costs.reduce((s, c) => s + c.nestEggShare, 0) / far.requirement.nestEgg - 1)).toBeLessThan(0.1);
});
