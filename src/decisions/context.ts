import { ageAt, project, retireMonth } from "../engine";
import type { Plan } from "../plan";
import { nowMonthOf } from "./helpers";
import { latestRecord } from "./records";
import type { DecisionContext, Reach } from "./types";

/** Works out once what every stage reads. The projection runs without market histories, so it's cheap. */
export function buildContext(plan: Plan, today: Date, reach: Reach | null = null): DecisionContext {
  const result = project(plan, { today, runs: 0 });
  const nowMonth = nowMonthOf(today);
  return {
    plan,
    today,
    result,
    timeline: result.timeline,
    nowMonth,
    couple: plan.people.length > 1,
    working: plan.people.filter((p) => retireMonth(p) > nowMonth),
    // Someone who works on past 59½ has no early years to bridge, however young they are when the other stops.
    early: plan.people.filter((p) => p.retireAge < 59.5 && ageAt(p, result.timeline.freedom) < 59.5),
    latest: (key) => latestRecord(plan, key),
    reach,
  };
}
