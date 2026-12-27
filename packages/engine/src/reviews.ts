import type { Plan, ReviewRecord } from "./plan.ts";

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
