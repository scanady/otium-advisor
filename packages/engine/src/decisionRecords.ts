import { isoDay } from "./days.ts";
import type { ActionItem, DecisionRecord, Plan } from "./plan.ts";

/** The decision recorded last for this key. */
export function latestRecord(plan: Plan, key: string): DecisionRecord | null {
  for (let i = plan.decisions.length - 1; i >= 0; i--) if (plan.decisions[i].key === key) return plan.decisions[i];
  return null;
}

/** Marks an action done (today) or open again. */
export function setActionDone(plan: Plan, actionId: string, done: boolean, today: Date): Plan {
  return {
    ...plan,
    decisions: plan.decisions.map((r) => (r.actions.some((a) => a.id === actionId) ? { ...r, actions: r.actions.map((a) => (a.id === actionId ? { ...a, done: done ? isoDay(today) : null } : a)) } : r)),
  };
}

/** Whether a decision about one person or goal ("life-cover:1", "goal-priority:g-nc") has lost what it was about. */
function subjectGone(plan: Plan, key: string): boolean {
  const at = key.indexOf(":");
  if (at < 0) return false;
  const subject = key.slice(at + 1);
  if (key.startsWith("life-cover:")) return plan.people.length < 2 || !plan.people[Number(subject)];
  if (key.startsWith("goal-priority:")) return !plan.goals.some((g) => g.id === subject);
  return false;
}

/** What a step settles, when more than one decision can settle it. */
const topicOf = (text: string) => (/^(Claim Social Security for |Note the claiming plan)/.test(text) ? "claim" : /^(Set up withdrawals in this order|Each December from freedom, convert)/.test(text) ? "draw" : null);

/** Actions from the decisions that stand (the latest per key, about something still in the plan), open ones first, by due date. */
export function standingActions(plan: Plan): { action: ActionItem; record: DecisionRecord }[] {
  const latest = new Map<string, DecisionRecord>();
  for (const r of plan.decisions) latest.set(r.key, r);
  const standing = [...latest.values()].filter((record) => !subjectGone(plan, record.key)).flatMap((record) => record.actions.map((action) => ({ action, record })));
  // Two decisions can say when to claim, or how to draw: the one made last is the one to carry out.
  const said = new Map<string, DecisionRecord>();
  for (const { action, record } of standing) { const t = topicOf(action.text); if (t && (said.get(t)?.date ?? "") <= record.date) said.set(t, record); }
  const out = standing.filter(({ action, record }) => { const t = topicOf(action.text); return t === null || said.get(t) === record; });
  return out.sort((a, b) => Number(!!a.action.done) - Number(!!b.action.done) || (a.action.due ?? "9999").localeCompare(b.action.due ?? "9999"));
}
