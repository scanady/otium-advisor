import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { applyDerived } from "./derive";
import { incomeLabel, newIncome, samplePlan, type Plan } from "./plan";

const withAccounts = (p: Plan): Plan =>
  setSavings(p, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 500_000), newAccount("roth-ira", 1, 500_000)] }));

describe("applyDerived", () => {
  it("works the tax out from the accounts while automatic: more Roth, less tax", () => {
    const before = samplePlan();
    const mixed = applyDerived(before, withAccounts(before));
    const allPreTax = applyDerived(before, setSavings(before, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 1_000_000)] })));
    expect(mixed.assumptions.withdrawalTaxAuto).toBe(true);
    expect(mixed.assumptions.withdrawalTax).toBeLessThan(allPreTax.assumptions.withdrawalTax);
  });

  it("keeps a rate you typed, and stops following the accounts", () => {
    const auto = applyDerived(samplePlan(), withAccounts(samplePlan()));
    const typed = applyDerived(auto, { ...auto, assumptions: { ...auto.assumptions, withdrawalTax: 0.18 } });
    expect(typed.assumptions.withdrawalTaxAuto).toBe(false);
    const moreAccounts = applyDerived(typed, setSavings(typed, (s) => ({ ...s, accounts: [...s.accounts, newAccount("401k", 1, 1_000_000)] })));
    expect(moreAccounts.assumptions.withdrawalTax).toBe(0.18);
  });
});

describe("incomeLabel", () => {
  it("names income from who and what it is unless you name it", () => {
    const p = samplePlan();
    expect(incomeLabel(p.income[0], p.people)).toBe("Alex's Social Security");
    expect(incomeLabel(newIncome("pension"), p.people)).toBe("Pension");
    expect(incomeLabel({ ...newIncome("annuity"), name: "Beach condo" }, p.people)).toBe("Beach condo");
  });
});
