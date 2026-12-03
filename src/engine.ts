import {
  assetLabel,
  BASELINE_INFO,
  DEPRECIATION_RECAPTURE,
  incomeLabel,
  policyLabel,
  type Asset,
  type BaselineCost,
  type Assumptions,
  type Goal,
  type IncomeStream,
  type Person,
  type PersonIndex,
  type Plan,
  type Policy,
  type Priority,
  type Until,
  type When,
} from "./plan";
import { downsize, tiedGoals } from "./assets";
import { freedomMarkets } from "./investing";
import { HEIRS_TAX, taxPlan, type TaxPlan } from "./taxplan";
import { stateAt, stateRules } from "./states";
import { estimate, money, monthLabel, percent, rate } from "./format";
import { nameOf } from "./people";
import { rmdAge } from "./tax";

/** The downsize lever: at this age, to a home costing this share of the current one's value then. */
const DOWNSIZE_AGE = 75;
const DOWNSIZE_SHARE = 0.6;

/**
 * Monthly projection in today's (real) dollars.
 *
 * Steady path:
 * - Before freedom: balance grows at `returnBefore`, receives the monthly contribution and
 *   any lump sums paid before freedom, and pays any goal costs that fall before freedom.
 * - From freedom: each month's goal costs minus income are withdrawn at the start of the
 *   month, grossed up for withdrawal tax; the rest grows at `returnAfter`.
 * - The plan runs until the last person reaches their life expectancy.
 *
 * Odds: the same cash flows replayed against random monthly returns (lognormal, median equal
 * to the steady return, annual swing = the volatility assumptions). Seeded, so the same plan
 * always gives the same odds and small changes give smooth differences.
 */

export type Month = number; // months since year 0: year * 12 + (month - 1)

export const monthOf = (year: number, month1to12: number): Month => year * 12 + (month1to12 - 1);
export const yearOfMonth = (m: Month) => Math.floor(m / 12);
export const monthDate = (m: Month) => new Date(Math.floor(m / 12), m % 12, 1);

const monthlyRate = (annual: number) => Math.pow(1 + annual, 1 / 12) - 1;

export function monthAtAge(p: Person, age: number): Month {
  return monthOf(p.birthYear, p.birthMonth) + Math.round(age * 12);
}

export function ageAt(p: Person, m: Month): number {
  return (m - monthOf(p.birthYear, p.birthMonth)) / 12;
}

/** Full retirement age for anyone born 1960 or later. */
export const SS_FULL_AGE = 67;

/** The age Social Security can start: 62 to 70, however the figure was entered. */
const clampClaim = (age: number) => (Number.isFinite(age) ? Math.min(70, Math.max(62, age)) : SS_FULL_AGE);

/** Share of the full-retirement-age benefit paid when claiming at `claimAge` (62–70). */
export function socialSecurityFactor(claimAge: number): number {
  const months = Math.round((clampClaim(claimAge) - SS_FULL_AGE) * 12);
  if (months >= 0) return 1 + months * (2 / 3 / 100);
  const early = -months;
  return 1 - Math.min(early, 36) * (5 / 9 / 100) - Math.max(0, early - 36) * (5 / 12 / 100);
}

export interface Timeline {
  start: Month;
  freedom: Month;
  /** Exclusive. */
  end: Month;
}

export function resolveWhen(w: When, people: Person[], freedom: Month): Month {
  switch (w.type) {
    case "freedom":
      return freedom;
    case "retire":
      return retireMonth(people[w.person] ?? people[0]);
    case "all-retired":
      return lastRetirement(people);
    case "year":
      return monthOf(w.year, 1);
    case "age":
      return monthAtAge(people[w.person] ?? people[0], w.age);
  }
}

export function resolveUntil(u: Until, people: Person[], freedom: Month): Month {
  return u.type === "end" ? Number.POSITIVE_INFINITY : resolveWhen(u, people, freedom);
}

export function planEnd(people: Person[]): Month {
  return Math.max(...people.map(deathMonth));
}

/** The month this person's plan ends: the month they reach their plan-through age plus one. */
export const deathMonth = (p: Person): Month => monthAtAge(p, p.lifeExpectancy + 1);

/** When this person stops working, or dies first. */
export const retireMonth = (p: Person): Month => Math.min(monthAtAge(p, p.retireAge), deathMonth(p));

/** People who live to stop working; anyone who dies working never starts freedom. */
const retirees = (people: Person[]): Person[] => {
  const alive = people.filter((p) => monthAtAge(p, p.retireAge) < deathMonth(p));
  return alive.length ? alive : people;
};

/** When the last of you has stopped working. */
export const lastRetirement = (people: Person[]): Month => Math.max(...people.map(retireMonth));

/** Index of the person who stops working first (the earlier-born on a tie), among those who live to. */
export function firstRetiree(people: Person[]): PersonIndex {
  const living = retirees(people);
  let best = people.indexOf(living[0]);
  people.forEach((p, i) => {
    if (living.includes(p) && retireMonth(p) < retireMonth(people[best])) best = i;
  });
  return best as PersonIndex;
}

/** The household's freedom date: when the first of you stops working. */
export function freedomMonth(plan: Plan): Month {
  return Math.min(...retirees(plan.people).map(retireMonth));
}

/** Everyone still working today stops the same number of months later (or sooner); someone already retired stays retired. */
export function shiftRetirement(plan: Plan, months: number, today: Date): Plan {
  const now = monthOf(today.getFullYear(), today.getMonth() + 1);
  return { ...plan, people: plan.people.map((p) => (monthAtAge(p, p.retireAge) > now ? { ...p, retireAge: p.retireAge + months / 12 } : p)) };
}

/**
 * Monthly saving that belongs to one person: their own accounts plus an even share of
 * joint ones; with a single total, an even share. It stops when they stop working.
 */
export function personContribution(plan: Plan, i: number): number {
  const s = plan.savings;
  const n = Math.max(1, plan.people.length);
  if (s.detail !== "accounts") return s.monthlyContribution / n;
  return s.accounts.reduce((a, x) => a + (x.owner === i ? x.monthlyContribution + x.employerMatch : x.owner === "joint" ? (x.monthlyContribution + x.employerMatch) / n : 0), 0);
}

/** First month an income stream pays, and its annual amount once paying. */
export function incomeStart(i: IncomeStream, people: Person[], freedom: Month): { start: Month; annual: number } {
  if (i.kind === "social-security") {
    const p = people[i.person] ?? people[0];
    return { start: monthAtAge(p, clampClaim(i.claimAge)), annual: i.amount * socialSecurityFactor(i.claimAge) };
  }
  return { start: resolveWhen(i.start, people, freedom), annual: i.amount };
}

/** Months an asset is owned: [from, to). */
interface Ownership {
  from: Month;
  to: Month;
}

/** Real growth a year of a goal's cost: its own rate, else the rate for its kind. */
export const goalGrowth = (g: Goal, a: Assumptions): number => g.growth ?? a.costGrowth?.[g.category] ?? 0;

/** How much a cost growing at `rate` above inflation has grown by month `m`, from today. */
const grownBy = (rate: number, t: Timeline, m: Month) => (rate === 0 ? 1 : Math.pow(1 + rate, Math.max(0, m - t.start) / 12));

/** Monthly cash flow of one goal, in today's dollars. A recurring goal tied to an asset only runs while it's owned. */
function goalFlows(g: Goal, t: Timeline, people: Person[], growth: number, own?: Ownership): Float64Array {
  const flows = new Float64Array(Math.max(0, t.end - t.start));
  const s = resolveWhen(g.start, people, t.freedom);
  const total = Math.max(0, g.amount) * Math.max(0, g.count);
  if (g.frequency === "once") {
    if (s >= t.start && s < t.end) flows[s - t.start] = total * grownBy(growth, t, s);
    return flows;
  }
  const e = Math.min(resolveUntil(g.end, people, t.freedom), t.end);
  const every = Math.max(1, Math.round(g.everyYears));
  if (every === 1) {
    for (let m = Math.max(s, t.start); m < e; m++) flows[m - t.start] = (total / 12) * grownBy(growth, t, m);
  } else {
    for (let m = s; m < e; m += every * 12) if (m >= t.start) flows[m - t.start] = total * grownBy(growth, t, m);
  }
  if (own) for (let k = 0; k < flows.length; k++) if (t.start + k < own.from || t.start + k >= own.to) flows[k] = 0;
  return flows;
}

/* --------------------------------------------------------------- assets */

/** What a sale brings in, in today's dollars. */
export interface SaleFigures {
  month: Month;
  price: number;
  costs: number;
  /** Loan left to repay. */
  loan: number;
  /** Tax on the gain above any home-sale exclusion. */
  tax: number;
  /** What reaches your savings: price less costs, loan and tax. */
  net: number;
}

/** Tax-free gain on selling the home you live in: $250,000 each, $500,000 for a couple. */
export const HOME_EXCLUSION = 250_000;

interface AssetPath {
  asset: Asset;
  /** Priority of the goal that buys it; owned today counts as "base". */
  tier: Tier;
  own: Ownership;
  /** Loan payments counted from freedom (paid from pay before). */
  payments: Float64Array;
  income: Float64Array;
  /** Sale proceeds in the month of the sale. */
  lump: Float64Array;
  /** Value less loan at the end of each month while owned. */
  equity: Float64Array;
  sale: SaleFigures | null;
  /** Value at the end of the plan less selling costs and loan; null if sold before. */
  leaves: number | null;
}

/**
 * One asset over the timeline. Value grows at its real rate from today (or from the purchase).
 * The loan is fixed in dollars of the day, so its payments and balance shrink with inflation.
 * Returns null when it's never owned within the plan: sold already, or its purchase goal is gone.
 */
function assetPath(a: Asset, plan: Plan, t: Timeline): AssetPath | null {
  const n = Math.max(0, t.end - t.start);
  const inflation = plan.assumptions.inflation;
  const infl = (m: Month) => Math.pow(1 + inflation, (m - t.start) / 12);
  let from = Number.NEGATIVE_INFINITY;
  let tier: Tier = "base";
  let price = a.value;
  let since = t.start;
  let basis = a.basis;
  if (a.purchaseGoal !== null) {
    const g = plan.goals.find((x) => x.id === a.purchaseGoal);
    if (!g) return null;
    from = resolveWhen(g.start, plan.people, t.freedom);
    tier = g.priority;
    price = g.amount * g.count * grownBy(goalGrowth(g, plan.assumptions), t, from);
    since = from;
    basis = price * infl(from);
  }
  const to = a.sale ? resolveWhen(a.sale.when, plan.people, t.freedom) : Number.POSITIVE_INFINITY;
  if (to <= Math.max(from, t.start) || from >= t.end) return null;
  const value = (m: Month) => price * Math.pow(1 + a.growth, (m - since) / 12);

  const payments = new Float64Array(n);
  const income = new Float64Array(n);
  const lump = new Float64Array(n);
  const equity = new Float64Array(n);
  const loan = a.purchaseGoal === null ? a.loan : null;
  let owed = loan ? loan.balance : 0; // nominal
  const rate = loan ? loan.rate / 12 : 0;
  // A reverse mortgage on the home you own today: draws with nothing to repay until it's sold.
  const borrow = a.kind === "home" && a.purchaseGoal === null ? a.borrow : null;
  const drawFrom = borrow ? resolveWhen(borrow.when, plan.people, t.freedom) : Number.POSITIVE_INFINITY;
  const drawTo = borrow ? (borrow.payout === "once" ? drawFrom + 1 : drawFrom + Math.round(borrow.years * 12)) : drawFrom;
  let reverse = 0; // nominal
  /** The reverse mortgage is repaid from what the home is worth, never more. */
  const repayable = (m: Month) => Math.min(reverse, Math.max(0, value(m) * (1 - a.sellingCosts) * infl(m) - owed));
  let sale: SaleFigures | null = null;
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    if (m === to) {
      const p = value(m);
      const costs = p * a.sellingCosts;
      const loanReal = (owed + repayable(m)) / infl(m);
      const exclusion = a.kind === "home" ? HOME_EXCLUSION * Math.min(2, plan.people.length) : 0;
      const depreciation = a.depreciated + (a.depreciation * (m - Math.max(from, t.start))) / 12;
      const gain = (p - costs) * infl(m) - (basis - depreciation);
      const recaptured = Math.min(Math.max(0, gain), depreciation);
      const taxNominal = DEPRECIATION_RECAPTURE * recaptured + plan.assumptions.gainsTax * Math.max(0, gain - recaptured - exclusion);
      const tax = taxNominal / infl(m);
      sale = { month: m, price: p, costs, loan: loanReal, tax, net: p - costs - loanReal - tax };
      lump[k] = sale.net;
      break;
    }
    if (m < from) continue;
    if (owed > 0) {
      const pay = Math.min(loan!.monthlyPayment, owed * (1 + rate));
      owed = owed * (1 + rate) - pay;
      if (m >= t.freedom) payments[k] = pay / infl(m);
    }
    if (borrow) {
      reverse *= 1 + borrow.rate / 12;
      if (borrow.payout === "once" && m === drawFrom) {
        reverse += borrow.amount * infl(m);
        lump[k] += borrow.amount;
      } else if (borrow.payout === "yearly" && m >= Math.max(drawFrom, t.freedom) && m < drawTo) {
        // Draws count from freedom like other income; pay covers the years before.
        reverse += (borrow.amount / 12) * infl(m);
        income[k] += borrow.amount / 12;
      }
    }
    if (m >= t.freedom) income[k] += a.income / 12;
    equity[k] = value(m) - (owed + repayable(m)) / infl(m);
  }
  const leaves = sale ? null : value(t.end) * (1 - a.sellingCosts) - (owed + repayable(t.end)) / infl(t.end);
  return { asset: a, tier, own: { from, to }, payments, income, lump, equity, sale, leaves };
}

export const isLumpSum = (i: IncomeStream) => i.kind === "other" && i.payout === "once";

/**
 * Monthly income of one stream in today's dollars; payments count from the freedom date only, a
 * lump sum whenever it arrives. A stream that doesn't rise with inflation buys less each month.
 */
function incomeFlows(i: IncomeStream, t: Timeline, people: Person[], inflation: number): Float64Array {
  const flows = new Float64Array(Math.max(0, t.end - t.start));
  const { start, annual } = incomeStart(i, people, t.freedom);
  if (isLumpSum(i)) {
    // Arrives in one month, before freedom too; one already paid is in today's savings.
    if (start >= t.start && start < t.end) flows[start - t.start] = i.amount;
    return flows;
  }
  const fixed = i.kind === "other" && !i.indexed;
  const e = Math.min(i.kind === "other" ? resolveUntil(i.end, people, t.freedom) : Infinity, t.end);
  for (let m = Math.max(start, t.freedom, t.start); m < e; m++) flows[m - t.start] = fixed ? annual / 12 / Math.pow(1 + inflation, (m - t.start) / 12) : annual / 12;
  return flows;
}

/** needs/wants/wishes, plus "base": built-in costs the plan always carries. */
export type Tier = "base" | Priority;
export const TIERS: Tier[] = ["base", "need", "want", "wish"];
export const TIER_LABEL: Record<Tier, string> = { base: "Built-in costs", need: "Needs", want: "Wants", wish: "Wishes" };

/** One stream of costs: a goal, a built-in cost, loan payments on an asset, or insurance premiums. */
interface Item {
  id: string;
  name: string;
  tier: Tier;
  source: "goal" | "baseline" | "asset" | "policy";
  flows: Float64Array;
}

interface Flows {
  t: Timeline;
  items: Item[];
  /** Social Security, pensions, other income streams, and pay from whoever still works; not asset income. */
  income: Float64Array[];
  goalTotal: Float64Array;
  /** Income, including pay and saving from whoever still works after freedom begins, and asset income. */
  incomeTotal: Float64Array;
  /** Lump sums and sale proceeds, added straight to savings in the month they arrive (taxed later as withdrawn). */
  lumpTotal: Float64Array;
  /**
   * Share of the monthly contribution still being saved each month after freedom begins
   * (0–1). `incomeTotal` already counts it at the plan's own contribution.
   */
  carry: Float64Array;
  assets: AssetPath[];
  /** Value less loan of everything owned, by month. */
  equity: Float64Array;
  /** What the assets still owned at the end leave behind, net of selling costs and loans. */
  assetsLeft: number;
  /** Life insurance paid out before the end of the plan, by month (also in lumpTotal). */
  insurancePaid: Float64Array;
  /** Life insurance that pays at the last death: part of what you leave. */
  insuranceLeft: number;
  policies: PolicyOutlook[];
  /**
   * Tax each month from the year-by-year tax plan, when the withdrawal tax is worked out (see
   * taxplan.ts); null when the household set its own flat rate.
   */
  taxCost: Float64Array | null;
  /** The part of taxCost that is tax on Roth conversions; scaled with savings in each market history. */
  conversionTax: Float64Array | null;
}

/** A worked-out tax schedule for one version of the plan, aligned with its timeline. */
interface Schedule {
  cost: Float64Array;
  conversion: Float64Array;
}

/** What savings pay in month `k` for `net` of spending: plus that month's tax, or grossed up by a flat rate. */
function withdrawal(f: Flows, k: number, net: number, rate: number): number {
  return f.taxCost ? net + f.taxCost[k] : gross(net, rate);
}

/** The tax plan's monthly tax aligned to timeline `t`, when the tax is worked out, for `scenario`. */
function scheduleFor(plan: Plan, today: Date, t: Timeline, scenario: Scenario = {}, ledger?: TaxPlan): Schedule | null {
  if (!plan.assumptions.withdrawalTaxAuto) return null;
  const tp = ledger ?? taxPlan(plan, today, scenario);
  const n = Math.max(0, t.end - t.start);
  const cost = new Float64Array(n);
  const conversion = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    cost[k] = tp.taxCost[k + t.start - tp.start] ?? 0;
    conversion[k] = tp.conversionCost[k + t.start - tp.start] ?? 0;
  }
  return { cost, conversion };
}

function withSchedule(f: Flows, s: Schedule | null): Flows {
  f.taxCost = s?.cost ?? null;
  f.conversionTax = s?.conversion ?? null;
  return f;
}

/** With a worked-out tax: the present-value share of freedom's withdrawals that goes to tax. */
function effectiveTax(f: Flows, t: Timeline, r: number): number {
  if (!f.taxCost) return 0;
  let need = 0;
  let tax = 0;
  let disc = 1;
  for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
    const k = m - t.start;
    need += Math.max(0, f.goalTotal[k] - f.incomeTotal[k]) * disc;
    tax += f.taxCost[k] * disc;
    disc /= 1 + r;
  }
  return need + tax > 0 ? tax / (need + tax) : 0;
}

function sum(arrays: Float64Array[], n: number): Float64Array {
  const total = new Float64Array(n);
  for (const f of arrays) for (let k = 0; k < n; k++) total[k] += f[k];
  return total;
}

/** Real returns after investment and advice fees. */
const returnBefore = (plan: Plan) => plan.assumptions.returnBefore - (plan.assumptions.fees ?? 0);
/** In freedom, the return of the plan's own stock/bond mix (see investing.ts). */
const returnAfter = (plan: Plan) => freedomMarkets(plan).ret - (plan.assumptions.fees ?? 0);

/** Flows for one built-in cost, summed across both people. */
function baselineFlows(b: BaselineCost, t: Timeline, people: Person[], recurringGoals: Float64Array): Float64Array {
  const n = Math.max(0, t.end - t.start);
  const flows = new Float64Array(n);
  if (!b.enabled) return flows;
  if (b.id === "unplanned") {
    for (let k = 0; k < n; k++) flows[k] = recurringGoals[k] * b.amount;
    return flows;
  }
  const grow = (m: Month) => Math.pow(1 + b.growth, (m - t.start) / 12);
  for (const p of people) {
    const lifeEnd = Math.min(monthAtAge(p, p.lifeExpectancy + 1), t.end);
    let s: Month;
    let e: Month;
    if (b.id === "health-before-medicare") {
      s = Math.max(retireMonth(p), t.freedom);
      e = monthAtAge(p, 65);
    } else if (b.id === "health-medicare") {
      s = Math.max(monthAtAge(p, 65), t.freedom);
      e = lifeEnd;
    } else {
      s = monthAtAge(p, b.startAge ?? 85);
      e = s + Math.round((b.years ?? 2) * 12);
    }
    for (let m = Math.max(s, t.start); m < Math.min(e, lifeEnd); m++) flows[m - t.start] += (b.amount / 12) * grow(m);
  }
  return flows;
}

/** Categories of goal that shrink to the survivor's share after one of you dies. */
const SURVIVOR_CATEGORIES = new Set<Goal["category"]>(["living", "travel"]);

/** Share of the spousal benefit paid when claimed at `age` (none of the delayed credits apply). */
export function spousalFactor(age: number): number {
  const early = Math.max(0, Math.round((SS_FULL_AGE - Math.max(62, age)) * 12));
  return 1 - Math.min(early, 36) * (25 / 36 / 100) - Math.max(0, early - 36) * (5 / 12 / 100);
}

/** Floor on a survivor benefit when the one who died had claimed early (the "RIB-LIM"). */
const SURVIVOR_FLOOR = 0.825;
/** Earliest age for a survivor benefit (not disabled): 60. */
const SURVIVOR_EARLIEST = 60;

/**
 * Share of the survivor benefit paid when taken at `age`: 71.5% at 60 rising evenly to 100% at
 * full retirement age, 67 for survivors born 1962 on (SSA, ssa.gov/benefits/survivors/1962s.html).
 */
export function survivorFactor(age: number): number {
  const a = Math.min(SS_FULL_AGE, Math.max(SURVIVOR_EARLIEST, age));
  return 1 - 0.285 * ((SS_FULL_AGE - a) / (SS_FULL_AGE - SURVIVOR_EARLIEST));
}

/**
 * Social Security for each of you, with the spouse and survivor rules for a couple.
 * - Your own benefit from your claiming age, adjusted for it.
 * - A spousal top-up once you have both claimed (someone with no record of their own claims at
 *   67): up to half the other's full-age benefit less your own, reduced by your age at
 *   entitlement (when the later of you claims).
 * - After the first death: the larger of the survivor's own benefit and a survivor benefit taken
 *   from the later of the death and the survivor's claiming age (kept between 60 and 67). That is
 *   the deceased's benefit as paid (or as it stood at death, delayed credits included), reduced
 *   for the survivor's age; if the deceased claimed early, it's capped at the larger of what they
 *   were paid and 82.5% of their full-age benefit (POMS RS 00615.320).
 * Benefits are counted from freedom: claimed while still working, the earnings test withholds
 * most of them (see the claiming decision).
 */
function socialSecurityFlows(plan: Plan, t: Timeline): Float64Array[] {
  const n = Math.max(0, t.end - t.start);
  const ss = plan.income.filter((i): i is Extract<IncomeStream, { kind: "social-security" }> => i.kind === "social-security");
  const flows = ss.map((i) => incomeFlows(i, t, plan.people, plan.assumptions.inflation));
  ss.forEach((i, k) => {
    const end = deathMonth(plan.people[i.person] ?? plan.people[0]);
    for (let m = Math.max(end, t.start); m < t.end; m++) flows[k][m - t.start] = 0;
  });
  if (plan.people.length < 2) return flows;
  const flowOf = (person: number) => {
    const k = ss.findIndex((i) => i.person === person);
    if (k >= 0) return flows[k];
    const f = new Float64Array(n);
    flows.push(f);
    return f;
  };

  // Spousal top-ups while both are alive.
  plan.people.forEach((p, i) => {
    const other = plan.people[i === 0 ? 1 : 0];
    const theirs = ss.find((x) => x.person === (i === 0 ? 1 : 0));
    if (!theirs) return;
    const mine = ss.find((x) => x.person === i);
    const myAge = mine ? clampClaim(mine.claimAge) : SS_FULL_AGE;
    const excess = Math.max(0, theirs.amount / 2 - (mine?.amount ?? 0));
    if (excess <= 0) return;
    // Reduced by your age at entitlement: once you've both claimed. Payment can't start before today or freedom.
    const entitled = Math.max(monthAtAge(p, myAge), monthAtAge(other, clampClaim(theirs.claimAge)));
    const from = Math.max(entitled, t.freedom, t.start);
    const monthly = (excess * spousalFactor(ageAt(p, entitled))) / 12;
    const to = Math.min(deathMonth(p), deathMonth(other), t.end);
    if (from >= to) return;
    const f = flowOf(i);
    for (let m = from; m < to; m++) f[m - t.start] += monthly;
  });

  // The survivor.
  const first = plan.people.reduce<number>((b, p, i) => (deathMonth(p) < deathMonth(plan.people[b]) ? i : b), 0);
  const died = deathMonth(plan.people[first]);
  if (died >= t.end) return flows;
  const survivor = first === 0 ? 1 : 0;
  const theirs = ss.find((i) => i.person === first);
  if (!theirs) return flows;
  const deceased = plan.people[first];
  const claimed = monthAtAge(deceased, clampClaim(theirs.claimAge)) <= died;
  const ageAtDeath = ageAt(deceased, died);
  const left = plan.people[survivor];
  // Survivors claim separately from their own benefit and gain nothing by waiting past full age.
  const own = ss.find((i) => i.person === survivor);
  const myClaim = own ? clampClaim(own.claimAge) : SURVIVOR_EARLIEST;
  const entitled = Math.max(died, monthAtAge(left, Math.min(SS_FULL_AGE, Math.max(SURVIVOR_EARLIEST, myClaim))));
  const from = Math.max(entitled, t.freedom, t.start);
  const reduce = survivorFactor(ageAt(left, entitled));
  let annual: number;
  if (!claimed) {
    // Never claimed: the benefit as it stood at death, delayed credits included, reduced for the survivor's age.
    annual = theirs.amount * socialSecurityFactor(Math.max(SS_FULL_AGE, Math.min(ageAtDeath, 70))) * reduce;
  } else if (clampClaim(theirs.claimAge) >= SS_FULL_AGE) {
    annual = theirs.amount * socialSecurityFactor(theirs.claimAge) * reduce;
  } else {
    // Claimed early: the full-age benefit reduced for the survivor's age, capped at the larger of
    // what the deceased was paid and 82.5% of their full-age benefit (POMS RS 00615.320).
    const paid = theirs.amount * socialSecurityFactor(theirs.claimAge);
    annual = Math.min(theirs.amount * reduce, Math.max(paid, theirs.amount * SURVIVOR_FLOOR));
  }
  const monthly = annual / 12;
  const target = flowOf(survivor);
  for (let m = from; m < t.end; m++) target[m - t.start] = Math.max(target[m - t.start], monthly);
  return flows;
}

/** One policy's course: premiums, when and whether it pays. */
export interface PolicyOutlook {
  id: string;
  label: string;
  /** Month it pays, or null if the cover ends first. */
  pays: Month | null;
  /** In today's dollars at the time it pays. */
  benefit: number;
  /** True when it pays at the last death, as part of what you leave. */
  toLegacy: boolean;
}

function policyFlows(p: Policy, plan: Plan, t: Timeline) {
  const n = Math.max(0, t.end - t.start);
  const infl = (m: Month) => Math.pow(1 + plan.assumptions.inflation, (m - t.start) / 12);
  const insured = p.insured === "both" ? planEnd(plan.people) : deathMonth(plan.people[p.insured] ?? plan.people[0]);
  const ends = p.kind === "term" && p.ends ? resolveWhen(p.ends, plan.people, t.freedom) : Number.POSITIVE_INFINITY;
  const inForce = insured < ends && insured >= t.start;
  const premiums = new Float64Array(n);
  for (let m = Math.max(t.start, t.freedom); m < Math.min(insured, ends, t.end); m++) premiums[m - t.start] = p.premium / 12 / infl(m);
  const paid = new Float64Array(n);
  const benefit = inForce ? p.benefit / infl(insured) : 0;
  if (inForce && insured < t.end) paid[insured - t.start] = benefit;
  const outlook: PolicyOutlook = { id: p.id, label: policyLabel(p, plan.people), pays: inForce ? insured : null, benefit, toLegacy: inForce && insured >= t.end };
  return { premiums, paid, outlook };
}

/**
 * Living and travel costs shrink to the survivor's share once the first of you dies (the plan's
 * own planned deaths, or `death.spending` in the early-death check); in the early-death check,
 * pay lost before freedom also comes out of savings. Built-in health costs and premiums stop
 * with the person they cover (see baselineFlows, policyFlows).
 */
function buildFlows(plan: Plan, t: Timeline, death?: EarlyDeath): Flows {
  const spending = death?.spending ?? SURVIVOR_SPENDING;
  const n = Math.max(0, t.end - t.start);
  const assets = (plan.assets ?? []).flatMap((a) => assetPath(a, plan, t) ?? []);
  const known = new Set((plan.assets ?? []).map((a) => a.id));
  const owned = new Map(assets.map((p) => [p.asset.id, p.own]));
  /** A goal tied to an asset that's never owned runs for no months. */
  const windowOf = (g: Goal): Ownership | undefined =>
    g.asset && known.has(g.asset) ? (owned.get(g.asset) ?? { from: Number.POSITIVE_INFINITY, to: Number.POSITIVE_INFINITY }) : undefined;
  const firstDeath = plan.people.length > 1 ? Math.min(...plan.people.map(deathMonth)) : Number.POSITIVE_INFINITY;
  const goalItems: Item[] = plan.goals.map((g) => {
    const flows = goalFlows(g, t, plan.people, goalGrowth(g, plan.assumptions), windowOf(g));
    if (spending !== 1 && g.frequency === "recurring" && SURVIVOR_CATEGORIES.has(g.category)) {
      for (let m = Math.max(firstDeath, t.start); m < t.end; m++) flows[m - t.start] *= spending;
    }
    return { id: g.id, name: g.name, tier: g.priority, source: "goal", flows };
  });
  const recurring = sum(
    goalItems.filter((_, gi) => plan.goals[gi].frequency === "recurring").map((i) => i.flows),
    n,
  );
  const baseItems: Item[] = (plan.baseline ?? []).map((b) => ({
    id: b.id,
    name: BASELINE_INFO[b.id].label,
    tier: "base",
    source: "baseline",
    flows: baselineFlows(b, t, plan.people, recurring),
  }));
  const loanItems: Item[] = assets
    .filter((p) => p.payments.some((x) => x > 0))
    .map((p) => ({ id: `loan-${p.asset.id}`, name: `${assetLabel(p.asset, plan)}: loan payments`, tier: p.tier === "base" ? "need" : p.tier, source: "asset", flows: p.payments }));
  const policies = (plan.policies ?? []).map((p) => ({ p, ...policyFlows(p, plan, t) }));
  const premiumItems: Item[] = policies
    .filter((x) => x.premiums.some((v) => v > 0))
    .map((x) => ({ id: `policy-${x.p.id}`, name: `${x.outlook.label}: premiums`, tier: "need", source: "policy", flows: x.premiums }));
  const items = [...baseItems, ...goalItems, ...loanItems, ...premiumItems, ...lostSaving(plan, t), ...lostPay(plan, t, death)];
  const working = stillWorkingFlows(plan, t);
  const steady = plan.income.filter((i) => i.kind !== "social-security" && !isLumpSum(i));
  const inflation = plan.assumptions.inflation;
  const lumps = plan.income.filter(isLumpSum).map((i) => incomeFlows(i, t, plan.people, inflation));
  const income = [...socialSecurityFlows(plan, t), ...steady.map((i) => incomeFlows(i, t, plan.people, inflation)), ...working.income];
  const insurancePaid = sum(policies.map((x) => x.paid), n);
  return {
    t,
    items,
    income,
    goalTotal: sum(items.map((i) => i.flows), n),
    incomeTotal: sum([...income, ...assets.map((p) => p.income)], n),
    lumpTotal: sum([...lumps, ...assets.map((p) => p.lump), insurancePaid], n),
    carry: working.carry,
    assets,
    equity: sum(assets.map((p) => p.equity), n),
    assetsLeft: assets.reduce((s, p) => s + (p.leaves ?? 0), 0),
    insurancePaid,
    insuranceLeft: policies.reduce((s, x) => s + (x.outlook.toLegacy ? x.outlook.benefit : 0), 0),
    policies: policies.map((x) => x.outlook),
    // Set by the caller once the timeline is known (see scheduleFor); the tax plan itself builds flows without it.
    taxCost: null,
    conversionTax: null,
  };
}

/** Saving that stops when someone dies before freedom: it no longer reaches savings. */
function lostSaving(plan: Plan, t: Timeline): Item[] {
  const n = Math.max(0, t.end - t.start);
  const shares = plan.people.map((_, i) => personContribution(plan, i));
  const total = shares.reduce((a, b) => a + b, 0);
  return plan.people.flatMap((p, i): Item[] => {
    const died = deathMonth(p);
    if (died >= t.freedom) return [];
    const share = total > 0 ? shares[i] / total : 1 / plan.people.length;
    const flows = new Float64Array(n);
    for (let m = Math.max(died, t.start); m < Math.min(t.freedom, t.end); m++) flows[m - t.start] = share * plan.savings.monthlyContribution;
    return [{ id: `saving-${i}`, name: `${nameOf(p, i)}'s saving stops`, tier: "base", source: "baseline", flows }];
  });
}

/**
 * Take-home pay that stops when someone dies before freedom. Until then it covered their saving
 * (see lostSaving) and part of the household's living costs; what the survivor no longer spends
 * offsets it, and the rest comes out of savings until they'd have stopped working anyway.
 */
function lostPay(plan: Plan, t: Timeline, death?: EarlyDeath): Item[] {
  if (!death || death.pay <= 0) return [];
  const p = plan.people[death.person];
  const died = deathMonth(p);
  const until = Math.min(monthAtAge(p, p.retireAge), t.freedom, t.end);
  if (died >= until) return [];
  const shares = plan.people.map((_, i) => personContribution(plan, i));
  const total = shares.reduce((a, b) => a + b, 0);
  const saving = (total > 0 ? shares[death.person] / total : 1 / plan.people.length) * plan.savings.monthlyContribution;
  const living = plan.goals
    .filter((g) => g.frequency === "recurring" && g.category === "living")
    .reduce((s, g) => s + (g.amount * g.count) / Math.max(1, Math.round(g.everyYears)), 0);
  const monthly = Math.max(0, death.pay / 12 - saving - ((1 - death.spending) * living) / 12);
  const flows = new Float64Array(Math.max(0, t.end - t.start));
  for (let m = Math.max(died, t.start); m < until; m++) flows[m - t.start] = monthly;
  return [{ id: `pay-${death.person}`, name: `${nameOf(p, death.person)}'s pay, less what it saved and what they spent`, tier: "base", source: "baseline", flows }];
}

/**
 * After the first of you stops working, whoever is still working brings in their take-home
 * pay and keeps adding their share of the monthly saving, until they stop too.
 */
function stillWorkingFlows(plan: Plan, t: Timeline): { income: Float64Array[]; carry: Float64Array } {
  const n = Math.max(0, t.end - t.start);
  const carry = new Float64Array(n);
  const shares = plan.people.map((_, i) => personContribution(plan, i));
  const totalShare = shares.reduce((a, b) => a + b, 0);
  const income: Float64Array[] = [];
  plan.people.forEach((p, i) => {
    const e = Math.min(retireMonth(p), t.end);
    const from = Math.max(t.freedom, t.start);
    if (e <= from) return;
    const share = totalShare > 0 ? shares[i] / totalShare : 1 / plan.people.length;
    const monthly = p.workIncome / 12 + share * plan.savings.monthlyContribution;
    const flows = new Float64Array(n);
    for (let m = from; m < e; m++) {
      flows[m - t.start] = monthly;
      carry[m - t.start] += share;
    }
    income.push(flows);
  });
  return { income, carry };
}

/**
 * Same flows, keeping only items whose tier passes `keep`. An asset bought by a goal that's
 * left out is never owned, so its income, sale and legacy go too.
 */
function filterFlows(f: Flows, keep: (tier: Tier) => boolean, s: Schedule | null): Flows {
  const items = f.items.filter((i) => keep(i.tier));
  const dropped = f.assets.filter((p) => !keep(p.tier));
  // The tax belongs to the version of the plan it was worked out for, so the caller supplies it.
  const tax = { taxCost: s?.cost ?? null, conversionTax: s?.conversion ?? null };
  if (!dropped.length) return { ...f, items, goalTotal: sum(items.map((i) => i.flows), f.goalTotal.length), ...tax };
  const incomeTotal = Float64Array.from(f.incomeTotal);
  const lumpTotal = Float64Array.from(f.lumpTotal);
  for (const p of dropped) {
    for (let k = 0; k < incomeTotal.length; k++) {
      incomeTotal[k] -= p.income[k];
      lumpTotal[k] -= p.lump[k];
    }
  }
  return {
    ...f,
    items,
    goalTotal: sum(items.map((i) => i.flows), f.goalTotal.length),
    incomeTotal,
    lumpTotal,
    assets: f.assets.filter((p) => keep(p.tier)),
    assetsLeft: f.assetsLeft - dropped.reduce((s, p) => s + (p.leaves ?? 0), 0),
    ...tax,
  };
}

/** The legacy target your savings must reach: the target, less what your assets leave when they count. */
function savingsLegacyTarget(plan: Plan, f: Flows): number {
  const { target, countAssets } = plan.legacy;
  return Math.max(0, target - (countAssets ? f.assetsLeft : 0) - f.insuranceLeft);
}

/** Portfolio withdrawal needed to cover `net` after tax. Surpluses are reinvested untaxed. */
const gross = (net: number, tax: number) => (net > 0 ? net / (1 - tax) : net);

/** The household's own flat rate on withdrawals, kept below 100% so grossing up stays finite. */
const flatTax = (a: Assumptions) => Math.min(0.95, Math.max(0, a.withdrawalTax));

export interface Requirement {
  /** Nest egg needed on the freedom date. */
  nestEgg: number;
  /** Present value at freedom of everything withdrawn (before legacy). */
  spendingPV: number;
  /** Present value at freedom of the legacy commitment. */
  legacyPV: number;
}

/** `extra`: monthly contribution above the plan's own, for whoever still saves after freedom. */
function requirement(plan: Plan, f: Flows, extra = 0): Requirement {
  const { t } = f;
  const r = monthlyRate(returnAfter(plan));
  const tax = flatTax(plan.assumptions);
  let pv = 0;
  let disc = 1;
  for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
    const k = m - t.start;
    pv += (withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k] - extra * f.carry[k], tax) - f.lumpTotal[k]) * disc;
    disc /= 1 + r;
  }
  // `disc` is now the discount factor over the whole freedom period.
  const { mode } = plan.legacy;
  if (mode === "preserve") {
    // Principal N must survive intact: N = PV + N·disc.
    const nestEgg = Math.max(0, disc < 1 ? pv / (1 - disc) : pv);
    return { nestEgg, spendingPV: pv, legacyPV: nestEgg - pv };
  }
  const legacyPV = mode === "target" ? savingsLegacyTarget(plan, f) * disc : 0;
  return { nestEgg: Math.max(0, pv + legacyPV), spendingPV: pv, legacyPV };
}

/** Balance on the freedom date given a monthly contribution, plus its sensitivity to that contribution. */
function accumulate(plan: Plan, f: Flows, contribution: number) {
  const { t } = f;
  const r = monthlyRate(returnBefore(plan));
  const tax = flatTax(plan.assumptions);
  let balance = plan.savings.balance;
  let perDollar = 0; // balance at freedom per $1/month of contribution
  for (let m = t.start; m < t.freedom && m < t.end; m++) {
    const k = m - t.start;
    // Goals before freedom come out of savings, taxed like any withdrawal.
    balance = balance * (1 + r) + contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
    perDollar = perDollar * (1 + r) + 1;
  }
  return { balance, perDollar };
}

/* ------------------------------------------------------------------ odds */

/** Longest plan the odds can replay (100 years) and most runs per plan. */
const MAX_MONTHS = 1200;
export const MAX_RUNS = 1000;
let normals: Float32Array | null = null;

/**
 * Standard normal draws laid out as [run][month], generated once from a fixed seed and
 * reused: every plan sees the same market history in run r, so differences between plans
 * come from the plans, not the dice.
 */
function marketHistory(): Float32Array {
  if (normals) return normals;
  const z = new Float32Array(MAX_RUNS * MAX_MONTHS);
  let a = 0x5eed;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) + 1) / 4294967297;
  };
  for (let i = 0; i < z.length; i += 2) {
    const mag = Math.sqrt(-2 * Math.log(rand()));
    const v = 2 * Math.PI * rand();
    z[i] = mag * Math.cos(v);
    z[i + 1] = mag * Math.sin(v);
  }
  normals = z;
  return z;
}

export interface Odds {
  runs: number;
  /** Share of runs where the money never runs out. */
  lasts: number;
  /** Same, counting only needs (wants and wishes dropped). */
  needsLast: number;
  /** Share of freedom months, on average across runs, spent with wants and wishes cut by the guardrail. */
  cutShare: number;
  /** Share of runs that also end with the legacy amount (today's dollars) intact. */
  legacy: number;
  /** Year-end balance percentiles across runs, aligned with `Result.years`. */
  p10: number[];
  p50: number[];
  p90: number[];
}

interface SimOut {
  lasted: boolean;
  end: number;
  /** Year-end balances, one per calendar year in the timeline. */
  yearEnds: Float64Array | null;
  /** Freedom months spent with wants and wishes cut by the guardrail. */
  cutMonths: number;
}

/** What the guardrail can cut each month (wants and wishes), and the rule; omitted for none. */
interface Flex {
  flexible: Float64Array;
  behind: number;
  cut: number;
}

/**
 * Replays the flows against random returns. Every call with the same `runs` uses the same
 * random sequence (common random numbers), so comparisons between plans are fair.
 * With a guardrail, each January in freedom compares savings with the median path (no shocks):
 * further behind than the rule allows, wants and wishes are cut for that year.
 */
function simulate(plan: Plan, f: Flows, contribution: number, runs: number, recordYears: boolean, flex?: Flex): SimOut[] {
  const { t } = f;
  const a = plan.assumptions;
  const tax = flatTax(a);
  const muPre = Math.log(1 + returnBefore(plan)) / 12;
  const muPost = Math.log(1 + returnAfter(plan)) / 12;
  const sdPre = a.volatilityBefore / Math.sqrt(12);
  const sdPost = freedomMarkets(plan).swing / Math.sqrt(12);
  const n = t.end - t.start;
  const firstYear = yearOfMonth(t.start);
  const yearCount = n > 0 ? yearOfMonth(t.end - 1) - firstYear + 1 : 0;
  // The steady path: what the guardrail measures against, and what the tax plan's conversions assumed.
  const median = new Float64Array(Math.max(0, n));
  const conv = f.conversionTax && f.conversionTax.some((x) => x > 0) ? f.conversionTax : null;
  if (flex || conv) {
    let b = plan.savings.balance;
    for (let m = t.start; m < t.end; m++) {
      const k = m - t.start;
      median[k] = b;
      if (m < t.freedom) b = b * Math.exp(muPre) + contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
      else b = Math.max(0, b + f.lumpTotal[k] - withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax)) * Math.exp(muPost);
    }
  }
  // Each month's money in and out, before any guardrail cut (the same in every history).
  const preNet = new Float64Array(Math.max(0, n));
  const postNet = new Float64Array(Math.max(0, n));
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    if (m < t.freedom) preNet[k] = contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
    else postNet[k] = f.lumpTotal[k] - withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax);
  }
  const growPre = growth(muPre, sdPre);
  const growPost = growth(muPost, sdPost);
  const out: SimOut[] = [];
  for (let run = 0; run < Math.min(runs, MAX_RUNS); run++) {
    let balance = plan.savings.balance;
    let lasted = true;
    let cutting = false;
    let cutMonths = 0;
    const yearEnds = recordYears ? new Float64Array(yearCount) : null;
    const row = run * MAX_MONTHS;
    for (let m = t.start; m < t.end; m++) {
      const k = m - t.start;
      const at = row + (k % MAX_MONTHS); // beyond 100 years, histories repeat rather than freeze on the last shock
      if (m < t.freedom) {
        balance = balance * growPre[at] + preNet[k];
      } else {
        // Conversions are sized from savings, so their tax follows this history's balance: half the
        // savings of the steady path converts about half as much (capped at twice as much).
        if (conv && conv[k] > 0) balance += conv[k] * (1 - Math.min(2, Math.max(0, balance) / Math.max(1, median[k])));
        if (flex && (m % 12 === 0 || m === t.freedom)) cutting = balance < median[k] * (1 - flex.behind);
        if (flex && cutting && flex.flexible[k] > 0) {
          const saved = flex.flexible[k] * flex.cut;
          cutMonths++;
          const full = f.goalTotal[k] - f.incomeTotal[k];
          const net = full - saved;
          // Less withdrawn means less tax: the month's tax shrinks in step with what's taken out.
          const out = f.taxCost ? net + (full > 0 ? f.taxCost[k] * Math.max(0, net / full) : f.taxCost[k]) : gross(net, tax);
          balance += f.lumpTotal[k] - out;
        } else balance += postNet[k];
        if (balance < 0) {
          lasted = false;
          balance = 0;
        }
        balance *= growPost[at];
      }
      if (yearEnds) yearEnds[yearOfMonth(m) - firstYear] = balance;
    }
    out.push({ lasted, end: balance, yearEnds, cutMonths });
  }
  return out;
}

/** Monthly growth factors exp(mu + sd·z) over every history, kept for the few return assumptions in use. */
const growthCache = new Map<string, Float64Array>();
function growth(mu: number, sd: number): Float64Array {
  const key = `${mu}|${sd}`;
  let g = growthCache.get(key);
  if (!g) {
    const z = marketHistory();
    g = new Float64Array(z.length);
    for (let i = 0; i < z.length; i++) g[i] = Math.exp(mu + sd * z[i]);
    if (growthCache.size >= 8) growthCache.delete(growthCache.keys().next().value!);
    growthCache.set(key, g);
  }
  return g;
}

function percentile(sorted: Float64Array, q: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

/** `taxFor`: the tax schedule for the plan cut to the tiers that pass (null with a flat rate). */
function odds(plan: Plan, f: Flows, req: Requirement, runs: number, recordYears: boolean, taxFor: (keep: (t: Tier) => boolean) => Schedule | null): Odds {
  const contribution = plan.savings.monthlyContribution;
  const rule = plan.investing?.guardrail ?? null;
  const n = Math.max(0, f.t.end - f.t.start);
  // Only recurring wants and wishes can be trimmed in a bad year: one-off purchases, loan payments and premiums can't.
  const recurring = new Set(plan.goals.filter((g) => g.frequency === "recurring").map((g) => g.id));
  const trimmable = f.items.filter((i) => i.source === "goal" && recurring.has(i.id) && (i.tier === "want" || i.tier === "wish"));
  const flex = rule ? { ...rule, flexible: sum(trimmable.map((i) => i.flows), n) } : undefined;
  const all = simulate(plan, f, contribution, runs, recordYears, flex);
  const needsOnly = (tier: Tier) => tier === "base" || tier === "need";
  const needs = simulate(plan, filterFlows(f, needsOnly, taxFor(needsOnly)), contribution, runs, false);
  const legacyTarget = plan.legacy.mode === "preserve" ? req.nestEgg : plan.legacy.mode === "target" ? savingsLegacyTarget(plan, f) : 0;
  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  if (recordYears && all.length) {
    const years = all[0].yearEnds!.length;
    const col = new Float64Array(all.length);
    for (let y = 0; y < years; y++) {
      for (let r = 0; r < all.length; r++) col[r] = all[r].yearEnds![y];
      col.sort();
      p10.push(percentile(col, 0.1));
      p50.push(percentile(col, 0.5));
      p90.push(percentile(col, 0.9));
    }
  }
  const share = (xs: SimOut[], ok: (s: SimOut) => boolean) => (xs.length ? xs.filter(ok).length / xs.length : 1);
  const freedomMonths = Math.max(1, f.t.end - Math.max(f.t.freedom, f.t.start));
  return {
    runs,
    lasts: share(all, (s) => s.lasted),
    needsLast: share(needs, (s) => s.lasted),
    legacy: share(all, (s) => s.lasted && s.end >= legacyTarget * 0.999),
    cutShare: all.length ? all.reduce((s, x) => s + x.cutMonths, 0) / all.length / freedomMonths : 0,
    p10,
    p50,
    p90,
  };
}

/* --------------------------------------------------------------- result */

export type EventKind = "freedom" | "retire" | "purchase" | "sale" | "goal-start" | "goal-end" | "income" | "milestone" | "depletion" | "today";

export interface PlanEvent {
  month: Month;
  kind: EventKind;
  label: string;
}

export interface YearRow {
  year: number;
  ages: number[];
  phase: "saving" | "transition" | "freedom";
  contributions: number;
  goalSpending: number;
  income: number;
  withdrawals: number;
  /** Steady path, real (today's dollars). */
  endBalance: number;
  /** Same balance in that year's dollars. */
  endBalanceNominal: number;
  /** Value less loans of your home and other assets at year end, today's dollars. */
  assets: number;
  events: PlanEvent[];
}

/** One asset's course through the plan. */
export interface AssetOutlook {
  id: string;
  label: string;
  /** Value less loan today; 0 for one bought later. */
  equityToday: number;
  /** When it's bought, if later. */
  bought: Month | null;
  sale: SaleFigures | null;
  /** Left at the end of the plan, net of selling costs and loan; null when sold or never owned. */
  leaves: number | null;
}

/** A plain warning about one asset whose loan outweighs it. */
export interface AssetWarning {
  id: string;
  text: string;
  /** True when it reduces what your heirs receive (rather than a sale's proceeds). */
  heirs: boolean;
}

/**
 * Assets that cost money: a sale that brings in less than zero after the loan, selling costs and
 * tax; one that leaves less than zero at the end (its loan is larger than it would sell for), which
 * reduces what heirs receive; and a loan whose payment doesn't cover its interest, so it never
 * shrinks. Shortfalls are in today's dollars.
 */
export function assetWarnings(plan: Plan, assets: AssetOutlook[]): AssetWarning[] {
  const out: AssetWarning[] = [];
  for (const o of assets) {
    const a = (plan.assets ?? []).find((x) => x.id === o.id);
    const loan = a?.loan;
    if (loan && loan.balance > 0 && loan.monthlyPayment <= (loan.balance * loan.rate) / 12) {
      out.push({
        id: o.id,
        heirs: false,
        text: `The loan on ${o.label} never gets paid off: a payment of ${money(loan.monthlyPayment)} a month doesn't cover the ${money((loan.balance * loan.rate) / 12)} of interest, so what you owe keeps growing.`,
      });
    }
    if (o.sale && o.sale.net < 0) {
      out.push({
        id: o.id,
        heirs: false,
        text: `Selling ${o.label} costs you ${estimate(-o.sale.net)}: the loan, selling costs and tax come to more than it sells for, so that comes out of your savings.`,
      });
    }
    if (o.leaves !== null && o.leaves < 0) {
      out.push({
        id: o.id,
        heirs: true,
        text: `What you owe on ${o.label} will be larger than it would sell for: it takes ${estimate(-o.leaves)} from what your heirs receive.`,
      });
    }
  }
  return out;
}

export interface GoalImpact {
  id: string;
  name: string;
  priority: Priority;
  /** Cost in the first 12 months of freedom (recurring goals, averaged for every-N-years goals). */
  annualAtFreedom: number;
  /** Total paid before the freedom date (reduces savings). */
  beforeFreedom: number;
  /** Share of the nest egg this goal accounts for. */
  nestEggShare: number;
}

export interface TierCoverage {
  tier: Tier;
  /** Nest egg needed to fund this tier and every tier above it. */
  cumulativeNestEgg: number;
  /** This tier's own slice of the nest egg. */
  slice: number;
  /** 0–1: how much of this tier's slice the projected balance covers. */
  covered: number;
}

export interface CostLine {
  id: string;
  label: string;
  /** base: built-in cost; need/want/wish: a goal; tax, fees, income: what the plan adds or subtracts. */
  group: Tier | "tax" | "fees" | "income";
  /** Average per year across the freedom period, today's dollars. Negative for income. */
  averageAnnual: number;
  /** In the first 12 months of freedom. */
  firstYear: number;
  /**
   * Share of the nest egg. Goals, built-in costs, tax and income add up to the nest egg (plus a
   * legacy target). Fees are already inside the returns, so their share is shown, not added.
   */
  nestEggShare: number;
}

export interface Result {
  timeline: Timeline;
  requirement: Requirement;
  projectedAtFreedom: number;
  fundedRatio: number;
  gap: number;
  /** Monthly contribution that lands exactly on the nest egg; null when freedom has already started. */
  requiredMonthly: number | null;
  /** Goal spending and income in the first 12 months of freedom. */
  spendingAtFreedom: number;
  incomeAtFreedom: number;
  /** Month the money runs out on the steady path, or null if it lasts. */
  depletion: Month | null;
  /** Earliest freedom month the current saving funds, or null if none before age 80 or freedom has already begun. */
  earliestFreedom: Month | null;
  goals: GoalImpact[];
  incomePV: number;
  tiers: TierCoverage[];
  /** Everything freedom costs, line by line; see CostLine. */
  costs: CostLine[];
  /** Average yearly cost of freedom: goals, built-in costs and tax, before income. */
  averageAnnualCost: number;
  odds: Odds;
  events: PlanEvent[];
  years: YearRow[];
  /** Every asset, in plan order; one never owned within the plan has no sale and leaves nothing. */
  assets: AssetOutlook[];
  /** What the assets still owned leave at the end, net of selling costs and loans. */
  assetsLeft: number;
  /** The part of a legacy target your savings must still leave once assets and insurance count. */
  savingsLegacyTarget: number;
  policies: PolicyOutlook[];
  /** Life insurance paid at the last death, today's dollars: part of what you leave. */
  insuranceLeft: number;
  /**
   * What heirs receive on the steady path, today's dollars: savings left after the tax heirs pay
   * on pre-tax accounts and HSAs, plus assets and insurance, less state estate or inheritance tax.
   * The one "to heirs" figure every page shows.
   */
  toHeirs: number;
  /** Of every dollar withdrawn over the plan, the share that goes to tax (the year-by-year tax plan). */
  taxRate: number;
}

function toHeirs(plan: Plan, today: Date, t: Timeline, years: YearRow[], f: Flows, ledger: TaxPlan): number {
  const end = Math.max(0, years.at(-1)?.endBalance ?? 0);
  const e = ledger.end;
  const taxed = e.preTax.reduce((a, x) => a + x, 0) + e.hsa;
  const all = taxed + e.roth + e.taxable + e.cash;
  // The ledger's mix of account kinds, applied to the projection's balance (the same when the plan is funded).
  const taxedShare = all > 0 ? taxed / all : 1;
  const estate = end + f.assetsLeft + f.insuranceLeft;
  const last = t.end - 1;
  const death = stateRules(stateAt(plan, last), plan).estateTax(estate, Math.floor(last / 12), today.getFullYear(), plan.assumptions.inflation);
  return end * (1 - taxedShare * (plan.tax.heirsRate ?? HEIRS_TAX)) + f.assetsLeft + f.insuranceLeft - death;
}

/**
 * One of you dies at `age`. `spending`: share of living and travel costs that carries on.
 * `pay`: their take-home pay a year, lost if they die before they'd have stopped working.
 */
export interface EarlyDeath {
  person: PersonIndex;
  age: number;
  spending: number;
  pay: number;
}

/** Survivors typically need about this share of a couple's living costs (single households spend more than half). */
export const SURVIVOR_SPENDING = 0.7;

/** The plan with one of you dying at `age`: their plan, pay and saving end then. */
export function withEarlyDeath(plan: Plan, d: Pick<EarlyDeath, "person" | "age">): Plan {
  return { ...plan, people: plan.people.map((p, i) => (i === d.person ? { ...p, lifeExpectancy: Math.min(p.lifeExpectancy, d.age - 1) } : p)) };
}

export interface EarlyDeathCheck {
  /** The plan as it stands. */
  base: Result;
  /** The same plan if that person dies at that age. */
  survivor: Result;
  /**
   * More life insurance on that person, in dollars of the day, that would bring the survivor's
   * plan back to as funded as the plan as it stands (or fully funded, if less); 0 when none is needed.
   */
  coverNeeded: number;
}

/** How the plan holds up if one of you dies early, and the life cover that would close the gap. Steady path only. */
export function earlyDeathCheck(plan: Plan, death: EarlyDeath, today: Date): EarlyDeathCheck {
  const opts = { today, runs: 0, skipEarliest: true };
  const base = project(plan, opts);
  const survivor = project(plan, { ...opts, earlyDeath: death });
  const goal = Math.min(1, base.fundedRatio);
  const funded = (extra: number) =>
    extra <= 0
      ? survivor.fundedRatio
      : project({ ...plan, policies: [...(plan.policies ?? []), { id: "cover-needed", name: "", insured: death.person, kind: "permanent", benefit: extra, premium: 0, ends: null }] }, { ...opts, earlyDeath: death })
          .fundedRatio;
  // A death before today can't be insured against, and a survivor already as funded needs no more cover.
  const died = monthAtAge(plan.people[death.person], death.age);
  if (died < survivor.timeline.start || funded(0) >= goal - 1e-6) return { base, survivor, coverNeeded: 0 };
  let lo = 0;
  let hi = 1_000_000;
  while (funded(hi) < goal && hi < 50_000_000) hi *= 2;
  for (let i = 0; i < 30 && hi - lo > 10_000; i++) {
    const mid = (lo + hi) / 2;
    if (funded(mid) >= goal) hi = mid;
    else lo = mid;
  }
  return { base, survivor, coverNeeded: Math.ceil(hi / 50_000) * 50_000 };
}

export interface ProjectOptions {
  today: Date;
  /** Random runs for the odds; 0 skips them. */
  runs?: number;
  /** Skip the earliest-freedom search (slow-ish). */
  skipEarliest?: boolean;
  /** Project as if one of you died early (see EarlyDeath). */
  earlyDeath?: EarlyDeath;
}

function timelineFor(plan: Plan, today: Date, freedom: Month): Timeline {
  const start = monthOf(today.getFullYear(), today.getMonth() + 1);
  return { start, freedom: Math.max(freedom, start), end: planEnd(plan.people) };
}

/** Monthly flows split the way tax sees them; see taxplan.ts. Today's dollars, aligned with `t`. */
export interface TaxFlows {
  t: Timeline;
  /** Everything the plan pays for: goals, built-in costs, loan payments, premiums. */
  spending: Float64Array;
  socialSecurity: Float64Array;
  /** Pensions, annuities, part-time work and other yearly income, and rent or distributions from assets: taxed as ordinary income. */
  ordinary: Float64Array;
  /** Take-home pay of whoever still works after freedom begins: already taxed, but it fills the brackets first. */
  pay: Float64Array;
  /** Lump sums from a pension or annuity: rolled into pre-tax savings. */
  lumpPreTax: Float64Array;
  /** Sale proceeds (gain already taxed), insurance and other lump sums: after-tax money. */
  lumpAfterTax: Float64Array;
  /** Share of the monthly saving still going in after freedom begins (0–1). */
  carry: Float64Array;
  /** Health costs (built-in and health goals): what HSA money can pay tax-free. */
  health: Float64Array;
  /** Net rent from property, part of `ordinary`: investment income for the 3.8% tax. */
  rental: Float64Array;
  /** Monthly saving that stops at a death before freedom (in the early-death check): it never goes in. */
  lostSaving: Float64Array;
}

/**
 * Which version of the plan the tax plan is worked out for: the whole plan by default; with
 * `death`, the early-death check (one of you dies, costs shrink); with `keep`, only the goals
 * whose tier passes (the needs-only odds and the tier breakdown).
 */
export interface Scenario {
  death?: EarlyDeath;
  keep?: (tier: Tier) => boolean;
}

export function taxFlows(plan: Plan, today: Date, scenario: Scenario = {}): TaxFlows {
  const t = timelineFor(plan, today, freedomMonth(plan));
  const all = buildFlows(plan, t, scenario.death);
  const f = scenario.keep ? filterFlows(all, scenario.keep, null) : all;
  const n = Math.max(0, t.end - t.start);
  const lostSaving = sum(f.items.filter((i) => i.id.startsWith("saving-")).map((i) => i.flows), n);
  const steady = plan.income.filter((i) => i.kind !== "social-security" && !isLumpSum(i));
  const lumps = plan.income.filter(isLumpSum);
  const preTaxLump = (i: IncomeStream) => i.kind === "other" && (i.source === "pension" || i.source === "annuity");
  const pay = new Float64Array(n);
  for (const p of plan.people) {
    for (let m = Math.max(t.freedom, t.start); m < Math.min(retireMonth(p), t.end); m++) pay[m - t.start] += p.workIncome / 12;
  }
  return {
    t,
    spending: f.goalTotal.map((x, k) => x - lostSaving[k]),
    socialSecurity: sum(socialSecurityFlows(plan, t), n),
    ordinary: sum([...steady.map((i) => incomeFlows(i, t, plan.people, plan.assumptions.inflation)), ...f.assets.map((p) => p.income)], n),
    pay,
    lumpPreTax: sum(lumps.filter(preTaxLump).map((i) => incomeFlows(i, t, plan.people, plan.assumptions.inflation)), n),
    lumpAfterTax: sum([...lumps.filter((i) => !preTaxLump(i)).map((i) => incomeFlows(i, t, plan.people, plan.assumptions.inflation)), ...f.assets.map((p) => p.lump), f.insurancePaid], n),
    carry: f.carry,
    health: sum(
      f.items.filter((i) => i.id === "health-before-medicare" || i.id === "health-medicare" || (i.source === "goal" && plan.goals.find((g) => g.id === i.id)?.category === "health")).map((i) => i.flows),
      n,
    ),
    rental: sum(f.assets.filter((p) => p.asset.kind === "property").map((p) => p.income), n),
    lostSaving,
  };
}

const SEARCH_LIMIT_AGE = 80;

/**
 * Earliest month the current saving funds the plan. Funding improves with a later date
 * (more saving years, fewer spending years), so a binary search finds the crossover.
 */
function findEarliestFreedom(plan: Plan, today: Date, death?: EarlyDeath): Month | null {
  // Everyone still working moves together, keeping the gap between you.
  const first = freedomMonth(plan);
  const lead = plan.people[firstRetiree(plan.people)];
  let lo = monthOf(today.getFullYear(), today.getMonth() + 1);
  // Freedom has already begun: there is no date left to find.
  if (first <= lo) return null;
  let hi = Math.min(monthAtAge(lead, SEARCH_LIMIT_AGE), planEnd(plan.people) - 1);
  const funded = (m: Month) => {
    const shifted = shiftRetirement(plan, m - first, today);
    const t = timelineFor(shifted, today, freedomMonth(shifted));
    const f = buildFlows(shifted, t, death);
    withSchedule(f, scheduleFor(shifted, today, t, { death }));
    return accumulate(shifted, f, shifted.savings.monthlyContribution).balance >= requirement(shifted, f).nestEgg;
  };
  if (hi < lo || !funded(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (funded(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Everything a goal, income stream or person contributes to the timeline. */
function planEvents(plan: Plan, f: Flows, depletion: Month | null): PlanEvent[] {
  const { t } = f;
  const ev: PlanEvent[] = [];
  const within = (m: Month) => m >= t.start && m < t.end;
  const firstIdx = firstRetiree(plan.people);
  // Freedom that began before today shows as where the plan stands, not as something still to come.
  const began = t.freedom < t.start;
  const who = plan.people.length > 1 ? `: ${nameOf(plan.people[firstIdx], firstIdx)} stopped working` : "";
  ev.push({ month: Math.max(t.freedom, t.start), kind: "freedom", label: began ? `In freedom since ${monthLabel(t.freedom)}${who}` : plan.people.length > 1 ? `Freedom begins: ${nameOf(plan.people[firstIdx], firstIdx)} stops working` : "Freedom begins" });
  plan.people.forEach((p, i) => {
    const m = retireMonth(p);
    if (i !== firstIdx && within(m) && m > t.freedom) ev.push({ month: m, kind: "retire", label: `${nameOf(p, i)} stops working` });
  });
  for (const g of plan.goals) {
    const s = resolveWhen(g.start, plan.people, t.freedom);
    if (g.frequency === "once") {
      if (within(s)) ev.push({ month: s, kind: "purchase", label: g.name || "Unnamed goal" });
      continue;
    }
    if (within(s) && s !== t.freedom) ev.push({ month: s, kind: "goal-start", label: `${g.name || "Unnamed goal"} begins` });
    const e = resolveUntil(g.end, plan.people, t.freedom);
    if (within(e) && e > s) ev.push({ month: e, kind: "goal-end", label: `${g.name || "Unnamed goal"} ends` });
  }
  for (const i of plan.income) {
    const { start, annual } = incomeStart(i, plan.people, t.freedom);
    if (isLumpSum(i)) {
      if (within(start)) ev.push({ month: start, kind: "income", label: `${incomeLabel(i, plan.people)} paid as a lump sum, ${estimate(i.amount)}` });
      continue;
    }
    const s = Math.max(start, t.freedom);
    if (within(s)) ev.push({ month: s, kind: "income", label: `${incomeLabel(i, plan.people)} begins, ${estimate(annual)} a year` });
  }
  for (const p of f.policies) {
    if (p.pays !== null && within(p.pays)) ev.push({ month: p.pays, kind: "income", label: `${p.label} pays ${estimate(p.benefit)}` });
  }
  for (const p of f.assets) {
    if (p.sale) ev.push({ month: p.sale.month, kind: "sale", label: `Sell ${assetLabel(p.asset, plan)}: ${estimate(p.sale.net)} after costs${p.sale.loan > 0 ? ", the loan" : ""}${p.sale.tax > 0 ? " and tax" : ""}` });
  }
  plan.people.forEach((p, i) => {
    const medicare = monthAtAge(p, 65);
    if (within(medicare)) ev.push({ month: medicare, kind: "milestone", label: `${nameOf(p, i)} eligible for Medicare` });
    const rmd = monthAtAge(p, rmdAge(p.birthYear));
    if (within(rmd)) ev.push({ month: rmd, kind: "milestone", label: `${nameOf(p, i)}'s required withdrawals from retirement accounts begin` });
  });
  if (depletion !== null) ev.push({ month: depletion, kind: "depletion", label: "Money runs out on the steady path" });
  return ev.sort((a, b) => a.month - b.month);
}

/**
 * Monthly contribution whose balance at freedom equals the nest egg. Whoever keeps working
 * after freedom keeps saving their share, which shrinks the nest egg too, so the crossing is
 * found by secant steps; the gap is piecewise linear in the contribution.
 */
function solveRequiredMonthly(plan: Plan, f: Flows, acc: { balance: number; perDollar: number }): number | null {
  if (acc.perDollar <= 0) return null;
  const c0 = plan.savings.monthlyContribution;
  const gapAt = (c: number) => requirement(plan, f, c - c0).nestEgg - (acc.balance + (c - c0) * acc.perDollar);
  let a = c0;
  let ga = gapAt(a);
  let b = c0 + ga / acc.perDollar;
  let gb = gapAt(b);
  for (let i = 0; i < 40 && Math.abs(gb) > 0.005 && gb !== ga; i++) {
    const next = b - (gb * (b - a)) / (gb - ga);
    a = b;
    ga = gb;
    b = next;
    gb = gapAt(b);
  }
  return Math.max(0, b);
}

/**
 * With the tax worked out year by year, the tax depends on how much is saved, so the amount solved
 * against today's tax schedule lands short or long. Re-run the tax plan at the answer and solve
 * again, until the plan funded at that saving is within 0.1% of its nest egg (or a few rounds).
 */
function refineRequiredMonthly(plan: Plan, today: Date, t: Timeline, death: EarlyDeath | undefined, first: number): number {
  let c = first;
  for (let round = 0; round < 4; round++) {
    const at = withContribution(plan, c);
    const f = withSchedule(buildFlows(at, t, death), scheduleFor(at, today, t, { death }));
    const nest = requirement(at, f).nestEgg;
    const acc = accumulate(at, f, c);
    if (Math.abs(acc.balance - nest) <= 0.001 * Math.max(nest, 1) || (c === 0 && acc.balance >= nest)) break;
    const next = solveRequiredMonthly(at, f, acc);
    if (next === null || next === c) break;
    c = next;
  }
  return c;
}

export function project(input: Plan, options: ProjectOptions): Result {
  const today = options.today;
  const runs = options.runs ?? 1000;
  const death = options.earlyDeath;
  const plan = death ? withEarlyDeath(input, death) : input;
  const t = timelineFor(plan, today, freedomMonth(plan));
  const f = buildFlows(plan, t, death);
  // The year-by-year tax plan: the tax charged each month (when worked out), the tax rate, and what heirs inherit.
  const ledger = taxPlan(plan, today, { death });
  const schedule = scheduleFor(plan, today, t, { death }, ledger);
  withSchedule(f, schedule);
  // Each cut-down version of the plan (needs only, each tier) is charged its own tax.
  const taxFor = (keep: (x: Tier) => boolean) => scheduleFor(plan, today, t, { death, keep });
  const req = requirement(plan, f);
  const acc = accumulate(plan, f, plan.savings.monthlyContribution);
  const { inflation } = plan.assumptions;
  const fees = plan.assumptions.fees ?? 0;

  const gap = req.nestEgg - acc.balance;
  // Worked out when first read: with the tax worked out it re-runs the tax plan, and many callers never look at it.
  let requiredMonthly: number | null | undefined;
  const requiredSaving = () => {
    if (requiredMonthly === undefined) {
      const first = solveRequiredMonthly(plan, f, acc);
      requiredMonthly = first !== null && f.taxCost ? refineRequiredMonthly(plan, today, t, death, first) : first;
    }
    return requiredMonthly;
  };

  const freedomYears = Math.max(1 / 12, (t.end - t.freedom) / 12);
  const firstYear = (flows: Float64Array) => {
    let s = 0;
    for (let m = t.freedom; m < Math.min(t.freedom + 12, t.end); m++) s += flows[m - t.start];
    return s;
  };
  const freedomAverage = (flows: Float64Array) => {
    let s = 0;
    for (let m = t.freedom; m < t.end; m++) s += flows[m - t.start];
    return s / freedomYears;
  };
  const incomeAtFreedom = firstYear(f.incomeTotal);
  const goalItems = f.items.filter((i) => i.source === "goal");
  const recurringAtFreedom = plan.goals.map((g, gi) => {
    if (g.frequency === "once") return 0;
    const every = Math.max(1, Math.round(g.everyYears));
    if (every === 1) return firstYear(goalItems[gi].flows);
    // Averaged over the year, but only for the months the goal is actually running (not yet begun, ended, or its asset not owned).
    let begins = Math.max(t.freedom, resolveWhen(g.start, plan.people, t.freedom));
    let stops = Math.min(t.freedom + 12, t.end, resolveUntil(g.end, plan.people, t.freedom));
    if (g.asset && plan.assets.some((a) => a.id === g.asset)) {
      const own = f.assets.find((p) => p.asset.id === g.asset)?.own;
      if (own) {
        begins = Math.max(begins, own.from);
        stops = Math.min(stops, own.to);
      } else stops = begins;
    }
    const running = Math.max(0, stops - begins);
    return (((g.amount * g.count) / every) * grownBy(goalGrowth(g, plan.assumptions), t, t.freedom) * running) / 12;
  });
  const spendingAtFreedom =
    recurringAtFreedom.reduce((a, b) => a + b, 0) + f.items.filter((i) => i.source !== "goal").reduce((a, i) => a + firstYear(i.flows), 0);

  // Attribute the nest egg by present value at freedom.
  const rPost = monthlyRate(returnAfter(plan));
  const pvNet = (flows: Float64Array) => {
    let pv = 0;
    let disc = 1;
    for (let m = t.freedom; m < t.end; m++) {
      pv += flows[m - t.start] * disc;
      disc /= 1 + rPost;
    }
    return pv;
  };
  const scale = plan.legacy.mode === "preserve" && req.spendingPV > 0 ? req.nestEgg / req.spendingPV : 1;
  // The share of withdrawals that goes to tax: the household's flat rate, or what the tax plan works out.
  const tax = f.taxCost ? effectiveTax(f, t, rPost) : flatTax(plan.assumptions);
  const grossUp = 1 / (1 - tax);
  const incomePVNet = f.income.map(pvNet).reduce((a, b) => a + b, 0);
  const assetIncomePV = f.assets.reduce((a, p) => a + pvNet(p.income), 0);
  // Lump sums and sales land in savings untaxed and are taxed as withdrawn, so they offset the nest egg one for one.
  const lumpPV = pvNet(f.lumpTotal);
  const salePV = f.assets.reduce((a, p) => a + pvNet(p.lump), 0);
  const incomePV = ((incomePVNet + assetIncomePV) * grossUp + lumpPV) * scale;
  const goals: GoalImpact[] = plan.goals.map((g, gi) => {
    let before = 0;
    for (let m = t.start; m < t.freedom && m < t.end; m++) before += goalItems[gi].flows[m - t.start];
    return {
      id: g.id,
      name: g.name,
      priority: g.priority,
      annualAtFreedom: recurringAtFreedom[gi],
      beforeFreedom: before,
      nestEggShare: pvNet(goalItems[gi].flows) * grossUp * scale,
    };
  });

  // Built-in costs → needs → wants → wishes: which layers the projected balance pays for.
  const tiers: TierCoverage[] = [];
  let prev = 0;
  for (const [i, tier] of TIERS.entries()) {
    const keep = (x: Tier) => TIERS.indexOf(x) <= i;
    const cumulativeNestEgg = requirement(plan, filterFlows(f, keep, i === TIERS.length - 1 ? schedule : taxFor(keep))).nestEgg;
    const slice = Math.max(0, cumulativeNestEgg - prev);
    const covered = slice > 0 ? Math.min(1, Math.max(0, (acc.balance - prev) / slice)) : 1;
    tiers.push({ tier, cumulativeNestEgg, slice, covered });
    prev = Math.max(prev, cumulativeNestEgg);
  }

  // Year-by-year steady path.
  const rPre = monthlyRate(returnBefore(plan));
  const years: YearRow[] = [];
  let balance = plan.savings.balance;
  let depletion: Month | null = null;
  let row: YearRow | null = null;
  const startYear = yearOfMonth(t.start);
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    const y = yearOfMonth(m);
    if (!row || row.year !== y) {
      if (row) years.push(row);
      row = {
        year: y,
        ages: plan.people.map((p) => y - p.birthYear),
        phase: m < t.freedom ? "saving" : "freedom",
        contributions: 0,
        goalSpending: 0,
        income: 0,
        withdrawals: 0,
        endBalance: 0,
        endBalanceNominal: 0,
        assets: 0,
        events: [],
      };
    }
    if (m < t.freedom) {
      balance = balance * (1 + rPre) + plan.savings.monthlyContribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
      row.contributions += plan.savings.monthlyContribution;
      row.income += f.lumpTotal[k];
      row.goalSpending += f.goalTotal[k];
    } else {
      if (row.phase === "saving") row.phase = "transition";
      const w = withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax) - f.lumpTotal[k];
      balance = (balance - w) * (1 + rPost);
      row.goalSpending += f.goalTotal[k];
      row.income += f.incomeTotal[k] + f.lumpTotal[k];
      row.withdrawals += w;
    }
    if (balance < 0 && depletion === null && m >= t.freedom) depletion = m;
    row.endBalance = balance;
    row.endBalanceNominal = balance * Math.pow(1 + inflation, y - startYear + 1);
    row.assets = f.equity[k];
  }
  if (row) years.push(row);

  // The cost of freedom, line by line.
  const goalsPVNet = f.items.reduce((a, i) => a + pvNet(i.flows), 0);
  const netTax = (flows: Float64Array) => {
    if (f.taxCost) return freedomAverage(f.taxCost);
    let s = 0;
    for (let m = t.freedom; m < t.end; m++) {
      const net = flows[m - t.start];
      if (net > 0) s += (net * tax) / (1 - tax);
    }
    return s / freedomYears;
  };
  const netFlows = new Float64Array(f.goalTotal.length);
  for (let k = 0; k < netFlows.length; k++) netFlows[k] = f.goalTotal[k] - f.incomeTotal[k];
  // Fees on the funded path: what a fully funded nest egg pays each year in freedom.
  let feeTotal = 0;
  {
    let b = req.nestEgg;
    for (let m = t.freedom; m < t.end; m++) {
      b = (b + f.lumpTotal[m - t.start] - withdrawal(f, m - t.start, f.goalTotal[m - t.start] - f.incomeTotal[m - t.start], tax)) * (1 + rPost);
      if (b > 0) feeTotal += (b * fees) / 12;
    }
  }
  const noFees = requirement({ ...plan, assumptions: { ...plan.assumptions, fees: 0 } }, f).nestEgg;
  const costs: CostLine[] = [
    ...f.items.map((i) => ({
      id: i.id,
      label: i.name,
      group: i.tier,
      averageAnnual: freedomAverage(i.flows),
      firstYear: firstYear(i.flows),
      nestEggShare: pvNet(i.flows) * scale,
    })),
    {
      id: "tax",
      label: `Tax on withdrawals (${rate(tax)})`,
      group: "tax",
      averageAnnual: netTax(netFlows),
      firstYear: f.taxCost ? firstYear(f.taxCost) : Math.max(0, firstYear(netFlows)) * (tax / (1 - tax)),
      nestEggShare: (f.taxCost ? pvNet(f.taxCost) : (goalsPVNet - incomePVNet - assetIncomePV) * (grossUp - 1)) * scale,
    },
    {
      id: "fees",
      label: `Investment fees (${rate(fees)} a year)`,
      group: "fees",
      averageAnnual: feeTotal / freedomYears,
      firstYear: Math.max(0, req.nestEgg) * fees,
      nestEggShare: Math.max(0, req.nestEgg - noFees),
    },
  ];
  const streams = sum(f.income, f.goalTotal.length);
  const assetIncome = sum(f.assets.map((p) => p.income), f.goalTotal.length);
  const sales = sum(f.assets.map((p) => p.lump), f.goalTotal.length);
  const insurancePV = pvNet(f.insurancePaid);
  const otherLumpPV = lumpPV - salePV - insurancePV;
  if (f.income.length || otherLumpPV > 0) {
    const working = plan.people.some((p) => retireMonth(p) > t.freedom);
    costs.push({
      id: "income",
      label: working ? "Pay, Social Security and other income" : "Social Security and other income",
      group: "income",
      averageAnnual: -freedomAverage(streams) - (freedomAverage(f.lumpTotal) - freedomAverage(sales) - freedomAverage(f.insurancePaid)),
      firstYear: -firstYear(streams),
      nestEggShare: -(incomePVNet + otherLumpPV) * scale,
    });
  }
  if (assetIncomePV !== 0 || salePV !== 0) {
    const has = { income: assetIncomePV !== 0, sales: salePV !== 0 };
    costs.push({
      id: "assets",
      label: has.income && has.sales ? "Rent, distributions and sales" : has.income ? "Rent and distributions" : "Selling property",
      group: "income",
      averageAnnual: -freedomAverage(assetIncome) - freedomAverage(sales),
      firstYear: -firstYear(assetIncome),
      nestEggShare: -(assetIncomePV + salePV) * scale,
    });
  }
  if (insurancePV > 0) {
    costs.push({
      id: "insurance",
      label: "Life insurance paid out",
      group: "income",
      averageAnnual: -freedomAverage(f.insurancePaid),
      firstYear: -firstYear(f.insurancePaid),
      nestEggShare: -insurancePV * scale,
    });
  }
  const averageAnnualCost = freedomAverage(f.goalTotal) + costs.find((c) => c.id === "tax")!.averageAnnual;

  const events = planEvents(plan, f, depletion);
  for (const e of events) years.find((y) => y.year === yearOfMonth(e.month))?.events.push(e);

  const o: Odds =
    runs > 0
      ? odds(plan, f, req, runs, true, taxFor)
      : { runs: 0, lasts: NaN, needsLast: NaN, legacy: NaN, cutShare: NaN, p10: [], p50: [], p90: [] };

  return {
    timeline: t,
    requirement: req,
    projectedAtFreedom: acc.balance,
    fundedRatio: req.nestEgg > 0 ? acc.balance / req.nestEgg : acc.balance >= 0 ? 1 : 0,
    gap,
    get requiredMonthly() {
      return requiredSaving();
    },
    spendingAtFreedom,
    incomeAtFreedom,
    depletion,
    earliestFreedom: options.skipEarliest ? null : findEarliestFreedom(plan, today, death),
    goals,
    incomePV,
    tiers,
    costs,
    averageAnnualCost,
    odds: o,
    events,
    years,
    assets: (plan.assets ?? []).map((a) => {
      const p = f.assets.find((x) => x.asset === a);
      return {
        id: a.id,
        label: assetLabel(a, plan),
        equityToday: a.purchaseGoal === null ? a.value - (a.loan?.balance ?? 0) : 0,
        bought: p && a.purchaseGoal !== null ? p.own.from : null,
        sale: p?.sale ?? null,
        leaves: p?.leaves ?? null,
      };
    }),
    assetsLeft: f.assetsLeft,
    savingsLegacyTarget: savingsLegacyTarget(plan, f),
    policies: f.policies,
    insuranceLeft: f.insuranceLeft,
    toHeirs: toHeirs(plan, today, t, years, f, ledger),
    taxRate: ledger.effectiveRate,
  };
}

/** The same plan with a different monthly contribution. */
export function withContribution(plan: Plan, monthlyContribution: number): Plan {
  return { ...plan, savings: { ...plan.savings, monthlyContribution } };
}

/* --------------------------------------------------------------- levers */

export type Advisor = "you" | "planner" | "tax" | "estate" | "insurance";

export interface Lever {
  id: string;
  label: string;
  /** Plain description of the decision. */
  detail: string;
  /** Who can help make it. */
  advisor: Advisor;
  apply: (plan: Plan) => Plan;
}

export interface Metrics {
  fundedRatio: number;
  nestEgg: number;
  requiredMonthly: number | null;
  earliestFreedom: Month | null;
  lasts: number;
  needsLast: number;
}

export interface LeverImpact {
  lever: Lever;
  metrics: Metrics;
  /** Change in chance the money lasts, in percentage points. */
  dLasts: number;
  dFunded: number;
  dRequiredMonthly: number | null;
  /** Months; negative = earlier. */
  dEarliest: number | null;
}

/**
 * Market histories used when comparing options: the same 1,000 the headline chance uses, so an
 * option's price never disagrees with the plan it's measured against (300 drifted 3–5 points).
 */
export const LEVER_RUNS = 1000;

export function measure(plan: Plan, today: Date): Metrics {
  const r = project(plan, { today, runs: LEVER_RUNS });
  return {
    fundedRatio: r.fundedRatio,
    nestEgg: r.requirement.nestEgg,
    requiredMonthly: r.requiredMonthly,
    earliestFreedom: r.earliestFreedom,
    lasts: r.odds.lasts,
    needsLast: r.odds.needsLast,
  };
}

/** Decisions that are open to this household right now, ready to evaluate. */
export function availableLevers(plan: Plan, today: Date): Lever[] {
  const levers: Lever[] = [];
  // Someone who has already stopped doesn't go back to work, so with nobody still working there is nothing to offer.
  const nowMonth = monthOf(today.getFullYear(), today.getMonth() + 1);
  const working = plan.people.flatMap((p, i) => (monthAtAge(p, p.retireAge) > nowMonth ? [{ p, i }] : []));
  if (working.length) {
    levers.push({
      id: "work-longer",
      label: working.length > 1 ? "Both work one more year" : plan.people.length > 1 ? `${nameOf(working[0].p, working[0].i)} works one more year` : "Work one more year",
      detail: working.map(({ p, i }) => `${nameOf(p, i)} stops at ${p.retireAge + 1}`).join(", ") + ".",
      advisor: "you",
      apply: (p) => shiftRetirement(p, 12, today),
    });
  }
  levers.push({
    id: "save-more",
    label: `Save ${estimate(1000)} more a month`,
    detail: plan.people.length > 1 ? "Until each of you stops working, in today's dollars." : "Until the freedom date, in today's dollars.",
    advisor: "you",
    apply: (p) => withContribution(p, p.savings.monthlyContribution + 1000),
  });
  if (plan.goals.some((g) => g.priority === "wish")) {
    levers.push({
      id: "drop-wishes",
      label: "Fund wishes only if there is room",
      detail: "Take wishes out of the plan; add them back later if savings run ahead of it.",
      advisor: "you",
      apply: (p) => ({ ...p, goals: p.goals.filter((g) => g.priority !== "wish") }),
    });
  }
  if (plan.goals.some((g) => g.priority === "want" && g.frequency === "recurring")) {
    levers.push({
      id: "trim-wants",
      label: "Trim recurring wants by 20%",
      detail: "Spend a fifth less on wants each year, not on needs.",
      advisor: "you",
      apply: (p) => ({ ...p, goals: p.goals.map((g) => (g.priority === "want" && g.frequency === "recurring" ? { ...g, amount: g.amount * 0.8 } : g)) }),
    });
  }
  const purchase = plan.goals
    .filter((g) => g.frequency === "once" && g.amount * g.count > 0 && !(plan.assets ?? []).some((a) => a.purchaseGoal === g.id && a.replaces))
    .sort((a, b) => b.amount * b.count - a.amount * a.count)[0];
  if (purchase) {
    const lead = firstRetiree(plan.people);
    const last = plan.people.reduce<number>((b, p, i) => (retireMonth(p) > retireMonth(plan.people[b]) ? i : b), 0) as PersonIndex;
    const delay = (w: When): When => {
      switch (w.type) {
        case "freedom":
          return { type: "age", person: lead, age: plan.people[lead].retireAge + 5 };
        case "retire":
          return { type: "age", person: w.person, age: (plan.people[w.person]?.retireAge ?? 60) + 5 };
        case "all-retired":
          return { type: "age", person: last, age: plan.people[last].retireAge + 5 };
        case "year":
          return { ...w, year: w.year + 5 };
        case "age":
          return { ...w, age: w.age + 5 };
      }
    };
    levers.push({
      id: "delay-purchase",
      label: `Buy "${purchase.name}" five years later`,
      detail: "Keeps the money invested longer and shortens the years of upkeep.",
      advisor: "planner",
      apply: (p) => ({
        ...p,
        goals: p.goals.map((g) => {
          if (g.id === purchase.id) return { ...g, start: delay(g.start) };
          // Upkeep tied to the same category and start moves with the purchase.
          if (g.category === purchase.category && g.frequency === "recurring" && JSON.stringify(g.start) === JSON.stringify(purchase.start)) {
            return { ...g, start: delay(g.start) };
          }
          return g;
        }),
      }),
    });
  }
  const home = (plan.assets ?? []).find((a) => a.kind === "home" && a.purchaseGoal === null && !a.sale && a.value > 0);
  if (home) {
    const lead = firstRetiree(plan.people);
    const person = plan.people[lead];
    const age = Math.max(DOWNSIZE_AGE, Math.ceil(ageAt(person, nowMonth)) + 1);
    const when: When = { type: "age", person: lead, age };
    const years = (monthAtAge(person, age) - nowMonth) / 12;
    const price = Math.round((home.value * Math.pow(1 + home.growth, years) * DOWNSIZE_SHARE) / 10_000) * 10_000;
    const upkeep = tiedGoals(plan, home.id)
      .filter((g) => g.frequency === "recurring")
      .reduce((s, g) => s + (g.amount * g.count) / Math.max(1, Math.round(g.everyYears)), 0);
    levers.push({
      id: "downsize",
      label: `Downsize at ${nameOf(person, lead)}'s ${age}`,
      detail: `Sell ${assetLabel(home, plan)} and buy a home for about ${estimate(price)}, ${percent(1 - DOWNSIZE_SHARE)} less; the difference joins your savings and upkeep falls with it.`,
      advisor: "you",
      apply: (p) => downsize(p, home.id, { when, price, upkeep: Math.round((upkeep * DOWNSIZE_SHARE) / 100) * 100 }),
    });
  }
  if (plan.income.some((i) => i.kind === "social-security" && i.claimAge < 70)) {
    levers.push({
      id: "ss-70",
      label: "Claim Social Security at 70",
      detail: "Each year of waiting past 67 raises the benefit by 8%, for life.",
      advisor: "planner",
      apply: (p) => ({ ...p, income: p.income.map((i) => (i.kind === "social-security" ? { ...i, claimAge: 70 } : i)) }),
    });
  }
  if ((plan.assumptions.fees ?? 0) > 0.003) {
    levers.push({
      id: "lower-fees",
      label: "Cut investment and advice fees to 0.25%",
      detail: `From ${rate(plan.assumptions.fees ?? 0)} of your balance a year, e.g. low-cost index funds and a flat-fee planner.`,
      advisor: "planner",
      apply: (p) => ({ ...p, assumptions: { ...p.assumptions, fees: 0.0025 } }),
    });
  }
  if (plan.legacy.mode === "preserve") {
    levers.push({
      id: "legacy-half",
      label: "Leave half the principal instead of all of it",
      detail: "Still passes on wealth, but lets you spend part of it.",
      advisor: "estate",
      apply: (p) => {
        // Savings leave half their principal; what the assets leave still counts on top when it counts.
        const r = project(p, { today, runs: 0, skipEarliest: true });
        const target = r.requirement.nestEgg / 2 + (p.legacy.countAssets ? r.assetsLeft : 0);
        return { ...p, legacy: { ...p.legacy, mode: "target", target: Math.round(target / 10_000) * 10_000 } };
      },
    });
  }
  return levers;
}

export function evaluateLevers(plan: Plan, levers: Lever[] | undefined, today: Date): LeverImpact[] {
  const base = measure(plan, today);
  return (levers ?? availableLevers(plan, today))
    .map((lever) => {
      const m = measure(lever.apply(plan), today);
      return {
        lever,
        metrics: m,
        dLasts: (m.lasts - base.lasts) * 100,
        dFunded: (m.fundedRatio - base.fundedRatio) * 100,
        dRequiredMonthly: m.requiredMonthly !== null && base.requiredMonthly !== null ? m.requiredMonthly - base.requiredMonthly : null,
        dEarliest: m.earliestFreedom !== null && base.earliestFreedom !== null ? m.earliestFreedom - base.earliestFreedom : null,
      };
    })
    .sort((a, b) => b.dFunded - a.dFunded || b.dLasts - a.dLasts);
}
