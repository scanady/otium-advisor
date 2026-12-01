import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { samplePlan, type Plan } from "./plan";
import { federalTax, irmaa, rmdDivisor } from "./tax";
import { taxPlan } from "./taxplan";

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

  it("uses the IRS Uniform Lifetime Table for required withdrawals", () => {
    expect(rmdDivisor(73)).toBe(26.5);
    expect(rmdDivisor(75)).toBe(24.6);
    expect(rmdDivisor(125)).toBe(2.0);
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
});
