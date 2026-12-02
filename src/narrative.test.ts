import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { headline, yearCommentary } from "./narrative";
import { samplePlan } from "./plan";

const CENTS = /\$[\d,]+\.\d\d(?![\d,MBK])/;

describe("what the model works out carries no cents", () => {
  const plan = samplePlan();
  const result = project(plan, { today: new Date(2026, 10, 1), runs: 0 });

  it("the headline reads in rounded figures", () => {
    const text = headline(plan, result)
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
