import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { evaluateLevers, measure, project, type Lever } from "./engine";
import { decisionMetrics } from "./decisions";
import { samplePlan, type Plan } from "./plan";
import { taxPlan } from "./taxplan";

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
      const conv: Plan = { ...auto, tax: { ...auto.tax, convertTo: top } };
      const tp = taxPlan(conv, today);
      const none = taxPlan(auto, today);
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
    expect(impact.metrics.fundedRatio).toBe(option.fundedRatio);
    expect(impact.metrics.lasts).toBe(option.lasts);
    expect(measure(sample, today).lasts).toBe(project(sample, { today, skipEarliest: true }).odds.lasts);
  });

  it("the survivor files single the year after the first death", () => {
    const plan: Plan = { ...rich, people: rich.people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 70 } : p)) };
    const tp = taxPlan(plan, today);
    const died = plan.people[0].birthYear + 71;
    expect(tp.years.find((y) => y.year === died - 1)?.status).toBe("joint");
    expect(tp.years.find((y) => y.year === died + 1)?.status).toBe("single");
  });
});
