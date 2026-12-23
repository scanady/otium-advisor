import { describe, expect, it } from "vitest";
import { advisorView } from "../decisions";
import { project } from "@kumiren/engine";
import { listFigures, materiality } from "../figures";
import { advise } from "../guidance";
import { samplePlan, type Plan } from "@kumiren/engine/plan";
import { buildAgenda, NOTHING_PARKED, type Parked } from "./agenda";
import { putLater } from "./parking";
import { HOUSEHOLDS } from "../fixtures/households";
import { reviewPlan } from "./review";

const today = new Date(2026, 11, 1);

function reviewOf(plan: Plan, parked: Parked = NOTHING_PARKED) {
  const result = project(plan, { today, runs: 0 });
  const view = advisorView(plan, null, materiality(plan, listFigures(plan), today), today);
  const agenda = buildAgenda({ plan, view, reminders: advise(plan, result, today), levers: [], checkin: [], parked });
  return { agenda, lenses: reviewPlan(plan, result, agenda) };
}

it("doesn't call what you leave funded while needs go unpaid", () => {
  const broke = HOUSEHOLDS.find((h) => h.id === "underfunded")!.plan(today);
  expect(JSON.stringify(reviewOf(broke).lenses)).not.toContain("What you mean to leave is funded");
});

describe("the plan, reviewed", () => {
  const plan = samplePlan();
  const { agenda, lenses } = reviewOf(plan);

  it("gives every role a lens, always in the same order", () => {
    expect(lenses.map((l) => l.who)).toEqual(["you", "planner", "tax", "estate", "insurance"]);
  });

  it("takes each verdict from that role's most urgent open item, so the review never disagrees with the agenda", () => {
    const rank = { now: 0, soon: 1, later: 2 } as const;
    for (const lens of lenses) {
      const open = [...agenda.now, ...agenda.later].filter((i) => i.advisor === lens.who && i.kind !== "figure" && (i.state === "open" || i.state === "revisit"));
      if (!open.length) expect(lens.verdict).toBe("ok");
      else expect(lens.verdict).toBe(open.map((i) => i.urgency).sort((a, b) => rank[a] - rank[b])[0]);
      expect(lens.items.map((i) => i.id).sort()).toEqual(open.map((i) => i.id).sort());
    }
  });

  it("leaves out what the two of you set aside", () => {
    const lens = lenses.find((l) => l.lead)!;
    let parked = NOTHING_PARKED;
    for (const i of [...agenda.now, ...agenda.later].filter((x) => x.advisor === lens.who)) parked = putLater(parked, i.id, today);
    const after = reviewOf(plan, parked).lenses.find((l) => l.who === lens.who)!;
    expect(after.items).toEqual([]);
    expect(after.verdict).toBe("ok");
  });
});
