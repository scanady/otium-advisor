import { describe, expect, it } from "vitest";
import { availableLevers } from "./engine";
import { costWords } from "./goaltext";
import { initial, nameOf } from "./people";
import { ASSUMPTION_PRESETS, blankPlan, placeholderBirthYear, samplePlan, type Goal } from "./plan";
import { matchingPreset } from "./presets";
import { birthYearOk } from "./pages/setup/shared";
import { alignment, votePrompt, votesDiffer } from "./votes";

const goal = (votes: Goal["votes"]): Goal => ({ ...samplePlan().goals[0], votes });

describe("matchingPreset", () => {
  it("finds the preset the market numbers equal, whatever the tax and fees", () => {
    for (const pr of ASSUMPTION_PRESETS) {
      const a = { ...samplePlan().assumptions, ...pr.values, fees: 0.01, withdrawalTax: 0.2 };
      expect(matchingPreset(a)?.id).toBe(pr.id);
    }
  });

  it("is undefined once a market number is changed by hand", () => {
    const a = { ...samplePlan().assumptions, ...ASSUMPTION_PRESETS[1].values };
    expect(matchingPreset({ ...a, returnAfter: a.returnAfter + 0.001 })).toBeUndefined();
  });
});

describe("names", () => {
  it("falls back to a position when someone has not given a name", () => {
    expect(nameOf({ name: "  " }, 1)).toBe("Person 2");
    expect(nameOf({ name: " Sam " }, 0)).toBe("Sam");
    expect(initial("  sam", 0)).toBe("S");
    expect(initial("", 1)).toBe("2");
  });
});

describe("two people's answers", () => {
  it("is open until both have answered, then agree or differ", () => {
    expect(alignment(goal([null, null]), true)).toBe("open");
    expect(alignment(goal(["need", null]), true)).toBe("open");
    expect(alignment(goal(["need", "need"]), true)).toBe("agree");
    expect(alignment(goal(["need", "want"]), true)).toBe("differ");
    expect(alignment(goal(["need", "want"]), false)).toBe("open");
  });

  it("counts a skip against a priority as a difference", () => {
    expect(votesDiffer(goal(["skip", "wish"]))).toBe(true);
    expect(votesDiffer(goal(["skip", "skip"]))).toBe(false);
  });

  it("starts the talk from whoever leans further", () => {
    expect(votePrompt("need", "want", ["Ann", "Bo"])).toMatch(/^For Ann this is a need/);
    expect(votePrompt("wish", "skip", ["Ann", "Bo"])).toMatch(/^Bo would leave this out and Ann calls it a wish/);
    expect(votePrompt("want", "wish", ["Ann", "Bo"])).toMatch(/^Ann would pay for this before Bo would/);
  });
});

describe("costWords", () => {
  it("says a recurring goal in one line", () => {
    const g: Goal = { ...samplePlan().goals[0], amount: 12_500, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 } };
    const people = [{ ...samplePlan().people[0], name: "Alex" }];
    expect(costWords(g, people)).toBe("$12,500.00 × 2 a year from freedom until Alex is 85");
  });
});

describe("today comes from the caller", () => {
  it("sets a blank plan's stand-in birth year and what a typed year may be", () => {
    const today = new Date(2030, 5, 1);
    expect(blankPlan(today).people.every((p) => p.birthYear === placeholderBirthYear(today))).toBe(true);
    expect(placeholderBirthYear(today)).toBe(1985);
    expect(birthYearOk("2012", today)).toBe(true);
    expect(birthYearOk("2013", today)).toBe(false);
    expect(birthYearOk("1919", today)).toBe(false);
    expect(birthYearOk("19", today)).toBe(false);
  });

  it("dates the downsize move from the date given, not from the clock", () => {
    const plan = samplePlan();
    const label = (today: Date) => availableLevers(plan, today).find((l) => l.id === "downsize")?.label;
    const now = label(new Date(2026, 10, 1));
    const later = label(new Date(2070, 0, 1));
    expect(now).toBeDefined();
    expect(later).toBeDefined();
    expect(later).not.toBe(now);
  });
});
