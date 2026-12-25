import { describe, expect, it } from "vitest";
import { newPolicy, samplePlan, type Plan } from "@kumiren/engine/plan";
import { adoptScenario } from "./Explore";
import { newAccount, setSavings, syncTotals } from "@kumiren/engine/accounts";
import { withMonthlySaving } from "../../decisions/helpers";

describe("adopting a What-if draft", () => {
  it("spreads an adopted saving across the accounts, so the next account edit keeps it", () => {
    const sample = samplePlan();
    const a = { ...newAccount("401k", 0, 300_000), monthlyContribution: 2_000, employerMatch: 500 };
    const b = { ...newAccount("roth-ira", 1, 100_000), monthlyContribution: 1_000 };
    const base = setSavings(sample, (s) => ({ ...s, detail: "accounts", accounts: [a, b] }));
    expect(base.savings.monthlyContribution).toBe(3_500);
    const draft = withMonthlySaving(base, 6_000);
    const adopted = adoptScenario(base, draft, base);
    expect(adopted.savings.monthlyContribution).toBe(draft.savings.monthlyContribution);
    // An account edit recomputes the total from the accounts; the adopted saving must survive it.
    expect(syncTotals(adopted.savings).monthlyContribution).toBe(adopted.savings.monthlyContribution);
    expect(adopted.savings.accounts.reduce((t, x) => t + x.monthlyContribution + x.employerMatch, 0)).toBeCloseTo(6_000, 0);
    expect(adopted.savings.accounts[0].employerMatch).toBe(500);
  });

  it("copies only what the draft changed, and keeps everything done elsewhere since", () => {
    const base = samplePlan();
    const draft: Plan = { ...base, savings: { ...base.savings, monthlyContribution: 9_000 } };
    // Since the draft began: a decision recorded, a balance updated, automatic tax at a new rate.
    const now: Plan = {
      ...base,
      decisions: [{ id: "d1", key: "estate-documents", date: "2026-11-30", question: "q", choice: "update", choiceLabel: "u", recommended: null, reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: "", actions: [] }],
      savings: { ...base.savings, balance: 1_500_000 },
      assumptions: { ...base.assumptions, withdrawalTax: 0.123 },
    };
    const adopted = adoptScenario(now, draft, base);
    expect(adopted.savings.monthlyContribution).toBe(9_000);
    expect(adopted.savings.balance).toBe(1_500_000);
    expect(adopted.decisions).toHaveLength(1);
    expect(adopted.assumptions.withdrawalTax).toBe(0.123);
    expect(adopted.assumptions.withdrawalTaxAuto).toBe(true);
  });

  it("keeps life insurance added in the draft, and cover added on the plan since", () => {
    const base = samplePlan();
    const tried = { ...newPolicy(1), id: "tried", benefit: 300_000 };
    const since = { ...newPolicy(0), id: "since", benefit: 50_000 };
    const adopted = adoptScenario({ ...base, policies: [...base.policies, since] }, { ...base, policies: [...base.policies, tried] }, base);
    expect(adopted.policies.map((p) => p.id).sort()).toEqual([...base.policies.map((p) => p.id), "since", "tried"].sort());
  });

  it("takes the asset along when the draft left out the purchase that buys it", () => {
    const base = samplePlan();
    const draft: Plan = { ...base, goals: base.goals.filter((g) => g.id !== "g-nc-buy") };
    const adopted = adoptScenario(base, draft, base);
    expect(adopted.goals.some((g) => g.id === "g-nc-buy")).toBe(false);
    expect(adopted.assets.some((a) => a.id === "a-nc")).toBe(false);
    expect(adopted.goals.some((g) => g.asset === "a-nc")).toBe(false);
  });

  it("keeps income, assets and goals added since the draft began", () => {
    const base = samplePlan();
    const ss = base.income.find((i) => i.kind === "social-security")!;
    const draft: Plan = {
      ...base,
      income: base.income.map((i) => (i.id === ss.id && i.kind === "social-security" ? { ...i, claimAge: 70 } : i)),
      goals: base.goals.filter((g) => g.id !== "g-small"),
      assets: base.assets.map((a) => (a.id === "a-tampa" ? { ...a, sale: { when: { type: "freedom" } } } : a)),
    };
    const pension = { id: "i-new", kind: "other" as const, name: "", source: "pension" as const, payout: "yearly" as const, amount: 12_000, indexed: false, start: { type: "freedom" as const }, end: { type: "end" as const } };
    const rental = { ...base.assets[0], id: "a-new", name: "Rental", purchaseGoal: null };
    const trip = { ...base.goals[0], id: "g-new", asset: undefined };
    const now: Plan = { ...base, income: [...base.income, pension], assets: [...base.assets, rental], goals: [...base.goals, trip] };
    const adopted = adoptScenario(now, draft, base);
    expect(adopted.income.find((i) => i.id === ss.id && i.kind === "social-security")).toMatchObject({ claimAge: 70 });
    expect(adopted.income.some((i) => i.id === "i-new")).toBe(true);
    expect(adopted.assets.some((a) => a.id === "a-new")).toBe(true);
    expect(adopted.goals.some((g) => g.id === "g-new")).toBe(true);
    expect(adopted.goals.some((g) => g.id === "g-small")).toBe(false);
  });
});
