import { emptyRule, emptyWill, isMinor, normalizeEstate, thingsOf, trustOf, type Estate, type Relation, type Relative, type Route, type Rule, type Settle, type Thing, type Will } from "@kumiren/engine/estate";
import { joinPlan, type Household, type Raw } from "@kumiren/engine/household";
import { monthOf } from "@kumiren/engine";
import { normalizePlan, type AccountKind } from "@kumiren/engine/plan";
import { heirsTax } from "@kumiren/engine/taxplan";
import type { Doc } from "./store";

export type Update = (change: (doc: Doc) => Doc, options?: { undo?: string }) => void;

export interface PageProps {
  doc: Doc;
  update: Update;
  today: Date;
  things: Thing[];
  planned: ReadonlySet<string>;
}

export const RELATION: Record<Relation, string> = { child: "Child", grandchild: "Grandchild", partner: "Partner", parent: "Parent", sibling: "Brother or sister", other: "Someone else", charity: "Charity" };

/** "a", "a and b", "a, b and c". */
export const listed = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** What anyone in the estate is called, by id. */
export function namer({ household, estate }: Doc): (id: string) => string {
  const names = new Map<string, string>([
    ...household.people.map((p, i): [string, string] => [p.id, p.name.trim() || `Person ${i + 1}`]),
    ...estate.relatives.map((r): [string, string] => [r.id, r.name.trim() || `${RELATION[r.relation]} (no name yet)`]),
  ]);
  for (const p of household.people) names.set(trustOf(p.id), `${names.get(p.id)}'s trust`);
  return (id) => names.get(id) ?? "Someone no longer listed";
}

export const willOf = (estate: Estate, person: string): Will => estate.wills[person] ?? emptyWill();

export const things = (doc: Doc, today: Date) => thingsOf(doc.household, doc.estate, today.getFullYear());

/** Whoever a rule about `owner`'s things can name: the other person, then everyone listed, then a trust that is signed. */
export function choices({ household, estate }: Doc, owners: string[], trusts: boolean): string[] {
  const shared = owners.length > 1;
  return [
    ...household.people.filter((p) => shared ? false : !owners.includes(p.id)).map((p) => p.id),
    ...estate.relatives.map((r) => r.id),
    ...(trusts ? household.people.filter((p) => willOf(estate, p.id).document === "trust").map((p) => trustOf(p.id)) : []),
  ];
}

/** The usual answers, offered as one press each: the other person then the children, or the children alone. */
export function shortcuts(doc: Doc, owners: string[]): { label: string; rule: Rule }[] {
  const name = namer(doc);
  const children = doc.estate.relatives.filter((r) => r.relation === "child").map((r) => r.id);
  const kids = children.length === 1 ? name(children[0]) : children.length === 2 ? listed(children.map(name)) : "the children equally";
  const other = owners.length > 1 ? undefined : doc.household.people.find((p) => !owners.includes(p.id))?.id ?? doc.estate.relatives.find((r) => r.relation === "partner")?.id;
  return [
    ...(other && children.length ? [{ label: `${name(other)}, then ${kids}`, rule: { first: [other], backup: children } }] : []),
    ...(!other && children.length ? [{ label: kids[0].toUpperCase() + kids.slice(1), rule: { first: children, backup: [] } }] : []),
  ];
}

export const setWill = (doc: Doc, person: string, patch: Partial<Will>): Doc => ({ ...doc, estate: { ...doc.estate, wills: { ...doc.estate.wills, [person]: { ...willOf(doc.estate, person), ...patch } } } });
export const setRoute = (doc: Doc, key: string, route: Route): Doc => ({ ...doc, estate: { ...doc.estate, routes: { ...doc.estate.routes, [key]: route } } });

/** Who a rule names, in words: "Jordan, then Mia and Leo". */
export function ruleWords(rule: Rule, name: (id: string) => string): string {
  if (rule.first.length === 0) return "Not said yet";
  return `${listed(rule.first.map(name))}${rule.backup.length ? `, then ${listed(rule.backup.map(name))}` : ""}`;
}

/** Where a thing goes, in words, for its row in a list. */
export function goesWords(t: Thing, doc: Doc, name: (id: string) => string): { text: string; open: boolean } {
  if (t.route.by === "owner") return { text: "Stays with whichever of you is living", open: false };
  if (t.route.by === "form") return { text: ruleWords(t.route, name), open: t.route.first.length === 0 };
  const docs = t.owners.map((id) => willOf(doc.estate, id));
  if (docs.some((w) => w.document === null)) return { text: "By will, not said yet", open: true };
  if (docs.some((w) => w.document === "none")) return { text: "No will: state law decides", open: true };
  if (docs.some((w) => w.first.length === 0)) return { text: "By will, not said yet", open: true };
  if (docs.every((w) => w.document === "trust") && !t.route.inTrust && t.key !== "savings") return { text: "Not moved into the trust yet", open: true };
  const words = [...new Set(docs.map((w) => ruleWords(w, name)))];
  const by = docs.every((w) => w.document === "trust") ? "By trust" : "By will";
  return { text: words.length === 1 ? `${by}: ${words[0]}` : `${by}: each of you has your own`, open: false };
}

/* ------------------------------------------------------------------ people */

export const ageIn = (r: Pick<Relative, "birthYear">, today: Date) => (r.birthYear === null ? null : today.getFullYear() - r.birthYear);
export { isMinor };

/** Takes someone off every will and form that names them. */
export function withoutRelative(doc: Doc, id: string): Doc {
  const clean = <T extends Rule>(rule: T): T => {
    const { firstShares, backupShares, ...rest } = rule;
    const side = (who: string[], shares: number[] | undefined) => (who.includes(id) || !shares ? undefined : shares);
    const first = side(rule.first, firstShares);
    const backup = side(rule.backup, backupShares);
    return { ...rest, first: rule.first.filter((x) => x !== id), backup: rule.backup.filter((x) => x !== id), ...(first && { firstShares: first }), ...(backup && { backupShares: backup }) } as T;
  };
  const each = <T extends Rule>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, clean(v)]));
  const next = { ...doc.estate, relatives: doc.estate.relatives.filter((r) => r.id !== id).map((r) => (r.parent === id ? { ...r, parent: null } : r)), wills: each(doc.estate.wills), routes: each(doc.estate.routes) };
  // What the plan says about them goes the same way as when a file is opened.
  return { ...doc, estate: { ...next, plan: normalizeEstate(next, doc.household).plan } };
}

/** The household as one person: what was held together, and the cover on both, becomes the first person's. */
export function asOne(doc: Doc): Doc {
  const [one, two] = doc.household.people;
  if (!two) return doc;
  const mine = (owner: string) => (owner === "joint" || owner === "both" || owner === two.id ? one.id : owner);
  const { household } = doc;
  const next: Household = {
    ...household,
    people: [one],
    savings: { ...household.savings, accounts: household.savings.accounts.map((a) => ({ ...a, owner: mine(a.owner) })) },
    assets: household.assets.map((a) => ({ ...a, owner: mine(a.owner) })),
    policies: household.policies.map((p) => ({ ...p, insured: mine(p.insured) })),
  };
  const estate = withoutRelative({ household: next, estate: doc.estate }, two.id).estate;
  const { [two.id]: _gone, ...wills } = estate.wills;
  return { household: next, estate: { ...estate, married: null, wills } };
}

/* ------------------------------------------------------------------ money */

export const setAccounts = (household: Household, accounts: Household["savings"]["accounts"]): Household => ({ ...household, savings: { ...household.savings, detail: "accounts", accounts, balance: accounts.reduce((a, x) => a + x.balance, 0) } });

/** One total, or three groups, as the accounts they stand for: each account can go to someone different. */
export function asAccounts(household: Household, id: () => string): Household {
  const { detail, balance, groups } = household.savings;
  if (detail === "accounts") return household;
  const g = detail === "groups" ? groups : { retirement: balance, brokerage: 0, cash: 0 };
  const shared = household.people.length > 1 ? "joint" : household.people[0].id;
  const kinds: [AccountKind, number, string][] = [["retirement-other", g.retirement, household.people[0].id], ["brokerage", g.brokerage, shared], ["cash", g.cash, shared]];
  return setAccounts(household, kinds.filter(([, b]) => b > 0).map(([kind, b, owner]) => ({ id: id(), name: "", provider: "", kind, owner, balance: b })));
}

/**
 * What someone keeps of what they get once they have paid income tax on it. A husband or wife moves it into their own
 * accounts and owes nothing now; a charity owes nothing; anyone else empties a pre-tax account within ten years, on top
 * of their own income (assumed, as in the freedom app: see heirsTax). Null when nothing they get is taxed.
 */
export function taxer(doc: Doc, today: Date): (to: string, preTax: number, hsa: number) => number | null {
  let plan: ReturnType<typeof normalizePlan> | null = null;
  try {
    plan = normalizePlan(joinPlan(doc.household as unknown as Raw, null));
  } catch {
    // Someone's birth year isn't in yet: no tax is worked out until it is.
  }
  const people = new Set(doc.household.people.map((p) => p.id));
  // A child's tax depends on their parents' and lasts longer: it isn't estimated.
  const untaxed = new Set(doc.estate.relatives.filter((r) => r.relation === "charity" || isMinor(r, today.getFullYear())).map((r) => r.id));
  return (to, preTax, hsa) => {
    if (!plan || preTax + hsa <= 0 || untaxed.has(to) || (people.has(to) && doc.estate.married === true)) return null;
    const one = { ...plan, tax: { ...plan.tax, heirCount: 1 } };
    return (preTax + hsa) * heirsTax(one, today, preTax, hsa, monthOf(today.getFullYear(), today.getMonth() + 1)).rate;
  };
}

/** Where each thing to settle is settled. */
export const settleAt = (s: Settle): string => (s.kind === "form" || s.kind === "backup" || s.kind === "outside" ? `#/things/${s.about[0]}` : s.kind === "tax" ? "#/things" : "#/things/wills");

export const blankRoute = (by: Route["by"]): Route => ({ by, ...emptyRule() });
