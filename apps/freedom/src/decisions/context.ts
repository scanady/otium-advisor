import { ageAt, retireMonth } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { nowMonthOf } from "./helpers";
import { contextProjection } from "./memo";
import { latestRecord } from "@kumiren/engine/decisionRecords";
import type { DecisionContext, Searched } from "./types";

/** Works out once what every stage reads. The projection runs without market histories, so it's cheap. */
export function buildContext(plan: Plan, today: Date, searched: Searched | null = null): DecisionContext {
  const result = contextProjection(plan, today);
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
    reach: searched?.reach ?? null,
    free: searched?.free ?? null,
    sooner: searched?.sooner ?? null,
  };
}
