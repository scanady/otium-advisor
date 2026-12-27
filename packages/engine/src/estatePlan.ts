import { thingsOf, isMinor, type Estate, type Rule, type Thing } from "./estate.ts";
import { emptyDraftFacts, type DraftFacts, type Particulars } from "./estateDrafts.ts";
import type { TrialResult } from "./estateHandbook.ts";
import type { Progress } from "./estateSteps.ts";
import { joinPlan, type Household, type Raw } from "./household.ts";
import { ACCOUNT_KINDS, assetLabel, normalizePlan, type Plan } from "./plan.ts";
import { NUMBERS } from "./rules/numbers.ts";

/*
 * What a household wants to happen, as against what is signed today (see estate.ts). Only what they chose is kept: where
 * they haven't chosen, the suggestion in estateAdvice.ts stands, so it follows their answers as those change.
 * The rules behind the suggestions, with sources: docs/estate-playbook.md.
 */

/** `will`: wills alone. `stage`: a living trust that hands over at set ages. `long`: one that carries on. */
export type Design = "will" | "stage" | "long";
/** What the money should do once they're gone. */
export type Aim = "finish" | "start" | "last";
export type Matter = "secure" | "keep" | "protect" | "peace" | "simple" | "court" | "sooner" | "giving";
/** `in`: moved into the trust now. `form`: arrives by a form on it. `later`: moved in by whoever is left. `out`: stays outside. */
export type Place = "in" | "form" | "later" | "out";
export type Role = "ill" | "health" | "first" | "next" | "guardian" | "guardianNext";
export type TermId = "first" | "gift" | "purpose" | "ages" | "special" | "pay" | "extra" | "invest" | "replace" | "keepFor" | "sell" | "proceeds" | "child" | "end" | "fix";

/** A trust company, wherever a person could be named. */
export const COMPANY = "company";

export interface EstatePlan {
  aim: Aim | null;
  /** By person id, at most three each. */
  matters: Record<string, Matter[]>;
  /** By person id, in their own words. */
  worries: Record<string, string>;
  /** Either has children from another relationship; null until they've said. */
  blended: boolean | null;
  /** Who shares it in the end, and who if none of them is living. Null: their children, equally. */
  heirs: Rule | null;
  /** The property or business to keep: a thing key, or null for the one worth the most. */
  keep: string | null;
  /** What it costs a year; null until they've said. */
  upkeep: number | null;
  design: Design | null;
  /** By thing key. */
  places: Record<string, Place>;
  roles: Partial<Record<Role, string>>;
  terms: Partial<Record<TermId, string>>;
  /** Pages they have been through and agreed. */
  agreed: string[];
  /** Steps to carry it out, by id: who, by when, and what they have confirmed (see estateSteps.ts). */
  steps: Record<string, Progress>;
  /** Practice runs and outside checks, by id: when each was last tried, and what went wrong (see estateHandbook.ts). */
  trials: Record<string, TrialResult>;
  /** Steps done in the guide for after a death, by id. */
  done: string[];
  /** Who to call and where things are, by question (see startAsks): a name or a place, and a phone number. */
  start: Record<string, { what: string; phone: string }>;
  /** Anything else whoever is left would need to know. */
  papers: string;
  /** When someone died (YYYY-MM-DD), by person, or "last" once nobody is left: only for the dates in the guide. */
  died: Record<string, string>;
  /** What the papers need that nothing else asks: full names, birthdays, addresses. A named person's phone is in `start`. */
  facts: DraftFacts;
  /** To the family, in their own words. */
  letter: string;
  /** The day they last looked it over, as YYYY-MM-DD. */
  reviewed: string | null;
}

export const emptyEstatePlan = (): EstatePlan => ({ aim: null, matters: {}, worries: {}, blended: null, heirs: null, keep: null, upkeep: null, design: null, places: {}, roles: {}, terms: {}, agreed: [], steps: {}, trials: {}, done: [], start: {}, papers: "", died: {}, facts: emptyDraftFacts(), letter: "", reviewed: null });

/** Someone who shares it in the end. */
export interface Heir {
  id: string;
  name: string;
  /** Of the whole, 0 to 1. */
  share: number;
  age: number | null;
  benefits: boolean;
  charity: boolean;
}

export type Sort = "retirement" | "policy" | "home" | "property" | "business" | "other" | "investments" | "cash" | "lump";
export interface PlanThing extends Thing {
  sort: Sort;
  /** Its label inside a sentence: "the retreat", not "The retreat". */
  called: string;
  /** Life cover: the first year it no longer pays; null when it doesn't end, or that depends on the freedom plan. */
  until: number | null;
  /** The state it stands in; "" when not said or it doesn't matter. */
  state: string;
}

/** The facts the advice turns on, worked out once. */
export interface Situation {
  year: number;
  people: { id: string; name: string; age: number }[];
  two: boolean;
  married: boolean;
  state: string | null;
  heirs: Heir[];
  things: PlanThing[];
  /** What their freedom plan buys later: not theirs yet, and not in `total`. */
  planned: PlanThing[];
  /**
   * The freedom plan these facts belong to, or one made of the facts alone (`own` false), which knows only their tax.
   * Null while the facts don't make a plan.
   */
  money: { plan: Plan; today: Date; own: boolean } | null;
  total: number;
  /** What they mean to keep in the family, when that is one of their priorities. */
  place: PlanThing | null;
  /** What it costs a year: theirs, the freedom plan's, or 3% of its value. */
  upkeep: number;
  /** Property they own, or plan to buy, outside their home state. */
  elsewhere: PlanThing[];
  matters: Set<Matter>;
  /** Part of a trust locks at the first death: the suggestion until they say otherwise. */
  locks: boolean;
}

/** What could be kept in the family: anything they own but the home they live in, the most valuable first. */
export const keepable = (things: PlanThing[]) => things.filter((t) => t.sort === "property" || t.sort === "business").sort((a, b) => b.value - a.value);

/** Who shares it in the end: whom they said, or their children equally. */
export function heirsRule(estate: Estate): Rule {
  return estate.plan.heirs ?? { first: estate.relatives.filter((r) => r.relation === "child").map((r) => r.id), backup: [] };
}

/** What the freedom plan spends a year on keeping something up, when it says. */
function upkeepIn(plan: Plan, key: string): number | null {
  const g = plan.goals.find((x) => `asset:${x.asset}` === key && x.frequency === "recurring");
  return g ? (g.amount * g.count) / Math.max(1, g.everyYears) : null;
}

/** The household's facts joined to their freedom plan, or on their own. Null when they don't make a plan yet. */
function moneyOf(household: Household, freedom: Raw | null, today: Date): Situation["money"] {
  for (const own of freedom ? [true, false] : [false]) {
    try {
      const plan = normalizePlan(joinPlan(household as unknown as Raw, own ? freedom : null));
      // A plan still being set up has nothing to go by yet.
      if (own && !plan.setupDone) continue;
      return { plan, today, own };
    } catch {
      // The facts and the plan don't fit together (someone just removed, or no birth year yet): the facts alone, then nothing.
    }
  }
  return null;
}

/** `freedom` is the freedom plan as saved, without the household's facts; null for a household that has none. */
export function situationOf(household: Household, estate: Estate, year: number, freedom: Raw | null = null, today = new Date(year, 0, 1)): Situation {
  const { plan } = estate;
  const mainHome = household.assets.find((a) => a.kind === "home")?.id;
  const inside = (label: string) => label.replace(/^(The|Our|My|A|An) /, (w) => w.toLowerCase());
  const things = thingsOf(household, estate, year).map((thing): PlanThing => {
    const t = { ...thing, called: inside(thing.label), until: null };
    const id = t.key.slice(t.key.indexOf(":") + 1);
    if (t.what === "policy") return { ...t, sort: "policy", state: "", until: household.policies.find((x) => x.id === id)?.ends?.year ?? null };
    if (t.what === "asset") {
      const a = household.assets.find((x) => x.id === id)!;
      // A second home is a property to keep or not, like any other.
      return { ...t, sort: a.kind === "home" ? (id === mainHome ? "home" : "property") : a.kind, state: a.state || (id === mainHome ? (household.state ?? "") : "") };
    }
    const account = household.savings.accounts.find((x) => x.id === id);
    if (!account || t.key === "savings") return { ...t, sort: "lump", state: "" };
    const { bucket } = ACCOUNT_KINDS[account.kind];
    return { ...t, sort: bucket === "taxable" ? "investments" : bucket === "cash" ? "cash" : "retirement", state: "" };
  });
  const money = moneyOf(household, freedom, today);
  const ids = household.people.map((p) => p.id);
  const planned = !money?.own ? [] : money.plan.assets.flatMap((a): PlanThing[] => {
    const buys = a.purchaseGoal === null ? undefined : money.plan.goals.find((g) => g.id === a.purchaseGoal);
    if (!buys) return [];
    const label = assetLabel(a, money.plan);
    const owners = a.owner === "joint" ? ids : [ids[a.owner] ?? ids[0]];
    // The home a downsize moves to is the home they live in by then.
    return [{ key: `asset:${a.id}`, label, called: inside(label), what: "asset", value: buys.amount * buys.count, owners, taxed: "no", ways: ["owner"], route: { by: "owner", first: [], backup: [] }, said: false, until: null, sort: a.kind === "home" ? (a.replaces ? "home" : "property") : a.kind, state: a.state }];
  });
  const rule = heirsRule(estate);
  const people = household.people.map((p, i) => ({ id: p.id, name: p.name.trim() || `Person ${i + 1}`, age: year - p.birthYear }));
  const matters = new Set(people.flatMap((p) => plan.matters[p.id] ?? []));
  const named = rule.first.flatMap((id) => estate.relatives.find((r) => r.id === id) ?? []);
  const parts = named.map((r) => (rule.firstShares?.length === rule.first.length ? rule.firstShares[rule.first.indexOf(r.id)] : 1));
  const whole = parts.reduce((a, x) => a + x, 0);
  const candidates = keepable([...things, ...planned]);
  const place = matters.has("keep") ? (candidates.find((t) => t.key === plan.keep) ?? candidates[0] ?? null) : null;
  return {
    year,
    people,
    two: people.length > 1,
    married: people.length > 1 && estate.married === true,
    state: household.state,
    heirs: named.map((r, i) => ({ id: r.id, name: r.name.trim() || "Someone with no name yet", share: whole > 0 ? parts[i] / whole : 1 / named.length, age: r.birthYear === null ? null : year - r.birthYear, benefits: r.benefits, charity: r.relation === "charity" })).filter((h) => h.share > 0),
    things,
    planned,
    money,
    total: things.reduce((a, t) => a + t.value, 0),
    place,
    upkeep: plan.upkeep ?? (money?.own && place ? upkeepIn(money.plan, place.key) : null) ?? Math.round(((place?.value ?? 0) * NUMBERS.upkeep.value) / 100) * 100,
    // Two places both "somewhere else" may be in the same state: that isn't known, so it isn't said.
    elsewhere: [...things, ...planned].filter((t) => t.sort === "property" && t.state !== "" && household.state !== null && t.state !== household.state),
    matters,
    locks: people.length > 1 && (plan.terms.first ?? "income") !== "all",
  };
}

/** What goes by one person's will as things stand: not what they own together, nor what has a form. */
export const byWill = (s: Situation, id: string) => s.things.filter((t) => t.route.by === "will" && t.owners.includes(id)).reduce((a, t) => a + t.value / t.owners.length, 0);

/** Children of theirs who still need someone to raise them. */
export const needGuardian = (estate: Estate, year: number) => estate.relatives.filter((r) => r.relation === "child" && isMinor(r, year));

/* ------------------------------------------------------------------ loading */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const one = <T extends string>(v: unknown, all: readonly T[]): T | null => (all.includes(v as T) ? (v as T) : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export const MATTERS: readonly Matter[] = ["secure", "keep", "protect", "peace", "simple", "court", "sooner", "giving"];
const ROLES: readonly Role[] = ["ill", "health", "first", "next", "guardian", "guardianNext"];
const TERMS: readonly TermId[] = ["first", "gift", "purpose", "ages", "special", "pay", "extra", "invest", "replace", "keepFor", "sell", "proceeds", "child", "end", "fix"];

/** "Who controls each share" was one answer; it is now who agrees payments and who invests. What was chosen is kept. */
function splitJoin(v: unknown): unknown {
  if (!isObject(v)) return v;
  const { join, purpose, ...rest } = v;
  return {
    ...(join === "never" ? { extra: "ask", invest: "trustee" } : join === "alone" ? { extra: "alone", invest: "them" } : {}),
    ...(purpose === "any" ? { purpose: "open" } : purpose === undefined ? {} : { purpose }),
    ...rest,
  };
}

/** What part of an estate can go to children from before while the other of them is living, in percent. */
export const EARLY: readonly number[] = [0, 25, 50];

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
function factsFrom(v: unknown, known: { people: Set<string>; relatives: Set<string> }): DraftFacts {
  const f = isObject(v) ? v : {};
  const text = (x: unknown) => (typeof x === "string" ? x : "");
  const said = (x: unknown) => (typeof x === "boolean" ? x : null);
  const each = Object.entries(isObject(f.of) ? f.of : {}).flatMap(([id, x]): [string, Partial<Particulars>][] => {
    if (!isObject(x) || !(known.people.has(id) || known.relatives.has(id))) return [];
    const kept = Object.fromEntries(Object.entries({ fullName: text(x.fullName), born: isDay(x.born) ? x.born : "", address: text(x.address), phone: text(x.phone) }).filter(([, y]) => y));
    return Object.keys(kept).length ? [[id, kept]] : [];
  });
  return { county: text(f.county), survivorDeed: said(f.survivorDeed), single: said(f.single), early: typeof f.early === "number" && EARLY.includes(f.early) ? f.early : null, company: text(f.company), watch: known.relatives.has(f.watch as string) ? (f.watch as string) : null, fixer: known.relatives.has(f.fixer as string) ? (f.fixer as string) : null, of: Object.fromEntries(each) };
}

/** What the papers are filled in from. A named person's phone has one home, on Important details. */
export function draftFactsOf({ relatives, plan }: Estate): DraftFacts {
  const of = { ...plan.facts.of };
  for (const r of relatives) { const phone = plan.start[`job:${r.id}`]?.phone; if (phone) of[r.id] = { ...of[r.id], phone }; }
  return { ...plan.facts, of };
}

/** What was said about each step. A plan saved before steps were confirmed kept ticks among `done`: each is one they said was done, with no day. */
function stepsFrom(v: unknown, ticked: string[], known: { people: Set<string> }): Record<string, Progress> {
  const out: Record<string, Progress> = Object.fromEntries(ticked.filter((id) => !id.startsWith("after:")).map((id) => [id, { seen: "" }]));
  for (const [id, x] of Object.entries(isObject(v) ? v : {})) {
    if (!isObject(x)) continue;
    const day = (d: unknown) => (typeof d === "string" && isDay(d) ? d : undefined);
    const seen = x.seen === "" ? "" : day(x.seen);
    const kept: Progress = { ...((x.who === "both" || known.people.has(x.who as string)) && { who: x.who as string }), ...(day(x.by) && { by: day(x.by) }), ...(day(x.asked) && { asked: day(x.asked) }), ...(seen !== undefined && { seen }), ...(typeof x.as === "string" && { as: x.as }) };
    if (Object.keys(kept).length) out[id] = kept;
  }
  return out;
}

/** A saved plan made fit to use: what names a person or thing no longer there is dropped, and its suggestion stands again. */
export function normalizeEstatePlan(input: unknown, known: { people: Set<string>; relatives: Set<string>; things: Set<string> }, rule: (v: Record<string, unknown>) => Rule): EstatePlan {
  const p = isObject(input) ? input : {};
  const by = <T>(v: unknown, keep: (id: string) => boolean, read: (x: unknown) => T | null): Record<string, T> =>
    Object.fromEntries(Object.entries(isObject(v) ? v : {}).flatMap(([k, x]) => { const y = keep(k) ? read(x) : null; return y === null ? [] : [[k, y]]; }));
  // Something the freedom plan buys later isn't among the household's things, so an asset not found here may still be one.
  const thing = (k: string) => known.things.has(k) || k.startsWith("asset:");
  const heirs = isObject(p.heirs) ? rule(p.heirs) : null;
  if (heirs) {
    // Only someone who isn't one of the two of them can be who it ends with.
    for (const side of ["first", "backup"] as const) {
      const kept = heirs[side].filter((id) => known.relatives.has(id));
      if (kept.length !== heirs[side].length) delete heirs[`${side}Shares`];
      heirs[side] = kept;
    }
  }
  return {
    aim: one(p.aim, ["finish", "start", "last"]),
    matters: by(p.matters, (id) => known.people.has(id), (x) => strings(x).filter((m): m is Matter => MATTERS.includes(m as Matter)).slice(0, 3)),
    worries: by(p.worries, (id) => known.people.has(id), (x) => (typeof x === "string" ? x : null)),
    blended: typeof p.blended === "boolean" ? p.blended : null,
    heirs,
    keep: typeof p.keep === "string" && thing(p.keep) ? p.keep : null,
    upkeep: typeof p.upkeep === "number" && Number.isFinite(p.upkeep) && p.upkeep >= 0 ? p.upkeep : null,
    design: one(p.design, ["will", "stage", "long"]),
    places: by(p.places, thing, (x) => one<Place>(x, ["in", "form", "later", "out"])),
    roles: by(p.roles, (k) => ROLES.includes(k as Role), (x) => (x === COMPANY || known.relatives.has(x as string) ? (x as string) : null)),
    terms: by(splitJoin(p.terms), (k) => TERMS.includes(k as TermId), (x) => (typeof x === "string" && x.length < 40 ? x : null)),
    agreed: strings(p.agreed),
    steps: stepsFrom(p.steps, strings(p.done), known),
    trials: by(p.trials, () => true, (v) => {
      if (!isObject(v)) return null;
      const kept: TrialResult = { ...(isDay(v.on) && { on: v.on, ...(typeof v.fix === "string" && { fix: v.fix }) }), ...(isDay(v.by) && { by: v.by }) };
      return Object.keys(kept).length ? kept : null;
    }),
    done: strings(p.done).filter((x) => x.startsWith("after:")),
    start: by(p.start, (k) => !k.startsWith("job:") || known.relatives.has(k.slice(4)), (v) => {
      const text = (x: unknown) => (typeof x === "string" ? x : "");
      const kept = isObject(v) ? { what: text(v.what), phone: text(v.phone) } : null;
      return kept && (kept.what || kept.phone) ? kept : null;
    }),
    papers: typeof p.papers === "string" ? p.papers : "",
    died: by(p.died, (k) => k === "last" || known.people.has(k), (v) => (isDay(v) ? v : null)),
    facts: factsFrom(p.facts, known),
    letter: typeof p.letter === "string" ? p.letter : "",
    reviewed: typeof p.reviewed === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.reviewed) ? p.reviewed : null,
  };
}
