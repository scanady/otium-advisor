import { describe, expect, it } from "vitest";
import { applyDerived } from "../derive";
import { samplePlan, type DecisionMetrics, type Plan } from "../plan";
import { byObjective, confidenceOf, decisionsFor, diffPlan, isUndoable, priceDecisions, recordDecision, undoDecision } from ".";
import type { Evaluated } from "./types";

const today = new Date(2026, 10, 30);
const obj = { needsSafe: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };
const m = (o: Partial<DecisionMetrics>): DecisionMetrics => ({ fundedRatio: 1, lasts: 0.9, needsLast: 0.9, freedom: 24_300, legacy: 1_000_000, ...o });
const ev = (id: string, metrics: DecisionMetrics, extra: object = {}): Evaluated => ({ option: { id, label: id.toUpperCase(), detail: "", ...extra }, metrics });

describe("how sure a suggestion is", () => {
  it("is a clear call when the runner-up misses the bar by a lot", () => {
    const list = [ev("a", m({ needsLast: 0.92 })), ev("b", m({ needsLast: 0.7 }))];
    const c = confidenceOf(list, byObjective(list, obj), obj, true)!;
    expect(c.kind).toBe("clear");
    expect(c.text).toContain('"B" manages 70 of 100');
  });

  it("is a close call when the runner-up is a few futures behind, and names the bar that would flip it", () => {
    const list = [ev("a", m({ needsLast: 0.86, fundedRatio: 0.9, freedom: 24_400 })), ev("b", m({ needsLast: 0.83, fundedRatio: 1, freedom: 24_300 }))];
    const c = confidenceOf(list, byObjective(list, obj), obj, true)!;
    expect(c.kind).toBe("close");
    expect(c.flip).toBe('Lower your bar for needs safe from 85 of 100 to 83 of 100 futures and "B" would be the pick.');
  });

  it("says level when nothing the plan measures separates them", () => {
    const list = [ev("a", m({})), ev("b", m({}))];
    expect(confidenceOf(list, byObjective(list, obj), obj, true)!.kind).toBe("level");
  });

  it("makes not being sure a normal answer, and ignores options that are ruled out", () => {
    const list = [ev("a", m({})), ev("b", m({ needsLast: 0.1 }), { ruledOut: "too much" })];
    expect(confidenceOf(list, byObjective(list, obj), obj, true)!.kind).toBe("alone");
    expect(confidenceOf(list, { recommended: null, reason: "", flip: null }, obj, true)!.kind).toBe("yours");
  });

  it("waits for the figures", () => {
    const list: Evaluated[] = [ev("a", m({})), { option: { id: "b", label: "B", detail: "" }, metrics: null }];
    expect(confidenceOf(list, { recommended: "b", reason: "", flip: null }, obj, true)).toBeNull();
  });
});

describe("undoing a decision", () => {
  const take = (plan: Plan, key: string, id: string) => {
    const d = decisionsFor(plan, today).find((x) => x.key === key)!;
    const option = d.options.find((o) => o.id === id)!;
    const advice = { recommended: id, reason: "", flip: null };
    return applyDerived(plan, recordDecision(plan, d, option, { agreed: [true, true], note: "", advice, metrics: null }, today), today);
  };

  it("puts back what it changed, and leaves what you edited since", { timeout: 60_000 }, () => {
    const before = applyDerived(samplePlan(), samplePlan(), today);
    const d = decisionsFor(before, today).find((x) => x.key === "freedom-date")!;
    const option = d.options.find((o) => o.apply && !o.current && priceDecisions(before, today, null, "freedom-date")["freedom-date"] !== undefined)!;
    const after = take(before, "freedom-date", option.id);
    const record = after.decisions.at(-1)!;
    expect(isUndoable(record)).toBe(true);
    expect(diffPlan(before, option.apply!(before)).length).toBeGreaterThan(0);

    const back = undoDecision(after, record.id);
    expect(back.kept).toBe(0);
    expect(back.plan.decisions).toHaveLength(before.decisions.length);
    expect(back.plan.people).toEqual(before.people);
    expect(back.plan.savings).toEqual(before.savings);

    // An edit made after the decision to something it changed stays.
    const edited = { ...after, savings: { ...after.savings, monthlyContribution: 123 } };
    const partial = undoDecision(edited, record.id);
    expect(partial.plan.savings.monthlyContribution).toBe(123);
    expect(partial.plan.decisions).toHaveLength(before.decisions.length);
  });

  it("takes back a decision that changed nothing, so the question is open again", () => {
    const plan = samplePlan();
    const d = decisionsFor(plan, today)[0];
    const next = recordDecision(plan, d, { ...d.options[0], apply: undefined }, { agreed: [true, true], note: "", advice: { recommended: null, reason: "", flip: null }, metrics: null }, today);
    expect(isUndoable(next.decisions.at(-1)!)).toBe(true);
    expect(undoDecision(next, next.decisions.at(-1)!.id).plan.decisions).toHaveLength(0);
  });
});
