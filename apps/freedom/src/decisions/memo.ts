import { earlyDeathCheck, project, type EarlyDeath, type EarlyDeathCheck, type Result } from "@kumiren/engine";
import { isoDay } from "@kumiren/engine/days";
import type { Plan } from "@kumiren/engine/plan";

/*
 * The decisions, the agenda and the reminders each ask the projection about the same plan, and
 * most edits change nothing the projection reads (a decision recorded, a figure checked). Answers
 * are kept for the last few plans, by what the projection reads: the whole plan but its decisions,
 * reviews, sources and objective, which it never looks at.
 */

const KEPT = 6;
const answers = new Map<string, unknown>();
const keys = new WeakMap<Plan, string>();

function planKey(plan: Plan, today: Date): string {
  let key = keys.get(plan);
  if (key === undefined) {
    const { decisions: _d, reviews: _r, sources: _s, objective: _o, ...read } = plan;
    key = JSON.stringify(read);
    keys.set(plan, key);
  }
  return `${isoDay(today)}|${key}`;
}

function remembered<T>(plan: Plan, today: Date, what: string, work: () => T): T {
  const key = `${what}|${planKey(plan, today)}`;
  if (answers.has(key)) {
    const kept = answers.get(key) as T;
    answers.delete(key);
    answers.set(key, kept);
    return kept;
  }
  const out = work();
  answers.set(key, out);
  if (answers.size > KEPT * 4) answers.delete(answers.keys().next().value!);
  return out;
}

/** The projection without market histories, as every decision reads it. */
export const contextProjection = (plan: Plan, today: Date): Result => remembered(plan, today, "context", () => project(plan, { today, runs: 0 }));

/** `earlyDeathCheck`, kept: it prices cover with about twenty projections. */
export const earlyDeath = (plan: Plan, death: EarlyDeath, today: Date): EarlyDeathCheck =>
  remembered(plan, today, `death:${JSON.stringify(death)}`, () => earlyDeathCheck(plan, death, today));
