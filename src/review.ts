import type { Result } from "./engine";
import { newId, type Plan, type ReviewRecord, type Snapshot } from "./plan";

/** The figures worth comparing next time. */
export function snapshotOf(plan: Plan, r: Result): Snapshot {
  return {
    balance: plan.savings.balance,
    monthlyContribution: plan.savings.monthlyContribution,
    returnBefore: plan.assumptions.returnBefore - (plan.assumptions.fees ?? 0),
    fundedRatio: r.fundedRatio,
    lasts: r.odds.lasts,
    nestEgg: r.requirement.nestEgg,
    projectedAtFreedom: r.projectedAtFreedom,
    requiredMonthly: r.requiredMonthly,
    freedomMonth: r.timeline.freedom,
    averageAnnualCost: r.averageAnnualCost,
  };
}

export const lastReview = (plan: Plan): ReviewRecord | undefined => plan.reviews.history.at(-1);

/** Same day of the month `months` later, or the month's last day when it's shorter (Aug 31 + 6 months is Feb 28, not Mar 3). */
function addMonths(d: Date, months: number): Date {
  const out = new Date(d.getFullYear(), d.getMonth() + months, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  out.setDate(Math.min(d.getDate(), new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate()));
  return out;
}

export type ReviewState =
  /** Never set up: offer the guided setup. */
  | { state: "setup" }
  /** Check-in due (or overdue) now. */
  | { state: "due"; due: Date; last: ReviewRecord | undefined }
  /** Due within 30 days. */
  | { state: "soon"; due: Date; last: ReviewRecord }
  | { state: "ok"; due: Date; last: ReviewRecord };

export function reviewState(plan: Plan, today: Date): ReviewState {
  const last = lastReview(plan);
  // Setup is offered until it's done, unless a check-in has already given the plan a history.
  if (!plan.setupDone && !last) return { state: "setup" };
  if (!last) return { state: "due", due: today, last };
  const due = addMonths(new Date(last.date), plan.reviews.cadenceMonths);
  // An unreadable date can't show a check-in was done, so one is due now.
  if (Number.isNaN(due.getTime())) return { state: "due", due: today, last };
  const days = (due.getTime() - today.getTime()) / 86_400_000;
  if (days <= 0) return { state: "due", due, last };
  if (days <= 30) return { state: "soon", due, last };
  return { state: "ok", due, last };
}

/** Months between two dates, fractional. */
export function monthsBetween(from: Date, to: Date): number {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) + (to.getDate() - from.getDate()) / 30.44;
}

/**
 * Where the savings would be today if the last check-in's assumptions had held exactly:
 * the balance then, grown at the assumed return, plus the planned monthly saving.
 * In today's dollars, so an actual balance should be entered in today's dollars too.
 */
export function expectedBalance(s: Snapshot, since: Date, today: Date): number {
  const months = Math.max(0, monthsBetween(since, today));
  const r = Math.pow(1 + s.returnBefore, 1 / 12) - 1;
  const growth = Math.pow(1 + r, months);
  const contributions = r !== 0 ? s.monthlyContribution * ((growth - 1) / r) : s.monthlyContribution * months;
  return s.balance * growth + contributions;
}

/** Records a finished setup or check-in on the plan. */
export function completeReview(plan: Plan, r: Result, entry: { kind: ReviewRecord["kind"]; changes: string[]; notes: string }, today: Date): Plan {
  const record: ReviewRecord = { id: newId(), date: today.toISOString(), snapshot: snapshotOf(plan, r), ...entry };
  return { ...plan, synthetic: false, setupDone: plan.setupDone || entry.kind === "setup", reviews: { ...plan.reviews, history: [...plan.reviews.history, record] } };
}
