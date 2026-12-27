import { isUndoable, stepsOf, type Step } from "../decisions";
import type { Recorded } from "../decisions";
import type { Advisor } from "@kumiren/engine";
import { isoDay } from "@kumiren/engine/days";
import type { DecisionRecord, Plan } from "@kumiren/engine/plan";
import { reviewState } from "@kumiren/engine/reviews";
import { resolveItem, type Agenda, type AgendaItem, type Parked } from "./agenda";

/** The address of the summary: `#/decide/summary`. Not an item of the agenda. */
export const SUMMARY_ID = "summary";

export interface DecidedToday {
  record: DecisionRecord;
  /** The agenda item it settled, when the agenda still has it. */
  item: AgendaItem | null;
  /** What it changed in the plan, in words. */
  changes: string[];
  /** Whether it kept what it did, so it can be taken back. */
  undoable: boolean;
}

export interface Waiting {
  who: Advisor;
  item: AgendaItem;
  /** The questions to bring, and whether each has an answer. */
  questions: { text: string; answered: boolean }[];
}

export interface LookAgain {
  what: string;
  /** ISO day. */
  on: string;
}

/** The check-in recorded today: what it changed, the note left, and when the next one is. */
export interface CheckinToday {
  changes: string[];
  notes: string;
  next: Date | null;
}

export interface Summary {
  /** The check-in recorded today, if there was one. */
  checkin: CheckinToday | null;
  decided: DecidedToday[];
  /** Reminders dealt with today. */
  handled: AgendaItem[];
  /** To-dos from the decisions that stand: open ones soonest first, then any ticked off today. */
  todos: Step[];
  /** What is with a professional. */
  waiting: Waiting[];
  lookAgain: LookAgain[];
}

/**
 * What a session came to: what was decided today, what is left to do and by when, what is with a
 * professional and the questions to bring, and when to look again.
 */
export function buildSummary(plan: Plan, agenda: Agenda, parked: Parked, today: Date, checked: Record<string, boolean>, estate: Parameters<typeof stepsOf>[2] = null): Summary {
  const day = isoDay(today);
  const latest = new Map<string, DecisionRecord>();
  for (const r of plan.decisions) if (isoDay(new Date(r.date)) === day) latest.set(r.key, r);
  const decided = [...latest.values()].map((record): DecidedToday => {
    const item = resolveItem(agenda, record.key);
    const applied = (record as Recorded).applied;
    return { record, item, changes: applied?.changes ?? [], undoable: isUndoable(record) };
  });

  const handled = Object.entries(parked.handled)
    .filter(([, on]) => on === day)
    .flatMap(([id]) => agenda.byId.get(id) ?? []);

  const waiting = [...agenda.items, ...agenda.decided]
    .filter((i) => i.state === "asked" && i.asked)
    .map((item): Waiting => ({ who: item.asked!, item, questions: item.questions.map((text, i) => ({ text, answered: !!checked[`${item.id}:${i}`] })) }));

  const lookAgain: LookAgain[] = [];
  for (const d of decided) if (d.item?.revisitOn) lookAgain.push({ what: d.item.label, on: d.item.revisitOn });
  const review = reviewState(plan, today);
  const done = plan.reviews.history.filter((r) => r.kind === "check-in").at(-1);
  const checkedIn = !!done && isoDay(new Date(done.date)) === day;
  // A check-in recorded today names the next one in the summary's first line; it isn't listed again here.
  if (!checkedIn && (review.state === "soon" || review.state === "ok")) lookAgain.push({ what: "Check-in", on: isoDay(review.due) });
  lookAgain.sort((a, b) => a.on.localeCompare(b.on));

  const checkin: CheckinToday | null = checkedIn ? { changes: done.changes, notes: done.notes, next: review.state === "setup" ? null : review.due } : null;

  return { checkin, decided, handled, todos: stepsOf(plan, today, estate).filter((t) => t.state !== "done" || t.action.done === day), waiting, lookAgain };
}

/** Whether there is nothing at all to say about the session. */
export const isQuiet = (s: Summary) => !s.checkin && !s.decided.length && !s.handled.length && !s.todos.length && !s.waiting.length && !s.lookAgain.length;

/** Whether nothing is left in Now (and no check-in step is waiting): the session has reached its end. */
export const nowIsEmpty = (a: Agenda) => a.now.length === 0 && a.checkin.every((i) => i.state === "done");
