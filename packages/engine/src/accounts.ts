import { ACCOUNT_KINDS, emptySavings, newId, type Person, type Account, type AccountKind, type Plan, type Savings, type SavingsDetail, type TaxBucket } from "./plan.ts";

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
  const next = syncTotals(f(plan.savings));
  // Typing what you save now says what happens today: a change still waiting to be put in place is no longer waiting.
  if (next.confirmedContribution !== undefined && Math.abs(next.monthlyContribution - plan.savings.monthlyContribution) >= 0.005) {
    const { confirmedContribution: _waiting, ...confirmed } = next;
    return { ...plan, savings: confirmed };
  }
  return { ...plan, savings: next };
}

export function newAccount(kind: AccountKind, owner: Account["owner"] = 0, balance = 0): Account {
  return { id: newId(), name: "", provider: "", kind, owner, balance, monthlyContribution: 0, employerMatch: 0 };
}

const sameMoney = (a: number, b: number) => Math.abs(a - b) < 0.005;
const sameGroups = (a: Savings["groups"], b: Savings["groups"]) => sameMoney(a.retirement, b.retirement) && sameMoney(a.brokerage, b.brokerage) && sameMoney(a.cash, b.cash);
const sumGroups = (g: Savings["groups"]) => g.retirement + g.brokerage + g.cash;

/** Accounts as three groups: retirement (pre-tax, Roth and HSA), brokerage and cash. */
function groupsOf(accounts: Account[]): Savings["groups"] {
  const by = bucketTotals({ ...emptySavings(), detail: "accounts", accounts });
  return { retirement: by["pre-tax"] + by.roth + by.hsa, brokerage: by.taxable, cash: by.cash };
}

/**
 * Switches how savings are entered without losing what's there: a total becomes the
 * retirement group, groups become three accounts, and accounts roll up into groups. Groups or
 * accounts left from an earlier visit come back only while they still add up to what's entered
 * now; otherwise what was just typed wins. `owner` holds a retirement balance that had no account
 * (a couple passes "joint", so nothing is handed to one person unasked).
 */
export function switchDetail(s: Savings, to: SavingsDetail, owner: Account["owner"] = 0): Savings {
  if (to === s.detail) return s;
  let next: Savings = { ...s, detail: to };
  if (to === "groups") {
    if (s.detail === "accounts") next.groups = groupsOf(s.accounts);
    else if (!sameMoney(sumGroups(s.groups), s.balance)) next.groups = { retirement: s.balance, brokerage: 0, cash: 0 };
  }
  if (to === "accounts") {
    const g = s.detail === "groups" ? s.groups : { retirement: s.balance, brokerage: 0, cash: 0 };
    const held = groupsOf(s.accounts);
    const saving = s.accounts.reduce((a, x) => a + x.monthlyContribution + x.employerMatch, 0);
    const kept = s.accounts.length > 0 && sameMoney(saving, s.monthlyContribution) && (s.detail === "groups" ? sameGroups(held, g) : sameMoney(sumGroups(held), s.balance));
    if (!kept) {
      const accounts: Account[] = [];
      // Someone with nothing saved yet still keeps the monthly saving, in a retirement account.
      if (g.retirement > 0 || s.monthlyContribution > 0) accounts.push({ ...newAccount("retirement-other", owner, g.retirement), monthlyContribution: s.monthlyContribution });
      if (g.brokerage > 0) accounts.push(newAccount("brokerage", "joint", g.brokerage));
      if (g.cash > 0) accounts.push(newAccount("cash", "joint", g.cash));
      next.accounts = accounts;
    }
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
/** Money reachable before 59½ without penalty: brokerage and cash. */
export function reachableEarly(s: Savings): number | null {
  if (s.detail === "total") return null;
  const by = bucketTotals(s);
  return by.taxable + by.cash;
}

/**
 * Your own name, or one built from owner, where it's held and type: "Steve's Schwab brokerage
 * account", "Joint Chase savings", "Eileen's Fidelity 401(k)". Pass `all` (every account) so
 * two that would read the same get told apart: "Steve's 401(k) 2".
 */
export function accountLabel(a: Account, people: Person[], all?: Account[]): string {
  if (a.name.trim()) return a.name.trim();
  const base = autoLabel(a, people);
  if (!all) return base;
  const twins = all.filter((x) => !x.name.trim() && autoLabel(x, people) === base);
  const n = twins.findIndex((x) => x.id === a.id);
  return twins.length > 1 && n > 0 ? `${base} ${n + 1}` : base;
}

function autoLabel(a: Account, people: Person[]): string {
  // Generic kinds read as ordinary words after an owner; product names keep their capitals.
  const type = GENERIC_KIND[a.kind] ?? ACCOUNT_KINDS[a.kind].label;
  const held = a.provider?.trim() ?? "";
  const what = held ? `${held} ${type}` : type;
  if (a.owner === "joint") return `Joint ${what}`;
  const who = people[a.owner]?.name?.trim();
  return who ? `${who}'s ${what}` : held ? `${held} ${ACCOUNT_KINDS[a.kind].label}` : ACCOUNT_KINDS[a.kind].label;
}

const GENERIC_KIND: Partial<Record<AccountKind, string>> = {
  brokerage: "brokerage account",
  cash: "savings",
  "retirement-other": "retirement account",
};

/** Accounts with a beneficiary form, which overrides a will: retirement accounts (Roth too) and HSAs; brokerage and cash have none unless titled transfer-on-death. */
export const hasBeneficiaryForm = (a: Pick<Account, "kind">) => ACCOUNT_KINDS[a.kind].bucket !== "taxable" && ACCOUNT_KINDS[a.kind].bucket !== "cash";

/** Accounts holding money whose beneficiary the household hasn't said is named and current. None when savings aren't kept as accounts: there is nothing to ask about. */
export const beneficiariesToConfirm = (plan: Plan): Account[] =>
  plan.savings.detail === "accounts" ? plan.savings.accounts.filter((a) => hasBeneficiaryForm(a) && a.balance > 0 && a.beneficiary !== "yes") : [];
