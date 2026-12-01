import { blocking, isoDay, type Check } from "../figures";
import { duration } from "../format";
import { newId, type ActionItem, type DecisionMetrics, type DecisionRecord, type Plan } from "../plan";
import { buildContext } from "./context";
import { latestRecord } from "./records";
import type { Advice, Decision, DecisionContext, Option, Status } from "./types";

/*
 * A recorded decision keeps what it rested on (its basis), stamped with the version of the code
 * that wrote it down. When the code that works out a basis changes, the decision bumps its
 * version, and records made before are left alone rather than all flagged at once.
 */

const DEFAULT_BASIS_VERSION = 1;

/** The basis as it's stored: the version, then what the decision rests on. */
export const stampBasis = (d: Decision, ctx: DecisionContext) => `v${d.basisVersion ?? DEFAULT_BASIS_VERSION}:${d.basisOf(ctx)}`;

/** Whether what the decision rested on has changed. False when the record can't be compared (another basis version). */
function basisChanged(record: DecisionRecord, d: Decision, ctx: DecisionContext): boolean {
  const stamp = /^v(\d+):/.exec(record.basis);
  // Records made before basis versions rested on the first version, unstamped.
  const version = stamp ? Number(stamp[1]) : DEFAULT_BASIS_VERSION;
  if (version !== (d.basisVersion ?? DEFAULT_BASIS_VERSION)) return false;
  return (stamp ? record.basis.slice(stamp[0].length) : record.basis) !== d.basisOf(ctx);
}

const monthsSince = (iso: string, today: Date) => {
  const d = new Date(iso);
  return (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
};

/**
 * `advice`: what the advisor recommends today, to notice when it no longer matches what you decided.
 * `ctx`: the context of `plan`, to work out whether what the decision rested on has changed.
 */
export function statusOf(ctx: DecisionContext, d: Decision, all: Decision[], checks: Check[], advice: Advice | null): Status {
  const { plan, today } = ctx;
  const record = latestRecord(plan, d.key);
  const revisit: string[] = [];
  if (record) {
    if (basisChanged(record, d, ctx)) revisit.push(`Something it rested on has changed since ${new Date(record.date).toLocaleDateString("en-US", { month: "long", year: "numeric" })}.`);
    // What's in effect: the option the plan reflects now, or for one that changes no figure, what you chose.
    const chosen = d.options.find((o) => o.id === record.choice);
    const inEffect = chosen && (chosen.current || !chosen.apply) ? record.choice : d.options.find((o) => o.current)?.id;
    const now = advice?.recommended ?? null;
    const followed = record.choice === record.recommended;
    // Some options are relative to the plan they're offered on ("five years later"): offered again after
    // the choice was applied, the same id means doing it a second time, not the advisor changing its mind.
    const again = now === record.choice && !!chosen?.apply && !chosen.current;
    if (now && now !== inEffect && !again && (followed || now !== record.recommended)) {
      revisit.push(`The advisor would now choose "${d.options.find((o) => o.id === now)?.label ?? now}".`);
    }
    if (d.revisitMonths !== null && monthsSince(record.date, today) >= d.revisitMonths) revisit.push(`It's been ${duration(monthsSince(record.date, today))} since you decided.`);
  }
  const waitingOn = all.filter((o) => o !== d && d.after.some((a) => o.key === a || o.key.startsWith(`${a}:`)) && !latestRecord(plan, o.key));
  return { record, revisit, checks: blocking(checks, d.needs), waitingOn };
}

/** What stands in the way of recording it well: figures to check, decisions that come first. It can still be recorded. */
export const heldUp = (s: Status) => s.checks.length > 0 || s.waitingOn.length > 0;

/** Undecided, or decided and worth another look. Whether it's held up doesn't matter: gates only advise. */
export const isOpen = (s: Status) => !s.record || s.revisit.length > 0;

/** Applies the chosen option and records the decision with its actions. */
export function recordDecision(
  plan: Plan,
  d: Decision,
  choice: Option,
  entry: { agreed: boolean[]; note: string; advice: Advice; metrics: DecisionMetrics | null },
  today: Date = new Date(),
): Plan {
  const next = choice.apply ? choice.apply(plan) : plan;
  const day = (days: number) => {
    const t = new Date(today);
    t.setDate(t.getDate() + days);
    return isoDay(t);
  };
  const actions: ActionItem[] = (choice.actions ?? []).map((a) => ({ id: newId(), text: a.text, who: a.who, due: a.dueDays === null ? null : day(a.dueDays), done: null }));
  const record: DecisionRecord = {
    id: newId(),
    key: d.key,
    date: today.toISOString(),
    question: d.question,
    choice: choice.id,
    choiceLabel: choice.label,
    recommended: entry.advice.recommended,
    reason: entry.advice.reason,
    provisional: d.provisional !== null,
    agreed: entry.agreed,
    note: entry.note.trim(),
    metrics: entry.metrics,
    // What it rests on is read off the plan it left behind, so applying the choice never makes the decision look stale.
    basis: stampBasis(d, buildContext(next, today)),
    actions,
  };
  return { ...next, decisions: [...next.decisions, record] };
}
