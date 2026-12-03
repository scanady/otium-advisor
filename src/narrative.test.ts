import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { betterSegments, changeSegments, layersSentence, marketsSegments, movesTitle, onPlanSegments, worseSegments, yearCommentary } from "./narrative";
import { samplePlan } from "./plan";

const CENTS = /\$[\d,]+\.\d\d(?![\d,MBK])/;

describe("what the model works out carries no cents", () => {
  const plan = { ...samplePlan(), legacy: { mode: "target" as const, target: 2_000_000, countAssets: false } };
  const result = project({ ...plan, savings: { ...plan.savings, balance: 20_000_000 } }, { today: new Date(2026, 10, 1), runs: 0 });

  it("the line on your plan and the layers beneath it read in rounded figures", () => {
    const text = onPlanSegments({ ...plan, savings: { ...plan.savings, balance: 20_000_000 } }, result)
      .map((s) => s.text)
      .join("");
    expect(text).toMatch(/\$\d/);
    expect(text).not.toMatch(CENTS);
    expect(layersSentence(result)).not.toMatch(CENTS);
  });

  it("every year's commentary does too", () => {
    result.years.forEach((row, i) => {
      expect(yearCommentary(row, result.years[i - 1], result), String(row.year)).not.toMatch(CENTS);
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
    expect(line).toMatch(/^Freedom \d+% funded\. (Wants are cut \(.+\)|You'd leave .+)/);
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
