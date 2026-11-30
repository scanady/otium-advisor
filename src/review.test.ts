import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { samplePlan, type Plan } from "./plan";
import { completeReview, expectedBalance, reviewState } from "./review";

const today = new Date(2026, 10, 15);
const done = (cadence: 3 | 6 | 12, date: Date): Plan => {
  const base: Plan = { ...samplePlan(), reviews: { cadenceMonths: cadence, history: [] } };
  return completeReview(base, project(base, { today: date, runs: 0, skipEarliest: true }), { kind: "setup", changes: [], notes: "" }, date);
};

describe("reviewState", () => {
  it("asks for setup until it's done", () => {
    expect(reviewState(samplePlan(), today).state).toBe("setup");
  });

  it("is ok right after a review, soon within 30 days of the cadence, due after it", () => {
    const p = done(6, new Date(2026, 4, 15));
    expect(reviewState(p, new Date(2026, 5, 1)).state).toBe("ok");
    expect(reviewState(p, new Date(2026, 9, 30)).state).toBe("soon");
    expect(reviewState(p, today).state).toBe("due");
  });
});

describe("expectedBalance", () => {
  it("equals the snapshot balance with no time elapsed", () => {
    const p = done(6, today);
    const s = p.reviews.history[0].snapshot;
    expect(expectedBalance(s, today, today)).toBeCloseTo(s.balance, 6);
  });

  it("grows by about a year of return plus twelve contributions after a year", () => {
    const p = done(12, new Date(2025, 10, 15));
    const s = p.reviews.history[0].snapshot;
    const e = expectedBalance(s, new Date(2025, 10, 15), today);
    const rough = s.balance * (1 + s.returnBefore) + 12 * s.monthlyContribution;
    expect(Math.abs(e - rough) / rough).toBeLessThan(0.01);
  });
});
