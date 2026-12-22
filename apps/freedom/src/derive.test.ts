import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "@kumiren/engine/accounts";
import { describeChanges } from "./changes";
import { applyDerived, estimateTaxableNow, setHomeState, suggestedMaxSaving } from "./derive";
import { blankPlan, incomeLabel, newAsset, newIncome, normalizePlan, samplePlan, type Plan } from "@kumiren/engine/plan";

const today = new Date(2026, 11, 1);

const withAccounts = (p: Plan): Plan =>
  setSavings(p, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 500_000), newAccount("roth-ira", 1, 500_000)] }));

describe("applyDerived", () => {
  it("works the tax out from the accounts while automatic: more Roth, less tax", () => {
    const before = samplePlan();
    const mixed = applyDerived(before, withAccounts(before), today);
    const allPreTax = applyDerived(before, setSavings(before, (s) => ({ ...switchDetail(s, "accounts"), accounts: [newAccount("401k", 0, 1_000_000)] })), today);
    expect(mixed.assumptions.withdrawalTaxAuto).toBe(true);
    expect(mixed.assumptions.withdrawalTax).toBeLessThan(allPreTax.assumptions.withdrawalTax);
  });

  it("keeps a rate you typed, and stops following the accounts", () => {
    const auto = applyDerived(samplePlan(), withAccounts(samplePlan()), today);
    const typed = applyDerived(auto, { ...auto, assumptions: { ...auto.assumptions, withdrawalTax: 0.18 } }, today);
    expect(typed.assumptions.withdrawalTaxAuto).toBe(false);
    const moreAccounts = applyDerived(typed, setSavings(typed, (s) => ({ ...s, accounts: [...s.accounts, newAccount("401k", 1, 1_000_000)] })), today);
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

/** A couple who both still work, with the take-home pay given. */
const earning = (pay: [number, number], saving = 2_000): Plan => {
  const b = blankPlan(today);
  return { ...b, people: b.people.map((p, i) => ({ ...p, workIncome: pay[i] })), savings: { ...b.savings, detail: "total", monthlyContribution: saving } };
};

describe("the most you could save", () => {
  it("follows take-home pay until you type your own figure", () => {
    const base = earning([0, 0]);
    expect(base.objective.maxMonthlySaving).toBeNull();
    const paid = applyDerived(base, earning([60_000, 48_000]), today);
    // $2,000 saved now plus a fifth of $9,000 a month take-home.
    expect(paid.objective.maxMonthlySaving).toBe(3_800);
    expect(paid.objective.maxMonthlySavingAuto).toBe(true);
    const raise = applyDerived(paid, { ...paid, people: paid.people.map((p) => ({ ...p, workIncome: p.workIncome + 12_000 })) }, today);
    expect(raise.objective.maxMonthlySaving).toBeGreaterThan(3_800);
    const typed = applyDerived(raise, { ...raise, objective: { ...raise.objective, maxMonthlySaving: 2_500 } }, today);
    expect(typed.objective).toMatchObject({ maxMonthlySaving: 2_500, maxMonthlySavingAuto: false });
    const later = applyDerived(typed, { ...typed, people: typed.people.map((p) => ({ ...p, workIncome: p.workIncome * 2 })) }, today);
    expect(later.objective.maxMonthlySaving).toBe(2_500);
  });

  it("stays unknown while any working person hasn't given pay", () => {
    expect(suggestedMaxSaving(earning([60_000, 0]), today)).toBeNull();
    expect(suggestedMaxSaving(earning([60_000, 48_000]), today)).toBe(3_800);
  });

  it("only counts people who are still working", () => {
    const p = earning([60_000, 0]);
    const retired = { ...p, people: [p.people[0], { ...p.people[1], birthYear: today.getFullYear() - 80, retireAge: 60 }] };
    expect(suggestedMaxSaving(retired, today)).toBe(Math.round((2_000 + 1_000) / 50) * 50);
  });

  it("keeps the automatic settings when the whole plan is replaced (start over, import)", () => {
    const sample = applyDerived(samplePlan(), withAccounts(samplePlan()), today);
    const fresh = applyDerived(sample, { ...blankPlan(today), assumptions: { ...blankPlan(today).assumptions, withdrawalTax: 0.15 } }, today);
    expect(fresh.assumptions.withdrawalTaxAuto).toBe(true);
    expect(fresh.objective.maxMonthlySavingAuto).toBe(true);
  });
});

describe("this year's taxable income", () => {
  it("is only guessed from take-home pay when everyone working has given it", () => {
    expect(estimateTaxableNow(earning([0, 0]), today)).toBeNull();
    const guess = estimateTaxableNow(earning([60_000, 48_000]), today)!;
    expect(guess).toBeGreaterThan(40_000);
    expect(guess).toBeLessThan(150_000);
  });
});

describe("where you live for tax", () => {
  const withHome = (p: Plan, state: string): Plan => ({ ...p, assets: [{ ...newAsset("home"), state, value: 400_000 }] });

  it("is never silently 'other' at 0%: a fresh plan hasn't said", () => {
    const fresh = applyDerived(samplePlan(), blankPlan(today), today);
    expect(fresh.tax.homeSaid).toBe(false);
    expect(fresh.tax.homes[0].state).toBe("other");
  });

  it("is taken from the home asset's state", () => {
    const before = blankPlan(today);
    const after = applyDerived(before, withHome(before, "NC"), today);
    expect(after.tax).toMatchObject({ homeSaid: true, homes: [{ state: "NC" }] });
  });

  it("moves the home with you, and the other way round", () => {
    const before = applyDerived(blankPlan(today), withHome(blankPlan(today), "NC"), today);
    const viaTax = applyDerived(before, { ...before, tax: { ...before.tax, homes: [{ state: "FL", from: null }] } }, today);
    expect(viaTax.assets[0].state).toBe("FL");
    const viaAsset = applyDerived(viaTax, { ...viaTax, assets: viaTax.assets.map((a) => ({ ...a, state: "NC" })) }, today);
    expect(viaAsset.tax.homes[0].state).toBe("NC");
  });

  it("counts a flat-rate state you pick as said, even though it is still 'other'", () => {
    const after = setHomeState(blankPlan(today), "other");
    expect(after.tax).toMatchObject({ homeSaid: true, homes: [{ state: "other" }] });
    expect(applyDerived(blankPlan(today), after, today).tax.homeSaid).toBe(true);
  });

  it("is asked, not guessed, for a renter", () => {
    const renter = applyDerived(blankPlan(today), blankPlan(today), today);
    expect(renter.assets).toHaveLength(0);
    expect(renter.tax.homeSaid).toBe(false);
  });
});

describe("plan version 3", () => {
  const v2 = (patch: Partial<Plan["tax"]>, objective: object = { needsSafe: 0.85, maxMonthlySaving: null }): Plan => {
    const s = samplePlan();
    return {
      ...s,
      version: 2,
      objective,
      tax: { ...s.tax, ...patch },
      assets: s.assets.map(({ state: _state, ...a }) => a),
    } as unknown as Plan;
  };

  it("treats a named state as an answer and puts it on the home", () => {
    const p = normalizePlan(v2({ homes: [{ state: "FL", from: null }], homeSaid: undefined } as never));
    expect(p.version).toBe(3);
    expect(p.tax.homeSaid).toBe(true);
    expect(p.assets.find((a) => a.id === "a-tampa")?.state).toBe("FL");
    expect(p.assets.find((a) => a.purchaseGoal)?.state).toBe("");
  });

  it("leaves 'other' at 0% unsaid, so it gets asked", () => {
    const p = normalizePlan(v2({ homes: [{ state: "other", from: null }], stateRate: 0, homeSaid: undefined } as never));
    expect(p.tax.homeSaid).toBe(false);
    expect(p.assets.every((a) => a.state === "")).toBe(true);
  });

  it("keeps a saving cap someone typed, and makes an unset one automatic", () => {
    expect(normalizePlan(v2({}, { needsSafe: 0.85, maxMonthlySaving: 3_000 })).objective).toMatchObject({ maxMonthlySaving: 3_000, maxMonthlySavingAuto: false });
    expect(normalizePlan(v2({})).objective).toMatchObject({ maxMonthlySaving: null, maxMonthlySavingAuto: true });
  });

  it("is stable once migrated", () => {
    const p = normalizePlan(v2({}));
    expect(normalizePlan(p)).toEqual(p);
  });
});

describe("describeChanges and the automatic tax rate", () => {
  const base = samplePlan();
  const moved = (auto: boolean, was = base.assumptions.withdrawalTaxAuto): [Plan, Plan] => [
    { ...base, assumptions: { ...base.assumptions, withdrawalTaxAuto: was, withdrawalTax: 0.15 } },
    { ...base, assumptions: { ...base.assumptions, withdrawalTaxAuto: auto, withdrawalTax: 0.18 } },
  ];

  it("says nothing when the plan worked the rate out itself", () => {
    const [a, b] = moved(true, true);
    expect(describeChanges(a, b).some((l) => l.startsWith("Tax on withdrawals"))).toBe(false);
  });

  it("reports a rate someone chose", () => {
    const [a, b] = moved(false, false);
    expect(describeChanges(a, b)).toContain("Tax on withdrawals 18.00% instead of 15.00%.");
  });
});
