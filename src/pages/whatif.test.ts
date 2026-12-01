import { describe, expect, it } from "vitest";
import { samplePlan, type Plan } from "../plan";
import { adoptScenario } from "./WhatIfPage";

describe("adopting a What-if draft", () => {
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
});
