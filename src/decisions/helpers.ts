import { syncTotals } from "../accounts";
import { monthOf } from "../engine";
import { defaultBaseline, type BaselineId, type Plan, type Priority } from "../plan";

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
