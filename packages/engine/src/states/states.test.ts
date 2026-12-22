import { describe, expect, it } from "vitest";
import { samplePlan, type Plan } from "../plan.ts";
import { newAccount, setSavings, switchDetail } from "../accounts.ts";
import { taxPlan } from "../taxplan.ts";
import { FL } from "./fl.ts";
import { NC } from "./nc.ts";
import { stateAt, stateRules } from "./index.ts";
import { monthOf } from "../engine.ts";

const x = { year: 2026, baseYear: 2026, inflation: 0.03, status: "joint" as const, gains: 0, pensions: 0, wages: 0, ages: [66, 64] };

describe("North Carolina (2026)", () => {
  it("taxes federal AGI less Social Security and the $25,500 joint deduction at 3.99%", () => {
    // 100,000 AGI including 30,000 taxable Social Security: (100,000 − 30,000 − 25,500) × 3.99%.
    expect(NC.incomeTax({ ...x, agi: 100_000, taxableSocialSecurity: 30_000, retirement: 70_000 })).toBeCloseTo(44_500 * 0.0399, 6);
  });

  it("lets its unindexed deduction shrink in today's dollars", () => {
    // 2027 and 2029 share a rate, so only the deduction differs.
    const at = (year: number) => NC.incomeTax({ ...x, year, agi: 100_000, taxableSocialSecurity: 0, retirement: 100_000 });
    expect(at(2029)).toBeGreaterThan(at(2027));
  });

  it("follows the rates S.L. 2026-41 §44.1 sets for each year: 3.99%, 3.49%, 3.24%, 2.99%", () => {
    // No inflation, so the $25,500 joint deduction stays put: taxable income is 124,500 − 25,500 = 99,000.
    const at = (year: number) => NC.incomeTax({ ...x, year, inflation: 0, agi: 124_500, taxableSocialSecurity: 0, retirement: 124_500 });
    expect(at(2026)).toBeCloseTo(99_000 * 0.0399, 6);
    expect(at(2027)).toBeCloseTo(99_000 * 0.0349, 6);
    expect(at(2029)).toBeCloseTo(99_000 * 0.0349, 6);
    expect(at(2030)).toBeCloseTo(99_000 * 0.0324, 6);
    expect(at(2032)).toBeCloseTo(99_000 * 0.0324, 6);
    expect(at(2033)).toBeCloseTo(99_000 * 0.0299, 6);
    expect(at(2060)).toBeCloseTo(99_000 * 0.0299, 6);
  });
});

describe("Florida", () => {
  it("has no income or estate tax", () => {
    expect(FL.incomeTax({ ...x, agi: 500_000, taxableSocialSecurity: 0, retirement: 500_000 })).toBe(0);
    expect(FL.estateTax(10_000_000, 2060, 2026, 0.03)).toBe(0);
  });
});

describe("home state over time", () => {
  const today = new Date(2026, 10, 30);
  const base = (): Plan =>
    setSavings(samplePlan(), (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 1_500_000), newAccount("401k", 1, 800_000)] }));

  it("follows a move from the date it happens", () => {
    const plan = { ...base(), tax: { ...base().tax, homes: [{ state: "FL", from: null }, { state: "NC", from: { type: "year" as const, year: 2040 } }] } };
    expect(stateAt(plan, monthOf(2039, 12))).toBe("FL");
    expect(stateAt(plan, monthOf(2040, 1))).toBe("NC");
    const tp = taxPlan(plan, today);
    expect(tp.years.filter((y) => y.year < 2040).every((y) => y.state === 0)).toBe(true);
    expect(tp.years.some((y) => y.year >= 2040 && y.state > 0)).toBe(true);
  });

  it("costs more in North Carolina than in Florida", () => {
    const fl = { ...base(), tax: { ...base().tax, homes: [{ state: "FL", from: null }] } };
    const nc = { ...base(), tax: { ...base().tax, homes: [{ state: "NC", from: null }] } };
    expect(taxPlan(nc, today).lifetimeTax).toBeGreaterThan(taxPlan(fl, today).lifetimeTax);
  });

  it("falls back to the flat rate for a state without full rules", () => {
    const plan = { ...base(), tax: { ...base().tax, stateRate: 0.05 } };
    expect(stateRules("TX", plan).incomeTax({ ...x, agi: 100_000, taxableSocialSecurity: 20_000, retirement: 80_000 })).toBeCloseTo(4_000, 6);
  });
});
