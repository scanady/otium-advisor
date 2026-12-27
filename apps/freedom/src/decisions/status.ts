import { describeChanges } from "../changes";
import { blocking, type Check } from "../figures";
import { isoDay } from "@kumiren/engine/days";
import { dateMonthLong, duration } from "@kumiren/engine/format";
import { confirmedSaving, newId, type ActionItem, type DecisionMetrics, type DecisionRecord, type Objective, type Plan } from "@kumiren/engine/plan";
import { buildContext } from "./context";
import { meetsBars } from "./answer";
import { latestRecord } from "@kumiren/engine/decisionRecords";
import { diffPlan, type Applied, type Recorded } from "./undo";
import type { Advice, Decision, DecisionContext, Evaluated, Option, Status } from "./types";

/*
 * A recorded decision keeps what it rested on (its basis), stamped with the version of the code
 * that wrote it down. When the code that works out a basis changes, the decision bumps its
 * version, and records made before are left alone rather than all flagged at once.
 *
 * Version 2 is the freedom answer: the advisor weighs two bars (the core funded on your plan,
 * needs holding in a worse market) where version 1 weighed "needs safe in N futures". A record
 * stamped before it was decided under the old rule, so it is re-checked: it is worth another look
 * when the advisor, on the new bars, would now choose something other than what is in effect.
 */

const DEFAULT_BASIS_VERSION = 2;

/** The version a record's basis was stamped with; records made before versions were stamped rest on the first. */
const versionOf = (record: DecisionRecord) => {
  const stamp = /^v(\d+):/.exec(record.basis);
  return stamp ? Number(stamp[1]) : 1;
};

/** The basis as it's stored: the version, then what the decision rests on. */
export const stampBasis = (d: Decision, ctx: DecisionContext) => `v${d.basisVersion ?? DEFAULT_BASIS_VERSION}:${d.basisOf(ctx)}`;

/** Whether what the decision rested on has changed. False when the record can't be compared (another basis version). */
function basisChanged(record: DecisionRecord, d: Decision, ctx: DecisionContext): boolean {
  const stamp = /^v(\d+):/.exec(record.basis);
  if (versionOf(record) !== (d.basisVersion ?? DEFAULT_BASIS_VERSION)) return false;
  return (stamp ? record.basis.slice(stamp[0].length) : record.basis) !== d.basisOf(ctx);
}

/** How far ahead, in shares of market histories or of the core funded, the advisor's pick must be before it counts as changing its mind. */
export const MATERIAL_SHARE = 0.05;
/** How many months earlier freedom must come for the same. */
const MATERIAL_MONTHS = 12;

/**
 * Whether `better` is a real step up from `held` for this household, and not the small difference
 * that comes from pricing the same choice again on the plan it left behind.
 */
function materially(better: DecisionMetrics, held: DecisionMetrics, obj: Objective): boolean {
  if (meetsBars(better, obj) !== meetsBars(held, obj)) return meetsBars(better, obj);
  return (
    better.needsHold - held.needsHold >= MATERIAL_SHARE ||
    better.coreOnPlan - held.coreOnPlan >= MATERIAL_SHARE ||
    held.freedom - better.freedom >= MATERIAL_MONTHS
  );
}

const monthsSince = (iso: string, today: Date) => {
  const d = new Date(iso);
  return (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
};

/**
 * `advice`: what the advisor recommends today, to notice when it no longer matches what you decided,
 * once priced (`evaluated`) it must be materially better than what's in effect, not just different.
 * `ctx`: the context of `plan`, to work out whether what the decision rested on has changed.
 */
export function statusOf(ctx: DecisionContext, d: Decision, all: Decision[], checks: Check[], advice: Advice | null, evaluated: Evaluated[] = []): Status {
  const { plan, today } = ctx;
  const record = latestRecord(plan, d.key);
  const revisit: string[] = [];
  if (record) {
    if (basisChanged(record, d, ctx)) revisit.push(`Something it rested on has changed since ${dateMonthLong(new Date(record.date))}.`);
    // What's in effect: the option the plan reflects now, or for one that changes no figure, what you chose.
    const chosen = d.options.find((o) => o.id === record.choice);
    const inEffect = chosen && (chosen.current || !chosen.apply) ? record.choice : d.options.find((o) => o.current)?.id;
    const now = advice?.recommended ?? null;
    const followed = record.choice === record.recommended;
    // Some options are relative to the plan they're offered on ("five years later"): offered again after
    // the choice was applied, the same id means doing it a second time, not the advisor changing its mind.
    const again = now === record.choice && !!chosen?.apply && !chosen.current;
    const priced = (id: string | undefined) => evaluated.find((e) => e.option.id === id)?.metrics;
    const [pick, held] = [priced(now ?? undefined), priced(inEffect)];
    // Choosing something changes the plan, and with it what is on offer: a further move on from there isn't a change of mind.
    const worthIt = !pick || !held || materially(pick, held, plan.objective);
    if (now && now !== inEffect && !again && worthIt && (followed || now !== record.recommended)) {
      const label = d.options.find((o) => o.id === now)?.label ?? now;
      revisit.push(`The advisor would now choose "${label}"${versionOf(record) < (d.basisVersion ?? DEFAULT_BASIS_VERSION) ? " on the new answer (the core funded on your plan, needs holding in a worse market)" : ""}.`);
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

/**
 * A decision that changes the monthly saving agrees to it: the money is not yet seen going in. Keep what was confirmed
 * before, so the plan says how much of its saving is still to put in place, and the ceiling doesn't rise with it.
 */
export function withConfirmedSaving(before: Plan, after: Plan): Plan {
  const to = after.savings.monthlyContribution;
  if (Math.abs(to - before.savings.monthlyContribution) < 0.5) return after;
  const confirmed = confirmedSaving(before);
  const savings = { ...after.savings };
  if (Math.abs(to - confirmed) < 0.5) delete savings.confirmedContribution;
  else savings.confirmedContribution = confirmed;
  return { ...after, savings };
}

/** Applies the chosen option and records the decision with its actions. */
export function recordDecision(
  plan: Plan,
  d: Decision,
  choice: Option,
  entry: { agreed: boolean[]; note: string; advice: Advice; metrics: DecisionMetrics | null },
  today: Date,
): Plan {
  const next = choice.apply ? withConfirmedSaving(plan, choice.apply(plan)) : plan;
  const day = (days: number) => {
    const t = new Date(today);
    t.setDate(t.getDate() + days);
    return isoDay(t);
  };
  const actions: ActionItem[] = (choice.actions ?? []).map((a) => ({ id: newId(), text: a.text, who: a.who, due: a.dueDays === null ? null : day(a.dueDays), done: null }));
  // What it changed, in words and exactly, so it can be listed and taken back later.
  const applied: Applied = choice.apply ? { changes: describeChanges(plan, next), revert: diffPlan(plan, next) } : { changes: [], revert: [] };
  const record: Recorded = {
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
    applied,
  };
  return { ...next, decisions: [...next.decisions, record] };
}
