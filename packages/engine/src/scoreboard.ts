import { freedomMonth, monthOf, project, shiftRetirement, withContribution, type Result } from "./engine.ts";
import { confirmedSaving, listedGoals, newId, purchaseOf, unconfirmedSaving, type Goal, type Plan } from "./plan.ts";

/*
 * Where each goal stands, and what the plan holds beyond them all. A goal is on track only when three things agree: the
 * plan funds it, it survives a worse market, and it doesn't lean on saving nobody has seen go in yet.
 */

/** `track`: all three hold. `risk`: the plan funds it, but not the other two. `short`: the plan doesn't fund it. */
export type Status = "track" | "risk" | "short";
export interface Standing {
  status: Status;
  /** What puts it at risk: the saving comes first, since that is theirs to settle today. */
  why?: "saving" | "market";
}

/** What is left: the id `scoresOf` gives what they mean to leave. */
export const LEAVE = "@leave";
const FULL = 0.995;

/** Whether a projection funds each goal in full, on its steady path. */
function fundedOn(plan: Plan, r: Result): (g: Goal) => boolean {
  const needs = (r.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 0) >= FULL;
  const items = new Map(r.onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
  return (g) => ((purchaseOf(plan, g) ?? g).priority === "need" ? needs : (items.get(g.id) ?? 0) >= FULL);
}

/** Every goal with a cost, and what they mean to leave. Null until the market runs are in: without them nothing can be called on track. */
export function scoresOf(plan: Plan, r: Result, today: Date): Map<string, Standing> | null {
  const markets = r.odds.markets;
  if (!markets) return null;
  const seen = unconfirmedSaving(plan) >= 1 ? project(withContribution(plan, confirmedSaving(plan)), { today, runs: 0, skipEarliest: true }) : null;
  const planned = fundedOn(plan, r);
  const confirmed = seen && fundedOn(plan, seen);
  const needsHold = markets.needsHold >= plan.objective.needsHold - 1e-9;
  const worse = new Map(markets.worse.funding.map((f) => [f.id, f.funded]));
  const standing = (funded: boolean, onSeen: boolean, inWorse: boolean): Standing => (!funded ? { status: "short" } : !onSeen ? { status: "risk", why: "saving" } : !inWorse ? { status: "risk", why: "market" } : { status: "track" });

  const out = new Map<string, Standing>();
  for (const g of listedGoals(plan)) {
    if (!(g.amount > 0)) continue;
    // A home and what it costs to keep are one goal: it is only as safe as both.
    const parts = [g, ...plan.goals.filter((x) => purchaseOf(plan, x)?.id === g.id)];
    out.set(g.id, standing(parts.every(planned), !confirmed || parts.every(confirmed), g.priority === "need" ? needsHold : parts.every((x) => (worse.get(x.id) ?? 0) >= FULL)));
  }
  const { leaving } = r.onPlan;
  if (leaving && leaving.planned > 0) out.set(LEAVE, standing(leaving.funded >= FULL, !seen || (seen.onPlan.leaving?.funded ?? 0) >= FULL, (markets.worse.leave?.funded ?? 0) >= FULL));
  return out;
}

export const countStandings = (scores: Map<string, Standing>): Record<Status, number> => {
  const n = { track: 0, risk: 0, short: 0 };
  for (const s of scores.values()) n[s.status]++;
  return n;
};

/** A one-time goal they've done: out of what the plan still has to pay for, kept to look back on. */
export function finishGoal(plan: Plan, id: string, on: string): Plan {
  const goal = plan.goals.find((g) => g.id === id);
  return goal ? { ...plan, goals: plan.goals.filter((g) => g.id !== id), finished: [...(plan.finished ?? []), { goal, on }] } : plan;
}

export function reopenGoal(plan: Plan, id: string): Plan {
  const was = plan.finished?.find((f) => f.goal.id === id);
  return was ? { ...plan, goals: [...plan.goals, was.goal], finished: plan.finished!.filter((f) => f !== was) } : plan;
}

/** Whether it can be marked done: something that happens once, and isn't a home the plan has still to turn into something they own. */
export const canFinish = (plan: Plan, g: Goal) => g.frequency === "once" && g.amount > 0 && !g.asset && !plan.assets.some((a) => a.purchaseGoal === g.id);

/** What to do with money the plan doesn't need. */
export type ExtraUse = "keep" | "sooner" | "spend";
export interface Extra {
  /** At freedom, beyond everything asked for and a tenth more. */
  amount: number;
  /** What each use of all of it would come to. */
  sooner: { months: number; plan: Plan } | null;
  spend: { yearly: number; plan: Plan } | null;
  /** Kept and never needed: what heirs would get beyond what they mean to leave. */
  left: number;
}

/** A tenth beyond everything is kept in hand whatever is done with the rest: the same margin that is called room to spare. */
const MARGIN = 1.1;
const beyond = (r: Result) => r.projectedAtFreedom - MARGIN * Math.max(r.onPlan.coreNestEgg, r.requirement.nestEgg);

/** What the plan holds beyond everything asked of it, and what it would buy. Null when there is none, or when it rests on saving not seen yet. */
export function extraOf(plan: Plan, r: Result, today: Date): Extra | null {
  if (plan.goals.every((g) => !(g.amount > 0)) || unconfirmedSaving(plan) >= 1) return null;
  const amount = beyond(r);
  if (!(amount > 0) || r.onPlan.layers.some((l) => l.funded < FULL)) return null;
  const fits = (p: Plan) => { const x = project(p, { today, runs: 0, skipEarliest: true }); return beyond(x) >= 0 && x.onPlan.layers.every((l) => l.funded >= FULL); };
  /** The most of something that still fits, between 0 and `top`, by halves. */
  const most = (top: number, make: (n: number) => Plan) => {
    let [low, high] = [0, top];
    while (high > low) { const mid = Math.ceil((low + high) / 2); if (fits(make(mid))) low = mid; else high = mid - 1; }
    return low;
  };
  const sooner = (n: number) => shiftRetirement(plan, -n, today);
  const ahead = freedomMonth(plan) - monthOf(today.getFullYear(), today.getMonth() + 1);
  const months = ahead > 0 ? most(ahead, sooner) : 0;
  const id = newId();
  const STEP = 500;
  const spend = (n: number): Plan => ({ ...plan, goals: [...plan.goals, { id, name: "Extra to enjoy", category: "other", amount: n * STEP, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want", votes: plan.people.map(() => null), note: "" } as Goal] });
  // Spread over even ten years, nothing yearly could be more than a tenth of it.
  const steps = most(Math.floor(amount / 10 / STEP), spend);
  return {
    amount,
    sooner: months > 0 ? { months, plan: sooner(months) } : null,
    spend: steps > 0 ? { yearly: steps * STEP, plan: spend(steps) } : null,
    left: Math.max(0, (r.onPlan.path.at(-1) ?? 0) - r.onPlan.leave),
  };
}
