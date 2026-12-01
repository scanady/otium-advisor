import { describe, expect, it } from "vitest";
import { accountLabel, bucketTotals, estimatedWithdrawalTax, newAccount, switchDetail, syncTotals } from "./accounts";
import { emptySavings, type Savings } from "./plan";

const withAccounts = (): Savings =>
  syncTotals({
    ...emptySavings(),
    detail: "accounts",
    accounts: [
      { ...newAccount("401k", 0, 600_000), monthlyContribution: 2_000, employerMatch: 500 },
      { ...newAccount("roth-ira", 1, 200_000), monthlyContribution: 600 },
      newAccount("brokerage", "joint", 150_000),
      newAccount("cash", "joint", 50_000),
    ],
  });

describe("accounts", () => {
  it("totals balances and contributions including employer match", () => {
    const s = withAccounts();
    expect(s.balance).toBe(1_000_000);
    expect(s.monthlyContribution).toBe(3_100);
  });

  it("sorts balances by how they're taxed", () => {
    expect(bucketTotals(withAccounts())).toEqual({ "pre-tax": 600_000, roth: 200_000, taxable: 150_000, cash: 50_000, hsa: 0 });
  });

  it("switching detail never changes the total", () => {
    const s = withAccounts();
    const groups = switchDetail(s, "groups");
    expect(groups.balance).toBe(s.balance);
    const total: Savings = { ...emptySavings(), detail: "total", balance: 750_000, monthlyContribution: 4_000 };
    const accounts = switchDetail(switchDetail(total, "groups"), "accounts");
    expect(accounts.balance).toBe(750_000);
    expect(accounts.monthlyContribution).toBe(4_000);
  });

  it("estimates a lower blended tax when more money is in Roth and cash", () => {
    const allPreTax = syncTotals({ ...emptySavings(), detail: "accounts", accounts: [newAccount("401k", 0, 1_000_000)] });
    expect(estimatedWithdrawalTax(allPreTax)).toBeCloseTo(0.2, 6);
    expect(estimatedWithdrawalTax(withAccounts())!).toBeLessThan(0.2);
    expect(estimatedWithdrawalTax(emptySavings())).toBeNull();
  });

  it("names accounts from owner and type unless you name them", () => {
    const people = [{ name: "Sean" }, { name: "Eileen" }] as Parameters<typeof accountLabel>[1];
    expect(accountLabel(newAccount("401k", 0), people)).toBe("Sean's 401(k)");
    expect(accountLabel(newAccount("roth-ira", 1), people)).toBe("Eileen's Roth IRA");
    expect(accountLabel(newAccount("brokerage", "joint"), people)).toBe("Joint brokerage account");
    expect(accountLabel({ ...newAccount("brokerage", 0), provider: "Schwab" }, people)).toBe("Sean's Schwab brokerage account");
    expect(accountLabel({ ...newAccount("401k", 1), provider: " Fidelity " }, people)).toBe("Eileen's Fidelity 401(k)");
    expect(accountLabel({ ...newAccount("cash", "joint"), name: "Emergency fund" }, people)).toBe("Emergency fund");
  });

  it("tells apart accounts that would get the same name", () => {
    const people = [{ name: "Sean" }] as Parameters<typeof accountLabel>[1];
    const all = [newAccount("401k", 0), newAccount("401k", 0), { ...newAccount("401k", 0), provider: "Vanguard" }];
    expect(all.map((a) => accountLabel(a, people, all))).toEqual(["Sean's 401(k)", "Sean's 401(k) 2", "Sean's Vanguard 401(k)"]);
  });
});
