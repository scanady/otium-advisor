import { ageAt, project, retireMonth } from "../engine";
import type { Plan } from "../plan";
import { nowMonthOf } from "./helpers";
import { latestRecord } from "./records";
import type { DecisionContext } from "./types";

/** Works out once what every stage reads. The projection runs without market histories, so it's cheap. */
export function buildContext(plan: Plan, today: Date = new Date()): DecisionContext {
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
    early: plan.people.filter((p) => ageAt(p, result.timeline.freedom) < 59.5),
    latest: (key) => latestRecord(plan, key),
  };
}
