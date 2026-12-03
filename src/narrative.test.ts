import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { changeSegments, futuresSegments, movesTitle, steadyPathSegments, yearCommentary } from "./narrative";
import { samplePlan } from "./plan";

const CENTS = /\$[\d,]+\.\d\d(?![\d,MBK])/;

describe("what the model works out carries no cents", () => {
  const plan = samplePlan();
  const result = project(plan, { today: new Date(2026, 10, 1), runs: 0 });

  it("the steady-path line reads in rounded figures", () => {
    const text = steadyPathSegments(result)
      .map((s) => s.text)
      .join("");
    expect(text).toMatch(/\$\d/);
    expect(text).not.toMatch(CENTS);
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
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

  it("leads with needs safe in N of 100 futures, and says everything funded beside it", () => {
    const result = project(plan, { today: new Date(2026, 10, 1), runs: 200 });
    const line = text(futuresSegments(result));
    expect(line).toBe(`Needs safe in ${Math.round(result.odds.needsLast * 100)} of 100 futures · everything funded in ${Math.round(result.odds.lasts * 100)}`);
  });

  it("does not claim a number before the histories have run", () => {
    const result = project(plan, { today: new Date(2026, 10, 1), runs: 0 });
    expect(text(futuresSegments(result))).not.toMatch(/\d of 100/);
  });

  it("never shows the steady path above 100%, and says room to spare in dollars", () => {
    const base = project(plan, { today: new Date(2026, 10, 1), runs: 0 });
    const over = { ...base, fundedRatio: 1.01, gap: -22_400 };
    expect(text(steadyPathSegments(over))).toMatch(/to spare/);
    expect(text(steadyPathSegments(over))).not.toMatch(/101%/);
    const under = { ...base, fundedRatio: 0.5, gap: 3_000_000 };
    expect(text(steadyPathSegments(under))).toMatch(/50% funded/);
  });

  it("names the number of moves the setup list shows", () => {
    expect(movesTitle(1)).toBe("The move that matters most");
    expect(movesTitle(2)).toBe("The two moves that matter most");
    expect(movesTitle(3)).toBe("The three moves that matter most");
  });
});

describe("the steady path, briefly and in full", () => {
  const plan = samplePlan();
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");
  const result = project(plan, { today: new Date(2026, 10, 1), runs: 0 });

  it("says the same share at the same date, with or without the dollars", () => {
    const full = text(steadyPathSegments(result));
    const brief = text(steadyPathSegments(result, true));
    expect(brief).not.toMatch(/\$/);
    expect(full.startsWith(brief.replace(/\.$/, ""))).toBe(true);
  });
});

describe("a change reads in the order of the answer it changes", () => {
  const plan = samplePlan();
  const text = (segs: { text: string }[]) => segs.map((s) => s.text).join("");

  it("goes needs safe, everything funded, steady path, each from → to", () => {
    const from = project(plan, { today: new Date(2026, 10, 1), runs: 200 });
    const to = project({ ...plan, savings: { ...plan.savings, monthlyContribution: plan.savings.monthlyContribution + 3000 } }, { today: new Date(2026, 10, 1), runs: 200 });
    const line = text(changeSegments(from, to));
    expect(line).toBe(
      `Needs safe in ${Math.round(from.odds.needsLast * 100)} → ${Math.round(to.odds.needsLast * 100)} of 100 futures · everything funded in ${Math.round(from.odds.lasts * 100)} → ${Math.round(to.odds.lasts * 100)} · steady path ${Math.min(100, Math.round(from.fundedRatio * 100))}% → ${Math.min(100, Math.round(to.fundedRatio * 100))}% funded`,
    );
  });
});
