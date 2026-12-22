import { monthAtAge, firstRetiree, shiftRetirement } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { buildContext } from "./context";
import { roundUpShown } from "@kumiren/engine/format";
import { withMonthlySaving } from "./helpers";
import { meetsBars } from "./answer";
import { decisionMetrics } from "./objective";
import type { Reach } from "./types";

/*
 * When nothing offered meets both of the household's bars (the core funded on your plan, needs holding
 * in a worse market), the advisor says what would:
 * the earliest date at today's saving, the saving that keeps the date, and the share of the goals
 * it takes to give up. Each is found by searching with the same market histories the options are
 * priced with, so what it says meets the bars does meet them. Heavy: run it in a worker.
 */

/** The latest a search will move freedom to, as the lead's age: past it a date says little. */
const LATEST_AGE = 80;
/** The most a month the search will ask the household to save, on top of what it saves now. */
const MOST_EXTRA_SAVING = 50_000;
/**
 * The most the goals are asked to be cut across the board. Past this the plan is no longer the one the household
 * made (a 96% cut leaves nothing of the life it priced), so it is not offered as a way to meet the bars.
 */
export const MOST_TRIM = 30;

/** The smallest `n` in `lo..hi` for which `ok` holds, assuming it holds from there on; null when it doesn't hold at `hi`. */
function first(lo: number, hi: number, ok: (n: number) => boolean): number | null {
  if (hi < lo || !ok(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The plan with every goal's cost cut by this share (whole percents), to the whole dollar. */
export const trimGoals = (plan: Plan, percent: number): Plan => ({ ...plan, goals: plan.goals.map((g) => ({ ...g, amount: Math.round(g.amount * (1 - percent / 100)) })) });

/** What would meet both bars from this plan, which doesn't. */
export function solveReach(plan: Plan, today: Date): Reach {
  const ctx = buildContext(plan, today);
  const reaches = (p: Plan) => meetsBars(decisionMetrics(p, today), plan.objective);
  const contribution = plan.savings.monthlyContribution;
  const working = ctx.working.length > 0;

  let shift: number | null = null;
  let saving: number | null = null;
  if (working) {
    const lead = plan.people[firstRetiree(plan.people)];
    shift = first(1, monthAtAge(lead, LATEST_AGE) - ctx.timeline.freedom, (m) => reaches(shiftRetirement(plan, m, today)));
    const k = first(1, MOST_EXTRA_SAVING / 50, (n) => reaches(withMonthlySaving(plan, roundUpShown(contribution + n * 50))));
    saving = k === null ? null : roundUpShown(contribution + k * 50);
  }
  const trim = plan.goals.some((g) => g.amount > 0) ? first(1, MOST_TRIM, (n) => reaches(trimGoals(plan, n))) : null;
  return { shift, saving, trim };
}
