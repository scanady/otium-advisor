import { describe, expect, it } from "vitest";
import { applyDerived } from "../derive";
import { samplePlan, type DecisionMetrics, type Plan } from "@kumiren/engine/plan";
import { byObjective, confidenceOf, decisionsFor, diffPlan, isUndoable, priceDecisions, recordDecision, undoDecision } from ".";
import { market, metrics } from "./metrics.fixture";
import type { Evaluated } from "./types";

const today = new Date(2026, 10, 30);
const obj = { needsHold: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };
const m = metrics;
const TWO = [{}, {}];
const ev = (id: string, metrics: DecisionMetrics, extra: object = {}): Evaluated => ({ option: { id, label: id.toUpperCase(), detail: "", ...extra }, metrics });

describe("how sure a suggestion is", () => {
  it("is a clear call when the runner-up misses a bar by a lot", () => {
    const list = [ev("a", m({ needsHold: 0.92 })), ev("b", m({ needsHold: 0.7 }))];
    const c = confidenceOf(list, byObjective(list, obj), obj, true, TWO)!;
    expect(c.kind).toBe("clear");
    expect(c.text).toBe(`With "B", the chance that needs last to the end is 22 points lower.`);
  });

  it("is a close call when the runner-up is a few markets behind, and names the bar that would flip it", () => {
    const list = [ev("a", m({ needsHold: 0.86, freedom: 24_400 })), ev("b", m({ needsHold: 0.83, freedom: 24_300 }))];
    const c = confidenceOf(list, byObjective(list, obj), obj, true, TWO)!;
    expect(c.kind).toBe("close");
    expect(c.flip).toBe('Lower your bar for needs lasting to the end from 85% to 83% of market runs and "B" would be the pick.');
  });

  it("says level when nothing the plan measures separates them", () => {
    const list = [ev("a", m({})), ev("b", m({}))];
    expect(confidenceOf(list, byObjective(list, obj), obj, true, TWO)!.kind).toBe("level");
  });

  it("makes not being sure a normal answer, and ignores options that are ruled out", () => {
    const list = [ev("a", m({})), ev("b", m({ needsHold: 0.1 }), { ruledOut: "too much" })];
    expect(confidenceOf(list, byObjective(list, obj), obj, true, TWO)!.kind).toBe("alone");
    expect(confidenceOf(list, { recommended: null, reason: "", flip: null }, obj, true, TWO)!.kind).toBe("yours");
  });

  it("words a worse-market gain in what you leave as a full sentence, one comparison each", () => {
    const worse = (amount: number, funds: number) => ({ worse: market({ funds, leave: { amount, planned: 2_000_000 } }) });
    const list = [ev("a", m(worse(1_500_000, 5.5))), ev("b", m(worse(1_300_000, 5)))];
    const c = confidenceOf(list, byObjective(list, obj), obj, true, TWO)!;
    expect(c.text).toContain("it keeps $200,000 more of what you leave");
    expect(c.text).not.toMatch(/it \$/);
    expect(c.text.split(". ")).toHaveLength(2);
  });

  it("says nothing while any option is still being priced, even when nothing is recommended", () => {
    const list: Evaluated[] = [ev("a", m({})), { option: { id: "b", label: "B", detail: "" }, metrics: null }];
    expect(confidenceOf(list, { recommended: null, reason: "", flip: null }, obj, true, TWO)).toBeNull();
  });

  it("addresses one person as you, not as two", () => {
    const list = [ev("a", m({})), ev("b", m({}))];
    const none = { recommended: null, reason: "", flip: null };
    expect(confidenceOf(list, none, obj, true, [{}])!.text).toBe("The figures don't separate these options, so it's for you to answer.");
    expect(confidenceOf(list, none, obj, true, TWO)!.text).toContain("the two of you");
  });

  it("waits for the figures", () => {
    const list: Evaluated[] = [ev("a", m({})), { option: { id: "b", label: "B", detail: "" }, metrics: null }];
    expect(confidenceOf(list, { recommended: "b", reason: "", flip: null }, obj, true, TWO)).toBeNull();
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
