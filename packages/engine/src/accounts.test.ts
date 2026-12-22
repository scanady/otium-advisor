import { describe, expect, it } from "vitest";
import { accountLabel, bucketTotals, newAccount, switchDetail, syncTotals } from "./accounts.ts";
import { emptySavings, type Savings } from "./plan.ts";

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

  it("keeps what was just typed when the other level still holds figures from before", () => {
    const total: Savings = { ...emptySavings(), detail: "total", balance: 750_000, monthlyContribution: 4_000 };
    // Visit each level so both leave their own figures behind, then come back to one total and change it.
    const visited = switchDetail(switchDetail(switchDetail(switchDetail(total, "groups"), "accounts"), "groups"), "total");
    const typed: Savings = { ...visited, balance: 900_000, monthlyContribution: 5_000 };
    const groups = switchDetail(typed, "groups");
    expect(groups.balance).toBe(900_000);
    expect(groups.groups.retirement).toBe(900_000);
    const accounts = switchDetail(typed, "accounts");
    expect(accounts.balance).toBe(900_000);
    expect(accounts.monthlyContribution).toBe(5_000);
    // Groups edited after a visit to accounts carry over too.
    const edited: Savings = { ...switchDetail(withAccounts(), "groups"), groups: { retirement: 100_000, brokerage: 20_000, cash: 5_000 } };
    const again = switchDetail(syncTotals(edited), "accounts");
    expect(again.balance).toBe(125_000);
    expect(bucketTotals(again)).toEqual({ "pre-tax": 100_000, roth: 0, taxable: 20_000, cash: 5_000, hsa: 0 });
  });

  it("brings back earlier account detail only when it still adds up", () => {
    const s = withAccounts();
    const there = switchDetail(switchDetail(switchDetail(s, "total"), "accounts"), "groups");
    expect(switchDetail(there, "accounts").accounts).toEqual(s.accounts);
  });

  it("keeps the monthly saving when there is nothing saved yet", () => {
    const starting: Savings = { ...emptySavings(), detail: "total", balance: 0, monthlyContribution: 2_000 };
    expect(switchDetail(starting, "accounts").monthlyContribution).toBe(2_000);
    expect(switchDetail(switchDetail(starting, "groups"), "accounts").monthlyContribution).toBe(2_000);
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
