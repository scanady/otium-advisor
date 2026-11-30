import { ACCOUNT_KINDS, newId, type Account, type AccountKind, type Plan, type Savings, type SavingsDetail, type TaxBucket } from "./plan";

/** Recomputes the totals the projection uses from groups or accounts. */
export function syncTotals(s: Savings): Savings {
  if (s.detail === "groups") return { ...s, balance: s.groups.retirement + s.groups.brokerage + s.groups.cash };
  if (s.detail === "accounts") {
    return {
      ...s,
      balance: s.accounts.reduce((a, x) => a + x.balance, 0),
      monthlyContribution: s.accounts.reduce((a, x) => a + x.monthlyContribution + x.employerMatch, 0),
    };
  }
  return s;
}

/** Updates savings and keeps the totals in step. */
export function setSavings(plan: Plan, f: (s: Savings) => Savings): Plan {
  return { ...plan, savings: syncTotals(f(plan.savings)) };
}

export function newAccount(kind: AccountKind, owner: Account["owner"] = 0, balance = 0): Account {
  return { id: newId(), name: ACCOUNT_KINDS[kind].label, kind, owner, balance, monthlyContribution: 0, employerMatch: 0 };
}

/**
 * Switches how savings are entered without losing what's there: a total becomes the
 * retirement group, groups become three accounts, and accounts roll up into groups.
 */
export function switchDetail(s: Savings, to: SavingsDetail): Savings {
  if (to === s.detail) return s;
  let next: Savings = { ...s, detail: to };
  if (to === "groups") {
    if (s.detail === "accounts") {
      const by = bucketTotals(s);
      next.groups = { retirement: by["pre-tax"] + by.roth + by.hsa, brokerage: by.taxable, cash: by.cash };
    } else if (s.groups.retirement + s.groups.brokerage + s.groups.cash === 0) {
      next.groups = { retirement: s.balance, brokerage: 0, cash: 0 };
    }
  }
  if (to === "accounts" && s.accounts.length === 0) {
    const g = s.detail === "groups" ? s.groups : { retirement: s.balance, brokerage: 0, cash: 0 };
    const accounts: Account[] = [];
    if (g.retirement > 0) accounts.push({ ...newAccount("retirement-other", 0, g.retirement), name: "Retirement accounts", monthlyContribution: s.monthlyContribution });
    if (g.brokerage > 0) accounts.push(newAccount("brokerage", "joint", g.brokerage));
    if (g.cash > 0) accounts.push(newAccount("cash", "joint", g.cash));
    next.accounts = accounts;
  }
  next = syncTotals(next);
  return next;
}

/** Balance by how it's taxed, when the household has told us; null for a single total. */
export function bucketTotals(s: Savings): Record<TaxBucket, number> {
  const out: Record<TaxBucket, number> = { "pre-tax": 0, roth: 0, taxable: 0, cash: 0, hsa: 0 };
  if (s.detail === "accounts") for (const a of s.accounts) out[ACCOUNT_KINDS[a.kind].bucket] += a.balance;
  else if (s.detail === "groups") {
    out["pre-tax"] = s.groups.retirement;
    out.taxable = s.groups.brokerage;
    out.cash = s.groups.cash;
  } else out["pre-tax"] = s.balance;
  return out;
}

export const TAX_BUCKETS: TaxBucket[] = ["pre-tax", "roth", "taxable", "cash", "hsa"];

/**
 * A rough blended tax on withdrawals from the mix of accounts: taxed-on-withdrawal money at
 * an assumed ordinary rate, brokerage at capital-gains rates on roughly half the value
 * (the rest being what you paid in), Roth, cash and HSA (for medical costs) at none.
 * A starting point for a conversation with a tax advisor, not a calculation of your tax.
 */
export const ASSUMED_ORDINARY_RATE = 0.2;
const BROKERAGE_RATE = 0.15 * 0.5;

export function estimatedWithdrawalTax(s: Savings): number | null {
  if (s.detail === "total") return null;
  const by = bucketTotals(s);
  const total = TAX_BUCKETS.reduce((a, b) => a + by[b], 0);
  if (total <= 0) return null;
  return (by["pre-tax"] * ASSUMED_ORDINARY_RATE + by.taxable * BROKERAGE_RATE) / total;
}

/** Money reachable before 59½ without penalty: brokerage and cash. */
export function reachableEarly(s: Savings): number | null {
  if (s.detail === "total") return null;
  const by = bucketTotals(s);
  return by.taxable + by.cash;
}
