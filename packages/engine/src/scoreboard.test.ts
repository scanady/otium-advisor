import { describe, expect, it } from "vitest";
import { project } from "./engine.ts";
import { joinPlan, splitPlan } from "./household.ts";
import { normalizePlan, samplePlan, type Goal, type Plan } from "./plan.ts";
import { canFinish, extraOf, finishGoal, LEAVE, reopenGoal, scoresOf } from "./scoreboard.ts";

const TODAY = new Date(2026, 11, 26, 12);
const rich = (balance: number, more: Partial<Plan> = {}): Plan => { const p = samplePlan(); return { ...p, synthetic: false, savings: { ...p.savings, detail: "total", accounts: [], balance }, ...more } as Plan; };
const run = (p: Plan) => project(p, { today: TODAY, runs: 1000, skipEarliest: true });
const statuses = (p: Plan) => { const s = scoresOf(p, run(p), TODAY)!; return p.goals.filter((g) => s.has(g.id)).map((g) => s.get(g.id)!.status); };

describe("where each goal stands", () => {
  it("says nothing until the market runs are in", () => {
    const p = rich(5_000_000);
    expect(scoresOf(p, project(p, { today: TODAY, runs: 0, skipEarliest: true }), TODAY)).toBeNull();
  });
  it("calls everything on track with plenty, and nothing on track with nothing", () => {
    expect(new Set(statuses(rich(60_000_000)))).toEqual(new Set(["track"]));
    expect(statuses({ ...rich(0), savings: { ...rich(0).savings, monthlyContribution: 0 } })).not.toContain("track");
  });
  it("agrees with the plan and the worse market it is drawn from", () => {
    for (const balance of [2_000_000, 4_000_000, 6_000_000, 9_000_000]) {
      const p = rich(balance), r = run(p), scores = scoresOf(p, r, TODAY)!;
      const items = new Map(r.onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
      const worse = new Map(r.odds.markets!.worse.funding.map((f) => [f.id, f.funded]));
      for (const g of p.goals.filter((x) => x.priority !== "need" && !x.asset && scores.has(x.id) && !p.assets.some((a) => a.purchaseGoal === x.id))) {
        const want = items.get(g.id)! < 0.995 ? "short" : worse.get(g.id)! < 0.995 ? "risk" : "track";
        expect(scores.get(g.id)!.status, `${g.name} at ${balance}`).toBe(want);
      }
      if (r.onPlan.leaving) expect(scores.get(LEAVE)!.status === "short").toBe(r.onPlan.leaving.funded < 0.995);
    }
  });
  it("holds back 'on track' while a goal leans on saving nobody has seen", () => {
    const base = rich(1_000_000, { legacy: { mode: "spend", target: 0, countAssets: true } });
    const p = { ...base, savings: { ...base.savings, monthlyContribution: 200_000, confirmedContribution: 0 } };
    const scores = [...scoresOf(p, run(p), TODAY)!.values()];
    expect(scores.some((s) => s.status === "risk" && s.why === "saving")).toBe(true);
    const { confirmedContribution: _c, ...savings } = p.savings;
    expect([...scoresOf({ ...p, savings }, run({ ...p, savings }), TODAY)!.values()].some((s) => s.why === "saving")).toBe(false);
  });
});

describe("a goal that is done", () => {
  const trip: Goal = { ...samplePlan().goals[0], id: "g-once", name: "Anniversary trip", frequency: "once", amount: 400_000, asset: undefined, priority: "want" };
  const p = rich(3_000_000, { goals: [...samplePlan().goals, trip] });
  it("no longer costs the plan anything, survives saving, and can come back as it was", () => {
    expect(canFinish(p, trip)).toBe(true);
    const done = finishGoal(p, "g-once", "2026-12-20");
    expect(run(done).requirement.nestEgg).toBeLessThan(run(p).requirement.nestEgg);
    const { household, freedom } = splitPlan(JSON.parse(JSON.stringify(done)));
    const back = normalizePlan(joinPlan(household, freedom));
    expect(back.finished).toMatchObject([{ goal: { id: "g-once", name: "Anniversary trip", amount: 400_000 }, on: "2026-12-20" }]);
    const again = reopenGoal(back, "g-once");
    expect(again.finished).toEqual([]);
    expect(run(again).requirement.nestEgg).toBeCloseTo(run(p).requirement.nestEgg, 0);
  });
  it("isn't offered for what repeats, or for a home still to buy", () => {
    expect(canFinish(p, { ...trip, frequency: "recurring" })).toBe(false);
    for (const a of p.assets.filter((x) => x.purchaseGoal)) expect(canFinish(p, p.goals.find((g) => g.id === a.purchaseGoal)!)).toBe(false);
  });
  it("drops what can't be read rather than refusing the plan", () => {
    const bad = normalizePlan({ ...JSON.parse(JSON.stringify(p)), finished: [{ on: "x" }, 4, { goal: trip, on: "soon" }], extra: "yacht" });
    expect(bad.finished).toEqual([]);
    expect(bad.extra).toBeUndefined();
  });
});

describe("money beyond every goal", () => {
  it("is none while anything is short, or while saving isn't confirmed", () => {
    expect(extraOf(rich(1_000_000), run(rich(1_000_000)), TODAY)).toBeNull();
    const p = rich(20_000_000), waiting = { ...p, savings: { ...p.savings, monthlyContribution: 9_000, confirmedContribution: 1_000 } };
    expect(extraOf(waiting, run(waiting), TODAY)).toBeNull();
  });
  it("prices each use so that everything is still funded with a tenth in hand, and a little more isn't", () => {
    const p = rich(12_000_000);
    const extra = extraOf(p, run(p), TODAY)!;
    expect(extra.amount).toBeGreaterThan(0);
    const margin = (q: Plan) => { const r = project(q, { today: TODAY, runs: 0, skipEarliest: true }); return r.projectedAtFreedom / Math.max(r.onPlan.coreNestEgg, r.requirement.nestEgg); };
    for (const use of [extra.sooner, extra.spend]) expect(margin(use!.plan)).toBeGreaterThanOrEqual(1.1 - 1e-9);
    const more = { ...extra.spend!.plan, goals: extra.spend!.plan.goals.map((g) => (g.name === "Extra to enjoy" ? { ...g, amount: g.amount + 1_000 } : g)) };
    expect(margin(more)).toBeLessThan(1.1);
  });
});
