import { describe, expect, it } from "vitest";
import { project, type MarketPick, type Result } from "@kumiren/engine";
import { betterSegments, changeSegments, hasRoomToSpare, marketPathText, marketsSegments, movesTitle, onPlanSegments, planPathText, ROOM_TO_SPARE, worseSegments, yearCommentary } from "./narrative";
import { samplePlan } from "@kumiren/engine/plan";

const CENTS = /\$[\d,]+\.\d\d(?![\d,MBK])/;

describe("what the model works out carries no cents", () => {
  const plan = { ...samplePlan(), legacy: { mode: "target" as const, target: 2_000_000, countAssets: false } };
  const result = project({ ...plan, savings: { ...plan.savings, balance: 20_000_000 } }, { today: new Date(2026, 10, 1), runs: 0 });

  it("the line on your plan reads in rounded figures", () => {
    const text = onPlanSegments({ ...plan, savings: { ...plan.savings, balance: 20_000_000 } }, result)
      .map((s) => s.text)
      .join("");
    expect(text).toMatch(/\$\d/);
    expect(text).not.toMatch(CENTS);
  });

  it("every year's commentary does too", () => {
    result.onPlan.years.forEach((row, i) => {
      expect(yearCommentary(row, result.onPlan.years[i - 1], result), String(row.year)).not.toMatch(CENTS);
    });
  });

  it("the plan's own events (income starts, sales, lump sums) do too", () => {
    for (const e of result.events) expect(e.label, e.label).not.toMatch(CENTS);
  });
});

describe("one answer to are-we-ok", () => {
  const plan = samplePlan();
  const today = new Date(2026, 10, 1);
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");
  const rich = { ...plan, legacy: { mode: "target" as const, target: 2_000_000, countAssets: false }, savings: { ...plan.savings, balance: 20_000_000 } };

  it("leads with how the plan stands, naming the assumptions", () => {
    expect(text(onPlanSegments(rich, project(rich, { today, runs: 0 })))).toMatch(/^Freedom funded\. Built-in costs, needs, wants and \$[\d.,]+M? to leave; wishes funded\.$/);
    expect(text(onPlanSegments(rich, project(rich, { today, runs: 0 })))).not.toMatch(/[()]|assumptions/);
  });

  it("names what the plan cuts, in cut order, when the core falls short", () => {
    const line = text(onPlanSegments(plan, project(plan, { today, runs: 0 })));
    expect(line).toMatch(/^Freedom \d+% funded\. Built-in costs and needs are covered\. (You'd go without .+|Wants are \d+% funded, short on .+|You'd leave .+)/);
  });

  it("says a chance as a percentage of market runs, and nothing before the markets have run", () => {
    const result = project(plan, { today, runs: 200 });
    expect(text(marketsSegments(result))).toBe(`Needs last to the end in ${Math.round(result.odds.markets!.needsHold * 100)}% of market runs.`);
    expect(text(marketsSegments(project(plan, { today, runs: 0 })))).not.toMatch(/\d%/);
  });

  it("names each market without a rarity tag, and only what changes", () => {
    const result = project(plan, { today, runs: 200 });
    expect(text(worseSegments(result))).toMatch(/^A worse market: /);
    expect(text(betterSegments(result))).toMatch(/^A better market: /);
  });

  it("names the number of moves the setup list shows", () => {
    expect(movesTitle(1)).toBe("The move that matters most");
    expect(movesTitle(2)).toBe("The two moves that matter most");
    expect(movesTitle(3)).toBe("The three moves that matter most");
  });
});

describe("a change reads in the order of the answer it changes", () => {
  const plan = samplePlan();
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

  it("goes core funded, then the chance needs last, each from → to", () => {
    const from = project(plan, { today: new Date(2026, 10, 1), runs: 200 });
    const to = project({ ...plan, savings: { ...plan.savings, monthlyContribution: plan.savings.monthlyContribution + 3000 } }, { today: new Date(2026, 10, 1), runs: 200 });
    const pct = (r: typeof from) => Math.round(r.onPlan.coreCoverage * 100);
    const chance = (r: typeof from) => Math.round(r.odds.markets!.needsHold * 100);
    expect(text(changeSegments(from, to))).toBe(`Core ${pct(from)}% → ${pct(to)}% funded · needs last in ${chance(from)}% → ${chance(to)}% of market runs`);
  });
});

describe("each path says what it does", () => {
  // Years 2030 to 2045, freedom in 2032; a path is the nest egg at each year's end, zero once the money is gone.
  const years = Array.from({ length: 16 }, (_, i) => 2030 + i);
  const path = (runsOut: number | null) => years.map((y) => (runsOut !== null && y >= runsOut ? 0 : 500_000));
  const funding = { id: "g", name: "Small trips", kind: "goal" as const, layer: "want" as const, funded: 1 };
  const pick = (runsOut: number | null, over: Partial<MarketPick> = {}): MarketPick => ({
    run: 1, dot: 1, reached: null, needs: runsOut === null, core: runsOut === null, funding: [funding], cuts: [], adds: [], leave: null,
    cutsFrom: null, needsFrom: runsOut === null ? null : runsOut * 12, path: path(runsOut), ...over,
  });
  const result = (planOut: number | null): Result =>
    ({
      years: years.map((year) => ({ year })),
      timeline: { start: 2030 * 12, freedom: 2032 * 12, end: 2046 * 12 },
      onPlan: { path: path(planOut), layers: [{ layer: "needs", funded: planOut === null ? 1 : 0.4, need: 1, slice: 1, items: [] }], leave: 0, leaving: null },
    }) as unknown as Result;

  it("names the year the money runs out for every path, the same event the chart's line shows, when all three run out in different years", () => {
    const r = result(2038);
    expect(planPathText(r)).toBe("The money runs out in 2038.");
    expect(marketPathText(pick(2036), r)).toBe("The money runs out in 2036.");
    expect(marketPathText(pick(2043), r)).toBe("The money runs out in 2043.");
  });

  it("says a path is the same as the plan only when it runs out in the same year", () => {
    const r = result(2038);
    expect(marketPathText(pick(2038), r)).toBe("The money runs out in 2038, the same year as your plan.");
    expect(marketPathText(pick(2037), r)).not.toMatch(/same/i);
    // A market whose needs hold when the plan itself runs out is a difference worth stating.
    expect(marketPathText(pick(null), r)).toBe("Built-in costs and needs last to the end.");
  });

  it("says same as your plan only when nothing differs by name", () => {
    const r = result(null);
    expect(marketPathText(pick(null), r)).toBe("Funds everything your plan does.");
    expect(marketPathText(pick(null, { cuts: [{ ...funding, funded: 0 }] }), { ...r, onPlan: { ...r.onPlan, layers: [{ layer: "want", funded: 1, need: 1, slice: 1, items: [funding] }] } } as Result)).toBe("Cut: Small trips.");
    expect(marketPathText(pick(2041), r)).toBe("The money runs out in 2041.");
  });

  it("says it is being worked out while the market runs are", () => {
    expect(marketPathText(null, result(2038))).toMatch(/^Working out/);
  });
});

describe("room to spare", () => {
  it("is said only for a clear margin of a tenth over what the core needs", () => {
    expect(ROOM_TO_SPARE).toBe(0.1);
    // "$1.96M of $1.94M needed" is funded, not roomy.
    expect(hasRoomToSpare(1_960_000, 1_940_000)).toBe(false);
    expect(hasRoomToSpare(2_199_999, 2_000_000)).toBe(false);
    expect(hasRoomToSpare(2_200_000, 2_000_000)).toBe(true);
    expect(hasRoomToSpare(1.2, 1)).toBe(true);
    // Nothing needed and something held is room; nothing held is not.
    expect(hasRoomToSpare(10, 0)).toBe(true);
    expect(hasRoomToSpare(0, 0)).toBe(false);
  });
});
