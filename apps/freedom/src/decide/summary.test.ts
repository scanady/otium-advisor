import { describe, expect, it } from "vitest";
import { decisionsFor, recordDecision } from "../decisions";
import { samplePlan } from "@kumiren/engine/plan";
import { buildAgenda, NOTHING_PARKED } from "./agenda";
import { putAsked } from "./parking";
import { stableView } from "./stableView";
import { buildSummary, isQuiet, nowIsEmpty } from "./summary";

const today = new Date(2026, 10, 30);

const agendaFor = (plan: ReturnType<typeof samplePlan>, parked = NOTHING_PARKED) => {
  const view = stableView(plan, null, new Map(), today).view;
  return buildAgenda({ plan, view, reminders: [], levers: [], checkin: [], parked });
};

describe("the end of a session", () => {
  it("is quiet when nothing was decided or is waiting", () => {
    const plan = samplePlan();
    expect(isQuiet(buildSummary(plan, agendaFor(plan), NOTHING_PARKED, today, {}))).toBe(true);
  });

  it("lists today's decisions with what they changed and their to-dos with dates, and what is with a pro", () => {
    const plan = samplePlan();
    const d = decisionsFor(plan, today).find((x) => x.options.some((o) => o.actions?.length))!;
    const option = d.options.find((o) => o.actions?.length)!;
    const next = recordDecision(plan, d, option, { agreed: [true, true], note: "", advice: { recommended: option.id, reason: "", flip: null }, metrics: null }, today);
    const agenda = agendaFor(next);
    const s = buildSummary(next, agenda, NOTHING_PARKED, today, {});
    expect(s.decided.map((x) => x.record.key)).toEqual([d.key]);
    expect(s.decided[0].undoable).toBe(true);
    expect(s.todos.length).toBe(option.actions!.length);
    expect(s.todos.every((t) => t.action.due === null || /^\d{4}-\d{2}-\d{2}$/.test(t.action.due))).toBe(true);

    // A decision from an earlier day is not today's.
    const old = { ...next, decisions: next.decisions.map((r) => ({ ...r, date: new Date(2026, 9, 1).toISOString() })) };
    expect(buildSummary(old, agendaFor(old), NOTHING_PARKED, today, {}).decided).toEqual([]);

    const askedId = agenda.now.concat(agenda.later).find((i) => i.kind === "decision" && i.questions.length)!;
    const withPro = agendaFor(next, putAsked(NOTHING_PARKED, askedId.id, "tax"));
    const waiting = buildSummary(next, withPro, putAsked(NOTHING_PARKED, askedId.id, "tax"), today, { [`${askedId.id}:0`]: true }).waiting;
    expect(waiting).toHaveLength(1);
    expect(waiting[0].who).toBe("tax");
    expect(waiting[0].questions[0].answered).toBe(true);
  });

  it("opens with a check-in recorded today, and not one from an earlier day", () => {
    const plan = samplePlan();
    const record = { id: "r9", date: today.toISOString(), kind: "check-in" as const, changes: ["Savings is now $10,000."], notes: "Ask about the roof.", snapshot: plan.reviews.history[0]?.snapshot as never };
    const withToday = { ...plan, reviews: { ...plan.reviews, history: [...plan.reviews.history, record] } };
    const s = buildSummary(withToday, agendaFor(withToday), NOTHING_PARKED, today, {});
    expect(s.checkin?.changes).toEqual(["Savings is now $10,000."]);
    expect(s.checkin?.notes).toBe("Ask about the roof.");
    expect(s.checkin?.next).toBeInstanceOf(Date);
    expect(isQuiet(s)).toBe(false);

    const older = { ...withToday, reviews: { ...withToday.reviews, history: [...plan.reviews.history, { ...record, date: new Date(2026, 9, 1).toISOString() }] } };
    expect(buildSummary(older, agendaFor(older), NOTHING_PARKED, today, {}).checkin).toBeNull();
  });

  it("knows Now is empty only when nothing is in it", () => {
    expect(nowIsEmpty({ ...agendaFor(samplePlan()), now: [], checkin: [] })).toBe(true);
    expect(nowIsEmpty(agendaFor(samplePlan()))).toBe(false);
  });
});
