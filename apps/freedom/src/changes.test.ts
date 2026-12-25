import { samplePlan } from "@kumiren/engine/plan";
import { describe, expect, it } from "vitest";
import { asksOf } from "./changes";

const plan = samplePlan();
const later = (years: number[]) => ({ ...plan, people: plan.people.map((p, i) => ({ ...p, retireAge: p.retireAge + (years[i] ?? 0) })) });

describe("what a change asks of you, in one line", () => {
  it("says years of work together when they are the same, and by name when they aren't", () => {
    expect(asksOf(plan, later([1, 1]))).toBe("You both work 1 year longer");
    expect(asksOf(plan, later([0, 2]))).toBe("Jordan works 2 years longer");
    expect(asksOf(plan, later([-1, -1]))).toBe("You both work 1 year less");
  });

  it("adds the saving and what goes from the goals", () => {
    const less = { ...later([7.5, 7.5]), savings: { ...plan.savings, monthlyContribution: plan.savings.monthlyContribution + 3_400 }, goals: plan.goals.map((g, i) => (i < 2 ? { ...g, amount: g.amount / 2 } : g)) };
    expect(asksOf(plan, less)).toBe(`You both work 7½ years longer, save $10,900 a month ($3,400 more) and spend less on Everyday living, as today and Tampa residence upkeep (about $57,000 a year less)`);
    expect(asksOf(plan, { ...plan, goals: plan.goals.slice(1) })).toBe(`Leave out ${plan.goals[0].name} (about $90,000 a year less)`);
  });

  it("says nothing when it asks none of these", () => expect(asksOf(plan, plan)).toBeNull());
});
