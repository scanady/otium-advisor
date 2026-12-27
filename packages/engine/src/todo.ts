import { isLate as stepLate, stepsOf } from "./decisionSteps.ts";
import { dayDate, isoDay } from "./days.ts";
import type { Estate } from "./estate.ts";
import { isLate as estateLate, isSigned, signing, stepsFor } from "./estateSteps.ts";
import { nextTrial, trialsFor } from "./estateHandbook.ts";
import { situationOf } from "./estatePlan.ts";
import type { Household, Raw } from "./household.ts";
import { nameOf } from "./people.ts";
import type { Plan } from "./plan.ts";
import { reviewState } from "./reviews.ts";
import { jobsOf, type Job } from "./rounds.ts";

/*
 * Everything there is to do, from both plans and the calendar, in one order. Nothing is kept here: each thing is done, and
 * remembered, where it belongs, and this only gathers them. A thing both plans ask for is listed once, from the estate plan.
 */

export type App = "freedom" | "estate";
/** `wait`: something has to come first. `check`: marked done, but the records say otherwise. */
export type TodoState = "open" | "wait" | "asked" | "check";

export interface Todo {
  /** The same from one day to the next. */
  id: string;
  /** The app it is done in; null for a yearly job, done on the list itself. */
  app: App | null;
  title: string;
  /** Whose it is, by person id: everyone, when it takes them all. */
  who: string[];
  /** YYYY-MM-DD; null until they pick a day. */
  due: string | null;
  state: TodoState;
  late: boolean;
  yearly: boolean;
  /** The day it was done, "" when no day was kept; absent while it is still to do. */
  done?: string;
  /** The decision it carries out, by its key. */
  decision?: string;
  /** What it waits for, or which year was missed. */
  note?: string;
  /** Where it is done, in its own app. */
  at: string;
  job?: Job;
}

export interface Todos {
  /** What is still to do, by day. */
  list: Todo[];
  done: Todo[];
}

/** What Kumiren Freedom's steps need to know of the estate plan, so the two never disagree. Null when there is none yet. */
export function estateSide(household: Household, freedom: Raw | null, estate: Estate | null, today: Date): { signed: boolean } | null {
  const design = estate?.plan.design;
  if (!estate || !design) return null;
  return { signed: isSigned(situationOf(household, estate, today.getFullYear(), freedom, today), estate, design) };
}

/** Who the estate plan leaves things to in the end: how many people share it, and the part that goes to charity. Null until someone is named. */
export function heirsNamed(household: Household, freedom: Raw | null, estate: Estate | null, today: Date): { people: number; charity: number } | null {
  if (!estate) return null;
  const { heirs } = situationOf(household, estate, today.getFullYear(), freedom, today);
  if (heirs.length === 0) return null;
  return { people: heirs.filter((h) => !h.charity).length, charity: heirs.filter((h) => h.charity).reduce((n, h) => n + h.share, 0) };
}

const COVERED = new Set(["attorney", "beneficiaries"]);

export function todosOf({ household, freedom, plan, estate, today }: { household: Household; freedom: Raw | null; plan: Plan | null; estate: Estate | null; today: Date }): Todos {
  const day = isoDay(today);
  const everyone = household.people.map((p) => p.id);
  const list: Todo[] = [];
  const done: Todo[] = [];
  const died = Object.keys(estate?.plan.died ?? {});
  const chosen = estate !== null && estate.plan.design !== null && estate.plan.aim !== null;

  if (plan) {
    for (const x of stepsOf(plan, today)) {
      if (chosen && COVERED.has(x.kind ?? "")) continue;
      const over = x.state === "done";
      (over ? done : list).push({ id: `freedom-${x.id}`, app: "freedom", title: x.title, who: x.by === "both" ? everyone : [plan.people[x.by].id], due: x.due, state: x.state === "later" || x.state === "done" ? "open" : x.state, ...(over && { done: x.action.done ?? "" }), late: stepLate(x, day), yearly: x.yearly, decision: x.record.key, ...(x.missed && { note: missedNote(x.missed) }), at: `#/decide/todo/${x.id}` });
    }
    const review = reviewState(plan, today);
    if (review.state !== "setup") {
      const due = isoDay(review.due);
      list.push({ id: "freedom-check-in", app: "freedom", title: "Check in on your freedom plan", who: everyone, due, state: "open", late: due < day, yearly: false, at: "#/decide" });
    }
  }

  if (estate && died.length > 0) {
    const gone = household.people.find((p) => died.includes(p.id));
    const id = died.includes("last") || !gone ? "last" : gone.id;
    list.push({ id: "estate-after", app: "estate", title: id === "last" ? "Go through what to do now" : `Go through what to do after ${nameOf(gone!, 0)}'s death`, who: everyone.filter((x) => !died.includes(x)), due: null, state: "open", late: false, yearly: false, at: `#/after/${id}` });
  } else if (estate && chosen) {
    const { design } = estate.plan;
    const s = situationOf(household, estate, today.getFullYear(), freedom, today);
    if (s.heirs.length > 0) {
      for (const x of stepsFor(s, household, estate, design!, today).flatMap((g) => g.steps)) {
        const over = x.state === "done";
        (over ? done : list).push({ id: `estate-${x.id}`, app: "estate", title: x.text, who: x.who === "both" ? everyone : [x.who], due: x.by, state: x.state === "done" ? "open" : x.state, ...(over && { done: x.seen ?? "" }), late: estateLate(x, day), yearly: false, ...(x.state === "wait" && x.note && { note: x.note }), at: `#/real/todo/${x.id}` });
      }
      // Practice runs join once it is signed: what went wrong, what is due again, and one that hasn't been tried.
      if (isSigned(s, estate, design!)) {
        const trials = trialsFor(s, estate, design!, today);
        const fresh = trials.find((x) => x.state === "new");
        for (const x of trials) if (x.state === "fix" || (x.due !== null && x.state !== "wait") || (x === fresh && nextTrial(trials) === x))
          list.push({ id: `estate-try-${x.id}`, app: "estate", title: x.text, who: everyone, due: x.due, state: x.state === "fix" ? "check" : "open", late: x.due !== null && x.due < day, yearly: false, ...(x.state === "fix" && { note: x.fix ? `Last time: ${x.fix}` : "Something went wrong last time" }), at: `#/handbook/try/${x.id}` });
      }
      // The yearly look back starts once there is something signed to keep up to date.
      const since = estate.plan.reviewed ?? (isSigned(s, estate, design!) ? estate.plan.steps[signing(design!)]?.seen || null : null);
      if (since) {
        const from = dayDate(since);
        const due = isoDay(new Date(from.getFullYear() + 1, from.getMonth(), from.getDate(), 12));
        list.push({ id: "estate-check-in", app: "estate", title: "Check in on your estate plan", who: everyone, due, state: "open", late: due < day, yearly: true, at: "#/real/keep" });
      }
    }
  }

  for (const job of jobsOf(household, plan, today)) {
    const over = !job.yearly && job.done !== null;
    (over ? done : list).push({ id: job.id, app: null, title: job.title, who: job.who === "both" ? everyone : [job.who], due: job.due, state: "open", ...(over && { done: job.done! }), late: !over && job.due < day, yearly: job.yearly, ...(job.missed && { note: missedNote(job.missed) }), at: `#/todo/${job.id}`, job });
  }
  const rank = (x: Todo) => (x.state === "wait" ? 1 : 0);
  return { list: list.sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || rank(a) - rank(b)), done: done.sort((a, b) => b.done!.localeCompare(a.done!)) };
}

const missedNote = (year: number) => `${year}'s was never marked done`;

export interface TodoGroups {
  /** Late, needing another look, or due within a month. */
  now: Todo[];
  /** No day yet: next in line, in the order they are done. */
  undated: Todo[];
  /** The twelve months ahead, those with something in them. */
  months: { month: string; items: Todo[] }[];
  /** Beyond a year. */
  later: Todo[];
}

/** The list in the order to read it. */
export function grouped(list: Todo[], today: Date): TodoGroups {
  const soon = isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 31, 12));
  const year = isoDay(new Date(today.getFullYear() + 1, today.getMonth(), 0, 12));
  const now = list.filter((x) => x.late || x.state === "check" || (x.due !== null && x.due <= soon && x.state !== "wait"));
  const rest = list.filter((x) => !now.includes(x));
  const months = new Map<string, Todo[]>();
  for (const x of rest) if (x.due !== null && x.due <= year) months.set(x.due.slice(0, 7), [...(months.get(x.due.slice(0, 7)) ?? []), x]);
  return { now, undated: rest.filter((x) => x.due === null), months: [...months].map(([month, items]) => ({ month, items })), later: rest.filter((x) => x.due !== null && x.due > year) };
}

/** How much there is to do within a year, and how much of it is late: the one count shown, wherever it is. */
export function countOf(list: Todo[], today: Date): { near: number; late: number } {
  return { near: list.length - grouped(list, today).later.length, late: list.filter((x) => x.late).length };
}

/** Marks a job done on a day, or open again. */
export function setRound(rounds: Record<string, string> | undefined, id: string, day: string | null): Record<string, string> {
  const { [id]: _was, ...rest } = rounds ?? {};
  return day === null ? rest : { ...rest, [id]: day };
}

const escaped = (text: string) => text.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
/** A line of a calendar file is at most 75 bytes; what is longer goes on, after a space, on the next. */
function folded(line: string): string {
  const out: string[] = [];
  let part = "";
  let size = 0;
  for (const c of line) {
    const bytes = new TextEncoder().encode(c).length;
    if (size + bytes > 74) { out.push(part); part = " "; size = 1; }
    part += c;
    size += bytes;
  }
  return [...out, part].join("\r\n");
}

/** The dated things as a calendar file: whole days, a reminder a week before, yearly ones repeating. Adding a newer file updates the same entries. */
export function calendarFile(list: Todo[], today: Date): string {
  const compact = (iso: string) => iso.replaceAll("-", "");
  const stamp = `${today.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const next = (iso: string) => { const d = dayDate(iso); d.setDate(d.getDate() + 1); return isoDay(d); };
  const events = list.filter((x) => x.due !== null).flatMap((x) => {
    // A late one is put on today: a day that has gone by is never looked at.
    const on = x.late ? isoDay(today) : x.due!;
    return [
      "BEGIN:VEVENT", `UID:${x.id.replace(/[^\w.-]/g, "-")}@kumiren`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(on)}`, `DTEND;VALUE=DATE:${compact(next(on))}`,
      ...(x.yearly && !x.late ? ["RRULE:FREQ=YEARLY"] : []),
      `SUMMARY:${escaped(x.title)}`, `DESCRIPTION:${escaped(`How to do it is in Kumiren ${x.app === "estate" ? "Estate" : "Freedom"}, under To do.`)}`, "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escaped(x.title)}`, "TRIGGER:-P7D", "END:VALARM", "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kumiren//To do//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR", ""].map(folded).join("\r\n");
}
