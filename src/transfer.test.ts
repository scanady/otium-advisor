import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { newIncome, samplePlan, type Plan } from "./plan";
import { applyImport, exportRows, readImport, toCsv } from "./transfer";

const today = new Date(2026, 10, 30);

const planWithAccounts = (): Plan => {
  const base = samplePlan();
  const withAcc = setSavings(base, (s) => ({
    ...switchDetail(s, "accounts"),
    accounts: [
      { ...newAccount("401k", 0, 600_000), monthlyContribution: 2_000, employerMatch: 500 },
      { ...newAccount("roth-ira", 1, 150_000), name: "Jordan's old Roth" },
      { ...newAccount("brokerage", "joint", 90_000), provider: "Schwab" },
    ],
  }));
  return {
    ...withAcc,
    income: [
      ...withAcc.income,
      { ...newIncome("pension"), amount: 24_000, start: { type: "retire", person: 1 }, end: { type: "age", person: 0, age: 90 } },
      { ...newIncome("work"), amount: 18_000, start: { type: "retire", person: 0 }, end: { type: "all-retired" } },
      { ...newIncome("annuity"), payout: "once", amount: 250_000, start: { type: "year", year: 2033 }, end: { type: "end" } },
    ],
  };
};

describe("export and import", () => {
  it("round-trips accounts, Social Security, other income and assets", () => {
    const plan = planWithAccounts();
    const preview = readImport(toCsv(exportRows(plan)), plan, today);
    expect(preview.problems).toEqual([]);
    const back = applyImport(plan, preview, "replace");
    const strip = (p: Plan) => ({
      accounts: p.savings.accounts.map(({ id: _id, ...a }) => a),
      income: p.income.map(({ id: _id, ...i }) => i),
      balance: p.savings.balance,
      monthly: p.savings.monthlyContribution,
      assets: p.assets,
    });
    expect(strip(back)).toEqual(strip(plan));
  });

  it("reads pasted spreadsheet rows with loose spellings", () => {
    const plan = samplePlan();
    const pasted = ["What\tOwner\tType\tBalance\tYou add per month", "account\talex\t401k\t$250,000\t1,500", "Account\tjoint\tsavings\t40000\t0"].join("\n");
    const p = readImport(pasted, plan, today);
    expect(p.problems).toEqual([]);
    expect(p.accounts.map((a) => [a.kind, a.owner, a.balance])).toEqual([
      ["401k", 0, 250_000],
      ["cash", "joint", 40_000],
    ]);
  });

  it("explains rows it can't read instead of guessing", () => {
    const p = readImport("What,Owner,Type,Balance\nAccount,Alex,Crypto wallet,100\nAccount,Taylor,401(k),100", samplePlan(), today);
    expect(p.accounts).toHaveLength(0);
    expect(p.problems.map((x) => x.row)).toEqual([2, 3]);
  });

  it("leaves sections the file doesn't mention alone", () => {
    const plan = planWithAccounts();
    const p = readImport("What,Owner,Type,Balance\nAccount,Alex,Roth IRA,5000", plan, today);
    const next = applyImport(plan, p, "replace");
    expect(next.income).toEqual(plan.income);
    expect(next.savings.accounts).toHaveLength(1);
  });
});
