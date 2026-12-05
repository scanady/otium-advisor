import type { Result } from "./engine";
import { newId, type Plan, type ReviewRecord, type Snapshot } from "./plan";

/** The figures worth comparing next time. */
export function snapshotOf(plan: Plan, r: Result): Snapshot {
  return {
    balance: plan.savings.balance,
    monthlyContribution: plan.savings.monthlyContribution,
    returnBefore: plan.assumptions.returnBefore - (plan.assumptions.fees ?? 0),
    coreCoverage: r.onPlan.coreCoverage,
    coreHolds: r.odds.markets?.coreHolds ?? null,
    needsHold: r.odds.markets?.needsHold ?? null,
    nestEgg: r.requirement.nestEgg,
    projectedAtFreedom: r.projectedAtFreedom,
    requiredMonthly: r.requiredMonthly,
    freedomMonth: r.timeline.freedom,
    averageAnnualCost: r.averageAnnualCost,
    warningLine: r.odds.markets ? r.odds.markets.warning.line.map((amount, i) => ({ year: r.years[i].year, amount })) : null,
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

/**
 * The warning line for today, from the check-in that drew it: the invested total then, and the line's balance at the end of
 * each year, joined by straight lines. Null when that check-in kept no line, or today is past its last year.
 */
export function warningToday(s: Snapshot, since: Date, today: Date): number | null {
  if (!s.warningLine) return null;
  const points = [{ at: since.getTime(), amount: s.balance }, ...s.warningLine.map((p) => ({ at: new Date(p.year, 11, 31).getTime(), amount: p.amount }))].filter((p, i) => i === 0 || p.at > since.getTime());
  const now = today.getTime();
  const next = points.findIndex((p) => p.at >= now);
  if (next < 0) return null;
  if (next === 0) return points[0].amount;
  const [a, b] = [points[next - 1], points[next]];
  return a.amount + ((b.amount - a.amount) * (now - a.at)) / (b.at - a.at);
}

/** Where the invested total stands against the warning line the last check-in drew: null when it drew none. */
export interface Tracking {
  /** The invested total today. */
  balance: number;
  /** The warning line's balance for today. */
  line: number;
  /** Under the line: on course for a worse market. */
  under: boolean;
}

export function trackingOf(plan: Plan, today: Date): Tracking | null {
  const last = lastReview(plan);
  if (!last) return null;
  const line = warningToday(last.snapshot, new Date(last.date), today);
  return line === null ? null : { balance: plan.savings.balance, line, under: plan.savings.balance < line };
}

/** Records a finished setup or check-in on the plan. */
export function completeReview(plan: Plan, r: Result, entry: { kind: ReviewRecord["kind"]; changes: string[]; notes: string }, today: Date): Plan {
  const record: ReviewRecord = { id: newId(), date: today.toISOString(), snapshot: snapshotOf(plan, r), ...entry };
  return { ...plan, synthetic: false, setupDone: plan.setupDone || entry.kind === "setup", reviews: { ...plan.reviews, history: [...plan.reviews.history, record] } };
}

/** Whether a check-in was recorded on this calendar day, so the session can treat it as done rather than offer another. */
export function checkedInToday(plan: Plan, today: Date): boolean {
  const last = lastReview(plan);
  return !!last && new Date(last.date).toDateString() === today.toDateString();
}
