import { describe, expect, it } from "vitest";
import { undoDecision } from "../decisions/undo";
import { samplePlan } from "@kumiren/engine/plan";
import { approve, recordKey } from "./approve";
import { applyOps, type Op } from "./ops";
import type { Proposal } from "./types";
import { wordsToFix } from "./words";

const today = new Date(2026, 5, 15);
const plan = samplePlan();

describe("applyOps", () => {
  it("applies in order and says how the plan read before each op", () => {
    const ops: Op[] = [{ op: "setMonthlySaving", amount: 5000 }, { op: "setMonthlySaving", amount: 6000 }];
    const r = applyOps(plan, ops);
    expect(r.plan.savings.monthlyContribution).toBe(6000);
    expect(r.saw[1]).toBe("Save $5,000 a month");
    expect(r.problems).toEqual([]);
  });

  it("leaves out ops the household didn't keep, and still reports them", () => {
    const r = applyOps(plan, [{ op: "setStopWorkingAge", person: 0, age: 64 }, { op: "setMonthlySaving", amount: 1234 }], new Set([0]));
    expect(r.plan.people[0].retireAge).toBe(plan.people[0].retireAge);
    expect(r.plan.savings.monthlyContribution).toBe(1234);
    expect(r.text).toHaveLength(2);
  });

  it("refuses what doesn't fit and applies the rest", () => {
    const r = applyOps(plan, [
      { op: "setStopWorkingAge", person: 0, age: 20 },
      { op: "setGoal", id: "nope", amount: 5 },
      { op: "setStopWorkingAge", person: 5, age: 60 },
      { op: "setSocialSecurityAge", person: 0, age: 71 },
      { op: "setCutOrder", order: ["wish", "wish", "want"] },
      { op: "setMonthlySaving", amount: 2000 },
    ]);
    expect(r.problems.map((p) => p.at)).toEqual([0, 1, 2, 3, 4]);
    expect(r.plan.people[0].retireAge).toBe(plan.people[0].retireAge);
    expect(r.plan.cutOrder).toEqual(plan.cutOrder);
    expect(r.plan.savings.monthlyContribution).toBe(2000);
  });

  it("adds a goal with the household's votes left empty, and removes one by id", () => {
    const added = applyOps(plan, [{ op: "addGoal", name: " Boat ", category: "other", amount: 40_000, priority: "wish" }]).plan;
    const boat = added.goals.at(-1)!;
    expect(boat).toMatchObject({ name: "Boat", priority: "wish", amount: 40_000, start: { type: "freedom" } });
    expect(boat.votes).toEqual(plan.people.map(() => null));
    expect(applyOps(added, [{ op: "removeGoal", id: boat.id }]).plan.goals).toHaveLength(plan.goals.length);
  });
});

describe("approve", () => {
  const ops: Op[] = [{ op: "setStopWorkingAge", person: 0, age: 64 }, { op: "setMonthlySaving", amount: plan.savings.monthlyContribution + 1000 }];
  const proposal = { id: "abc12345", title: "Work longer", rationale: "More years of saving.", ops } as Proposal;

  it("makes only the kept changes the plan and records who agreed, under its own key", () => {
    const next = approve(plan, proposal, [0], [true, true], " fine ", today);
    expect(next.people[0].retireAge).toBe(64);
    expect(next.savings.monthlyContribution).toBe(plan.savings.monthlyContribution);
    const rec = next.decisions.at(-1)!;
    expect(rec).toMatchObject({ key: recordKey(proposal), agreed: [true, true], note: "fine", choice: "approved", recommended: null });
  });

  it("keeps the saving as asked-for until it is confirmed, like any decided saving", () => {
    const next = approve(plan, proposal, [1], [true, true], "", today);
    expect(next.savings.monthlyContribution).toBe(plan.savings.monthlyContribution + 1000);
    expect(next.savings.confirmedContribution).toBe(plan.savings.confirmedContribution ?? plan.savings.monthlyContribution);
  });

  it("can be taken back from the history like any decision", () => {
    const next = approve(plan, proposal, [0, 1], [true, true], "", today);
    const back = undoDecision(next, next.decisions.at(-1)!.id).plan;
    expect(back.people[0].retireAge).toBe(plan.people[0].retireAge);
    expect(back.savings.monthlyContribution).toBe(plan.savings.monthlyContribution);
    expect(back.decisions).toHaveLength(plan.decisions.length);
  });
});

describe("wordsToFix", () => {
  it("names the words the household's glossary rules out, once each, and what to say", () => {
    const found = wordsToFix("Your retirement date and the Retirement date again.");
    expect(found.map((f) => f.word.toLowerCase())).toContain("retirement date");
    expect(found.filter((f) => f.word.toLowerCase() === "retirement date")).toHaveLength(1);
  });

  it("matches whole words only", () => {
    expect(wordsToFix("The metrics look fine and the freedom date holds.")).toEqual([]);
  });
});
