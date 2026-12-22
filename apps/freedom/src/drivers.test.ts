import { describe, expect, it } from "vitest";
import { drivers, moves, reach } from "./drivers";
import { project } from "@kumiren/engine";
import { difference, snap } from "./sensitivities";
import { samplePlan } from "@kumiren/engine/plan";

const today = new Date(2026, 10, 1);

describe("what the answers rest on", () => {
  const plan = samplePlan();
  const found = drivers(plan, today);

  it("lists only inputs that move an answer, the biggest mover first", () => {
    expect(found.length).toBeGreaterThan(2);
    expect(found.every((d) => moves(d.effect))).toBe(true);
    const sizes = found.map((d) => reach(d.effect));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it("tries each figure in the direction that hurts: costs up, everything else down", () => {
    const goal = found.find((d) => d.key.startsWith("goal:"));
    const savings = found.find((d) => d.figureKind === "savings");
    expect(goal?.tried).toBe("10% higher");
    expect(savings?.tried).toBe("10% lower");
    // More to pay for never makes the core holds in more markets, never makes the nest egg needed smaller, and costs more a year.
    expect(goal!.effect.needsHold).toBeLessThanOrEqual(0);
    expect(goal!.effect.needed).toBeGreaterThan(0);
    expect(goal!.effect.annualCost).toBeGreaterThan(0);
    // Less saved never makes the core hold in more markets, and leaves less at freedom.
    expect(savings!.effect.needsHold).toBeLessThanOrEqual(0);
    expect(savings!.effect.nestEgg).toBeLessThan(0);
  });

  it("leaves out life policies, which change the early-death check and not these answers", () => {
    expect(found.some((d) => d.figureKind === "policy")).toBe(false);
  });

  it("measures on the same market histories as the headline, so a difference is a difference in the number shown", () => {
    const headline = project(plan, { today, runs: 1000, skipEarliest: true });
    expect(snap(plan, today).needsHold).toBe(headline.odds.markets!.needsHold);
    expect(snap(plan, today).coreCoverage).toBe(headline.onPlan.coreCoverage);
    const base = snap(plan, today);
    const cheaper = snap({ ...plan, assumptions: { ...plan.assumptions, returnAfter: plan.assumptions.returnAfter - 0.01 } }, today);
    const sens = found.find((d) => d.key === "returnAfter")!;
    expect(sens.effect.needsHold).toBeCloseTo((cheaper.needsHold - base.needsHold) * 100, 6);
  });
});

describe("a difference between two answers", () => {
  const base = { coreCoverage: 0.5, needsHold: 0.7, monthly: 1000, nestEgg: 3e6, earliest: 24_400, depletion: null, annualCost: 2e5, needed: 6e6, income: 1e5 };

  it("reads funding and chances in points, and the earliest date in months", () => {
    const d = difference(base, { ...base, coreCoverage: 0.45, needsHold: 0.64, earliest: 24_406 });
    expect(d.coreCoverage).toBeCloseTo(-5, 9);
    expect(d.needsHold).toBeCloseTo(-6, 9);
    expect(d.earliest).toBe(6);
  });

  it("says when the earliest date slips out of reach, and says nothing when there was none", () => {
    expect(difference(base, { ...base, earliest: null }).earliest).toBe("none");
    expect(difference({ ...base, earliest: null }, { ...base, earliest: 24_406 }).earliest).toBeNull();
  });

  it("notes when the money starts to run out", () => {
    expect(difference(base, { ...base, depletion: 24_700 }).runsOut).toEqual({ was: null, now: 24_700 });
  });
});
