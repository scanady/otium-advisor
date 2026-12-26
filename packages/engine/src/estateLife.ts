import { ageAt, monthOf, project, returnAfter, SURVIVOR_SPENDING, type Result } from "./engine.ts";
import type { Estate } from "./estate.ts";
import { assumedLives, costOf, roleOf, rolesFor, termOf, termsFor, upkeepFund } from "./estateAdvice.ts";
import { NUMBERS } from "./rules/numbers.ts";
import { placeOf } from "./rules/placing.ts";
import type { Design, PlanThing, Situation, TermId } from "./estatePlan.ts";
import type { Goal, PersonIndex, Plan } from "./plan.ts";
import { heirsTax } from "./taxplan.ts";

/*
 * One life lived on a plan, a year at a time, in today's dollars: who holds the money, whether it lasts, and what
 * reaches whom after the income tax they'd owe on it.
 *
 * With a freedom plan, the savings are that plan's own projection of this life (spending, pay, Social Security, tax,
 * insurance, what it buys and sells), so the two apps never give two answers. Without one, they take a set amount a
 * year. What this assumes and leaves out is in docs/estate-playbook.md, section 6. Property holds its value and is
 * never sold to live on, unless the freedom plan sells it.
 */

export interface Life {
  /** Who dies first; with one person, that person. */
  first: string;
  /** Years from now to each death. Equal for one person. */
  y1: number;
  y2: number;
  /** A year, above inflation, after fees. */
  growth: number;
  /** Without a freedom plan: what they take from savings a year while both are living; whoever is left takes 80% of it. */
  draw: number;
  /** With one: what they spend, as a share of what it plans. */
  spend: number;
  /** Whoever is left marries again, and leaves the new husband or wife everything they can. */
  again: boolean;
  /** The youngest of those it goes to divorces eight years after getting it. */
  split: boolean;
  /** Whoever is left (or the one person) needs four years of care at the end. */
  care: boolean;
}

export const CARE_A_YEAR = NUMBERS.care.value;
const CARE_YEARS = NUMBERS.careYears.value;
const SPLIT_AFTER = NUMBERS.splitAfter.value;
/** How long after the last death it is followed. */
export const AFTER = NUMBERS.followed.value;
const GROWTH = NUMBERS.growth.value;
const INFLATION = NUMBERS.inflation.value;

const LIQUID = new Set(["retirement", "investments", "cash", "lump"]);
const liquid = (s: Situation) => s.things.filter((t) => LIQUID.has(t.sort)).reduce((a, t) => a + t.value, 0);
const own = (s: Situation) => (s.money?.own ? s.money : null);

/** The life assumed until they try another: the freedom plan's, or long lives spending what the savings earn. */
/** How long a life is, in words to follow an amount that belongs to the end of it. */
export function livesTo(s: Situation, life: Pick<Life, "first" | "y1" | "y2">): string {
  const first = s.people.find((p) => p.id === life.first)!;
  const left = s.people.find((p) => p.id !== life.first);
  if (!left) return `if you live to ${first.age + life.y2}`;
  const [a, b] = [first.age + life.y1, left.age + life.y2];
  return a === b ? `if you both live to ${a}` : `if ${first.name} lives to ${a} and ${left.name} to ${b}`;
}

export function usualLife(s: Situation): Life {
  const growth = own(s) ? Math.round(returnAfter(own(s)!.plan) * 1000) / 1000 : GROWTH;
  return { ...assumedLives(s), growth, draw: Math.round((liquid(s) * GROWTH) / 1000) * 1000, spend: 1, again: false, split: false, care: false };
}

/** The savings through one life. */
interface Savings {
  /** Years from now, before anything a death at that moment pays. */
  at: (y: number) => number;
  /** What a policy pays at the first death or the last, in today's dollars; 0 when its cover has ended. */
  pays: (t: PlanThing, y: number) => number;
  /** Whether something is theirs at that moment. */
  owned: (t: PlanThing, y: number) => boolean;
  gift: number;
  ranOut: number | null;
  /** How funded the freedom plan's core is through this life, 0 to 1. */
  core: number | null;
  /** The share of what the savings leave that goes to heirs' income tax; null when both die today, with no projection to read. */
  taxed: number | null;
}

const kept = new WeakMap<Situation, Map<string, Savings>>();

/** The freedom plan's own projection of a life, with `giftShare` of the savings given away at the first death. */
function projected(s: Situation, life: Life, giftShare: number): Savings {
  const key = JSON.stringify([life.first, life.y1, life.y2, life.growth, life.spend, life.care, giftShare]);
  const known = kept.get(s) ?? new Map<string, Savings>();
  kept.set(s, known);
  const hit = known.get(key);
  if (hit) return hit;

  const { plan: saved, today } = own(s)!;
  const start = monthOf(today.getFullYear(), today.getMonth() + 1);
  const first = saved.people.findIndex((p) => p.id === life.first) as PersonIndex;
  const last = saved.people.findIndex((p) => p.id !== life.first);
  const survivor = (last < 0 ? 0 : last) as PersonIndex;
  const ageIn = (i: number, y: number) => ageAt(saved.people[i], start + y * 12);
  const more = life.growth - usualLife(s).growth;
  const once = { count: 1, everyYears: 1, votes: [], note: "", priority: "need", end: { type: "end" } } as const;
  const care: Goal[] = life.care ? [{ ...once, id: "@care", name: "Care", category: "health", amount: CARE_A_YEAR, frequency: "recurring", growth: 0, votes: [], start: { type: "age", person: survivor, age: ageIn(survivor, Math.max(0, life.y2 - CARE_YEARS)) } }] : [];
  const plan: Plan = {
    ...saved,
    // The freedom plan runs through the year before someone's next birthday; here a death falls on the month tried.
    people: saved.people.map((p, i) => ({ ...p, lifeExpectancy: ageIn(i, i === first ? life.y1 : life.y2) - 1 })),
    goals: [...saved.goals.map((g) => (life.spend !== 1 && g.frequency === "recurring" ? { ...g, amount: g.amount * life.spend } : g)), ...care],
    assumptions: { ...saved.assumptions, returnBefore: saved.assumptions.returnBefore + more, returnAfter: saved.assumptions.returnAfter + more },
    tax: { ...saved.tax, heirCount: Math.max(1, s.heirs.filter((h) => !h.charity).length) },
  };
  const run = (goals: Goal[]): Result =>
    project({ ...plan, goals: [...plan.goals, ...goals] }, { today, runs: 0, skipEarliest: true, monthly: true, ...(s.two && { earlyDeath: { person: first, age: ageIn(first, life.y1), spending: SURVIVOR_SPENDING, pay: saved.people[first].workIncome } }) });
  const balance = (r: Result, y: number) => (y <= 0 ? saved.savings.balance : Math.max(0, r.monthly?.[Math.min(r.monthly.length, y * 12) - 1] ?? 0));

  let r = run([]);
  const policy = (x: Result, t: PlanThing) => { const p = x.policies.find((q) => `policy:${q.id}` === t.key); return p && p.pays !== null ? p.benefit : 0; };
  let gift = 0;
  if (giftShare > 0 && s.two) {
    const paid = s.things.filter((t) => t.sort === "policy" && t.owners.length === 1 && t.owners[0] === life.first).reduce((a, t) => a + policy(r, t), 0);
    gift = (balance(r, life.y1) + paid) * giftShare;
    if (life.y2 > life.y1) r = run([{ ...once, id: "@gift", name: "Gift", category: "giving", amount: gift, frequency: "once", growth: 0, votes: [], start: { type: "age", person: survivor, age: ageIn(survivor, life.y1) } }]);
  }
  const left = balance(r, life.y2);
  const bite = life.y2 > 0 ? Math.min(1, (r.heirsTax.inherited * r.heirsTax.rate) / Math.max(1, left)) : null;
  const out: Savings = {
    at: (y) => balance(r, y),
    pays: (t) => policy(r, t),
    owned: (t, y) => {
      const a = r.assets.find((x) => `asset:${x.id}` === t.key);
      const later = s.planned.includes(t);
      if (!a) return !later;
      const now = start + y * 12;
      return (later ? a.bought !== null && a.bought <= now && y > 0 : true) && (a.sale === null || a.sale.month > now);
    },
    gift,
    ranOut: r.depletion === null || r.depletion - start >= life.y2 * 12 ? null : Math.max(0, Math.ceil((r.depletion - start) / 12)),
    core: life.y2 > 0 ? r.onPlan.coreCoverage : null,
    taxed: bite,
  };
  known.set(key, out);
  return out;
}

/** The share of `left` that would go to heirs' income tax if it were today's accounts, in today's proportions, and `paid` from life insurance. */
function todaysBite(s: Situation, left: number, y: number, paid: number): number {
  const all = liquid(s) + paid;
  const people = s.heirs.filter((h) => !h.charity).length;
  if (!s.money || all <= 0 || left <= 0 || people === 0) return 0;
  const part = (kind: "pre-tax" | "hsa") => (left * s.things.filter((t) => t.taxed === kind).reduce((a, t) => a + t.value, 0)) / all;
  const { plan, today } = s.money;
  const t = heirsTax({ ...plan, tax: { ...plan.tax, heirCount: people } }, today, part("pre-tax"), part("hsa"), monthOf(today.getFullYear() + y, today.getMonth() + 1));
  return (t.rate * t.inherited) / left;
}

export interface Year {
  /** Savings held by the two of them, then by whoever is left. */
  own: number;
  /** Their homes and property, less what is locked. */
  property: number;
  /** Promised onward: whoever is left can use it, not give it away. */
  locked: number;
  /** The place they keep, and the money to run it, once it is held for the family. */
  place: number;
  /** Held in trust for those it goes to. */
  trust: number;
  /** In their own hands. */
  hands: number;
}

export interface Outcome {
  life: Life;
  years: Year[];
  /** At the first death: what is locked, what whoever is left controls, and what the family gets then. */
  locked: number;
  free: number;
  gift: number;
  /** How much of the place is safe in the locked part, 0 to 1. */
  placeSafe: number;
  /** What the place is worth to them at the last death: 0 when it isn't theirs then. */
  place: number;
  /** Savings left at the last death, and the year they ran out if they did. */
  savings: number;
  ranOut: number | null;
  /** How funded the freedom plan's core is through this life, 0 to 1; null without a freedom plan. */
  core: number | null;
  /** Income tax those it goes to would owe on retirement accounts and HSAs. */
  tax: number;
  /** What each one gets at the last death after that tax, the place left out where it is kept together. */
  gets: { id: string; amount: number }[];
  /** All of that, and how much of it is held in trust. */
  passed: number;
  inTrust: number;
  /** Lost to a new marriage, and to a divorce. */
  lostAgain: number;
  lostSplit: number;
  /** The place is kept together under rules; or could go elsewhere. */
  kept: boolean;
  placeLost: boolean;
  fund: number;
  /** Years the money for the place lasts, up to AFTER. */
  fundYears: number;
  /** Held for or by them all, 30 years after the last death, and what was paid to them by then. */
  atEnd: number;
  paid: number;
}

/** The terms figures depend on, as they stand or as tried. */
export type Tried = Partial<Record<Extract<TermId, "gift" | "keepFor" | "pay">, number>>;

export function live(s: Situation, estate: Estate, design: Design, life: Life, tried: Tried = {}): Outcome {
  const terms = new Map(termsFor(s, estate, design).map((t) => [t.id, termOf(t, estate).value]));
  const number = (id: keyof Tried, otherwise: number) => {
    const n = tried[id] ?? Number(terms.get(id) ?? otherwise);
    return Number.isFinite(n) ? n : otherwise;
  };
  const trust = design !== "will";
  const cost = trust ? costOf(roleOf(rolesFor(s, estate, design)[0], estate)) : 0;
  // With no regular payment, what they ask for is taken to come to the same.
  const pay = design === "long" ? number("pay", 4) / 100 : 0.04;
  /** Held in name only: whoever can take it all at any time can lose it like anything else of theirs. */
  const theirsToTake = design === "long" && terms.get("extra") === "alone";
  const g = life.growth;
  const { first, y1, y2 } = life;
  const giftShare = trust && s.two ? number("gift", 0) / 100 : 0;
  const plan = own(s) ? projected(s, life, giftShare) : null;
  const all = [...s.things, ...s.planned];
  const at = new Map(all.map((t) => [t.key, trust ? placeOf(t, s, estate).place : null]));
  const sum = (of: (t: PlanThing) => number) => all.reduce((a, t) => a + of(t), 0);
  const owned = (t: PlanThing, y: number) => (plan ? plan.owned(t, y) : !s.planned.includes(t));
  const pays = (t: PlanThing, y: number) => (plan ? plan.pays(t, y) : t.until !== null && s.year + y >= t.until ? 0 : t.value / (1 + INFLATION) ** y);
  const placeIn = s.place !== null && at.get(s.place.key) === "in";
  const placeAt = (y: number) => (s.place !== null && owned(s.place, y) ? s.place.value : 0);
  const isProperty = (t: PlanThing) => !LIQUID.has(t.sort) && t.sort !== "policy" && t !== s.place;
  const propertyAt = (y: number) => sum((t) => (isProperty(t) && owned(t, y) ? t.value : 0));
  const start = liquid(s);
  /** The part of a thing that was the first to die's. */
  const theirs = (owners: string[]) => (owners.includes(first) ? 1 / owners.length : 0);
  const lockOn = s.two && trust && terms.get("first") === "income";
  const cover = (when: "first" | "last", toTrust: boolean | null) =>
    sum((t) => {
      if (t.sort !== "policy") return 0;
      const atFirst = s.two && t.owners.length === 1 && t.owners[0] === first;
      return atFirst === (when === "first") && (toTrust === null || (at.get(t.key) === "form") === toTrust) ? pays(t, atFirst ? y1 : y2) : 0;
    });
  const held = s.heirs.map(() => ({ trust: 0, hands: 0 }));
  const youngest = s.heirs.reduce<number>((best, h, i) => (h.charity || h.benefits ? best : best < 0 || (h.age ?? 99) < (s.heirs[best].age ?? 99) ? i : best), -1);
  const ages = (terms.get("ages") ?? "").split(",").map(Number).filter((n) => n > 0);
  /** How much of what someone is due by now is theirs outright. */
  const released = (i: number, y: number) => {
    const h = s.heirs[i];
    if (h.charity) return 1;
    // A special needs trust in every kind of plan, wills included, unless they've said otherwise.
    if (h.benefits && terms.get("special") !== "same") return 0;
    if (design === "will") return 1;
    if (design === "long") return 0;
    return h.age === null ? 1 : ages.filter((a) => h.age! + y >= a).length / ages.length;
  };
  const give = (amount: (i: number) => number, y: number) =>
    s.heirs.forEach((_, i) => {
      const r = released(i, y);
      held[i].hands += amount(i) * r;
      held[i].trust += amount(i) * (1 - r);
    });

  const out: Outcome = { life, years: [], locked: 0, free: 0, gift: 0, placeSafe: 0, place: 0, savings: 0, ranOut: plan?.ranOut ?? null, core: plan?.core ?? null, tax: 0, gets: [], passed: 0, inTrust: 0, lostAgain: 0, lostSplit: 0, kept: false, placeLost: false, fund: 0, fundYears: 0, atEnd: 0, paid: 0 };
  let mine = plan ? plan.at(0) : start;
  let lock = 0;
  let lockedProperty = 0;
  let lockedPlace = 0;
  let fund = 0;
  let paidIn = 0;
  for (let y = 0; y <= y2 + AFTER; y++) {
    if (s.two && y === y1) {
      const place = placeAt(y);
      const property = propertyAt(y);
      const share = (of: (t: PlanThing) => number) => (start > 0 ? (mine * sum((t) => (LIQUID.has(t.sort) && at.get(t.key) === "in" ? t.value * of(t) : 0))) / start : 0);
      const inLiquid = share(() => 1);
      const inLiquidTheirs = share((t) => theirs(t.owners));
      const toTrust = cover("first", true);
      paidIn = cover("first", null);
      mine += paidIn;
      if (lockOn) {
        const inProperty = sum((t) => (isProperty(t) && owned(t, y) && at.get(t.key) === "in" ? t.value * theirs(t.owners) : 0));
        const part = inLiquidTheirs + toTrust + inProperty + (placeIn ? place * theirs(s.place!.owners) : 0);
        // The trust is divided by value: the place first, then money, then other property.
        lockedPlace = placeIn ? Math.min(place, part) : 0;
        lock = Math.min(part - lockedPlace, inLiquid + toTrust, mine);
        lockedProperty = Math.min(property, part - lockedPlace - lock);
        mine -= lock;
      }
      out.gift = Math.min(mine, plan ? plan.gift : (mine + lock) * giftShare);
      mine -= out.gift;
      give((i) => out.gift * s.heirs[i].share, y);
      out.locked = lock + lockedPlace + lockedProperty;
      out.free = mine + property + place - lockedPlace - lockedProperty;
      out.placeSafe = place > 0 ? lockedPlace / place : 0;
    }
    if (y === y2) {
      const place = placeAt(y);
      const property = propertyAt(y);
      // Sold since the first death: what was locked in it is money now, and already counted as savings.
      lockedPlace = Math.min(lockedPlace, place);
      lockedProperty = Math.min(lockedProperty, property);
      out.place = place;
      out.savings = mine + lock;
      let savings = mine + lock;
      let rest = property + cover("last", null);
      if (life.again && s.two) {
        out.lostAgain = mine + property - lockedProperty + (place - lockedPlace) + (trust ? cover("last", false) : cover("last", null));
        out.placeLost = place > 0 && lockedPlace < place;
        savings = lock;
        rest = lockedProperty + (trust ? cover("last", true) : 0);
      }
      out.kept = placeIn && place > 0 && !out.placeLost;
      if (!out.kept) rest += life.again && s.two ? lockedPlace : place;
      const people = s.heirs.reduce((a, h) => a + (h.charity ? 0 : h.share), 0);
      const rate = plan?.taxed ?? todaysBite(s, out.savings, y, paidIn);
      if (out.kept) fund = Math.min(savings * (1 - rate * people) + rest, upkeepFund(s.upkeep, number("keepFor", 0), g));
      out.fund = fund;
      // A charity owes no income tax on what it gets; everyone else owes it on their share of the accounts that carry it.
      out.tax = savings * rate * people;
      out.gets = s.heirs.map((h) => ({ id: h.id, amount: Math.max(0, (savings * (h.charity ? 1 : 1 - rate) + rest - fund) * h.share) }));
      out.passed = out.gets.reduce((a, x) => a + x.amount, 0);
      give((i) => out.gets[i].amount, y);
      out.inTrust = held.reduce((a, h) => a + h.trust, 0);
      mine = lock = 0;
    }
    if (y > 0 && design === "stage")
      s.heirs.forEach((h, i) => {
        if (h.benefits || h.age === null || !ages.includes(h.age + y) || held[i].trust <= 0) return;
        const part = held[i].trust / ages.filter((a) => a >= h.age! + y).length;
        held[i].trust -= part;
        held[i].hands += part;
      });
    if (life.split && y === y2 + SPLIT_AFTER && youngest >= 0) {
      const h = held[youngest];
      out.lostSplit = (h.hands + (theirsToTake ? h.trust : 0)) / 2;
      h.hands /= 2;
      if (theirsToTake) h.trust /= 2;
    }
    const before = y < y2;
    const survived = s.two && y >= y1;
    const property = before ? propertyAt(y) + placeAt(y) : 0;
    const lockedNow = Math.min(property, lockedPlace + lockedProperty);
    out.years.push({
      own: before ? mine : 0,
      property: before ? property - lockedNow : 0,
      locked: before ? lock + lockedNow : 0,
      place: !before && out.kept ? out.place + fund : 0,
      trust: held.reduce((a, h) => a + h.trust, 0),
      hands: held.reduce((a, h) => a + h.hands, 0),
    });
    // The year that follows.
    if (before && plan) {
      // Their own money is spent first, so the locked part shrinks only once that has gone.
      const total = plan.at(y + 1);
      lock = Math.min(total, lock * (1 + g - cost));
      mine = total - lock;
    } else if (before) {
      const spent = life.draw * (survived ? NUMBERS.survivorDraw.value : 1) + (life.care && y >= y2 - CARE_YEARS ? CARE_A_YEAR : 0);
      mine = mine * (1 + g) - spent;
      lock *= 1 + g - cost;
      if (mine < 0) {
        lock += mine;
        mine = 0;
        if (lock < 0) {
          out.ranOut ??= y + 1;
          lock = 0;
        }
      }
    } else if (fund > 0) {
      fund = fund * (1 + g) - s.upkeep;
      // A year only counts when all of it was paid for; a rounding error isn't a missing year.
      if (fund > -1) out.fundYears = Math.min(AFTER, y - y2 + 1);
      fund = Math.max(0, fund);
    }
    held.forEach((h, i) => {
      // A special needs trust makes no regular payments.
      const paying = !before && !s.heirs[i].benefits ? pay : 0;
      if (y < y2 + AFTER) out.paid += (h.trust + h.hands) * paying;
      h.trust *= 1 + g - cost - paying;
      h.hands *= 1 + g - paying;
    });
  }
  const last = out.years.at(-1)!;
  out.atEnd = last.trust + last.hands;
  return out;
}
