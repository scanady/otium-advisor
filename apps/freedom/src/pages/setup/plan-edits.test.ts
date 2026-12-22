import { describe, expect, it } from "vitest";
import { project } from "@kumiren/engine";
import { samplePlan, type Plan } from "@kumiren/engine/plan";
import { goalsCost, takeHomePay, withoutPartner } from "./plan-edits";

const today = new Date(2026, 5, 1);

describe("withoutPartner", () => {
  it("leaves nothing pointing at the second person", () => {
    const base = samplePlan();
    const p: Plan = {
      ...base,
      savings: { ...base.savings, accounts: base.savings.accounts.map((a, i) => (i === 0 ? { ...a, owner: 1 } : a)) },
      assets: base.assets.map((a, i) => (i === 0 ? { ...a, owner: 1, sale: { when: { type: "retire", person: 1 } } } : a)),
      tax: { ...base.tax, homes: [{ state: "FL", from: null }, { state: "NC", from: { type: "all-retired" } }] },
      policies: [{ id: "x", name: "", insured: 0, kind: "term", benefit: 1, premium: 1, ends: { type: "age", person: 1, age: 70 } }],
    };
    const q = withoutPartner(p);
    expect(q.people).toHaveLength(1);
    expect(q.savings.accounts.every((a) => a.owner !== 1)).toBe(true);
    expect(q.assets[0].owner).toBe(0);
    expect(q.assets[0].sale?.when).toEqual({ type: "freedom" });
    expect(q.tax.homes[1].from).toEqual({ type: "freedom" });
    expect(q.policies[0].ends).toEqual({ type: "age", person: 0, age: 70 });
    expect(JSON.stringify(q)).not.toMatch(/"(person|owner|insured)":1/);
    expect(Number.isFinite(project(q, { today, runs: 0, skipEarliest: true }).fundedRatio)).toBe(true);
  });
});

describe("goalsCost", () => {
  it("counts repeating goals per year and keeps one-offs apart", () => {
    const [g] = samplePlan().goals;
    const goals = [
      { ...g, amount: 120_000, count: 1, frequency: "recurring" as const, everyYears: 1 },
      { ...g, amount: 30_000, count: 2, frequency: "recurring" as const, everyYears: 3 },
      { ...g, amount: 5_000, count: 2, frequency: "once" as const },
      { ...g, amount: 0, frequency: "recurring" as const },
    ];
    expect(goalsCost(goals)).toEqual({ yearly: 140_000, oneOff: 10_000 });
  });
});

describe("takeHomePay", () => {
  it("adds both people and rounds to a thousand", () => {
    const [a, b] = samplePlan().people;
    expect(takeHomePay([{ ...a, workIncome: 60_400 }, { ...b, workIncome: 125_300 }])).toBe(186_000);
    expect(takeHomePay([{ ...a, workIncome: 0 }])).toBe(0);
  });
});
