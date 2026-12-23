import { describe, expect, it } from "vitest";
import { answerOf, project, type AnswerLayer, type Result } from "./engine.ts";
import { normalizePlan, normalizePlanReporting, samplePlan, type CutLayer, type Goal, type Plan } from "./plan.ts";

const today = new Date(2026, 10, 1);

/**
 * One person freed today, no income, no returns, no tax: every figure is worked by hand. Needs
 * cost $2,000 a month, wants $1,000 and wishes $500 for as long as freedom lasts (N months).
 */
function bare(patch: Partial<Plan> = {}): { plan: Plan; months: number } {
  const p = samplePlan();
  const base: Plan = {
    ...p,
    people: [{ ...p.people[0], birthYear: 1966, birthMonth: 11, lifeExpectancy: 95, retireAge: 60, workIncome: 0 }],
    savings: { ...p.savings, balance: 0, monthlyContribution: 0 },
    assets: [],
    policies: [],
    income: [],
    baseline: p.baseline.map((b) => ({ ...b, enabled: false })),
    assumptions: { ...p.assumptions, returnBefore: 0, returnAfter: 0, withdrawalTax: 0, withdrawalTaxAuto: false, fees: 0 },
    legacy: { mode: "target", target: 100_000, countAssets: false },
    goals: [spend("need", 2_000), spend("want", 1_000), spend("wish", 500)],
    ...patch,
  };
  const r = project(base, { today, runs: 0 });
  return { plan: base, months: r.timeline.end - r.timeline.freedom };
}

const spend = (priority: Goal["priority"], monthly: number, id = priority as string): Goal => ({
  ...samplePlan().goals[0],
  id,
  name: id,
  priority,
  amount: monthly * 12,
  count: 1,
  frequency: "recurring",
  everyYears: 1,
  start: { type: "freedom" },
  end: { type: "end" },
  asset: undefined,
});

const withMoney = (plan: Plan, balance: number): Plan => ({ ...plan, savings: { ...plan.savings, balance } });
const layersOf = (r: Result) => r.onPlan.layers.map((l) => [l.layer, Math.round(l.funded * 1000) / 1000]);

describe("the cut order", () => {
  it("funds needs, then what you leave, then wants, then wishes by default", () => {
    const { plan, months: N } = bare();
    expect(plan.cutOrder).toEqual(["wish", "want", "legacy"]);
    // Needs and the $100,000 to leave, and half the wants.
    const r = project(withMoney(plan, 2_000 * N + 100_000 + 500 * N), { today, runs: 0 });
    expect(layersOf(r)).toEqual([["needs", 1], ["legacy", 1], ["want", 0.5], ["wish", 0]]);
    expect(r.onPlan.firstCut).toMatchObject({ id: "wish", funded: 0 });
    expect(r.onPlan.coreCoverage).toBeCloseTo((2_000 * N + 100_000 + 500 * N) / (3_000 * N + 100_000), 9);
    expect(r.onPlan.wishes).toMatchObject({ layer: "wish", funded: 0 });
    // What each layer needs on top of the ones above it, and all of them together.
    expect(r.onPlan.layers.map((l) => [l.layer, l.need, l.slice])).toEqual([
      ["needs", 2_000 * N, 2_000 * N],
      ["legacy", 2_000 * N + 100_000, 100_000],
      ["want", 3_000 * N + 100_000, 1_000 * N],
      ["wish", 3_500 * N + 100_000, 500 * N],
    ]);
  });

  it("follows a household's own order", () => {
    const { plan, months: N } = bare();
    // Wants cut first: what you leave and the wishes are paid before them.
    const wantsFirst = project(withMoney({ ...plan, cutOrder: ["want", "wish", "legacy"] }, 2_000 * N + 100_000 + 500 * N + 250 * N), { today, runs: 0 });
    expect(layersOf(wantsFirst)).toEqual([["needs", 1], ["legacy", 1], ["wish", 1], ["want", 0.25]]);
    expect(wantsFirst.onPlan.firstCut).toMatchObject({ id: "want", funded: 0.25 });
    // What you leave cut first: wants and wishes are paid before it.
    const leaveFirst = project(withMoney({ ...plan, cutOrder: ["legacy", "wish", "want"] }, 2_000 * N + 1_000 * N + 250 * N), { today, runs: 0 });
    expect(layersOf(leaveFirst)).toEqual([["needs", 1], ["want", 1], ["wish", 0.5], ["legacy", 0]]);
    expect(leaveFirst.onPlan.firstCut).toMatchObject({ kind: "leave", funded: 0 });
  });

  it("never cuts needs: with too little for them, every layer above is unfunded and the core is short", () => {
    const { plan, months: N } = bare();
    const r = project(withMoney(plan, 1_000 * N), { today, runs: 0 });
    expect(layersOf(r)).toEqual([["needs", 0.5], ["legacy", 0], ["want", 0], ["wish", 0]]);
    expect(r.onPlan.coreCoverage).toBeCloseTo((1_000 * N) / (3_000 * N + 100_000), 9);
  });
});

/** The market side of the answer. */
const marketsOf = (plan: Plan, runs = 1000) => answerOf(project(plan, { today, runs, skipEarliest: true })).markets!;
const PAY: (AnswerLayer | null)[] = [null, "needs", "legacy", "want", "wish"];

describe("within a layer", () => {
  it("funds goals in the household's listed order, so the last listed is cut first", () => {
    const { plan, months: N } = bare({ goals: [spend("need", 2_000), spend("want", 1_000, "first"), spend("want", 1_000, "second"), spend("wish", 500)] });
    const r = project(withMoney(plan, 2_000 * N + 100_000 + 1_000 * N + 500 * N), { today, runs: 0 });
    const wants = r.onPlan.layers.find((l) => l.layer === "want")!;
    expect(wants.items.map((i) => [i.id, Math.round(i.funded * 1000) / 1000])).toEqual([["first", 1], ["second", 0.5]]);
    expect(r.onPlan.firstCut).toMatchObject({ id: "wish" });
    const listedBackwards = project(withMoney({ ...plan, goals: [plan.goals[0], plan.goals[2], plan.goals[1], plan.goals[3]] }, 2_000 * N + 100_000 + 1_000 * N + 500 * N), { today, runs: 0 });
    expect(listedBackwards.onPlan.layers.find((l) => l.layer === "want")!.items.map((i) => [i.id, Math.round(i.funded * 1000) / 1000])).toEqual([["second", 1], ["first", 0.5]]);
  });

  it("names what a market cuts in cut order, never funding a goal while one listed before it is cut", () => {
    const { plan, months: N } = bare({ goals: [spend("need", 2_000), spend("want", 1_000, "first"), spend("want", 1_000, "second"), spend("wish", 500)] });
    let split = 0;
    for (const money of [2_500, 3_000, 3_500, 4_000, 4_500, 5_000].map((k) => k * N * 0.9 + 100_000)) {
      const { worse, better } = marketsOf(withMoney(plan, money));
      for (const pick of [worse, better]) {
        const funded = (id: string) => pick.funding.find((x) => x.id === id)!.funded;
        // Pay order is the household's: needs, what you leave, first, second, wish.
        expect(pick.funding.map((x) => x.id)).toEqual(["need", "@leave", "first", "second", "wish"]);
        expect(funded("second")).toBeLessThanOrEqual(funded("first"));
        expect(funded("wish")).toBeLessThanOrEqual(funded("second"));
        // Cuts run from the last paid to the first.
        const order = ["wish", "second", "first", "@leave"];
        expect(pick.cuts.map((c) => c.id)).toEqual(order.filter((id) => funded(id) < 1));
        if (funded("first") === 1 && funded("second") === 0) split++;
      }
    }
    expect(split).toBeGreaterThan(0);
  });
});

describe("without market histories", () => {
  it("still answers on the plan, and the same way as with them", () => {
    const { plan, months: N } = bare();
    const money = withMoney(plan, 3_000 * N + 100_000);
    const steady = project(money, { today, runs: 0 });
    expect(steady.odds.markets).toBeNull();
    expect(steady.onPlan.coreCoverage).toBeCloseTo(1, 9);
    expect(project(money, { today, runs: 200, skipEarliest: true }).onPlan).toEqual(steady.onPlan);
  });
});

describe("the market picks", () => {
  const { plan, months: N } = bare({ goals: [spend("need", 2_000), spend("want", 1_000), spend("wish", 500)] });
  const rich = withMoney(plan, 3_500 * N * 1.5 + 100_000);

  it("are single histories at the 10th and 75th percentile of the ranking, in the dot grid", () => {
    const m = marketsOf(rich);
    expect(m.runs).toBe(1000);
    expect(m.dots).toHaveLength(100);
    for (const pick of [m.worse, m.better]) {
      expect(Number.isInteger(pick.run) && pick.run >= 0 && pick.run < 1000).toBe(true);
      // A real history funds a goal or doesn't: nothing is a blend of percentiles.
      expect(pick.funding.filter((x) => x.kind === "goal").every((x) => x.funded === 0 || x.funded === 1)).toBe(true);
      expect(m.dots[pick.dot]).toMatchObject({ run: pick.run, reached: pick.reached, core: pick.core });
    }
    // The dots run worst to best.
    const rank = m.dots.map((d) => PAY.indexOf(d.reached));
    expect(rank).toEqual([...rank].sort((a, b) => a - b));
    // Share of dots strictly worse than the pick, and worse or equal: the pick's percentile sits between.
    for (const [pick, q] of [[m.worse, 0.1], [m.better, 0.75]] as const) {
      const r = PAY.indexOf(pick.reached);
      expect(rank.filter((x) => x < r).length / 100).toBeLessThanOrEqual(q + 0.02);
      expect(rank.filter((x) => x <= r).length / 100).toBeGreaterThanOrEqual(q - 0.02);
    }
    expect(PAY.indexOf(m.worse.reached)).toBeLessThanOrEqual(PAY.indexOf(m.better.reached));
    expect(m.plannedDot).toBeGreaterThanOrEqual(m.worse.dot);
    expect(m.plannedDot).toBeLessThanOrEqual(m.better.dot);
  });

  it("report what a better market adds, as goals that are not fully funded on plan", () => {
    // Funded to the core on plan, short of the wish; the better market funds the wish too.
    const short = withMoney(plan, 3_000 * N + 100_000 + 200 * N);
    const onPlan = project(short, { today, runs: 0 }).onPlan;
    expect(onPlan.firstCut).toMatchObject({ id: "wish" });
    const { better, worse } = marketsOf(short);
    for (const a of better.adds) expect(onPlan.layers.flatMap((l) => l.items).find((i) => i.id === a.id)!.funded).toBeLessThan(1);
    expect(better.adds.map((a) => a.id)).toContain("wish");
    expect(worse.adds.map((a) => a.id)).not.toContain("wish");
  });
});

describe("the chance figure", () => {
  const { plan, months: N } = bare();
  const money = withMoney(plan, 3_000 * N * 1.1 + 100_000);

  it("counts histories where built-in costs, needs, wants and what you leave all hold, never wishes", () => {
    const m = marketsOf(money);
    const withoutWishes = project({ ...money, goals: money.goals.filter((g) => g.priority !== "wish") }, { today, runs: 1000, skipEarliest: true }).odds;
    // Everything but wishes funded to the end with the amount to leave still there.
    expect(m.coreHolds).toBe(withoutWishes.markets!.coreHolds);
    expect(m.coreHolds).toBeGreaterThan(0);
    expect(m.coreHolds).toBeLessThan(1);
    expect(m.dots.filter((d) => d.core).length).toBeGreaterThanOrEqual(Math.round(m.coreHolds * 100) - 3);
    expect(m.dots.filter((d) => d.core).length).toBeLessThanOrEqual(Math.round(m.coreHolds * 100) + 3);
  });

  it("counts needs for the worse-market bar on their own", () => {
    const m = marketsOf(money);
    const needsOnly = project({ ...money, goals: money.goals.filter((g) => g.priority === "need") }, { today, runs: 1000, skipEarliest: true }).odds;
    expect(m.needsHold).toBe(needsOnly.needsLast);
    expect(m.needsHold).toBe(project(money, { today, runs: 1000, skipEarliest: true }).odds.needsLast);
    expect(m.needsHold).toBeGreaterThanOrEqual(m.coreHolds);
  });

  it("adds what you leave only when you chose a set amount or to keep the savings", () => {
    const spendAll = { ...money, legacy: { mode: "spend" as const, target: 100_000, countAssets: false } };
    const spent = project(spendAll, { today, runs: 1000, skipEarliest: true });
    expect(spent.onPlan.leave).toBe(0);
    expect(spent.onPlan.layers.find((l) => l.layer === "legacy")!.items).toEqual([]);
    // The target left in the plan changes nothing once it's spent.
    expect(project({ ...spendAll, legacy: { ...spendAll.legacy, target: 5_000_000 } }, { today, runs: 0 }).onPlan.coreNestEgg).toBe(spent.onPlan.coreNestEgg);
    const target = project(money, { today, runs: 1000, skipEarliest: true });
    expect(target.onPlan.coreNestEgg).toBeCloseTo(spent.onPlan.coreNestEgg + 100_000, 6);
    expect(target.onPlan.leave).toBe(100_000);
    expect(spent.odds.markets!.coreHolds).toBeGreaterThan(target.odds.markets!.coreHolds);
    // Keeping the savings intact counts too.
    const keep = project({ ...money, legacy: { mode: "preserve", target: 0, countAssets: false } }, { today, runs: 0 });
    expect(keep.onPlan.leave).toBe(keep.requirement.nestEgg);
    expect(keep.onPlan.layers.find((l) => l.layer === "legacy")!.items).toHaveLength(1);
  });
});

describe("the spending guardrail", () => {
  it("counts a history that trimmed as cut, though the money lasts", () => {
    const { plan, months: N } = bare();
    const money = withMoney(plan, 3_000 * N * 1.25 + 100_000);
    const none = project(money, { today, runs: 1000, skipEarliest: true });
    const guarded = project({ ...money, investing: { ...money.investing, guardrail: { behind: 0.1, cut: 0.5 } } }, { today, runs: 1000, skipEarliest: true });
    expect(guarded.odds.cutShare).toBeGreaterThan(0);
    // Trimming makes the money last more often ...
    expect(guarded.odds.needsLast).toBeGreaterThanOrEqual(none.odds.needsLast);
    // ... but a history that trimmed is not fully funded.
    expect(guarded.odds.markets!.coreHolds).toBeLessThan(none.odds.markets!.coreHolds);
    // Needs are never trimmed.
    expect(guarded.odds.markets!.needsHold).toBe(none.odds.markets!.needsHold);
  });
});

describe("a saved plan", () => {
  const saved = (patch: object) => JSON.parse(JSON.stringify({ ...samplePlan(), ...patch }));

  it("carries the old needs bar over as the worse-market needs bar", () => {
    const { objective, ...rest } = saved({});
    const old = { ...rest, objective: { needsSafe: 0.9, maxMonthlySaving: 3_000 } };
    const { plan, repairs } = normalizePlanReporting(old);
    expect(plan.objective).toMatchObject({ needsHold: 0.9, maxMonthlySaving: 3_000 });
    expect("needsSafe" in plan.objective).toBe(false);
    expect(repairs).toEqual([]);
    expect(normalizePlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
    expect(objective.needsHold).toBe(0.85);
  });

  it("repairs a bar that can't be used, as it did before", () => {
    const { repairs, plan } = normalizePlanReporting(saved({ objective: { needsSafe: 7 } }));
    expect(plan.objective.needsHold).toBe(0.85);
    expect(repairs.map((r) => r.what)).toEqual(["Savings objective: needs safe"]);
  });

  it("starts with the default cut order when none was saved", () => {
    const { cutOrder, ...rest } = saved({});
    expect(cutOrder).toEqual(["wish", "want", "legacy"]);
    const { plan, repairs } = normalizePlanReporting(rest);
    expect(plan.cutOrder).toEqual(["wish", "want", "legacy"]);
    expect(repairs).toEqual([]);
  });

  it("keeps a household's order", () => {
    const order: CutLayer[] = ["legacy", "wish", "want"];
    const { plan, repairs } = normalizePlanReporting(saved({ cutOrder: order }));
    expect(plan.cutOrder).toEqual(order);
    expect(repairs).toEqual([]);
  });

  it("repairs an order that leaves a layer out, repeats one or names one that doesn't exist, and says so", () => {
    for (const [bad, fixed] of [
      [["want"], ["want", "wish", "legacy"]],
      [["want", "want", "legacy"], ["want", "legacy", "wish"]],
      [["need", "legacy", "wish", "want"], ["legacy", "wish", "want"]],
      [[], ["wish", "want", "legacy"]],
    ] as const) {
      const { plan, repairs } = normalizePlanReporting(saved({ cutOrder: bad }));
      expect(plan.cutOrder).toEqual(fixed);
      expect(repairs).toEqual([{ what: "Cut order", was: bad.join(", "), now: fixed.join(", "), unit: "text" }]);
    }
    expect(normalizePlanReporting(saved({ cutOrder: "wish" })).plan.cutOrder).toEqual(["wish", "want", "legacy"]);
  });
});

describe("what you leave when it is cut first", () => {
  it("is what's left once the cuttable layers it can't fund are cut, not zero", () => {
    const { plan, months: N } = bare({ cutOrder: ["legacy", "wish", "want"] });
    // Needs fit with $50,000 to spare, which is too little for any want; $100,000 was the aim.
    const { worse, better } = marketsOf(withMoney({ ...plan, assumptions: { ...plan.assumptions, volatilityBefore: 0, volatilityAfter: 0 } }, 2_000 * N + 50_000));
    for (const p of [worse, better]) {
      expect(p.reached).toBe("needs");
      expect(p.leave).toMatchObject({ amount: 50_000, planned: 100_000, funded: 0.5 });
      expect(p.funding.find((x) => x.id === "@leave")!.funded).toBe(0.5);
      // Cut in the household's order: what you leave first, then the wish, then the want.
      expect(p.cuts.map((c) => c.id)).toEqual(["@leave", "wish", "want"]);
    }
  });
});

describe("where the first cut bites", () => {
  /** No swings at all: every market history is the steady path, so the month is worked by hand. */
  const calm = (patch: Partial<Plan> = {}) => {
    const { plan, months: N } = bare(patch);
    return { plan: { ...plan, assumptions: { ...plan.assumptions, volatilityBefore: 0, volatilityAfter: 0 } }, N };
  };
  const first = (plan: Plan) => {
    const r = project(plan, { today, runs: 100, skipEarliest: true });
    return { freedom: r.timeline.freedom, end: r.timeline.end, picks: [r.odds.markets!.worse, r.odds.markets!.better] };
  };

  it("is the first month the plan as asked can't be paid, which is when the lowest layer is cut", () => {
    const { plan, N } = calm();
    // Needs, what you leave, and half the wants: every month costs $3,500 with wishes in, so the money runs short then, and wishes go first.
    const wants = 2_500 * N + 100_000 + 7;
    const a = first(withMoney(plan, wants));
    for (const p of a.picks) {
      expect(p.cuts.map((c) => c.id)).toEqual(["wish", "want"]);
      expect(p.cutsFrom).toBe(a.freedom + Math.floor(wants / 3_500));
    }
    // Needs, what you leave and wants, and half the wishes.
    const wishes = 3_250 * N + 100_000 + 7;
    const b = first(withMoney(plan, wishes));
    for (const p of b.picks) {
      expect(p.cuts.map((c) => c.id)).toEqual(["wish"]);
      expect(p.cutsFrom).toBe(b.freedom + Math.floor(wishes / 3_500));
    }
  });

  it("is the last month when only what you leave falls short, and null when nothing is cut", () => {
    const { plan, N } = calm({ cutOrder: ["legacy", "wish", "want"] });
    // Everything is paid for to the end, but not the $100,000 to leave.
    const a = first(withMoney(plan, 3_500 * N + 50_000));
    for (const p of a.picks) {
      expect(p.cuts.map((c) => c.id)).toEqual(["@leave"]);
      expect(p.cutsFrom).toBe(a.end - 1);
    }
    for (const p of first(withMoney(plan, 4_000 * N + 100_000)).picks) {
      expect(p.cuts).toEqual([]);
      expect(p.cutsFrom).toBeNull();
    }
  });

  it("is when a market that can't pay needs first falls short of the plan, and needs fail later than that", () => {
    const { plan, N } = calm();
    const money = 1_000 * N + 7;
    const a = first(withMoney(plan, money));
    for (const p of a.picks) {
      expect(p.needs).toBe(false);
      expect(p.cutsFrom).toBe(a.freedom + Math.floor(money / 3_500));
      expect(p.needsFrom).toBe(a.freedom + Math.floor(money / 2_000));
    }
    // Needs hold, so there is no month they fall short.
    for (const p of first(withMoney(plan, 2_500 * N + 100_000)).picks) expect(p.needsFrom).toBeNull();
  });
});

describe("the nest egg in a worse and a better market", () => {
  const { plan, months: N } = bare();
  const calm = { ...plan, assumptions: { ...plan.assumptions, volatilityBefore: 0, volatilityAfter: 0 } };

  it("is each year's end balance of that history with every goal paid, on the planned path's rows", () => {
    // Steady, so both are the plan's own path.
    const r = project(withMoney(calm, 3_500 * N + 100_000), { today, runs: 100, skipEarliest: true });
    const { worse, better } = r.odds.markets!;
    expect(worse.path).toHaveLength(r.years.length);
    for (const [i, y] of r.years.entries()) {
      expect(worse.path[i]).toBeCloseTo(y.endBalance, 4);
      expect(better.path[i]).toBeCloseTo(y.endBalance, 4);
    }
  });

  it("is a real history, so the worse market runs out where the plan doesn't", () => {
    const r = project(withMoney(plan, 3_500 * N * 1.1 + 100_000), { today, runs: 1000, skipEarliest: true });
    const { worse, better } = r.odds.markets!;
    expect(worse.path.at(-1)!).toBeLessThan(better.path.at(-1)!);
    expect(worse.path.every((x) => x >= 0)).toBe(true);
    expect(worse.path).not.toEqual(better.path);
  });
});

describe("paths with their cuts applied", () => {
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(Math.max(1, Math.abs(b) * 1e-6));

  it("end where the plan and a better market say they leave, and fall to 0 where a worse market's needs run short", () => {
    const sample = project(samplePlan(), { today: new Date(2026, 11, 2), runs: 1000, skipEarliest: true });
    const { onPlan } = sample;
    const { worse, better } = sample.odds.markets!;
    // The sample funds needs and part of what it leaves; wants and wishes are cut from freedom.
    expect(onPlan.reached).toBe("needs");
    expect(onPlan.leaving!.funded).toBeLessThan(1);
    near(onPlan.path.at(-1)!, onPlan.leaving!.amount);
    // The uncut path runs out; this one doesn't.
    expect(sample.years.at(-1)!.endBalance).toBeLessThanOrEqual(0);
    expect(onPlan.path.every((x) => x > 0)).toBe(true);
    near(better.path.at(-1)!, better.leave!.amount);
    expect(better.path.at(-1)!).toBeGreaterThan(onPlan.path.at(-1)!);
    // Needs run short in the worse market: the path is 0 from the year of needsFrom, and not the year before.
    expect(worse.needsFrom).not.toBeNull();
    const y = Math.floor(worse.needsFrom! / 12) - Math.floor(sample.timeline.start / 12);
    expect(worse.path[y]).toBe(0);
    expect(worse.path[y - 1]).toBeGreaterThan(0);
    expect(worse.path.slice(y).every((x) => x === 0)).toBe(true);
    near(worse.path.at(-1)!, worse.leave!.amount);
  });

  it("agree with what is funded: nothing cut means the plan's own rows", () => {
    const { plan, months: N } = bare();
    const r = project(withMoney(plan, 4_000 * N + 100_000), { today, runs: 200, skipEarliest: true });
    expect(r.onPlan.reached).toBe("wish");
    for (const [i, y] of r.years.entries()) expect(r.onPlan.path[i]).toBeCloseTo(y.endBalance, 4);
  });

  it("leave the cut goals out of the plan's path, in cut order", () => {
    const { plan, months: N } = bare();
    // Needs, what you leave and half the wants: wants and wishes cut, what you leave kept at its aim.
    const r = project(withMoney(plan, 2_500 * N + 100_000), { today, runs: 0 });
    expect(r.onPlan.reached).toBe("legacy");
    expect(r.onPlan.leaving).toMatchObject({ planned: 100_000, funded: 1 });
    expect(r.onPlan.path.at(-1)!).toBeCloseTo(500 * N + 100_000, 4);
  });
});

describe("the warning line", () => {
  const sample = project(samplePlan(), { today: new Date(2026, 11, 2), runs: 1000, skipEarliest: true });
  const { worse, warning } = sample.odds.markets!;

  it("has a balance for each year, between the worse market and the plan", () => {
    expect(warning.line).toHaveLength(sample.years.length);
    for (const [i, x] of sample.onPlan.path.entries()) {
      expect(warning.line[i]).toBeGreaterThanOrEqual(worse.path[i] - 1e-6);
      expect(warning.line[i]).toBeLessThanOrEqual(x + 1e-6);
    }
    // And it isn't just one of the two: a quarter of the runs fall below it in a year they spread out.
    const i = sample.years.findIndex((y) => y.year === 2038);
    expect(warning.line[i]).toBeGreaterThan(worse.path[i]);
    expect(warning.line[i]).toBeLessThan(sample.onPlan.path[i]);
  });

  it("is the same every time", () => {
    const again = project(samplePlan(), { today: new Date(2026, 11, 2), runs: 1000, skipEarliest: true });
    expect(again.odds.markets!.warning).toEqual(warning);
  });

  it("calls out the first year after freedom the worse market is clearly under the plan", () => {
    const c = warning.callout!;
    const row = (y: number) => sample.years.findIndex((r) => r.year === y);
    const freedomYear = Math.floor(sample.timeline.freedom / 12);
    expect(c.year).toBeGreaterThan(freedomYear);
    expect(c.amount).toBe(warning.line[row(c.year)]);
    const under = (y: number) => worse.path[row(y)] < sample.onPlan.path[row(y)] * 0.85;
    expect(under(c.year)).toBe(true);
    for (let y = freedomYear + 1; y < c.year; y++) expect(under(y)).toBe(false);
  });

  it("calls out a year at least two years away, clearly under the plan, when freedom has already begun, and nothing when the worse market never parts from the plan", () => {
    const { plan, months: N } = bare();
    const free = project(withMoney(plan, 3_500 * N * 1.1 + 100_000), { today, runs: 200, skipEarliest: true });
    expect(free.timeline.freedom).toBeLessThanOrEqual(free.timeline.start);
    const c = free.odds.markets!.warning.callout!;
    expect(c.year).toBeGreaterThanOrEqual(Math.floor(free.timeline.start / 12) + 2);
    expect(c.amount).toBeLessThan(free.onPlan.path[free.years.findIndex((y) => y.year === c.year)] * 0.85);
    const steady = { ...plan, assumptions: { ...plan.assumptions, volatilityBefore: 0, volatilityAfter: 0 }, people: [{ ...plan.people[0], retireAge: 70 }] };
    const calm = project(withMoney({ ...steady, savings: { ...steady.savings, balance: 9_000_000 } }, 9_000_000), { today, runs: 200, skipEarliest: true });
    expect(calm.odds.markets!.warning.callout).toBeNull();
  });
});
