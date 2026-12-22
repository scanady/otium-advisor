import { describe, expect, it } from "vitest";
import { project } from "@kumiren/engine";
import { normalizePlanReporting } from "@kumiren/engine/plan";
import { HOUSEHOLDS } from "./households";

const today = new Date(2026, 11, 2);

/** Every number in a result, however deep. */
function nonFinite(v: unknown, path = "result"): string[] {
  if (typeof v === "number") return Number.isFinite(v) ? [] : [`${path}=${v}`];
  if (Array.isArray(v)) return v.flatMap((x, i) => nonFinite(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => nonFinite(x, `${path}.${k}`));
  return [];
}

describe("test households", () => {
  it("are listed once each, with a description", () => {
    expect(new Set(HOUSEHOLDS.map((h) => h.id)).size).toBe(HOUSEHOLDS.length);
    expect(HOUSEHOLDS.every((h) => h.description.length > 0)).toBe(true);
  });

  for (const h of HOUSEHOLDS) {
    it(`${h.id} loads with no repairs and projects without NaN`, () => {
      const saved = JSON.parse(JSON.stringify(h.plan(today)));
      const { plan, repairs } = normalizePlanReporting(saved);
      expect(repairs).toEqual([]);
      expect(nonFinite(project(plan, { today, runs: 50, skipEarliest: true }))).toEqual([]);
    });
  }
});

describe("a plan that runs short is priced with the tax a funded plan pays", () => {
  const today = new Date(2026, 11, 5);
  for (const id of ["sample", "underfunded", "single"]) {
    it(`${id}: lower returns while saving never make the plan look better`, () => {
      const base = HOUSEHOLDS.find((h) => h.id === id)!.plan(today);
      const at = (d: number) => project({ ...base, assumptions: { ...base.assumptions, returnBefore: base.assumptions.returnBefore + d } }, { today, runs: 0 });
      const steps = [0.01, 0.005, 0, -0.005, -0.01, -0.015, -0.02].map(at);
      for (let i = 1; i < steps.length; i++) {
        expect(steps[i].fundedRatio).toBeLessThan(steps[i - 1].fundedRatio);
        expect(steps[i].requiredMonthly!).toBeGreaterThan(steps[i - 1].requiredMonthly!);
      }
    });
  }
});
