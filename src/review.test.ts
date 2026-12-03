import { describe, expect, it } from "vitest";
import { project } from "./engine";
import { samplePlan, type Plan } from "./plan";
import { completeReview, expectedBalance, reviewState, trackingOf, warningToday } from "./review";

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

describe("dates and negative returns", () => {
  it("lands a check-in due at the end of a short month, not the month after", () => {
    const p = done(6, new Date(2026, 7, 31));
    const state = reviewState(p, new Date(2027, 1, 27));
    expect(state.state).toBe("soon");
    expect(state.state === "soon" && state.due.getMonth()).toBe(1);
  });

  it("calls a check-in with an unreadable date due", () => {
    const p = done(6, today);
    const broken = { ...p, reviews: { ...p.reviews, history: [{ ...p.reviews.history[0], date: "garbage" }] } };
    expect(reviewState(broken, today).state).toBe("due");
  });

  it("lets contributions shrink with a negative real return", () => {
    const s = { ...done(12, today).reviews.history[0].snapshot, balance: 0, monthlyContribution: 1_000, returnBefore: -0.06 };
    const e = expectedBalance(s, today, new Date(2031, 10, 15));
    expect(e).toBeLessThan(60_000);
    expect(e).toBeGreaterThan(40_000);
  });
});

describe("the warning line at a check-in", () => {
  const since = new Date(2026, 0, 1);
  const snapshot = (balance: number, line: [number, number][] | null) => ({ ...done(6, since).reviews.history[0].snapshot, balance, warningLine: line && line.map(([year, amount]) => ({ year, amount })) });

  it("runs in a straight line from the invested total then to each year's end", () => {
    const s = snapshot(1_000_000, [[2026, 1_100_000], [2027, 1_300_000]]);
    expect(warningToday(s, since, since)).toBe(1_000_000);
    const mid = warningToday(s, since, new Date(2026, 6, 2))!;
    expect(mid).toBeGreaterThan(1_040_000);
    expect(mid).toBeLessThan(1_060_000);
    expect(warningToday(s, since, new Date(2027, 11, 31))).toBeCloseTo(1_300_000, 0);
  });

  it("says nothing without a line, or past its last year", () => {
    expect(warningToday(snapshot(1_000_000, null), since, today)).toBeNull();
    expect(warningToday(snapshot(1_000_000, [[2026, 1_100_000]]), since, new Date(2028, 0, 1))).toBeNull();
  });

  it("is under it when the invested total is below the line for today, and on it at or above", () => {
    const withLine = (balance: number): Plan => {
      const p = done(6, since);
      const h = p.reviews.history[0];
      return { ...p, savings: { ...p.savings, balance }, reviews: { ...p.reviews, history: [{ ...h, snapshot: snapshot(1_000_000, [[2026, 1_100_000]]) }] } };
    };
    const day = new Date(2026, 11, 31);
    expect(trackingOf(withLine(1_050_000), day)).toMatchObject({ under: true, line: 1_100_000 });
    expect(trackingOf(withLine(1_100_000), day)!.under).toBe(false);
    expect(trackingOf(samplePlan(), day)).toBeNull();
  });
});
