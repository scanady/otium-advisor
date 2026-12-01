import { isoDay } from "../figures";
import type { ActionItem, DecisionRecord, Plan } from "../plan";

/** The decision recorded last for this key. */
export function latestRecord(plan: Plan, key: string): DecisionRecord | null {
  for (let i = plan.decisions.length - 1; i >= 0; i--) if (plan.decisions[i].key === key) return plan.decisions[i];
  return null;
}

/** Marks an action done (today) or open again. */
export function setActionDone(plan: Plan, actionId: string, done: boolean, today: Date = new Date()): Plan {
  return {
    ...plan,
    decisions: plan.decisions.map((r) => (r.actions.some((a) => a.id === actionId) ? { ...r, actions: r.actions.map((a) => (a.id === actionId ? { ...a, done: done ? isoDay(today) : null } : a)) } : r)),
  };
}

/** Actions from the decisions that stand (the latest per key), open ones first, by due date. */
export function standingActions(plan: Plan): { action: ActionItem; record: DecisionRecord }[] {
  const latest = new Map<string, DecisionRecord>();
  for (const r of plan.decisions) latest.set(r.key, r);
  const out = [...latest.values()].flatMap((record) => record.actions.map((action) => ({ action, record })));
  return out.sort((a, b) => Number(!!a.action.done) - Number(!!b.action.done) || (a.action.due ?? "9999").localeCompare(b.action.due ?? "9999"));
}
