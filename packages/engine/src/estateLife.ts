import type { Estate } from "./estate.ts";
import { assumedLives, costOf, placeOf, roleOf, rolesFor, termOf, termsFor, upkeepFund } from "./estateAdvice.ts";
import type { Design, Situation, TermId } from "./estatePlan.ts";

/*
 * One life lived on a plan, a year at a time, in today's dollars and before income tax: who holds the money, whether it
 * lasts, and what reaches whom. What it assumes and leaves out is in docs/estate-playbook.md, section 6. Property holds
 * its value and is never sold to live on.
 */

export interface Life {
  /** Who dies first; with one person, that person. */
  first: string;
  /** Years from now to each death. Equal for one person. */
  y1: number;
  y2: number;
  /** A year, above inflation. */
  growth: number;
  /** What they take from savings a year while both are living; whoever is left takes 80% of it. */
  draw: number;
  /** Whoever is left marries again, and leaves the new husband or wife everything they can. */
  again: boolean;
  /** The youngest of those it goes to divorces eight years after getting it. */
  split: boolean;
  /** Whoever is left (or the one person) needs four years of care at the end. */
  care: boolean;
}

export const CARE_A_YEAR = 120_000;
const CARE_YEARS = 4;
const SPLIT_AFTER = 8;
/** How long after the last death it is followed. */
export const AFTER = 30;
const GROWTH = 0.03;

const LIQUID = new Set(["retirement", "investments", "cash", "lump"]);
const liquid = (s: Situation) => s.things.filter((t) => LIQUID.has(t.sort)).reduce((a, t) => a + t.value, 0);

/** The life assumed until they try another: long lives, spending what the savings earn. */
export const usualLife = (s: Situation): Life => ({ ...assumedLives(s), growth: GROWTH, draw: Math.round((liquid(s) * GROWTH) / 1000) * 1000, again: false, split: false, care: false });

export interface Year {
  /** Held by the two of them, then by whoever is left. */
  own: number;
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
  /** Savings left at the last death, and the year they ran out if they did. */
  savings: number;
  ranOut: number | null;
  /** What each one gets at the last death, the place left out where it is kept together. */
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
  const number = (id: keyof Tried, otherwise: number) => { const n = tried[id] ?? Number(terms.get(id) ?? otherwise); return Number.isFinite(n) ? n : otherwise; };
  const trust = design !== "will";
  const cost = trust ? costOf(roleOf(rolesFor(s, estate, design)[0], estate)) : 0;
  // With no regular payment, what they ask for is taken to come to the same.
  const pay = design === "long" ? number("pay", 4) / 100 : 0.04;
  /** Held in name only: whoever can take it all at any time can lose it like anything else of theirs. */
  const theirsToTake = design === "long" && terms.get("extra") === "alone";
  const g = life.growth;
  const { first, y1, y2 } = life;
  const at = (key: string) => { const t = s.things.find((x) => x.key === key)!; return trust ? placeOf(t, s, estate).place : null; };
  const sum = (of: (t: Situation["things"][number]) => number) => s.things.reduce((a, t) => a + of(t), 0);
  const placeValue = s.place?.value ?? 0;
  const placeIn = s.place !== null && at(s.place.key) === "in";
  const property = sum((t) => (!LIQUID.has(t.sort) && t.sort !== "policy" && t !== s.place ? t.value : 0));
  const start = liquid(s);
  /** The part of a thing that was the first to die's. */
  const theirs = (owners: string[]) => (owners.includes(first) ? 1 / owners.length : 0);
  const lockOn = s.two && trust && terms.get("first") === "income";
  const cover = (when: "first" | "last", toTrust: boolean | null) =>
    sum((t) => {
      if (t.sort !== "policy") return 0;
      const pays = s.two && t.owners.length === 1 && t.owners[0] === first ? "first" : "last";
      return pays === when && (toTrust === null || (at(t.key) === "form") === toTrust) ? t.value : 0;
    });
  const held = s.heirs.map(() => ({ trust: 0, hands: 0 }));
  const youngest = s.heirs.reduce<number>((best, h, i) => (h.charity || h.benefits ? best : best < 0 || (h.age ?? 99) < (s.heirs[best].age ?? 99) ? i : best), -1);
  const ages = (terms.get("ages") ?? "").split(",").map(Number).filter((n) => n > 0);
  /** How much of what someone is due by now is theirs outright. */
  const released = (i: number, y: number) => {
    const h = s.heirs[i];
    if (h.charity || design === "will") return 1;
    if (design === "long" || h.benefits) return 0;
    return h.age === null ? 1 : ages.filter((a) => h.age! + y >= a).length / ages.length;
  };
  const give = (total: number, y: number) => s.heirs.forEach((h, i) => { const r = released(i, y); held[i].hands += total * h.share * r; held[i].trust += total * h.share * (1 - r); });

  const out: Outcome = { life, years: [], locked: 0, free: 0, gift: 0, placeSafe: 0, savings: 0, ranOut: null, gets: [], passed: 0, inTrust: 0, lostAgain: 0, lostSplit: 0, kept: false, placeLost: false, fund: 0, fundYears: 0, atEnd: 0, paid: 0 };
  let own = start;
  let lock = 0;
  let lockedProperty = 0;
  let lockedPlace = 0;
  let fund = 0;
  for (let y = 0; y <= y2 + AFTER; y++) {
    if (s.two && y === y1) {
      const inLiquid = start > 0 ? (own * sum((t) => (LIQUID.has(t.sort) && at(t.key) === "in" ? t.value : 0))) / start : 0;
      const inLiquidTheirs = start > 0 ? (own * sum((t) => (LIQUID.has(t.sort) && at(t.key) === "in" ? t.value * theirs(t.owners) : 0))) / start : 0;
      const toTrust = cover("first", true);
      own += cover("first", null);
      if (lockOn) {
        const inProperty = sum((t) => (!LIQUID.has(t.sort) && t.sort !== "policy" && t !== s.place && at(t.key) === "in" ? t.value * theirs(t.owners) : 0));
        const share = inLiquidTheirs + toTrust + inProperty + (placeIn ? placeValue * theirs(s.place!.owners) : 0);
        // The trust is divided by value: the place first, then money, then other property.
        lockedPlace = placeIn ? Math.min(placeValue, share) : 0;
        lock = Math.min(share - lockedPlace, inLiquid + toTrust, own);
        lockedProperty = Math.min(property, share - lockedPlace - lock);
        own -= lock;
      }
      out.gift = Math.min(own, ((own + lock) * number("gift", 0)) / 100);
      own -= out.gift;
      give(out.gift, y);
      out.locked = lock + lockedPlace + lockedProperty;
      out.free = own + property + placeValue - lockedPlace - lockedProperty;
      out.placeSafe = placeValue > 0 ? lockedPlace / placeValue : 0;
    }
    if (y === y2) {
      out.savings = own + lock;
      let total = own + lock + property + cover("last", null);
      if (life.again && s.two) {
        out.lostAgain = own + property - lockedProperty + (placeValue - lockedPlace) + (trust ? cover("last", false) : cover("last", null));
        out.placeLost = placeValue > 0 && lockedPlace < placeValue;
        total = lock + lockedProperty + (trust ? cover("last", true) : 0);
      }
      out.kept = placeIn && !out.placeLost;
      if (out.kept) fund = Math.min(total, upkeepFund(s.upkeep, number("keepFor", 0), g));
      else total += life.again && s.two ? lockedPlace : placeValue;
      out.fund = fund;
      out.passed = total - fund;
      out.gets = s.heirs.map((h) => ({ id: h.id, amount: out.passed * h.share }));
      give(out.passed, y);
      out.inTrust = held.reduce((a, h) => a + h.trust, 0);
      own = lock = 0;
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
    out.years.push({
      own: before ? own + property - lockedProperty + placeValue - lockedPlace : 0,
      locked: before ? lock + lockedPlace + lockedProperty : 0,
      place: !before && out.kept ? placeValue + fund : 0,
      trust: held.reduce((a, h) => a + h.trust, 0),
      hands: held.reduce((a, h) => a + h.hands, 0),
    });
    // The year that follows.
    if (before) {
      const spent = life.draw * (survived ? 0.8 : 1) + (life.care && y >= y2 - CARE_YEARS ? CARE_A_YEAR : 0);
      own = own * (1 + g) - spent;
      lock *= 1 + g - cost;
      if (own < 0) {
        lock += own;
        own = 0;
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
    const paying = before ? 0 : pay;
    held.forEach((h) => {
      if (!before && y < y2 + AFTER) out.paid += (h.trust + h.hands) * paying;
      h.trust *= 1 + g - cost - paying;
      h.hands *= 1 + g - paying;
    });
  }
  const last = out.years.at(-1)!;
  out.atEnd = last.trust + last.hands;
  return out;
}
