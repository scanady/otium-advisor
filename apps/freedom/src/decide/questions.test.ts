import { describe, expect, it } from "vitest";
import { advisorView, recordDecision } from "../decisions";
import { project } from "@kumiren/engine";
import { listFigures, materiality } from "../figures";
import { ADVISOR_ORDER, advise } from "../guidance";
import { samplePlan, type Plan } from "@kumiren/engine/plan";
import { buildAgenda, NOTHING_PARKED, type Parked } from "./agenda";
import { putAsked } from "./parking";
import { answerers, questionsBySubject, subjectOf, SUBJECTS } from "./questions";

const today = new Date(2026, 11, 1);

function agendaOf(plan: Plan, parked: Parked = NOTHING_PARKED) {
  const view = advisorView(plan, null, materiality(plan, listFigures(plan), today), today);
  const reminders = advise(plan, project(plan, { today, runs: 200 }), today);
  return { view, agenda: buildAgenda({ plan, view, reminders, levers: [], checkin: [], parked }) };
}

describe("questions by subject", () => {
  const plan = samplePlan();
  const { agenda, view } = agendaOf(plan);
  const groups = questionsBySubject(agenda);
  const subjectsOf = (id: string) => groups.find((g) => g.asks.some((a) => a.item.id === id))?.id;

  it("groups every question under a short list of subjects, in the order the choices depend on each other", () => {
    expect(groups.length).toBeGreaterThan(3);
    expect(groups.length).toBeLessThanOrEqual(SUBJECTS.length);
    const order = SUBJECTS.map((s) => s.id);
    expect(groups.map((g) => order.indexOf(g.id))).toEqual([...groups.map((g) => order.indexOf(g.id))].sort((a, b) => a - b));
    expect(groups.every((g) => g.asks.length > 0)).toBe(true);
    const keys = groups.flatMap((g) => g.asks.map((a) => a.key));
    expect(new Set(keys).size).toBe(keys.length);
    const all = [...agenda.items, ...agenda.decided].reduce((n, i) => n + i.questions.length, 0);
    expect(keys.length).toBe(all);
  });

  it("puts each item under what it is about, whoever answers it", () => {
    expect(subjectsOf("freedom-date")).toBe("saving");
    expect(subjectsOf("goals")).toBe("goals");
    expect(subjectsOf("social-security")).toBe("social-security");
    expect(subjectsOf("drawdown")).toBe("taxes");
    expect(subjectsOf("health-bridge")).toBe("health");
    expect(subjectsOf("estate-documents")).toBe("estate");
    expect(subjectsOf("life-cover:1")).toBe("insurance");
    expect(subjectsOf("sequence")).toBe("investing");
    expect(subjectsOf("property-title")).toBe("estate");
    expect(subjectsOf("property-liability")).toBe("insurance");
    expect(subjectsOf("aca-income")).toBe("health");
    // Tax and estate can both be a planner's; the subject doesn't follow the professional.
    expect(agenda.byId.get("drawdown")!.advisor).not.toBe(agenda.byId.get("estate-documents")!.advisor);
    expect(subjectOf(agenda.byId.get("legacy")!)).toBe("estate");
  });

  it("narrows to one professional without regrouping", () => {
    const planner = questionsBySubject(agenda, "planner");
    expect(planner.length).toBeGreaterThan(0);
    expect(planner.every((g) => g.asks.every((a) => a.who === "planner"))).toBe(true);
    // The subjects that remain keep their order and their titles.
    const ids = groups.map((g) => g.id);
    expect(planner.map((g) => g.id)).toEqual(ids.filter((id) => planner.some((g) => g.id === id)));
    // Every question has exactly one answerer, so the filters add back up to all of them.
    const people = answerers(agenda, ADVISOR_ORDER);
    const sum = ADVISOR_ORDER.flatMap((w) => questionsBySubject(agenda, w).flatMap((g) => g.asks)).length;
    expect(sum).toBe(groups.reduce((n, g) => n + g.asks.length, 0));
    expect(people.reduce((n, p) => n + p.count, 0)).toBe(sum);
    expect(people.every((p) => p.count > 0)).toBe(true);
  });

  it("follows a question to whoever it was handed to", () => {
    const id = agenda.items.find((i) => i.kind === "decision" && i.advisor !== "tax" && i.questions.length > 0)!.id;
    const asked = agendaOf(plan, putAsked(NOTHING_PARKED, id, "tax")).agenda;
    const asks = questionsBySubject(asked, "tax").flatMap((g) => g.asks).filter((a) => a.item.id === id);
    expect(asks.length).toBe(asked.byId.get(id)!.questions.length);
    expect(questionsBySubject(asked, agenda.byId.get(id)!.advisor).flatMap((g) => g.asks).some((a) => a.item.id === id)).toBe(false);
  });

  it("keeps the questions of what is decided, with the same tick keys", () => {
    const v = view.items.find((x) => x.decision.key === "social-security")!;
    const option = v.decision.options.find((o) => !o.current)!;
    const decided = agendaOf(recordDecision(plan, v.decision, option, { agreed: [true, true], note: "", advice: v.advice, metrics: null }, today)).agenda;
    expect(decided.byId.get("social-security")!.group).toBe("decided");
    const asks = questionsBySubject(decided).flatMap((g) => g.asks).filter((a) => a.item.id === "social-security");
    expect(asks.map((a) => a.key)).toEqual(decided.byId.get("social-security")!.questions.map((_, i) => `social-security:${i}`));
  });
});
