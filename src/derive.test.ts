import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { applyDerived } from "./derive";
import { incomeLabel, newIncome, samplePlan, type Plan } from "./plan";

const withAccounts = (p: Plan): Plan =>
  setSavings(p, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 500_000), newAccount("roth-ira", 1, 500_000)] }));

describe("applyDerived", () => {
  it("follows the account mix while automatic", () => {
    const before = samplePlan();
    const after = applyDerived(before, withAccounts(before));
    expect(after.assumptions.withdrawalTaxAuto).toBe(true);
    expect(after.assumptions.withdrawalTax).toBe(0.1); // half taxed at 20%, half Roth
  });

  it("keeps a rate you typed, and stops following the accounts", () => {
    const auto = applyDerived(samplePlan(), withAccounts(samplePlan()));
    const typed = applyDerived(auto, { ...auto, assumptions: { ...auto.assumptions, withdrawalTax: 0.18 } });
    expect(typed.assumptions.withdrawalTaxAuto).toBe(false);
    const moreAccounts = applyDerived(typed, setSavings(typed, (s) => ({ ...s, accounts: [...s.accounts, newAccount("401k", 1, 1_000_000)] })));
    expect(moreAccounts.assumptions.withdrawalTax).toBe(0.18);
  });

  it("leaves the rate alone when there are no accounts to work from", () => {
    const p = samplePlan();
    expect(applyDerived(p, p).assumptions.withdrawalTax).toBe(p.assumptions.withdrawalTax);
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
