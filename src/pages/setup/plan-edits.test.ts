import { describe, expect, it } from "vitest";
import { project } from "../../engine";
import { samplePlan, type Plan } from "../../plan";
import { withoutPartner } from "./plan-edits";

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
