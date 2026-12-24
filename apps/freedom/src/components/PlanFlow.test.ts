import { describe, expect, it } from "vitest";
import { project } from "@kumiren/engine";
import { samplePlan, type Plan } from "@kumiren/engine/plan";
import { buildFlow, incomeBandLabel } from "./PlanFlow";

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

  it("protects things in the household's own cut order, so it agrees with Overview on what isn't funded", () => {
    const states = (cutOrder: Plan["cutOrder"]) => {
      const plan: Plan = { ...samplePlan(), cutOrder };
      const r = project(plan, { today, runs: 0, skipEarliest: true });
      const f = buildFlow(plan, r);
      const share = (u: string) => f.nodes.find((n) => n.id === u)!.funded!;
      for (const l of r.onPlan.layers.slice(1)) if (l.funded <= 0.005) expect(share(`u-${l.layer}`)).toBeCloseTo(0, 5);
      return { want: share("u-want"), legacy: share("u-legacy") };
    };
    const last = states(["wish", "want", "legacy"]);
    expect(last.legacy).toBeGreaterThan(last.want);
    const first = states(["wish", "legacy", "want"]);
    expect(first.want).toBeGreaterThan(first.legacy);
  });
});

describe("incomeBandLabel", () => {
  const month = (plan: Plan) => project(plan, { today, runs: 0, skipEarliest: true }).timeline.freedom;

  it("calls pay pay, not Social Security, when no Social Security is entered", () => {
    const plan = samplePlan();
    const noSs: Plan = { ...plan, income: plan.income.filter((i) => i.kind !== "social-security"), people: plan.people.map((p) => ({ ...p, workIncome: 90_000 })) };
    expect(incomeBandLabel(noSs, month(noSs))).toBe("Pay");
  });

  it("lists pay and Social Security when someone works past freedom and Social Security is entered", () => {
    const plan = samplePlan();
    const label = incomeBandLabel(plan, month(plan));
    expect(label).toBe("Pay and Social Security");
  });

  it("leaves pay out when nobody works after freedom", () => {
    const plan = samplePlan();
    const retired: Plan = { ...plan, people: plan.people.map((p) => ({ ...p, workIncome: 0 })) };
    expect(incomeBandLabel(retired, month(retired))).toBe("Social Security");
  });
});
