import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "@kumiren/engine/accounts";
import { evaluateLevers, measure, monthOf, project, withEarlyDeath, type Lever } from "@kumiren/engine";
import { decisionMetrics } from "./decisions";
import { normalizePlan, samplePlan, type Plan } from "@kumiren/engine/plan";
import { irmaa } from "@kumiren/engine/tax";
import { heirsTax, heirsTaxWords, taxPlan } from "@kumiren/engine/taxplan";

/*
 * Invariants of the one money model: the projection charges the tax plan's tax, so the two must
 * agree, and the tax plan must never spend money twice or fill past the bracket it was told to.
 * Checked across households that stress different rules.
 */

const today = new Date(2026, 10, 30);

function withAccounts(plan: Plan, accounts: ReturnType<typeof newAccount>[]): Plan {
  return setSavings(plan, (s) => ({ ...switchDetail(s, "accounts"), accounts }));
}

/** No NC retreat: a household in one state, spending its savings down. */
function plain(plan: Plan): Plan {
  return {
    ...plan,
    goals: plan.goals.filter((g) => !g.id.startsWith("g-nc")),
    assets: plan.assets.filter((a) => a.id !== "a-nc"),
    legacy: { mode: "spend", target: 0, countAssets: true },
  };
}

/** Retiree cover from an employer instead of the marketplace: conversions before 65 are allowed. */
function noMarketplace(plan: Plan): Plan {
  return { ...plan, baseline: plan.baseline.map((b) => (b.id === "health-before-medicare" ? { ...b, enabled: false } : b)) };
}
const sample = samplePlan();
const rich = plain(withAccounts(sample, [newAccount("401k", 0, 1_800_000), newAccount("401k", 1, 900_000), newAccount("brokerage", "joint", 600_000), newAccount("roth-ira", 1, 200_000)]));
const single: Plan = { ...plain(withAccounts(sample, [newAccount("401k", 0, 1_400_000), newAccount("brokerage", 0, 300_000)])), people: [sample.people[0]], income: sample.income.filter((i) => i.kind !== "social-security" || i.person === 0) };
const early: Plan = { ...withAccounts(sample, [newAccount("401k", 0, 1_500_000), newAccount("401k", 1, 800_000), newAccount("brokerage", "joint", 200_000)]), people: sample.people.map((p) => ({ ...p, retireAge: 52 })) };
const oneEarner: Plan = { ...rich, income: rich.income.filter((i) => i.kind !== "social-security" || i.person === 0) };
const toNC: Plan = { ...rich, tax: { ...rich.tax, homes: [{ state: "FL", from: null }, { state: "NC", from: { type: "freedom" } }] } };

const households: [string, Plan][] = [
  ["sample", sample],
  ["rich, mostly pre-tax", rich],
  ["single", single],
  ["early retiree at 52", early],
  ["one earner", oneEarner],
  ["Florida, then North Carolina", toNC],
];

describe.each(households)("%s", (_, plan) => {
  const auto: Plan = { ...plan, assumptions: { ...plan.assumptions, withdrawalTaxAuto: true } };

  it("the projection's year-end savings match the tax plan's while the money lasts", () => {
    const tp = taxPlan(auto, today);
    const r = project(auto, { today, runs: 0, skipEarliest: true });
    const engine = new Map(r.years.map((y) => [y.year, y.endBalance]));
    const funded = tp.years.filter((y) => y.short === 0 && y.balance > 0);
    expect(funded.length).toBeGreaterThan(0);
    for (const y of funded) expect(Math.abs((engine.get(y.year) ?? NaN) - y.balance)).toBeLessThan(1);
  });

  it("counts every year's tax, from today, in the lifetime figure", () => {
    const tp = taxPlan(auto, today);
    expect(tp.lifetimeTax).toBeCloseTo(tp.years.reduce((s, y) => s + y.cost, 0), 2);
  });

  it("withdraws exactly what the year needs plus its tax, when nothing is required or short", () => {
    const tp = taxPlan(auto, today);
    for (const y of tp.years.filter((x) => x.rmd === 0 && x.short === 0 && x.converted === 0)) {
      const out = y.fromPreTax + y.fromRoth + y.fromTaxable + y.fromCash + y.fromHsa;
      expect(Math.abs(out - Math.max(0, y.need) - y.cost)).toBeLessThan(1);
    }
  });

  for (const top of [0.12, 0.22, 0.24]) {
    it(`converting "to ${top * 100}%" never goes past that bracket, and costs money the same year`, () => {
      const conv: Plan = noMarketplace({ ...auto, tax: { ...auto.tax, convertTo: top } });
      const tp = taxPlan(conv, today);
      const none = taxPlan(noMarketplace(auto), today);
      for (const y of tp.years.filter((x) => x.converted > 0)) expect(y.bracket).toBeLessThanOrEqual(top + 1e-9);
      const first = tp.years.find((x) => x.converted > 0);
      if (first) expect(first.balance).toBeLessThanOrEqual(none.years.find((x) => x.year === first.year)!.balance + 1);
    });
  }
});

describe("one price for each option", () => {
  it("a lever and the same change as a decision option are measured identically", () => {
    const lever: Lever = { id: "save-more", label: "", detail: "", advisor: "you", apply: (p) => ({ ...p, savings: { ...p.savings, monthlyContribution: p.savings.monthlyContribution + 1_000 } }) };
    const [impact] = evaluateLevers(sample, [lever], today);
    const option = decisionMetrics(lever.apply(sample), today);
    expect(impact.metrics.needsLast).toBe(option.needsHold);
    expect(impact.metrics.fundedRatio).toBe(project(lever.apply(sample), { today, skipEarliest: true }).fundedRatio);
    expect(measure(sample, today).needsLast).toBe(project(sample, { today, skipEarliest: true }).odds.needsLast);
  });

  it("the survivor files single the year after the first death", () => {
    const plan: Plan = { ...rich, people: rich.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 70 } : p)) };
    const tp = taxPlan(plan, today);
    const died = plan.people[0].birthYear + 71;
    expect(tp.years.find((y) => y.year === died - 1)?.status).toBe("joint");
    expect(tp.years.find((y) => y.year === died + 1)?.status).toBe("single");
  });

  it("Medicare's surcharge follows the filing status of the return two years back (SSA POMS HI 01101.010)", () => {
    // The first death is in 2047. The return for 2047 is still joint, so the survivor is billed on joint thresholds for 2048 and 2049
    // and on single thresholds from 2050 (the 2048 return).
    const plan = setSavings({ ...sample, people: sample.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 70 } : p)) }, (x) => ({ ...switchDetail(x, "accounts"), accounts: [newAccount("401k", 0, 1_800_000), newAccount("401k", 1, 900_000)] }));
    const rows = taxPlan(plan, today).years;
    const row = (year: number) => rows.find((y) => y.year === year)!;
    const died = plan.people[0].birthYear + 71;
    expect(died).toBe(2047);
    expect(row(died).status).toBe("joint");
    for (const year of [died + 1, died + 2, died + 3]) {
      const back = row(year - 2);
      expect(row(year).irmaa).toBeCloseTo(irmaa(back.agi, back.status, 1, 2026), 6);
    }
    // Where the two thresholds disagree, the survivor is not billed yet.
    for (const year of [died + 1, died + 2]) {
      expect(irmaa(row(year - 2).agi, "single", 1, 2026)).toBeGreaterThan(0);
      expect(row(year).irmaa).toBe(0);
    }
    expect(row(died + 3).irmaa).toBeGreaterThan(0);
  });
});

describe("each version of the plan pays its own tax", () => {
  it("the needs-only odds aren't charged tax on wants and wishes", () => {
    // The sample's NC retreat purchase is a want; its tax used to land on the needs-only run.
    const all = project(sample, { today, skipEarliest: true });
    const needsOnly: Plan = { ...sample, goals: sample.goals.filter((g) => g.priority === "need") };
    const alone = project(needsOnly, { today, skipEarliest: true });
    expect(Math.abs(all.odds.needsLast - alone.odds.needsLast)).toBeLessThan(0.03);
  });

  it("the early-death check's tax follows the survivor's plan, and lost saving isn't a withdrawal", () => {
    const death = { person: 1 as const, age: 49, spending: 0.7, pay: 0 };
    const survivor = taxPlan(withEarlyDeath(sample, death), today, { death });
    const both = taxPlan(sample, today);
    const need = (tp: typeof both, year: number) => tp.years.find((y) => y.year === year)!.need;
    // Living costs shrink to the survivor's share, so less comes out of savings.
    expect(need(survivor, 2040)).toBeLessThan(need(both, 2040));
    for (const y of survivor.years.filter((x) => x.year < 2035)) expect(y.penalty).toBe(0);
  });
});

describe("the plan's own first death", () => {
  it("reaches the tax plan: less is drawn once one of you is gone than with the cut taken away", () => {
    const plan = withEarlyDeath(sample, { person: 0, age: 71 });
    const cut = taxPlan(plan, today);
    const noCut = taxPlan(plan, today, { death: { person: 0, age: 71, spending: 1, pay: 0 } });
    const need = (tp: typeof cut, year: number) => tp.years.find((y) => y.year === year)!.need;
    expect(need(cut, 2045)).toBeCloseTo(need(noCut, 2045), 6);
    expect(need(cut, 2050)).toBeLessThan(need(noCut, 2050));
  });

  it("keeps the projection's year-end savings on the tax plan's, with the cut in both", () => {
    const plan = { ...sample, people: sample.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 80 } : p)) };
    const tp = taxPlan(plan, today);
    const r = project(plan, { today, runs: 0, skipEarliest: true });
    const engine = new Map(r.years.map((y) => [y.year, y.endBalance]));
    const funded = tp.years.filter((y) => y.short === 0 && y.balance > 0);
    expect(funded.length).toBeGreaterThan(0);
    for (const y of funded) expect(Math.abs((engine.get(y.year) ?? NaN) - y.balance)).toBeLessThan(1);
  });
});

describe("the freedom year", () => {
  it("counts the months of pay before freedom when filling a conversion bracket", () => {
    // Alex stops in September 2035: January–August pay already fills part of the 22% bracket.
    const converted = (taxableNow: number) => {
      const plan: Plan = noMarketplace({ ...rich, tax: { ...rich.tax, taxableNow, convertTo: 0.22 } });
      return taxPlan(plan, today).years.find((y) => y.year === 2035)!.converted;
    };
    expect(converted(0) - converted(150_000)).toBeGreaterThan(90_000);
  });
});

describe("spending in proportion", () => {
  it("keeps HSA money for health costs while other savings remain", () => {
    const withHsa = (order: "proportional" | "conventional"): Plan => ({
      ...withAccounts(sample, [newAccount("401k", 0, 1_500_000), newAccount("brokerage", "joint", 600_000), newAccount("hsa", 0, 150_000)]),
      tax: { ...sample.tax, order },
    });
    const early = (p: Plan) => taxPlan(p, today).years.filter((y) => y.year >= 2035 && y.year <= 2040);
    const hsa = (p: Plan) => early(p).reduce((s, y) => s + y.fromHsa, 0);
    expect(hsa(withHsa("proportional"))).toBeLessThanOrEqual(hsa(withHsa("conventional")) + 1);
  });
});

describe("which drawdown strategy leaves heirs more", () => {
  // Mostly pre-tax, no marketplace cover, spending its savings down.
  const base = noMarketplace(rich);
  const heirs = (heirsRate: number, convertTo: number | null) => project({ ...base, tax: { ...base.tax, heirsRate, heirsRateAuto: false, convertTo } }, { today, runs: 0, skipEarliest: true }).toHeirs;

  it("converting at 22% beats no conversions when heirs would pay 37%", () => {
    expect(heirs(0.37, 0.22)).toBeGreaterThan(heirs(0.37, null));
  });

  it("no conversions beat converting at 24% when heirs would pay 10%", () => {
    expect(heirs(0.1, null)).toBeGreaterThan(heirs(0.1, 0.24));
  });

  it("never converts while either of you relies on marketplace cover before 65", () => {
    const tp = taxPlan({ ...rich, tax: { ...rich.tax, convertTo: 0.22 } }, today);
    // Jordan, the younger, turns 65 in August 2043.
    for (const y of tp.years.filter((x) => x.year < 2043)) expect(y.converted).toBe(0);
    expect(tp.converted).toBeGreaterThan(0);
  });
});

describe("what heirs pay on inherited pre-tax accounts", () => {
  // 2070, the month of the last death.
  const lastDeath = monthOf(2070, 1);
  const home = (state: string, patch: Partial<Plan["tax"]> = {}): Plan => ({ ...sample, tax: { ...sample.tax, homes: [{ state, from: null }], homeSaid: true, ...patch } });
  const rateOf = (plan: Plan, preTax: number, hsa = 0) => heirsTax(plan, today, preTax, hsa, lastDeath).rate;

  it("spreads a pre-tax balance over ten years on top of each heir's income", () => {
    // Two heirs each take $75,000 a year of $1.5M on $100,000 of their own taxable income (2026 single brackets): $17,886 more tax a year, ten years, two heirs.
    const h = heirsTax(home("FL"), today, 1_500_000, 0, lastDeath);
    expect(h.auto).toBe(true);
    expect(h.rate).toBeCloseTo((17_886 * 10 * 2) / 1_500_000, 4);
    expect(heirsTaxWords(h)).toBe("Two heirs with about $100,000 of their own taxable income each, emptying it over ten years: about 24% goes to tax.");
  });

  it("rises with what the heirs earn themselves and with the balance they inherit, and falls with more heirs sharing it", () => {
    const fl = home("FL");
    const byIncome = [30_000, 100_000, 200_000].map((heirIncome) => rateOf(home("FL", { heirIncome }), 1_500_000));
    expect(byIncome[0]).toBeLessThan(byIncome[1]);
    expect(byIncome[1]).toBeLessThan(byIncome[2]);
    const byBalance = [300_000, 1_500_000, 6_000_000].map((balance) => rateOf(fl, balance));
    expect(byBalance[0]).toBeLessThan(byBalance[1]);
    expect(byBalance[1]).toBeLessThan(byBalance[2]);
    expect(rateOf(home("FL", { heirCount: 4 }), 1_500_000)).toBeLessThan(rateOf(home("FL", { heirCount: 1 }), 1_500_000));
  });

  it("taxes an HSA in full in the year of the death, so it costs heirs more than the same pre-tax balance", () => {
    expect(rateOf(home("FL"), 0, 400_000)).toBeGreaterThan(rateOf(home("FL"), 400_000, 0));
  });

  it("adds the home state's income tax at the last death: North Carolina's 2.99% from 2033, none in Florida", () => {
    const nc = rateOf(home("NC"), 1_500_000);
    expect(nc - rateOf(home("FL"), 1_500_000)).toBeCloseTo(0.0299, 4);
  });

  it("is the household's own rate once typed, and falls back to the worked-out one when it isn't", () => {
    const typed = heirsTax(home("FL", { heirsRateAuto: false, heirsRate: 0.31 }), today, 1_500_000, 0, lastDeath);
    expect(typed.rate).toBe(0.31);
    expect(typed.auto).toBe(false);
    expect(typed.worked).toBeCloseTo(rateOf(home("FL"), 1_500_000), 12);
  });

  it("reads a saved plan from before the worked-out rate: the old 20% follows the plan, another figure was typed", () => {
    const saved = (tax: object) => normalizePlan({ ...JSON.parse(JSON.stringify(sample)), tax: { ...sample.tax, heirsRateAuto: undefined, heirCount: undefined, heirIncome: undefined, ...tax } }).tax;
    expect(saved({ heirsRate: 0.2 })).toMatchObject({ heirsRateAuto: true, heirCount: 2, heirIncome: 100_000 });
    expect(saved({ heirsRate: undefined })).toMatchObject({ heirsRateAuto: true });
    expect(saved({ heirsRate: 0.27 })).toMatchObject({ heirsRateAuto: false, heirsRate: 0.27 });
    expect(saved({ heirsRate: 0.2, heirsRateAuto: false })).toMatchObject({ heirsRateAuto: false });
  });

  it("is nothing when nothing pre-tax or in an HSA is left", () => {
    expect(heirsTax(home("FL"), today, 0, 0, lastDeath).rate).toBe(0);
    expect(heirsTaxWords(heirsTax(home("FL"), today, 0, 0, lastDeath))).toMatch(/Nothing is left/);
  });

  it("is what to heirs takes off: a typed rate moves it by the rate times what is inherited, and the worked-out rate gives the same as typing it", () => {
    const left = { ...rich, legacy: { mode: "preserve" as const, target: 0, countAssets: true } };
    const heirs = (tax: Partial<Plan["tax"]>) => project({ ...left, tax: { ...left.tax, ...tax } }, { today, runs: 0, skipEarliest: true });
    const low = heirs({ heirsRateAuto: false, heirsRate: 0.1 });
    const high = heirs({ heirsRateAuto: false, heirsRate: 0.3 });
    expect(low.heirsTax.inherited).toBeGreaterThan(100_000);
    expect(low.toHeirs - high.toHeirs).toBeCloseTo(0.2 * low.heirsTax.inherited, 2);
    const auto = heirs({ heirsRateAuto: true });
    expect(auto.heirsTax.rate).toBe(auto.heirsTax.worked);
    expect(auto.toHeirs).toBeCloseTo(heirs({ heirsRateAuto: false, heirsRate: auto.heirsTax.worked }).toHeirs, 2);
  });
});
