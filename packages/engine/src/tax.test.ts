import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts.ts";
import { samplePlan, type Plan } from "./plan.ts";
import { TAX_LAW, TAX_TABLES, federalTax, irmaa, lawAge, rmdDivisor } from "./tax.ts";
import { taxPlan } from "./taxplan.ts";

const today = new Date(2026, 10, 30);
const base = { year: 2026, baseYear: 2026, inflation: 0.03, socialSecurity: 0, gains: 0, aged: 0 };

describe("federal tax (Rev. Proc. 2025-32 figures)", () => {
  it("applies the 2026 joint brackets after the standard deduction", () => {
    // 100,000 − 32,200 = 67,800 taxable: 2,480 + 12% of 43,000.
    expect(federalTax({ ...base, status: "joint", ordinary: 100_000 }).tax).toBeCloseTo(7_640, 0);
    // Single, 60,000 − 16,100 = 43,900: 1,240 + 12% of 31,500.
    expect(federalTax({ ...base, status: "single", ordinary: 60_000 }).tax).toBeCloseTo(5_020, 0);
  });

  it("taxes up to 85% of Social Security, and none at low income", () => {
    expect(federalTax({ ...base, status: "joint", ordinary: 0, socialSecurity: 40_000 }).taxableSocialSecurity).toBe(0);
    const high = federalTax({ ...base, status: "joint", ordinary: 150_000, socialSecurity: 50_000 });
    expect(high.taxableSocialSecurity).toBeCloseTo(42_500, 0);
  });

  it("puts gains at 0% while taxable income stays under the threshold", () => {
    // 60,000 wages + 40,000 gains − 32,200: 67,800 taxable, all under 98,900.
    const t = federalTax({ ...base, status: "joint", ordinary: 60_000, gains: 40_000 });
    const wagesOnly = federalTax({ ...base, status: "joint", ordinary: 60_000 });
    expect(t.tax).toBeCloseTo(wagesOnly.tax, 6);
  });

  it("gives each person 65+ the extra and senior deductions through 2028, and drops the senior one after", () => {
    const at2026 = federalTax({ ...base, status: "joint", ordinary: 80_000, aged: 2 });
    const at2030 = federalTax({ ...base, year: 2030, status: "joint", ordinary: 80_000, aged: 2 });
    // 80,000 − 32,200 − 2 × 1,650 − 12,000 (well under the phase-out) = 32,500 taxable in 2026.
    expect(at2026.taxableIncome).toBeCloseTo(32_500, 0);
    expect(at2030.taxableIncome).toBeCloseTo(44_500, 0);
  });

  it("charges Medicare's income-related premiums above the 2026 thresholds", () => {
    expect(irmaa(218_000, "joint", 2, 2026)).toBe(0);
    expect(irmaa(218_001, "joint", 2, 2026)).toBeCloseTo((81.2 + 14.5) * 12 * 2, 6);
  });

  it("starts the top Medicare tier at $500,000 / $750,000 itself", () => {
    // CMS 2026 premium fact sheet: the lower tiers are "above" a threshold, the top one is "$500,000 or above" (single), "$750,000 or above" (joint).
    const top = (487 + 91) * 12;
    expect(irmaa(500_000, "single", 1, 2026)).toBeCloseTo(top, 6);
    expect(irmaa(750_000, "joint", 1, 2026)).toBeCloseTo(top, 6);
    expect(irmaa(499_999, "single", 1, 2026)).toBeCloseTo((446.3 + 83.3) * 12, 6);
  });

  it("uses the IRS Uniform Lifetime Table for required withdrawals", () => {
    expect(rmdDivisor(73)).toBe(26.5);
    expect(rmdDivisor(75)).toBe(24.6);
    expect(rmdDivisor(125)).toBe(2.0);
  });

  it("uses the Joint and Last Survivor table when the spouse is more than 10 years younger", () => {
    // IRS Pub. 590-B (2025), Appendix B, Table II: its own example has owner 75, spouse 64, divisor 25.3.
    expect(rmdDivisor(75, 64)).toBe(25.3);
    expect(rmdDivisor(75, 60)).toBe(28.3);
    expect(rmdDivisor(75, 64)).toBeGreaterThan(rmdDivisor(75));
    // Ten years or fewer apart: Uniform.
    expect(rmdDivisor(75, 65)).toBe(24.6);
    expect(rmdDivisor(75, 70)).toBe(24.6);
    expect(rmdDivisor(75, undefined)).toBe(24.6);
    // Spot checks across the table (Pub. 590-B (2025), Table II).
    expect(rmdDivisor(72, 50)).toBe(36.9);
    expect(rmdDivisor(73, 62)).toBe(27.2);
    expect(rmdDivisor(90, 40)).toBe(45.8);
    expect(rmdDivisor(100, 89)).toBe(6.8);
    expect(rmdDivisor(120, 109)).toBe(2.0);
  });
});

describe("the tax plan", () => {
  const withAccounts = (p: Plan): Plan =>
    setSavings(p, (s) => ({
      ...switchDetail(s, "accounts"),
      accounts: [
        { ...newAccount("401k", 0, 1_500_000), monthlyContribution: 3_000 },
        { ...newAccount("401k", 1, 800_000), monthlyContribution: 2_000 },
        newAccount("brokerage", "joint", 200_000),
      ],
    }));

  it("takes required withdrawals from the right age", () => {
    // Nothing to spend, so only required withdrawals come out.
    const plan = { ...withAccounts(samplePlan()), goals: [], baseline: [] };
    const tp = taxPlan(plan, today);
    const first = tp.years.find((y) => y.rmd > 0)!;
    // Alex, born 1976, starts at 75.
    expect(first.ages[0]).toBe(75);
  });

  it("sizes an owner's required withdrawal by the joint table only while the spouse is more than 10 years younger", () => {
    // Alex turns 75 in 2026. A spouse of 60 (born 1966) puts the divisor at 28.3; a spouse of 70 keeps the Uniform 24.6.
    const first = (spouseBirth: number) => {
      const base = samplePlan();
      const people = [{ ...base.people[0], birthYear: 1951, birthMonth: 6, lifeExpectancy: 95 }, { ...base.people[1], birthYear: spouseBirth, birthMonth: 6, lifeExpectancy: 95 }];
      const plan = setSavings({ ...base, people, goals: [], baseline: [] }, (x) => ({ ...switchDetail(x, "accounts"), accounts: [newAccount("401k", 0, 1_000_000)] }));
      const year = taxPlan(plan, today).years.find((y) => y.year === 2026)!;
      expect(year.ages[0]).toBe(75);
      return year.rmd;
    };
    const young = first(1966);
    const near = first(1956);
    expect(young * 28.3).toBeCloseTo(near * 24.6, 3);
    expect(young).toBeLessThan(near);
  });

  it("moves money to Roth when converting, and pays more tax up front for it", () => {
    const plan = { ...withAccounts(samplePlan()), baseline: samplePlan().baseline.map((b) => (b.id === "health-before-medicare" ? { ...b, enabled: false } : b)) };
    const none = taxPlan(plan, today);
    const conv = taxPlan({ ...plan, tax: { ...plan.tax, convertTo: 0.22 } }, today);
    expect(conv.converted).toBeGreaterThan(0);
    const early = (tp: typeof none) => tp.years.slice(0, 15).reduce((s, y) => s + y.federal, 0);
    expect(early(conv)).toBeGreaterThan(early(none));
  });

  it("files single after the first death", () => {
    const plan = { ...withAccounts(samplePlan()), people: samplePlan().people.map((p, i) => (i === 0 ? { ...p, lifeExpectancy: 80 } : p)) };
    const tp = taxPlan(plan, today);
    expect(tp.years.find((y) => y.ages[0] === 82)?.status).toBe("single");
    expect(tp.years.find((y) => y.ages[0] === 79)?.status).toBe("joint");
  });

  it("charges the 10% penalty on pre-tax money drawn before 59½", () => {
    const young = { ...withAccounts(samplePlan()), people: samplePlan().people.map((p) => ({ ...p, retireAge: 52 })) };
    expect(taxPlan(young, today).years.some((y) => y.penalty > 0)).toBe(true);
    expect(taxPlan(withAccounts(samplePlan()), today).years.some((y) => y.penalty > 0)).toBe(false);
  });

  it("adds the state's rate on top", () => {
    const plan = withAccounts({ ...samplePlan(), tax: { ...samplePlan().tax, homes: [{ state: "other", from: null }] } });
    expect(taxPlan({ ...plan, tax: { ...plan.tax, stateRate: 0.05 } }, today).lifetimeTax).toBeGreaterThan(taxPlan(plan, today).lifetimeTax);
  });

  it("bills Medicare's income-related premiums only for the months on Medicare", () => {
    // Born July 1963: Medicare starts July 2028, so that year owes six months at the tier for 2026's income
    // (taxable income 150,000 + 16,100 standard deduction = 166,100, single: the $137,000–$171,000 tier).
    const person = { ...samplePlan().people[0], birthYear: 1963, birthMonth: 7, retireAge: 70, lifeExpectancy: 90 };
    const plan = setSavings({ ...samplePlan(), people: [person], tax: { ...samplePlan().tax, taxableNow: 150_000 } }, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 2_000_000)] }));
    const years = taxPlan(plan, new Date(2026, 0, 15)).years;
    const yearly = (202.9 + 37.5) * 12;
    expect(years.find((y) => y.year === 2028)!.irmaa).toBeCloseTo(yearly / 2, 0);
    expect(years.find((y) => y.year === 2029)!.irmaa).toBeCloseTo(yearly, 0);
  });
});

describe("the tax year the rules cover", () => {
  it("is the latest table's year, with that table's sources", () => {
    const latest = TAX_TABLES[TAX_TABLES.length - 1];
    expect(TAX_LAW).toEqual({ year: latest.year, sources: latest.sources });
  });

  it("counts the calendar years past it, never below zero", () => {
    expect(lawAge(new Date(TAX_LAW.year - 1, 5, 1))).toBe(0);
    expect(lawAge(new Date(TAX_LAW.year, 11, 31))).toBe(0);
    expect(lawAge(new Date(TAX_LAW.year + 2, 0, 1))).toBe(2);
  });
});
