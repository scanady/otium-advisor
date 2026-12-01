import { describe, expect, it } from "vitest";
import { project } from "../engine";
import { samplePlan, type Plan } from "../plan";
import { buildFlow } from "./PlanFlow";

const today = new Date(2026, 10, 1);
const sum = (xs: { value: number }[]) => xs.reduce((a, x) => a + x.value, 0);

describe("buildFlow", () => {
  for (const mode of ["spend", "target", "preserve"] as const) {
    it(`balances sources and uses, and every link fits its nodes (${mode})`, () => {
      const plan: Plan = { ...samplePlan(), legacy: { mode, target: 1_000_000, countAssets: true } };
      const f = buildFlow(plan, project(plan, { today, runs: 0, skipEarliest: true }));
      const col = (c: number) => f.nodes.filter((n) => n.col === c);
      expect(sum(col(0))).toBeCloseTo(sum(col(1)), 0);
      for (const n of f.nodes) {
        const out = sum(f.links.filter((l) => l.source === n.id));
        const inn = sum(f.links.filter((l) => l.target === n.id));
        if (n.col === 0) expect(out).toBeCloseTo(n.value, 0);
        if (n.col === 2) expect(inn).toBeCloseTo(n.value, 0);
        if (n.col === 1) expect(inn).toBeCloseTo(n.value, 0);
      }
    });
  }

  it("puts the shortfall on the last layers, never on built-in costs while wants are unfunded", () => {
    const plan = samplePlan();
    const f = buildFlow(plan, project(plan, { today, runs: 0, skipEarliest: true }));
    const shortTo = f.links.filter((l) => l.kind === "shortfall").map((l) => l.target);
    expect(shortTo).not.toContain("u-base");
    expect(shortTo).toContain("u-wish");
  });
});
