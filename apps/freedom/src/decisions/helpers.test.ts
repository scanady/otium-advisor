import { describe, expect, it } from "vitest";
import { blankPlan, samplePlan, type Goal, type Plan } from "@kumiren/engine/plan";
import { goalChanges, goalsAgainstPay, leaveOut, realityLine, trimWants } from "./helpers";

const today = new Date(2026, 11, 5);

/** A couple with $140,400 of take-home pay between them, planning to stop at 62, with the goals given. */
const couple = (goals: Partial<Goal>[]): Plan => {
  const b = blankPlan(today);
  return {
    ...b,
    people: [
      { ...b.people[0], name: "Sam", birthYear: 1974, workIncome: 80_400, retireAge: 62 },
      { ...b.people[1], name: "Riley", birthYear: 1976, workIncome: 60_000, retireAge: 62 },
    ],
    goals: goals.map((g, i) => ({ ...b.goals[0], id: `g${i}`, name: `Goal ${i}`, count: 1, frequency: "recurring", everyYears: 1, priority: "need", votes: [null, null], ...g })),
  };
};

describe("goals against pay", () => {
  it("says what the goals come to against what they live on now, once the goals are more than a tenth over", () => {
    const plan = couple([{ amount: 118_000 }, { amount: 24_000 }, { amount: 30_000, priority: "want" }]);
    expect(realityLine(plan)).toBe("Your goals come to $172,000 a year; the take-home pay you entered is about $140,000.");
    // Exactly a tenth over pay is not more than a tenth over.
    expect(realityLine(couple([{ amount: 154_000 }]))).toBeNull();
    expect(realityLine(couple([{ amount: 154_100 }]))).not.toBeNull();
  });

  it("says nothing when pay wasn't entered, or the goals fit inside it", () => {
    const noPay = couple([{ amount: 172_000 }]);
    expect(realityLine({ ...noPay, people: noPay.people.map((p) => ({ ...p, workIncome: 0 })) })).toBeNull();
    expect(realityLine(couple([{ amount: 90_000 }]))).toBeNull();
  });

  it("counts goals that repeat for the months they run in the first year of freedom, and leaves one-off costs and later goals out", () => {
    const plan = couple([
      { amount: 100_000 },
      // A one-off purchase is not a yearly cost.
      { amount: 350_000, frequency: "once" },
      // Every 8 years: $40,000 spread over each year.
      { amount: 40_000, everyYears: 8 },
      // Begins at 70: not running in the first year of freedom.
      { amount: 60_000, start: { type: "age", person: 0, age: 70 } },
    ]);
    expect(goalsAgainstPay(plan)).toBeNull();
    expect(goalsAgainstPay({ ...plan, people: plan.people.map((p) => ({ ...p, workIncome: 45_000 })) })).toEqual({ goals: 105_000, pay: 90_000 });
  });
});

describe("spending less", () => {
  const plan: Plan = {
    ...samplePlan(),
    goals: samplePlan().goals.map((g) => (g.id === "g-nc-run" ? { ...g, priority: "need" as const } : g)),
  };
  const amount = (p: Plan, id: string) => p.goals.find((g) => g.id === id)?.amount;

  it("trims only wants, to the whole dollar", () => {
    const next = trimWants(plan, 30);
    expect(amount(next, "g-big")).toBe(8_750);
    expect(amount(next, "g-nc-buy")).toBe(455_000);
    for (const g of plan.goals.filter((x) => x.priority !== "want")) expect(amount(next, g.id), g.id).toBe(g.amount);
  });

  it("leaves out a purchase with what it buys, but never takes a need with it: the goal stays at nothing instead", () => {
    // Here the upkeep of the retreat is a need, so removing the purchase would remove it too.
    const next = leaveOut(plan, ["g-nc-buy"]);
    expect(next.goals.find((g) => g.id === "g-nc-buy")?.amount).toBe(0);
    expect(amount(next, "g-nc-run")).toBe(16_000);
    // Where nothing needed rides on it, the purchase and its asset go.
    const plain = leaveOut(samplePlan(), ["g-nc-buy"]);
    expect(plain.goals.some((g) => g.id === "g-nc-buy" || g.id === "g-nc-run")).toBe(false);
    expect(plain.assets.some((a) => a.id === "a-nc")).toBe(false);
  });

  it("names each goal a change touches, with what it was and what it becomes, the biggest cut first", () => {
    const text = goalChanges(plan, trimWants(plan, 30));
    expect(text).toBe("NC mountain retreat purchase from $650,000 to $455,000; Big trips from $25,000 a year to $17,500 a year");
    expect(goalChanges(plan, leaveOut(samplePlan(), ["g-big"]))).toBe("Big trips left out ($25,000 a year)");
    expect(goalChanges(plan, plan)).toBe("");
  });
});
