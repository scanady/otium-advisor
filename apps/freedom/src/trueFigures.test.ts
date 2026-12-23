import { project, retireMonth, yearOfMonth } from "@kumiren/engine";
import { describe, expect, it } from "vitest";
import { decisionsFor } from "./decisions";
import { HOUSEHOLDS } from "./fixtures/households";
import { planRunsOut } from "./narrative";

const today = new Date(2026, 11, 23);

/** Figures that must agree wherever they are shown, in every made-up household. */
describe.each(HOUSEHOLDS.map((h) => [h.id, h] as const))("figures agree: %s", (_id, h) => {
  const plan = h.plan(today);
  const r = project(plan, { today, runs: 200, skipEarliest: true });
  const o = r.onPlan;

  it("tells the same path year by year as everywhere else", () => {
    expect(o.years.length).toBe(o.path.length);
    o.years.forEach((y, i) => expect(Math.abs(y.endBalance - o.path[i])).toBeLessThan(1));
    const out = o.years.find((y) => y.events.some((e) => e.kind === "depletion"))?.year ?? null;
    if (planRunsOut(r) === null) expect(out).toBeNull();
    else expect(out).not.toBeNull();
  });

  it("falls short in a year by no more than the year costs", () => {
    for (const y of o.years) expect(y.short, String(y.year)).toBeLessThanOrEqual(Math.max(0, y.goalSpending - Math.min(y.income, y.goalSpending)) + 1);
  });

  it("gives heirs no savings the plan doesn't have", () => {
    expect(r.toHeirs).toBeLessThanOrEqual((o.path.at(-1) ?? 0) + r.heirsProperty + 1);
  });

  it("never warns a household that is on its plan", () => {
    const c = r.odds.markets?.warning.callout;
    if (c) expect(c.amount).toBeLessThan(o.path[o.years.findIndex((y) => y.year === c.year)] * 0.86);
  });

  it("charges fees on the savings it has", () => {
    const most = Math.max(0, ...o.path, r.projectedAtFreedom);
    expect(r.costs.find((c) => c.id === "fees")!.averageAnnual).toBeLessThanOrEqual(most * (plan.assumptions.fees ?? 0) + 1);
  });

  it("names a cost before 59½ only when savings have to pay it", () => {
    for (const d of decisionsFor(plan, today)) expect(`${d.key} ${d.why}`).not.toMatch(/^bridge-59 .*\$0 /);
  });

  it("starts freedom that has begun when it began", () => {
    const first = Math.min(...plan.people.map(retireMonth));
    if (first < r.timeline.start) expect(o.years.flatMap((y) => y.events).find((e) => e.kind === "freedom")?.label).toContain(String(yearOfMonth(first)));
  });
});
