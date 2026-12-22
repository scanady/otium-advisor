import { describe, expect, it } from "vitest";
import { samplePlan } from "@kumiren/engine/plan";
import { planThroughMin, retireAgeMax } from "./PlanThroughField";

describe("plan-through age minimum", () => {
  const person = { ...samplePlan().people[0], birthYear: 1950, birthMonth: 6 };

  it("is the year after the age reached today", () => {
    expect(planThroughMin(person, new Date(2026, 11, 1))).toBe(77); // 76 and a half
    expect(planThroughMin(person, new Date(2026, 5, 1))).toBe(77); // exactly 76
  });

  it("stays at 60 for someone young, and never exceeds the field's top", () => {
    expect(planThroughMin({ ...person, birthYear: 2000 }, new Date(2026, 11, 1))).toBe(60);
    expect(planThroughMin({ ...person, birthYear: 1890 }, new Date(2026, 11, 1))).toBe(120);
  });
});

describe("retire-age slider maximum", () => {
  const person = { ...samplePlan().people[0], lifeExpectancy: 70, retireAge: 60 };
  it("stops a step short of the plan-through age, and at 75 otherwise", () => {
    expect(retireAgeMax(person, 0.25, person.retireAge)).toBe(69.75);
    expect(retireAgeMax({ ...person, lifeExpectancy: 95 }, 0.25, 60)).toBe(75);
  });
  it("still reaches an age already past it, so the slider can show it", () => {
    expect(retireAgeMax({ ...person, retireAge: 72 }, 0.25, 72)).toBe(72);
  });
});
