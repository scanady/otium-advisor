import { describe, expect, it } from "vitest";
import { project } from "@kumiren/engine";
import { HOUSEHOLDS } from "../fixtures/households";
import type { Plan } from "@kumiren/engine/plan";
import { heirsStanding, HEIRS_TAX_MATTERS, type HeirsTax } from "@kumiren/engine/taxplan";
import { decisionsFor } from "./index";

const today = new Date(2026, 11, 1);
const household = (id: string) => HOUSEHOLDS.find((h) => h.id === id)!.plan(today);
const h = (over: Partial<HeirsTax>): HeirsTax => ({ rate: 0.3, worked: 0.3, auto: true, inherited: 1_000_000, heirs: 2, income: 100_000, ...over });

describe("what the heirs' tax comes to", () => {
  it("is worth acting on only when the bill matters and a conversion bracket sits clearly under the heirs' rate", () => {
    expect(heirsStanding(h({}))).toMatchObject({ tax: 300_000, material: true, bracket: 0.24, worth: true });
    // 24% against a 24% bracket is no gain; the 22% bracket is not clearly under it either.
    expect(heirsStanding(h({ rate: 0.24 })).bracket).toBe(0.12);
    expect(heirsStanding(h({ rate: 0.13 }))).toMatchObject({ bracket: null, worth: false });
    // A small balance is not worth reorganising around, whatever the rate.
    expect(heirsStanding(h({ inherited: (HEIRS_TAX_MATTERS - 1) / 0.3 }))).toMatchObject({ material: false, worth: false });
    expect(heirsStanding(h({ inherited: 0 }))).toMatchObject({ tax: 0, material: false, worth: false });
  });
});

describe("decisions that follow from the heirs' tax", () => {
  // Leaves pre-tax money to heirs at a worked-out rate well above the conversion brackets.
  const leaves = household("legacy-core");
  const standing = heirsStanding(project(leaves, { today, runs: 0 }).heirsTax);
  const find = (plan: Plan, key: string) => decisionsFor(plan, today).find((d) => d.key === key)!;

  it("the fixture does leave heirs a tax bill worth acting on", () => {
    expect(standing.worth).toBe(true);
  });

  it("raises the withdrawal-order decision, says the bill in its finding and adds the question about paying for a conversion", () => {
    const d = find(leaves, "drawdown");
    expect(d.urgency).toBe("soon");
    expect(d.why).toMatch(/would go to their tax/);
    expect(d.questions?.some((q) => /pays the tax on a conversion/.test(q))).toBe(true);
  });

  it("leaves that decision as it was when nothing pre-tax is left to heirs", () => {
    // This plan runs out even with its cuts applied, so its pre-tax money is spent.
    const d = find(household("underfunded"), "drawdown");
    expect(d.urgency).not.toBe("soon");
    expect(d.why).not.toMatch(/would go to their tax/);
  });

  it("asks the estate attorney who should inherit which account, and about a charity only when the plan gives", () => {
    const q = find(leaves, "estate-documents").questions ?? [];
    expect(q.some((x) => /lowest income/.test(x))).toBe(true);
    const giving = { ...leaves, goals: leaves.goals.map((g, i) => (i === 0 ? { ...g, category: "giving" as const, amount: Math.max(g.amount, 5_000) } : g)) };
    const withGiving = heirsStanding(project(giving, { today, runs: 0 }).heirsTax).material;
    expect((find(giving, "estate-documents").questions ?? []).some((x) => /charity/.test(x))).toBe(withGiving);
    expect((find(household("underfunded"), "estate-documents").questions ?? []).some((x) => /lowest income/.test(x))).toBe(false);
  });

  it("counts the heirs' rate when new saving is pre-tax money the plan never spends", () => {
    const base = household("wellfunded");
    const s = base.savings;
    const inAccounts: Plan = {
      ...base,
      tax: { ...base.tax, taxableNow: 90_000 },
      savings: { ...s, detail: "accounts", accounts: [{ id: "k-1", name: "", provider: "", kind: "401k", owner: 0, balance: s.balance, monthlyContribution: s.monthlyContribution, employerMatch: 0 }] },
    };
    const advice = find(inAccounts, "contribution-type").advise([], inAccounts.objective);
    expect(["roth", "split"]).toContain(advice.recommended);
    expect(advice.reason).toMatch(/passes to heirs, who would pay about \d+%/);
    // Heirs in a low bracket: the household's own rates decide, as before.
    const lowHeirs = { ...inAccounts, tax: { ...inAccounts.tax, heirsRateAuto: false, heirsRate: 0.05 } };
    expect(find(lowHeirs, "contribution-type").advise([], lowHeirs.objective).reason).not.toMatch(/heirs/);
  });
});
