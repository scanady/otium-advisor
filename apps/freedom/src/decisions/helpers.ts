import { removeGoal } from "@kumiren/engine/assets";
import { syncTotals } from "@kumiren/engine/accounts";
import { estimate } from "@kumiren/engine/format";
import { firstRetiree, monthOf, planEnd, resolveUntil, resolveWhen, retireMonth } from "@kumiren/engine";
import { defaultBaseline, type BaselineId, type Goal, type Plan, type Priority } from "@kumiren/engine/plan";

export const r2 = (n: number) => Number(n.toPrecision(2));
export const nowMonthOf = (today: Date) => monthOf(today.getFullYear(), today.getMonth() + 1);

/** Sets the total saved each month, spreading a change across accounts in proportion to what goes in now. */
export function withMonthlySaving(plan: Plan, total: number): Plan {
  const s = plan.savings;
  if (s.detail !== "accounts" || !s.accounts.length) return { ...plan, savings: { ...s, monthlyContribution: Math.max(0, total) } };
  const own = s.accounts.reduce((a, x) => a + x.monthlyContribution, 0);
  const extra = total - s.monthlyContribution;
  const accounts =
    own > 0
      ? s.accounts.map((x) => ({ ...x, monthlyContribution: Math.max(0, Math.round(x.monthlyContribution * (1 + extra / own))) }))
      : s.accounts.map((x, i) => (i === 0 ? { ...x, monthlyContribution: Math.max(0, Math.round(extra)) } : x));
  // Whole dollars in each account can leave the sum a few dollars off the total asked for: the largest takes the difference.
  const off = Math.round(total) - syncTotals({ ...s, accounts }).monthlyContribution;
  if (off !== 0 && total >= 0 && Number.isInteger(total)) {
    const at = accounts.reduce((best, x, i) => (x.monthlyContribution > accounts[best].monthlyContribution ? i : best), 0);
    accounts[at] = { ...accounts[at], monthlyContribution: Math.max(0, accounts[at].monthlyContribution + off) };
  }
  return { ...plan, savings: syncTotals({ ...s, accounts }) };
}

export const setBaseline = (plan: Plan, id: BaselineId, enabled: boolean): Plan => ({
  ...plan,
  baseline: plan.baseline.map((b) => (b.id === id ? { ...b, enabled, amount: enabled && b.amount <= 0 ? (defaultBaseline().find((d) => d.id === id)?.amount ?? 0) : b.amount } : b)),
});

export const PRIORITY_RANK: Record<Priority, number> = { need: 0, want: 1, wish: 2 };

/* --- spending: the levers that change what the goals cost, never a need */

/** The freedom decision's options that change what the goals cost (a combined one changes the date and saving too). */
export const SPENDING_OPTIONS = ["trim-wants", "leave-wants", "leave-goal", "trim-stretch"] as const;
export const isSpendingOption = (id: string) => (SPENDING_OPTIONS as readonly string[]).includes(id);

/** The plan with every want's cost cut by this share, to the whole dollar. Needs, wishes and what you leave are untouched. */
export const trimWants = (plan: Plan, percent: number): Plan => ({
  ...plan,
  goals: plan.goals.map((g) => (g.priority === "want" ? { ...g, amount: Math.round(g.amount * (1 - percent / 100)) } : g)),
});

/**
 * The plan without these goals. Leaving out a purchase takes what it buys with it (`removeGoal`); when that would take a
 * need as well (a need that keeps the thing up), the goal stays on the list at nothing instead, so a need is never cut.
 */
export function leaveOut(plan: Plan, ids: string[]): Plan {
  let next = plan;
  for (const id of ids) {
    const gone = removeGoal(next, id);
    const takesANeed = next.goals.some((g) => g.priority === "need" && !gone.goals.some((x) => x.id === g.id));
    next = takesANeed ? { ...next, goals: next.goals.map((g) => (g.id === id ? { ...g, amount: 0 } : g)) } : gone;
  }
  return next;
}

/** What a goal costs each time it comes round, in words after its name: "$25,000 a year", "$45,000 every 8 years", "$650,000". */
function costWords(g: Goal): string {
  const every = Math.max(1, Math.round(g.everyYears));
  const total = estimate(g.amount * g.count);
  return g.frequency === "once" ? total : every > 1 ? `${total} every ${every} years` : `${total} a year`;
}

/** The goal's name inside a sentence. */
const nameIn = (g: Goal) => g.name.trim() || "an unnamed goal";

/** How many goals a sentence names before it counts the rest. */
const NAMED = 3;

/** To put a one-off cost beside one that repeats, a goal that repeats counts for this many years of it. */
const RECURRING_YEARS = 20;

/**
 * What a change to the plan does to each goal it touches, in the household's own goal names, the biggest cut first:
 * "Big trips from $25,000 a year to $17,500 a year; NC retreat left out ($650,000)". Empty when no goal's cost changed.
 */
export function goalChanges(plan: Plan, moved: Plan): string {
  const lines = plan.goals.flatMap((was) => {
    const now = moved.goals.find((g) => g.id === was.id);
    const cut = was.amount * was.count - (now ? now.amount * now.count : 0);
    if (cut === 0) return [];
    const text = !now || now.amount * now.count === 0 ? `${nameIn(was)} left out (${costWords(was)})` : `${nameIn(was)} from ${costWords(was)} to ${costWords(now)}`;
    return [{ cut: was.frequency === "once" ? cut : (cut / Math.max(1, Math.round(was.everyYears))) * RECURRING_YEARS, text }];
  });
  const sorted = lines.sort((a, b) => b.cut - a.cut).map((l) => l.text);
  return sorted.length > NAMED ? `${sorted.slice(0, NAMED).join("; ")}; and ${sorted.length - NAMED} more` : sorted.join("; ");
}

/**
 * The goals' cost a year in the first year of freedom, against the household's take-home pay now: what Set up says when
 * the two don't sit together. Null when pay wasn't entered or the goals come to no more than a tenth over it.
 * Recurring goals only, as typed (before they grow and before built-in costs), each for the months it runs in that year.
 */
export const REALITY_OVER = 1.1;
export function goalsAgainstPay(plan: Plan): { goals: number; pay: number } | null {
  const pay = Math.round(plan.people.reduce((n, p) => n + p.workIncome, 0) / 1000) * 1000;
  if (pay <= 0 || !plan.goals.length || !plan.people.length) return null;
  const freedom = retireMonth(plan.people[firstRetiree(plan.people)]);
  const end = Math.min(freedom + 12, planEnd(plan.people));
  const goals = plan.goals.reduce((sum, g) => {
    if (g.frequency !== "recurring" || g.amount <= 0) return sum;
    const from = Math.max(freedom, resolveWhen(g.start, plan.people, freedom));
    const to = Math.min(end, resolveUntil(g.end, plan.people, freedom));
    return sum + (((g.amount * g.count) / Math.max(1, Math.round(g.everyYears))) * Math.max(0, to - from)) / 12;
  }, 0);
  return goals > pay * REALITY_OVER ? { goals, pay } : null;
}

/** The one plain line: "Your goals come to $172,000 a year; the take-home pay you entered is about $140,000." Null when they sit together or pay wasn't entered. */
export function realityLine(plan: Plan): string | null {
  const r = goalsAgainstPay(plan);
  return r ? `Your goals come to ${estimate(r.goals)} a year; the take-home pay you entered is about ${estimate(r.pay)}.` : null;
}
