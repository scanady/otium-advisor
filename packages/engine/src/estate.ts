import { accountLabel } from "./accounts.ts";
import { emptyEstatePlan, normalizeEstatePlan, type EstatePlan } from "./estatePlan.ts";
import type { Household } from "./household.ts";
import { ACCOUNT_KINDS, assetLabel, policyLabel, type Account, type Asset, type Policy } from "./plan.ts";

/*
 * Who gets what when someone dies, as things are signed today: never as the household would like it to be. What has no
 * answer yet, and what nothing signed covers, is said as such and never given to anyone. Amounts are today's.
 *
 * A thing passes one of three ways. A form on it names who gets it (retirement accounts, life insurance, and any account
 * set up that way). Something held together stays with the other owner. Everything else goes by its owner's will or trust.
 */

export type Relation = "partner" | "child" | "grandchild" | "parent" | "sibling" | "other" | "charity";

/** Someone, or a charity, who isn't one of the people the estate belongs to. */
export interface Relative {
  id: string;
  name: string;
  relation: Relation;
  /** Null when not given, and for a charity. */
  birthYear: number | null;
  /** A grandchild's parent, when that is someone on the list. */
  parent: string | null;
  /** Whose child, where the two of them have children from before: "both", or a person's id. Absent until they've said. */
  childOf?: string;
  /** Gets benefits that money left to them could end (SSI, Medicaid). */
  benefits: boolean;
}

/** Who gets something: `first`, and `backup` when none of the first is living. */
export interface Rule {
  /** Ids of people, relatives, or a person's trust (`trust:<id>`). */
  first: string[];
  backup: string[];
  /** Shares in percent, in step with the list they are for; absent when equal. */
  firstShares?: number[];
  backupShares?: number[];
}

/** What a person has signed. Null: not said yet. */
export type Document = "none" | "will" | "trust" | null;

export interface Will extends Rule {
  document: Document;
  /** Holds the share of anyone under 18 or on benefits in a trust, instead of handing it over. */
  held: boolean;
}

/** `form`: whoever its form names. `owner`: the other owner. `will`: its owner's will or trust. */
export type Passes = "form" | "owner" | "will";

export interface Route extends Rule {
  by: Passes;
  /** It has been moved into its owner's living trust: a trust controls only what has been. */
  inTrust?: boolean;
}

export interface Estate {
  version: 1;
  /** Whether the two people are married to each other; null until they've said. */
  married: boolean | null;
  relatives: Relative[];
  /** By person id. */
  wills: Record<string, Will>;
  /** By thing key (`account:<id>`, `asset:<id>`, `policy:<id>`), for each one the household has said something about. */
  routes: Record<string, Route>;
  /** What they want to happen, as against what is signed: see estatePlan.ts. */
  plan: EstatePlan;
  setupDone: boolean;
}

export const emptyRule = (): Rule => ({ first: [], backup: [] });
export const emptyWill = (): Will => ({ document: null, held: false, ...emptyRule() });
export const emptyEstate = (): Estate => ({ version: 1, married: null, relatives: [], wills: {}, routes: {}, plan: emptyEstatePlan(), setupDone: false });

export const trustOf = (person: string) => `trust:${person}`;

/** Something that passes to someone: what it is worth today, net of a loan on it. */
export interface Thing {
  key: string;
  label: string;
  what: "account" | "asset" | "policy";
  value: number;
  /** One person's id, or both. For life insurance, whose life it is on. */
  owners: string[];
  /** How whoever gets it is taxed: `pre-tax` and `hsa` count as their income. */
  taxed: "pre-tax" | "hsa" | "no";
  /** The ways it can pass, the usual one first. */
  ways: Passes[];
  route: Route;
  /** False while the usual way is only assumed. */
  said: boolean;
}

const usual = (ways: Passes[]): Route => ({ by: ways[0], ...emptyRule() });

/** Everything the household has today that passes to someone. Life cover that has ended is left out. */
export function thingsOf(household: Household, estate: Estate, year: number): Thing[] {
  const people = household.people.map((p) => ({ ...p, lifeExpectancy: 0, vision: "", retireAge: 0, workIncome: 0 }));
  const at = (id: string) => (id === "joint" || id === "both" ? id : Math.max(0, people.findIndex((p) => p.id === id)));
  const all = people.map((p) => p.id);
  const owners = (id: string) => (id === "joint" || id === "both" ? all : [id]);
  const thing = (t: Omit<Thing, "route" | "said">): Thing => {
    const saved = estate.routes[t.key];
    const fits = saved !== undefined && t.ways.includes(saved.by);
    return { ...t, route: fits ? saved : usual(t.ways), said: fits };
  };
  const { savings } = household;
  // An account as the freedom plan sees one: its labels are used, never its figures.
  const accounts = savings.accounts.map((a) => ({ ...a, owner: at(a.owner), monthlyContribution: 0, employerMatch: 0 }) as Account);
  return [
    ...(savings.detail === "accounts"
      ? savings.accounts.map((a, i) => {
          const { bucket } = ACCOUNT_KINDS[a.kind];
          const formed = bucket !== "taxable" && bucket !== "cash";
          return thing({
            key: `account:${a.id}`,
            label: accountLabel(accounts[i], people, accounts),
            what: "account",
            value: a.balance,
            owners: owners(a.owner),
            taxed: bucket === "pre-tax" || bucket === "hsa" ? bucket : "no",
            ways: formed ? ["form"] : a.owner === "joint" && all.length > 1 ? ["owner", "form", "will"] : ["will", "form"],
          });
        })
      : savings.balance > 0
        ? [thing({ key: "savings", label: "Savings, as one total", what: "account", value: savings.balance, owners: all, taxed: "no", ways: ["will"] })]
        : []),
    ...household.assets.map((a) =>
      thing({
        key: `asset:${a.id}`,
        label: assetLabel({ ...a, owner: at(a.owner), purchaseGoal: null } as Asset, { goals: [], people }),
        what: "asset",
        value: Math.max(0, a.value - (a.loan?.balance ?? 0)),
        owners: owners(a.owner),
        taxed: "no",
        ways: a.owner === "joint" && all.length > 1 ? ["owner", "will"] : ["will", "form"],
      }),
    ),
    ...household.policies
      .filter((p) => !(p.kind === "term" && p.ends && p.ends.year < year))
      .map((p) =>
        thing({ key: `policy:${p.id}`, label: policyLabel({ ...p, insured: at(p.insured), ends: null } as Policy, people), what: "policy", value: p.benefit, owners: owners(p.insured), taxed: "no", ways: ["form"] }),
      ),
  ];
}

/** Who a gift goes to when it goes to nobody: nothing signed covers it, so state law decides; or the household hasn't said yet. */
export type Nobody = "state" | "unsaid";

export interface Gift {
  key: string;
  label: string;
  amount: number;
  /** A person's or relative's id. */
  to: string | Nobody;
  how: Passes;
  taxed: Thing["taxed"];
  /** Held for them in a trust, not handed over. */
  held: boolean;
  /** Whose it was. */
  from: string;
  /** What the form or will named had nobody left living, so it went further down the line. */
  lapsed: boolean;
}

interface Share {
  to: string;
  part: number;
}

/**
 * Splits a rule among whoever is living, or null when nobody named is. Under a will, someone who has died passes their
 * share to their own children; otherwise, and on a form, it is shared among the others named beside them.
 */
function sharesOf(rule: Rule, living: (id: string) => boolean, children: ((id: string) => string[]) | null): Share[] | null {
  for (const [who, given] of [[rule.first, rule.firstShares], [rule.backup, rule.backupShares]] as const) {
    const out: Share[] = [];
    who.forEach((id, i) => {
      const part = given?.length === who.length ? given[i] : 1;
      if (part <= 0) return;
      if (living(id)) out.push({ to: id, part });
      else {
        const theirs = children?.(id).filter(living) ?? [];
        for (const to of theirs) out.push({ to, part: part / theirs.length });
      }
    });
    const total = out.reduce((a, x) => a + x.part, 0);
    if (total > 0) return out.map((x) => ({ to: x.to, part: x.part / total }));
  }
  return null;
}

/**
 * Where everything goes when the people in `dead` die together, as signed today. Whoever isn't in `dead` is living. What
 * stays untouched (a living person's own things) is not a gift and isn't listed.
 */
export function whoGetsWhat(things: Thing[], estate: Estate, dead: ReadonlySet<string>, year: number): Gift[] {
  const living = (id: string) => !dead.has(id);
  const childrenOf = (id: string) => estate.relatives.filter((r) => r.parent === id).map((r) => r.id);
  const relative = new Map(estate.relatives.map((r) => [r.id, r]));
  const protects = (id: string) => {
    const r = relative.get(id);
    return r !== undefined && (r.benefits || isMinor(r, year));
  };
  const gifts: Gift[] = [];

  for (const t of things) {
    const gone = t.owners.filter((id) => dead.has(id));
    const left = t.owners.filter(living);
    // Life insurance pays once everyone it covers has died.
    if (gone.length === 0 || (t.what === "policy" && left.length > 0)) continue;
    const give = (to: Gift["to"], amount: number, how: Passes, from: string, held = false, lapsed = false) => {
      if (amount > 0) gifts.push({ key: t.key, label: t.label, amount, to, how, taxed: t.taxed, held, from, lapsed });
    };
    const byWill = (from: string, amount: number, lapsed = false) => {
      const will = estate.wills[from] ?? emptyWill();
      if (will.document === null) return give("unsaid", amount, "will", from, false, lapsed);
      if (will.document === "none") return give("state", amount, "will", from, false, lapsed);
      if (will.first.length === 0) return give("unsaid", amount, "will", from, false, lapsed);
      const shares = sharesOf(will, living, childrenOf);
      if (!shares) return give("state", amount, "will", from, false, true);
      for (const s of shares) give(s.to, amount * s.part, "will", from, will.held && protects(s.to), lapsed);
    };

    if (t.route.by === "owner" && left.length > 0) {
      give(left[0], t.value, "owner", gone[0]);
      continue;
    }
    // What two people held together is half each once neither is left to keep it, or when it doesn't stay with the other.
    const each = t.what === "policy" ? t.value : t.value / t.owners.length;
    const from = t.what === "policy" ? [gone[gone.length - 1]] : gone;
    if (t.route.by === "form") {
      // A form on something held together pays once both have died; until then it stays with the other owner.
      if (left.length > 0) {
        give(left[0], t.value, "owner", gone[0]);
        continue;
      }
      if (t.route.first.length === 0) {
        give("unsaid", t.value, "form", from[0]);
        continue;
      }
      const isTrust = (id: string) => id.startsWith("trust:");
      const shares = sharesOf(t.route, (id) => isTrust(id) || living(id), null);
      if (!shares) for (const f of from) byWill(f, t.value / from.length, true);
      else for (const s of shares) isTrust(s.to) ? byWill(s.to.slice("trust:".length), t.value * s.part) : give(s.to, t.value * s.part, "form", from[0]);
      continue;
    }
    for (const f of from) byWill(f, each);
  }
  return gifts;
}

export const isMinor = (r: Pick<Relative, "birthYear">, year: number) => r.birthYear !== null && year - r.birthYear < 18;

/** What each one gets, the most first, with what state law decides and what hasn't been said at the end. */
export interface Receipt {
  to: Gift["to"];
  total: number;
  gifts: Gift[];
}

export function receiptsOf(gifts: Gift[]): Receipt[] {
  const by = new Map<Gift["to"], Gift[]>();
  for (const g of gifts) by.set(g.to, [...(by.get(g.to) ?? []), g]);
  const last = (to: Gift["to"]) => (to === "unsaid" ? 2 : to === "state" ? 1 : 0);
  return [...by].map(([to, all]) => ({ to, total: all.reduce((a, g) => a + g.amount, 0), gifts: all.sort((a, b) => b.amount - a.amount) })).sort((a, b) => last(a.to) - last(b.to) || b.total - a.total);
}

/**
 * What one person can leave before federal estate tax, by year of death: IRC §2010(c)(3) as amended by Public Law 119-21;
 * Rev. Proc. 2025-32 (2026) and 2026-35 (2027). A later year uses the latest known.
 */
export const ESTATE_TAX_FREE: Record<number, number> = { 2026: 15_000_000, 2027: 15_480_000 };
export const estateTaxFree = (year: number): number => ESTATE_TAX_FREE[year] ?? ESTATE_TAX_FREE[Math.max(...Object.keys(ESTATE_TAX_FREE).map(Number))];

export type SettleKind = "state" | "benefits" | "minor" | "form" | "will" | "backup" | "lapsed" | "outside" | "tax";

/** Something to settle: what is wrong, whom or what it is about, and how much it touches in the worst of the usual cases. */
export interface Settle {
  id: string;
  kind: SettleKind;
  /** People, relatives or thing keys it is about. */
  about: string[];
  amount: number;
  /** It only comes up if both of them die. */
  both?: true;
}

/** The cases every household is tried against: each person alone, then everyone together. */
export const usualCases = (people: { id: string }[]): string[][] => (people.length > 1 ? [...people.map((p) => [p.id]), people.map((p) => p.id)] : people.map((p) => [p.id]));

const ORDER: SettleKind[] = ["benefits", "minor", "state", "will", "form", "lapsed", "backup", "outside", "tax"];

/** What to settle, the most pressing first, found by trying the usual cases. */
export function toSettle(things: Thing[], household: Household, estate: Estate, year: number): Settle[] {
  const found = new Map<string, Settle>();
  const add = (kind: SettleKind, about: string, amount: number, id = `${kind}:${about}`) => {
    const was = found.get(id);
    if (!was) found.set(id, { id, kind, about: [about], amount });
    else {
      was.amount = Math.max(was.amount, amount);
      if (!was.about.includes(about)) was.about.push(about);
    }
  };
  const people = new Set(household.people.map((p) => p.id));
  const alone = new Set<string>();
  const relative = new Map(estate.relatives.map((r) => [r.id, r]));

  for (const dead of usualCases(household.people)) {
    const known = new Set(found.keys());
    const gifts = whoGetsWhat(things, estate, new Set(dead), year);
    const young = new Map<string, number>();
    for (const r of receiptsOf(gifts)) {
      const who = relative.get(r.to);
      const handed = r.gifts.filter((g) => !g.held).reduce((a, g) => a + g.amount, 0);
      if (who?.benefits && handed > 0) add("benefits", who.id, handed);
      else if (who && isMinor(who, year)) young.set(who.id, handed);
      if (r.to !== "state" && r.to !== "unsaid") continue;
      for (const from of new Set(r.gifts.map((g) => g.from))) {
        const theirs = r.gifts.filter((g) => g.from === from && g.how === "will");
        const sum = theirs.reduce((a, g) => a + g.amount, 0);
        if (sum <= 0) continue;
        const { document } = estate.wills[from] ?? emptyWill();
        if (document === "none") add("state", from, sum);
        else if (r.to === "state") add("lapsed", from, sum);
        else add("will", from, sum);
      }
    }
    // Children are one thing to settle: one trust does for all of them.
    const handedOver = [...young.values()].reduce((a, n) => a + n, 0);
    for (const [id, amount] of young) if (amount > 0) add("minor", id, handedOver, "minor");
    for (const from of dead) {
      // What goes to a husband, a wife or a charity is free of it.
      const taxable = gifts.filter((g) => g.from === from && relative.get(g.to)?.relation !== "charity" && !(people.has(g.to) && estate.married)).reduce((a, g) => a + g.amount, 0);
      if (taxable > estateTaxFree(year)) add("tax", from, taxable);
    }
    if (dead.length < 2) for (const id of found.keys()) alone.add(id);
    else if (household.people.length > 1) for (const [id, s] of found) if (!known.has(id) && !alone.has(id)) s.both = true;
  }
  for (const t of things) {
    if (t.route.by !== "form" || t.value <= 0) continue;
    if (t.route.first.length === 0) add("form", t.key, 0, "form");
    // One of the two of you, named alone, may die in the same accident; a trust or a charity doesn't die.
    else if (t.route.backup.length === 0 && !t.route.first.some((id) => id.startsWith("trust:") || relative.get(id)?.relation === "charity")) add("backup", t.key, 0, "backup");
  }
  // A trust that is signed holds nothing until things are moved into it.
  for (const t of things) if (t.route.by === "will" && !t.route.inTrust && t.key !== "savings" && t.value > 0 && t.owners.some((id) => estate.wills[id]?.document === "trust")) add("outside", t.key, 0, "outside");
  for (const id of ["form", "backup", "outside"]) {
    const s = found.get(id);
    if (s) s.amount = things.filter((t) => s.about.includes(t.key)).reduce((a, t) => a + t.value, 0);
  }
  return [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.amount - a.amount);
}

/* ------------------------------------------------------------------ loading */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const RELATIONS: Relation[] = ["partner", "child", "grandchild", "parent", "sibling", "other", "charity"];

/**
 * A saved estate made fit to use beside the household as it is now: anything about a person or thing no longer there is
 * dropped, since either app can change the household.
 */
export function normalizeEstate(input: unknown, household: Household | null): Estate {
  const saved = isObject(input) ? input : {};
  const people = new Set(household?.people.map((p) => p.id));
  const relatives = list(saved.relatives)
    .filter((r): r is Relative => isObject(r) && typeof r.id === "string")
    .map((r) => ({ id: r.id, name: String(r.name ?? ""), relation: RELATIONS.includes(r.relation) ? r.relation : "other", birthYear: Number.isInteger(r.birthYear) ? r.birthYear : null, parent: typeof r.parent === "string" ? r.parent : null, benefits: r.benefits === true, ...(r.relation === "child" && (r.childOf === "both" || people.has(r.childOf as string)) && { childOf: r.childOf }) }) satisfies Relative);
  const known = new Set([...people, ...[...people].map(trustOf), ...relatives.map((r) => r.id)]);
  const rule = (v: Record<string, unknown>): Rule => {
    const side = (who: "first" | "backup"): Partial<Rule> => {
      const all = list(v[who]);
      const kept = all.filter((id) => known.has(id as string)) as string[];
      const shares = v[`${who}Shares`];
      const good = kept.length === all.length && Array.isArray(shares) && shares.length === all.length && shares.every((n) => typeof n === "number" && n >= 0 && n <= 100);
      return { [who]: kept, ...(good ? { [`${who}Shares`]: shares } : {}) };
    };
    return { ...emptyRule(), ...side("first"), ...side("backup") };
  };
  const wills: Estate["wills"] = {};
  for (const [id, w] of Object.entries(isObject(saved.wills) ? saved.wills : {})) {
    if (!people.has(id) || !isObject(w)) continue;
    wills[id] = { document: w.document === "none" || w.document === "will" || w.document === "trust" ? w.document : null, held: w.held === true, ...rule(w) };
  }
  const keys = new Set([...(household?.savings.accounts ?? []).map((a) => `account:${a.id}`), ...(household?.assets ?? []).map((a) => `asset:${a.id}`), ...(household?.policies ?? []).map((p) => `policy:${p.id}`)]);
  const routes: Estate["routes"] = {};
  for (const [key, r] of Object.entries(isObject(saved.routes) ? saved.routes : {})) {
    if (!keys.has(key) || !isObject(r) || (r.by !== "form" && r.by !== "owner" && r.by !== "will")) continue;
    routes[key] = { by: r.by, ...rule(r), ...(r.by === "will" && r.inTrust === true && { inTrust: true }) };
  }
  return {
    version: 1,
    married: typeof saved.married === "boolean" ? saved.married : null,
    relatives: relatives.map((r) => (r.parent !== null && !relatives.some((x) => x.id === r.parent) ? { ...r, parent: null } : r)),
    wills,
    routes,
    plan: normalizeEstatePlan(saved.plan, { people, relatives: new Set(relatives.map((r) => r.id)), things: keys }, rule),
    setupDone: saved.setupDone === true,
  };
}
