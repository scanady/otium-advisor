import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "@kumiren/engine/accounts";
import { newIncome, normalizePlan, samplePlan, type Plan } from "@kumiren/engine/plan";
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

describe("round trips that used to change the plan", () => {
  const back = (plan: Plan) => {
    const preview = readImport(toCsv(exportRows(plan)), plan, today);
    expect(preview.problems).toEqual([]);
    return applyImport(plan, preview, "replace");
  };
  const named = (plan: Plan, a: string, b: string): Plan => ({ ...plan, people: [{ ...plan.people[0], name: a }, { ...plan.people[1], name: b }] });
  const owners = (p: Plan) => p.savings.accounts.map((a) => a.owner);

  it("keeps a loan rate with more than two decimals", () => {
    const plan = planWithAccounts();
    const home = { ...plan.assets[0], loan: { balance: 240_000, rate: 0.06875, monthlyPayment: 1_577.5 } };
    expect(back({ ...plan, assets: [home, ...plan.assets.slice(1)] }).assets[0].loan?.rate).toBe(0.06875);
  });

  it("keeps who owns what when names are in another alphabet", () => {
    const plan = named(planWithAccounts(), "李", "王");
    expect(owners(back(plan))).toEqual([0, 1, "joint"]);
  });

  it("keeps who owns what when two people share a name, or one has none", () => {
    expect(owners(back(named(planWithAccounts(), "Sam", "Sam")))).toEqual([0, 1, "joint"]);
    const plan = named(planWithAccounts(), "", "Jordan");
    const next = back({ ...plan, income: [...plan.income, { ...newIncome("work"), amount: 12_000, start: { type: "retire", person: 0 }, end: { type: "age", person: 0, age: 70 } }] });
    expect(owners(next)).toEqual([0, 1, "joint"]);
    expect(next.income.at(-1)).toMatchObject({ start: { type: "retire", person: 0 }, end: { type: "age", person: 0, age: 70 } });
  });

  it("keeps whose pension it is and what the other keeps, and reads a sheet without either", () => {
    const plan = planWithAccounts();
    const pensions = [{ ...newIncome("pension"), amount: 24_000, owner: 1 as const, survivor: 0.5 }, { ...newIncome("annuity"), amount: 12_000, owner: "joint" as const }, { ...newIncome("pension"), amount: 6_000, rise: 0.02 }, { ...newIncome("pension"), amount: 3_600, indexed: true }];
    const next = back({ ...plan, income: pensions }).income.slice(-4);
    expect(next.map((i) => i.kind === "other" && [i.owner, i.survivor])).toEqual([[1, 0.5], ["joint", undefined], [undefined, undefined], [undefined, undefined]]);
    expect(next.map((i) => i.kind === "other" && [i.indexed, i.rise])).toEqual([[false, undefined], [false, undefined], [false, 0.02], [true, undefined]]);
    const wrong = readImport("What,Owner,Type,Amount per month,Survivor keeps\nIncome,Alex,Pension,1000,150%\nIncome,Nobody,Pension,1000,", plan, today);
    expect(wrong.problems.map((p) => p.row)).toEqual([2, 3]);
  });

  it("keeps names with commas, quotes and line breaks", () => {
    const plan = planWithAccounts();
    const name = 'Smith, "Joe"\nold 401(k)';
    const odd = { ...plan, savings: { ...plan.savings, accounts: plan.savings.accounts.map((a, i) => (i === 0 ? { ...a, name, provider: "Fidelity, Inc." } : a)) } };
    expect(back(odd).savings.accounts[0]).toMatchObject({ name, provider: "Fidelity, Inc." });
  });

  it("reopens a plan made of accounts and other income exactly as it was saved", () => {
    const plan = planWithAccounts();
    expect(normalizePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });

  it("keeps a name with a bare carriage return in it", () => {
    const plan = planWithAccounts();
    const odd = { ...plan, savings: { ...plan.savings, accounts: plan.savings.accounts.map((a, i) => (i === 2 ? { ...a, name: "Old\rbrokerage" } : a)) } };
    expect(back(odd).savings.accounts[2].name).toBe("Old\rbrokerage");
  });
});

describe("reading rows it should refuse", () => {
  const read = (rows: string[], plan = samplePlan()) => readImport(["What,Owner,Type,Balance,Starts,Amount per month,Lump sum,Loan owed,Loan payment per month,Loan rate", ...rows].join("\n"), plan, today);

  it("matches an owner by the whole name first, and refuses an owner it can't tell apart", () => {
    const plan = { ...samplePlan(), people: [{ ...samplePlan().people[0], name: "Samantha" }, { ...samplePlan().people[1], name: "Sam" }] };
    expect(read(["Account,Sam,401k,100"], plan).accounts[0].owner).toBe(1);
    const twins = { ...plan, people: plan.people.map((x) => ({ ...x, name: "Chris" })) };
    expect(read(["Account,Chris,401k,100"], twins).problems).toHaveLength(1);
    expect(read(["Account,Person 2,401k,100"], twins).accounts[0].owner).toBe(1);
  });

  it("won't put an account with someone who isn't in the plan", () => {
    const one = { ...samplePlan(), people: samplePlan().people.slice(0, 1) };
    expect(read(["Account,Person 2,401k,100"], one).problems).toHaveLength(1);
    expect(read(["Account,Person 1,401k,100"], one).accounts[0].owner).toBe(0);
  });

  it("numbers the row the spreadsheet shows, blank rows included", () => {
    const p = read(["", "Account,Alex,Crypto wallet,100", "", "Account,Alex,401k,100", "Account,Taylor,401k,100"]);
    expect(p.problems.map((x) => x.row)).toEqual([3, 6]);
    expect(p.accounts).toHaveLength(1);
  });

  it("reads currency text, and refuses what isn't an amount or is too big to plan with", () => {
    const balance = (cell: string) => read([`Account,Alex,401k,"${cell}"`]);
    expect(balance("$1,234.56").accounts[0].balance).toBe(1234.56);
    expect(balance("1.5E+06").accounts[0].balance).toBe(1_500_000);
    for (const junk of ["0x10", "-5", "(100)", "12%", "1e300", "1e999", "Infinity", "NaN", "1_000"]) expect(balance(junk).problems, junk).toHaveLength(1);
  });

  it("refuses a date that isn't one, and a loan at more than 100%", () => {
    expect(read(["Income,,Pension,,Alex 2032,1000"]).problems).toHaveLength(1);
    expect(read(["Income,,Pension,,Alex 400,1000"]).problems).toHaveLength(1);
    expect(read(["Income,,Pension,,Alex 65,1000"]).problems).toEqual([]);
    expect(read(["Asset,Alex,Home,500000,,,,200000,1500,325%"]).problems).toHaveLength(1);
  });

  it("reads a file with a byte-order mark and old Mac line endings", () => {
    const p = readImport("\uFEFFWhat,Owner,Type,Balance\rAccount,Alex,401k,100\rAccount,Jordan,Roth IRA,200\r", samplePlan(), today);
    expect(p.problems).toEqual([]);
    expect(p.accounts.map((a) => [a.owner, a.balance])).toEqual([[0, 100], [1, 200]]);
  });

  it("finds tab-separated rows after a blank first line", () => {
    const p = readImport("\nWhat\tOwner\tType\tBalance\nAccount\tAlex\t401k\t100", samplePlan(), today);
    expect(p.accounts.map((a) => a.balance)).toEqual([100]);
  });
});
