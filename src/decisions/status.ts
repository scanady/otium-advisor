import { describeChanges } from "../changes";
import { blocking, isoDay, type Check } from "../figures";
import { dateMonthLong, duration } from "../format";
import { newId, type ActionItem, type DecisionMetrics, type DecisionRecord, type Objective, type Plan } from "../plan";
import { buildContext } from "./context";
import { funded, safe } from "./objective";
import { latestRecord } from "./records";
import { diffPlan, type Applied, type Recorded } from "./undo";
import type { Advice, Decision, DecisionContext, Evaluated, Option, Status } from "./types";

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

/** How far ahead, in shares of market histories or of what's paid for, the advisor's pick must be before it counts as changing its mind. */
export const MATERIAL_SHARE = 0.05;
/** How many months earlier freedom must come for the same. */
const MATERIAL_MONTHS = 12;

/**
 * Whether `better` is a real step up from `held` for this household, and not the small difference
 * that comes from pricing the same choice again on the plan it left behind.
 */
function materially(better: DecisionMetrics, held: DecisionMetrics, obj: Objective): boolean {
  if (safe(better, obj) !== safe(held, obj)) return safe(better, obj);
  return (
    better.needsLast - held.needsLast >= MATERIAL_SHARE ||
    better.lasts - held.lasts >= MATERIAL_SHARE ||
    funded(better) - funded(held) >= MATERIAL_SHARE ||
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
  today: Date,
): Plan {
  const next = choice.apply ? choice.apply(plan) : plan;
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
