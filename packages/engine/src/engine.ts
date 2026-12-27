import {
  assetLabel,
  BASELINE_INFO,
  DEPRECIATION_RECAPTURE,
  incomeLabel,
  mortgagePayment,
  policyLabel,
  purchaseOf,
  SURVIVOR_SOURCES,
  type Asset,
  type BaselineCost,
  type Assumptions,
  type CutLayer,
  type Goal,
  type IncomeStream,
  type Loan,
  type Person,
  type PersonIndex,
  type Plan,
  type Policy,
  type Priority,
  type Until,
  type When,
} from "./plan.ts";
import { downsize, tiedGoals } from "./assets.ts";
import { freedomMarkets } from "./investing.ts";
import { heirsTax, taxPlan, type HeirsTax, type TaxPlan } from "./taxplan.ts";
import { stateAt, stateRules } from "./states/index.ts";
import { estimate, money, monthLabel, percent, rate } from "./format.ts";
import { nameOf } from "./people.ts";
import { rmdAge } from "./tax.ts";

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

export function monthAtAge(p: Pick<Person, "birthYear" | "birthMonth">, age: number): Month {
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

/**
 * What `annual` of this income, first paid in month `start`, buys in month `m`, in today's dollars: a fixed dollar amount
 * buys less each year, one with a set yearly rise loses only what the rise doesn't make up.
 */
export function incomeInTodaysDollars(i: IncomeStream, annual: number, start: Month, m: Month, today: Month, inflation: number): number {
  if (i.kind !== "other" || i.indexed) return annual;
  const grown = Math.pow(1 + (i.rise ?? 0), Math.max(0, m - Math.max(start, today)) / 12);
  return (annual * grown) / Math.pow(1 + inflation, Math.max(0, m - today) / 12);
}

/** The share of this income still paid in month `m`: all of it while its owner lives, then what the other person keeps. */
export function incomeShare(i: IncomeStream, people: Person[], m: Month): number {
  if (i.kind !== "other" || typeof i.owner !== "number" || people.length < 2 || m < deathMonth(people[i.owner])) return 1;
  return SURVIVOR_SOURCES.includes(i.source) ? (i.survivor ?? 0) : 0;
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
  // Bought later on a mortgage: borrowed in dollars of the day it is bought, and paid back in them.
  const borrowed = a.purchaseGoal !== null && a.mortgage ? price * infl(from) * (1 - a.mortgage.down) : 0;
  const loan: Loan | null = a.purchaseGoal === null ? a.loan : borrowed > 0 ? { balance: borrowed, rate: a.mortgage!.rate, monthlyPayment: mortgagePayment(borrowed, a.mortgage!) } : null;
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
  const e = Math.min(i.kind === "other" ? resolveUntil(i.end, people, t.freedom) : Infinity, t.end);
  for (let m = Math.max(start, t.freedom, t.start); m < e; m++) flows[m - t.start] = (incomeInTodaysDollars(i, annual, start, m, t.start, inflation) * incomeShare(i, people, m)) / 12;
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
  /**
   * The tax a version of this plan with enough saved would pay each month, set when the plan itself runs short:
   * what the nest egg needed is priced with. A plan that runs dry withdraws less and so pays less tax, which
   * would make the nest egg "needed" fall as the plan gets worse.
   */
  needTax?: Float64Array | null;
  /** The part of taxCost that is tax on Roth conversions; scaled with savings in each market history. */
  conversionTax: Float64Array | null;
}

/** A worked-out tax schedule for one version of the plan, aligned with its timeline. */
interface Schedule {
  cost: Float64Array;
  conversion: Float64Array;
  /** Whether the money ran short in some month of this version of the plan. */
  short: boolean;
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
  return { cost, conversion, short: tp.years.some((y) => y.short > 0) };
}

/**
 * For a plan that runs short: the monthly tax of the same plan with today's savings and saving scaled up to
 * the nest egg needed at freedom. One pass from the first estimate of that nest egg: it leaves the scale a
 * little low, and the tax plan covers what is still unpaid at its last fully paid year's rate.
 * Null when the plan doesn't run short, the tax isn't worked out, or there is nothing saved to scale.
 */
function fundedTax(plan: Plan, today: Date, t: Timeline, scenario: Scenario, f: Flows, s: Schedule | null, balance: number): Float64Array | null {
  if (!s?.short || balance < 1) return null;
  const scale = requirement(plan, f).nestEgg / balance;
  return scale > 1 ? (scheduleFor(plan, today, t, { ...scenario, fund: scale })?.cost ?? null) : null;
}

function withSchedule(f: Flows, s: Schedule | null): Flows {
  f.taxCost = s?.cost ?? null;
  f.conversionTax = s?.conversion ?? null;
  f.needTax = null;
  return f;
}

/** The tax a plan is priced with: a funded plan's when this one runs short, since a plan with nothing left to withdraw pays none and would look cheaper for it. */
const pricedTax = (f: Flows): Float64Array | null => f.needTax ?? f.taxCost;

/** With a worked-out tax: the present-value share of freedom's withdrawals that goes to tax. */
function effectiveTax(f: Flows, t: Timeline, r: number): number {
  const cost = pricedTax(f);
  if (!cost) return 0;
  let need = 0;
  let tax = 0;
  let disc = 1;
  for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
    const k = m - t.start;
    need += Math.max(0, f.goalTotal[k] - f.incomeTotal[k]) * disc;
    tax += cost[k] * disc;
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
export const returnAfter = (plan: Plan) => freedomMarkets(plan).ret - (plan.assumptions.fees ?? 0);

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
/** Earliest age for a survivor benefit (not disabled): 60 (POMS RS 00615.301). */
const SURVIVOR_EARLIEST = 60;
/** The most a survivor benefit is reduced for age: 28.5%, whatever the full age (POMS RS 00615.301 B.1.b). */
const SURVIVOR_MAX_REDUCTION = 0.285;

/**
 * Full retirement age for a widow's or widower's benefit, which differs from the age for your own benefit: 65 for births through
 * 1939, rising two months a year to 65 and 10 months for 1944, 66 for 1945–1956, two months a year more to 66 and 10 months for
 * 1961, and 67 for 1962 on (POMS RS 00615.003 B; 20 CFR 404.409(b)). The table runs on birth dates from the 2nd of January, so
 * someone born on 1 January is a year off; the plan keeps no birth day.
 */
export function survivorFullAge(birthYear: number): number {
  if (birthYear <= 1939) return 65;
  if (birthYear <= 1944) return 65 + ((birthYear - 1939) * 2) / 12;
  if (birthYear <= 1956) return 66;
  if (birthYear <= 1961) return 66 + ((birthYear - 1956) * 2) / 12;
  return SS_FULL_AGE;
}

/**
 * Share of the survivor benefit paid when taken at `age`: 71.5% at 60 rising evenly, month by month, to 100% at the survivor's
 * full age `fullAge` (67 for births from 1962; see survivorFullAge). The reduction is at most 28.5% however many months
 * that spans (POMS RS 00615.301 B.1.d: benefit × months early × 28.5% ÷ months from 60 to full age).
 */
export function survivorFactor(age: number, fullAge = SS_FULL_AGE): number {
  const a = Math.min(fullAge, Math.max(SURVIVOR_EARLIEST, age));
  return 1 - SURVIVOR_MAX_REDUCTION * ((fullAge - a) / (fullAge - SURVIVOR_EARLIEST));
}

/**
 * Social Security for each of you, with the spouse and survivor rules for a couple.
 * - Your own benefit from your claiming age, adjusted for it.
 * - A spousal top-up once you have both claimed (someone with no record of their own claims at
 *   67): up to half the other's full-age benefit less your own, reduced by your age at
 *   entitlement (when the later of you claims).
 * - After the first death: the larger of the survivor's own benefit and a survivor benefit taken
 *   from the later of the death and the survivor's claiming age (kept between 60 and their full
 *   age for survivor benefits, 67 from birth year 1962): the plan never searches for a better
 *   start. That is the deceased's benefit as paid (or as it stood at death, delayed credits
 *   included), reduced for the survivor's age at that start (survivorFactor; none before 60,
 *   child-in-care and disabled-widow benefits aren't modelled). If the deceased claimed early,
 *   the reduced amount is capped at the larger of what they were paid and 82.5% of their
 *   full-age benefit (POMS RS 00615.320: the limit applies to the benefit after the age reduction).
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
  const fullAge = survivorFullAge(left.birthYear);
  const entitled = Math.max(died, monthAtAge(left, Math.min(fullAge, Math.max(SURVIVOR_EARLIEST, myClaim))));
  const from = Math.max(entitled, t.freedom, t.start);
  const reduce = survivorFactor(ageAt(left, entitled), fullAge);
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
    // On a mortgage only the down payment is paid at purchase; the payments follow as the asset's own.
    const down = (plan.assets ?? []).find((a) => a.purchaseGoal === g.id)?.mortgage?.down;
    if (down !== undefined) for (let k = 0; k < n; k++) flows[k] *= down;
    if (spending !== 1 && g.frequency === "recurring" && SURVIVOR_CATEGORIES.has(g.category)) {
      for (let m = Math.max(firstDeath, t.start); m < t.end; m++) flows[m - t.start] *= spending;
    }
    return { id: g.id, name: g.name, tier: (purchaseOf(plan, g) ?? g).priority, source: "goal", flows };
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
 * Same flows, keeping only items whose tier passes `keep`, and without the goals in `skip`. An
 * asset bought by a goal that's left out is never owned, so its income, sale and legacy go too.
 */
function filterFlows(f: Flows, keep: (tier: Tier) => boolean, s: Schedule | null, skip?: ReadonlySet<string>): Flows {
  const gone = (p: AssetPath) => !keep(p.tier) || (!!skip && p.asset.purchaseGoal !== null && skip.has(p.asset.purchaseGoal));
  const dropped = f.assets.filter(gone);
  const unpaid = new Set(dropped.map((p) => `loan-${p.asset.id}`));
  const items = f.items.filter((i) => keep(i.tier) && !(skip && i.source === "goal" && skip.has(i.id)) && !unpaid.has(i.id));
  // The tax belongs to the version of the plan it was worked out for, so the caller supplies it.
  const tax = { taxCost: s?.cost ?? null, conversionTax: s?.conversion ?? null, needTax: null };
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
    assets: f.assets.filter((p) => !gone(p)),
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

/** Present value at freedom of everything withdrawn, and the discount factor over the whole freedom period. */
function spendingPV(plan: Plan, f: Flows, extra = 0): { pv: number; disc: number } {
  const { t } = f;
  const r = monthlyRate(returnAfter(plan));
  const tax = flatTax(plan.assumptions);
  const cost = pricedTax(f);
  let pv = 0;
  let disc = 1;
  for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
    const k = m - t.start;
    const net = f.goalTotal[k] - f.incomeTotal[k] - extra * f.carry[k];
    pv += ((cost ? net + cost[k] : gross(net, tax)) - f.lumpTotal[k]) * disc;
    disc /= 1 + r;
  }
  return { pv, disc };
}

/** `extra`: monthly contribution above the plan's own, for whoever still saves after freedom. */
function requirement(plan: Plan, f: Flows, extra = 0): Requirement {
  const { pv, disc } = spendingPV(plan, f, extra);
  const { mode } = plan.legacy;
  if (mode === "preserve") {
    // Principal N must survive intact: N = PV + N·disc.
    const nestEgg = Math.max(0, disc < 1 ? pv / (1 - disc) : pv);
    return { nestEgg, spendingPV: pv, legacyPV: nestEgg - pv };
  }
  const legacyPV = mode === "target" ? savingsLegacyTarget(plan, f) * disc : 0;
  return { nestEgg: Math.max(0, pv + legacyPV), spendingPV: pv, legacyPV };
}

/**
 * What your savings must be worth at freedom to fund exactly the costs in `f` and, with `leave`,
 * what you leave: the same amount whichever goals are cut (`preserved`, the whole plan's nest egg, when you keep
 * the savings intact), less what the assets still owned leave when a target counts them.
 */
function claimNeed(plan: Plan, f: Flows, leave: boolean, preserved: number): number {
  const { pv, disc } = spendingPV(plan, f);
  return Math.max(0, pv + (leave ? leaveAmount(plan, f, preserved) * disc : 0));
}

/** What your savings must still hold at the end to leave what you set out to: nothing when you spend it all. */
function leaveAmount(plan: Plan, f: Flows, preserved: number): number {
  return plan.legacy.mode === "preserve" ? preserved : plan.legacy.mode === "target" ? savingsLegacyTarget(plan, f) : 0;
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
  /**
   * Share of runs where built-in costs and needs are still met (wants and wishes dropped).
   * The worse-market needs bar (`objective.needsHold`) is checked against this; `markets.needsHold` is the same figure.
   */
  needsLast: number;
  /** Share of freedom months, on average across runs, spent with wants and wishes cut by the guardrail. */
  cutShare: number;
  /** Year-end balance percentiles across runs, aligned with `Result.years`. */
  p10: number[];
  p50: number[];
  p90: number[];
  /** How far down the cut order each market history reaches; null when no histories were run. See `MarketAnswer`. */
  markets: MarketAnswer | null;
}

/* ---------------------------------------------------------------- answer */

/*
 * The freedom answer has two dimensions (PRODUCT.md, "The freedom answer").
 *
 * On your plan: `Result.onPlan` (`OnPlan`), worked out from the steady path, so it is there for a
 * projection with no market histories (`runs: 0`) and is the same whether or not they ran.
 *
 * Off your plan: `Result.odds.markets` (`MarketAnswer`), worked out from the market histories, so
 * it is null until they run. `answerOf(result)` puts the two together.
 *
 * Layers are funded most protected first ("pay order"): built-in costs and needs ("needs"), then
 * the other layers in reverse of `plan.cutOrder`, so the default cut order (wish, want, legacy)
 * funds needs, what you leave, wants, then wishes. Within a layer goals are funded in the order
 * the household lists them (`plan.goals`), a goal tied to an asset right after the goal that buys
 * it. Money reaches the layers up to the first one it can't fully fund; the rest are cut.
 * A history "reaches" a layer when, with that layer and every one above it funded, the money
 * lasts to the end, no guardrail trim cut any of the wants or wishes included, and (once what you
 * leave is among them) at least the amount you set out to leave is still there.
 * The core is built-in costs, needs, wants and what you leave; wishes are the stretch.
 */

/** "needs": built-in costs and needs (never cut); the others are the layers `plan.cutOrder` orders. */
export type AnswerLayer = "needs" | CutLayer;

/** One goal (or what you leave) and how much of it is funded. */
export interface Funding {
  kind: "goal" | "leave";
  /** The goal's id; "@leave" for what you leave. */
  id: string;
  name: string;
  layer: AnswerLayer;
  /**
   * 0–1. A market history funds a goal fully (1) or not at all (0). What you leave is whatever is left after the layers it
   * funds, so it can be part (e.g. $1.4M of $2M) even with layers above it cut.
   */
  funded: number;
}

export interface LayerFunding {
  layer: AnswerLayer;
  /** 0–1: how much of the layer's cost the steady path funds (1 when the layer is empty). */
  funded: number;
  /** The layer's goals in the order they are funded; what you leave for "legacy" (none when you spend it all). */
  items: Funding[];
  /** Savings needed at freedom to fund this layer and every layer above it. */
  need: number;
  /** This layer's own part of `need`: what it adds to the layer above, never below zero. */
  slice: number;
}

/** Dimension 1: the household's own assumptions applied every year. */
export interface OnPlan {
  /** 0–1, capped: how much of the core (built-in costs, needs, wants, what you leave) the steady path funds. The ring. */
  coreCoverage: number;
  /** Savings needed at freedom to fund the whole core; `projectedAtFreedom − coreNestEgg` is the margin above it (or the shortfall), "room to spare" only when it is a tenth or more of it (`hasRoomToSpare`). */
  coreNestEgg: number;
  /** Every layer in pay order (most protected first). */
  layers: LayerFunding[];
  /** The first thing cut when short: the last goal (or what you leave) in pay order, when it isn't fully funded; null when everything is. */
  firstCut: Funding | null;
  /** The wishes layer, for "wishes 40% funded"; null when there are no wishes. */
  wishes: LayerFunding | null;
  /** What you set out to leave, today's dollars (target; the nest egg when you keep the savings intact; 0 when you spend it all). */
  leave: number;
  /** The last layer the planned path funds in full, in pay order; null when not even needs are met. */
  reached: AnswerLayer | null;
  /** What the plan leaves at the end of the plan with those cuts applied, against what you set out to; null when you spend it all. */
  leaving: { amount: number; planned: number; funded: number } | null;
  /**
   * The nest egg at the end of each year on the planned path with its cuts applied, today's dollars, aligned with
   * `Result.years`: it funds the layers and goals the plan funds in full (the rest are cut from freedom), so it ends
   * at `leaving.amount` and, when needs fall short, reaches 0 where they do.
   */
  path: number[];
  /** The same path year by year: what it pays, what comes in and what is drawn, with the cuts applied. `path` is its year-end balance. */
  years: PlanYearRow[];
  /** Goals the planned path can't pay for in full, so leaves out, in the household's order (ids). */
  leftOut: string[];
  /** Investment fees on this path, averaged over the years in freedom, today's dollars. */
  feesPerYear: number;
}

/** One market history, picked for its place in the ranking. */
export interface MarketPick {
  /** The history: market number `run` of the shared draw, the same market for every plan. */
  run: number;
  /** Which of the 100 dots stands for it. */
  dot: number;
  /** The last layer funded, in pay order; null when not even needs are met. */
  reached: AnswerLayer | null;
  needs: boolean;
  core: boolean;
  /** Every goal and what you leave, in pay order. */
  funding: Funding[];
  /** What gets cut, first cut first: unfunded wants and wishes, and what you leave when it falls short. Needs aren't listed (see `needs`). */
  cuts: Funding[];
  /** What is funded here but not fully funded on the planned path, in pay order. */
  adds: Funding[];
  /** What you'd leave in this market against what you set out to; null when you spend it all. */
  leave: { amount: number; planned: number; funded: number } | null;
  /**
   * The month the first cut bites: the first month this market can't pay everything the plan asks
   * for, so the lowest layer is cut first, or a guardrail trim, if earlier. The last month of the
   * plan when only what you leave falls short at the end. Null when nothing is cut.
   */
  cutsFrom: Month | null;
  /** The first month built-in costs and needs can't be paid in this market; null when they hold to the end. */
  needsFrom: Month | null;
  /**
   * The nest egg at the end of each year in this market, today's dollars, aligned with `Result.years`: this history
   * with only what it funds paid (the rest cut from freedom, in cut order), so it ends at `leave.amount` and, when
   * needs fall short, reaches 0 in the year of `needsFrom`.
   */
  path: number[];
}

/** One of the 100 dots of the grid. */
export interface MarketDot {
  run: number;
  reached: AnswerLayer | null;
  core: boolean;
}

/** Dimension 2: the market histories that swing around the plan's assumptions. */
export interface MarketAnswer {
  runs: number;
  /** 0–1: the share of histories where the core holds ("holds in 78 of 100 markets"). */
  coreHolds: number;
  /** 0–1: the share where built-in costs and needs are met; what `objective.needsHold` asks for. */
  needsHold: number;
  /** The history at the 10th percentile of the ranking (1 in 10). */
  worse: MarketPick;
  /** The history at the 75th percentile (1 in 4). */
  better: MarketPick;
  /** The histories ranked worst to best, thinned to 100 (fewer when fewer ran). The marked dots are `worse.dot` and `better.dot`. */
  dots: MarketDot[];
  /** Where the planned path sits in the same ranking: the dot it would take. */
  plannedDot: number;
  /** The warning line for this plan; see `WarningLine`. */
  warning: WarningLine;
}

/**
 * A balance for each year, one per `Result.years` row, to hold today's nest egg against: on or above it you're on or near
 * the plan, under it you're on course for a worse market. Defined as: the balance a quarter of the market runs fall
 * below in that year, spending what the plan funds (the layers it funds in full), held between the worse market's path
 * and the plan's path, both with their cuts applied. It is worked out from the same 1,000 runs every time, so it is
 * the same for the same plan.
 */
export interface WarningLine {
  line: number[];
  /**
   * The first year after freedom by which the worse market's path is more than 15% under the plan's path, and the
   * line's balance that year: "if the nest egg is under `amount` in `year`". When freedom has already begun it is
   * the year two years from today. or the first after it. Null when the line never falls clearly under the plan.
   */
  callout: { year: number; amount: number } | null;
}

export interface Answer {
  onPlan: OnPlan;
  markets: MarketAnswer | null;
}

export const answerOf = (r: Result): Answer => ({ onPlan: r.onPlan, markets: r.odds.markets });

interface SimOut {
  lasted: boolean;
  end: number;
  /** Year-end balances, one per calendar year in the timeline. */
  yearEnds: Float64Array | null;
  /** Freedom months spent with wants and wishes cut by the guardrail. */
  cutMonths: number;
  /** Months from the start of the timeline to the first month the money ran out; -1 when it lasts. */
  shortAt: number;
  /** Months from the start of the timeline to the first guardrail trim; -1 when none. */
  trimAt: number;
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
 * `only`: replay just that one history.
 */
function simulate(plan: Plan, f: Flows, contribution: number, runs: number, recordYears: boolean, flex?: Flex, only?: number): SimOut[] {
  const { t } = f;
  const a = plan.assumptions;
  const tax = flatTax(a);
  const muPre = Math.log(1 + returnBefore(plan)) / 12;
  const muPost = Math.log(1 + returnAfter(plan)) / 12;
  const sdPre = a.volatilityBefore / Math.sqrt(12);
  const sdPost = freedomMarkets(plan).swing / Math.sqrt(12);
  const n = Math.max(0, t.end - t.start);
  const firstYear = yearOfMonth(t.start);
  const yearCount = n > 0 ? yearOfMonth(t.end - 1) - firstYear + 1 : 0;
  // The steady path: what the guardrail measures against, and what the tax plan's conversions assumed.
  const median = new Float64Array(n);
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
  const preNet = new Float64Array(n);
  const postNet = new Float64Array(n);
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    if (m < t.freedom) preNet[k] = contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
    else postNet[k] = f.lumpTotal[k] - withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax);
  }
  const growPre = growth(muPre, sdPre);
  const growPost = growth(muPost, sdPost);
  /** The month index freedom begins at. */
  const kFree = Math.min(n, Math.max(0, t.freedom - t.start));
  // Beyond 100 years, histories repeat rather than freeze on the last shock.
  const wrap = n > MAX_MONTHS;
  const out: SimOut[] = [];
  const from = only ?? 0;
  const to = only === undefined ? Math.min(runs, MAX_RUNS) : only + 1;
  let run = from;
  // With no guardrail, four histories advance together: each month's update depends on the last,
  // so side by side they overlap instead of waiting on one another.
  if (!flex) {
    const start = plan.savings.balance;
    for (; run + 4 <= to; run += 4) {
      let b0 = start;
      let b1 = start;
      let b2 = start;
      let b3 = start;
      let s0 = -1;
      let s1 = -1;
      let s2 = -1;
      let s3 = -1;
      const r0 = run * MAX_MONTHS;
      const r1 = r0 + MAX_MONTHS;
      const r2 = r1 + MAX_MONTHS;
      const r3 = r2 + MAX_MONTHS;
      const y0 = recordYears ? new Float64Array(yearCount) : null;
      const y1 = recordYears ? new Float64Array(yearCount) : null;
      const y2 = recordYears ? new Float64Array(yearCount) : null;
      const y3 = recordYears ? new Float64Array(yearCount) : null;
      for (let k = 0; k < n; k++) {
        const at = wrap ? k % MAX_MONTHS : k;
        if (k < kFree) {
          const net = preNet[k];
          b0 = b0 * growPre[r0 + at] + net;
          b1 = b1 * growPre[r1 + at] + net;
          b2 = b2 * growPre[r2 + at] + net;
          b3 = b3 * growPre[r3 + at] + net;
        } else {
          if (conv && conv[k] > 0) {
            const c = conv[k];
            const steady = Math.max(1, median[k]);
            b0 += c * (1 - Math.min(2, Math.max(0, b0) / steady));
            b1 += c * (1 - Math.min(2, Math.max(0, b1) / steady));
            b2 += c * (1 - Math.min(2, Math.max(0, b2) / steady));
            b3 += c * (1 - Math.min(2, Math.max(0, b3) / steady));
          }
          const net = postNet[k];
          b0 += net;
          b1 += net;
          b2 += net;
          b3 += net;
          if (b0 < 0) {
            if (s0 < 0) s0 = k;
            b0 = 0;
          }
          if (b1 < 0) {
            if (s1 < 0) s1 = k;
            b1 = 0;
          }
          if (b2 < 0) {
            if (s2 < 0) s2 = k;
            b2 = 0;
          }
          if (b3 < 0) {
            if (s3 < 0) s3 = k;
            b3 = 0;
          }
          b0 *= growPost[r0 + at];
          b1 *= growPost[r1 + at];
          b2 *= growPost[r2 + at];
          b3 *= growPost[r3 + at];
        }
        if (y0) {
          const y = yearOfMonth(t.start + k) - firstYear;
          y0[y] = b0;
          y1![y] = b1;
          y2![y] = b2;
          y3![y] = b3;
        }
      }
      out.push(
        { lasted: s0 < 0, end: b0, yearEnds: y0, cutMonths: 0, shortAt: s0, trimAt: -1 },
        { lasted: s1 < 0, end: b1, yearEnds: y1, cutMonths: 0, shortAt: s1, trimAt: -1 },
        { lasted: s2 < 0, end: b2, yearEnds: y2, cutMonths: 0, shortAt: s2, trimAt: -1 },
        { lasted: s3 < 0, end: b3, yearEnds: y3, cutMonths: 0, shortAt: s3, trimAt: -1 },
      );
    }
  }
  for (; run < to; run++) {
    let balance = plan.savings.balance;
    let lasted = true;
    let shortAt = -1;
    let trimAt = -1;
    let cutting = false;
    let cutMonths = 0;
    const yearEnds = recordYears ? new Float64Array(yearCount) : null;
    const row = run * MAX_MONTHS;
    for (let k = 0; k < kFree; k++) {
      balance = balance * growPre[row + (wrap ? k % MAX_MONTHS : k)] + preNet[k];
      if (yearEnds) yearEnds[yearOfMonth(t.start + k) - firstYear] = balance;
    }
    for (let k = kFree; k < n; k++) {
      const m = t.start + k;
      // Conversions are sized from savings, so their tax follows this history's balance: half the
      // savings of the steady path converts about half as much (capped at twice as much).
      if (conv && conv[k] > 0) balance += conv[k] * (1 - Math.min(2, Math.max(0, balance) / Math.max(1, median[k])));
      if (flex && (m % 12 === 0 || m === t.freedom)) cutting = balance < median[k] * (1 - flex.behind);
      if (flex && cutting && flex.flexible[k] > 0) {
        const saved = flex.flexible[k] * flex.cut;
        if (cutMonths++ === 0) trimAt = k;
        const full = f.goalTotal[k] - f.incomeTotal[k];
        const net = full - saved;
        // Less withdrawn means less tax: the month's tax shrinks in step with what's taken out.
        const spent = f.taxCost ? net + (full > 0 ? f.taxCost[k] * Math.max(0, net / full) : f.taxCost[k]) : gross(net, tax);
        balance += f.lumpTotal[k] - spent;
      } else balance += postNet[k];
      if (balance < 0) {
        if (lasted) shortAt = k;
        lasted = false;
        balance = 0;
      }
      balance *= growPost[row + (wrap ? k % MAX_MONTHS : k)];
      if (yearEnds) yearEnds[yearOfMonth(m) - firstYear] = balance;
    }
    out.push({ lasted, end: balance, yearEnds, cutMonths, shortAt, trimAt });
  }
  return out;
}

/** The steady path (no market shocks) of `f`: where it ends, when, if ever, the money runs out, and with `withYears` each year's end balance. */
function steadyPath(plan: Plan, f: Flows, contribution: number, withYears = false): { end: number; shortAt: number; yearEnds: Float64Array | null } {
  const { t } = f;
  const tax = flatTax(plan.assumptions);
  const muPre = Math.log(1 + returnBefore(plan)) / 12;
  const muPost = Math.log(1 + returnAfter(plan)) / 12;
  const firstYear = yearOfMonth(t.start);
  const yearEnds = withYears ? new Float64Array(t.end > t.start ? yearOfMonth(t.end - 1) - firstYear + 1 : 0) : null;
  let b = plan.savings.balance;
  let shortAt = -1;
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    if (m < t.freedom) b = b * Math.exp(muPre) + contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
    else {
      b += f.lumpTotal[k] - withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax);
      if (b < 0 && shortAt < 0) shortAt = k;
      b = Math.max(0, b) * Math.exp(muPost);
    }
    if (yearEnds) yearEnds[yearOfMonth(m) - firstYear] = b;
  }
  return { end: b, shortAt, yearEnds };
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

/** The tax schedule for the plan cut to the tiers that pass (null with a flat rate). */
type TaxFor = (keep: (t: Tier) => boolean) => Schedule | null;

/** The layers a run funds beyond built-in costs and needs, as bits: wants, wishes. */
const WANTS = 1;
const WISHES = 2;
const keepMask = (mask: number) => (tier: Tier) => tier === "base" || tier === "need" || (tier === "want" ? (mask & WANTS) !== 0 : (mask & WISHES) !== 0);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** How far under the plan the worse market's balance must be, as a share of the plan's, to count as clearly separated from it. */
const SEPARATED = 0.15;

/** One layer of the answer in pay order, with everything above it: `mask` the tiers funded, `leave` whether what you leave counts. */
interface Step {
  layer: AnswerLayer;
  mask: number;
  leave: boolean;
}

/** Needs first, then the layers in reverse of the cut order. */
function answerSteps(cutOrder: readonly CutLayer[]): Step[] {
  const steps: Step[] = [{ layer: "needs", mask: 0, leave: false }];
  let mask = 0;
  let leave = false;
  for (const layer of [...cutOrder].reverse()) {
    if (layer === "want") mask |= WANTS;
    else if (layer === "wish") mask |= WISHES;
    else leave = true;
    steps.push({ layer, mask, leave });
  }
  return steps;
}

/** The flows with only some layers funded, each worked out once. A layer nobody has goals in changes nothing, so it shares a run. */
interface CutFlows {
  norm(mask: number): number;
  of(mask: number): Flows;
}

function cutFlows(f: Flows, taxFor: TaxFor, fund: (g: Flows, keep: (t: Tier) => boolean, s: Schedule | null) => void): CutFlows {
  const has = (tier: Tier) => f.items.some((i) => i.tier === tier) || f.assets.some((p) => p.tier === tier);
  const present = (has("want") ? WANTS : 0) | (has("wish") ? WISHES : 0);
  const made = new Map<number, Flows>();
  return {
    norm: (mask) => mask & present,
    of(mask) {
      const m = mask & present;
      if (m === present) return f;
      let g = made.get(m);
      if (!g) {
        const keep = keepMask(m);
        const s = taxFor(keep);
        g = filterFlows(f, keep, s);
        fund(g, keep, s);
        made.set(m, g);
      }
      return g;
    },
  };
}

/**
 * The goals of one layer in the order they are funded, as what is paid for or left out together: the household's list
 * order, the first listed protected longest; a home bought later comes with everything tied to it, whatever priority
 * its upkeep was given, since a home nobody can run isn't one.
 */
function layerUnits(plan: Plan, layer: AnswerLayer): { goals: Goal[]; buys: boolean }[] {
  if (layer === "legacy") return [];
  const tier: Priority = layer === "needs" ? "need" : layer;
  const buyers = new Set(plan.assets.flatMap((a) => a.purchaseGoal ?? []));
  return plan.goals
    .filter((g) => !purchaseOf(plan, g) && g.priority === tier)
    .map((g) => ({ goals: [g, ...plan.goals.filter((x) => purchaseOf(plan, x)?.id === g.id)], buys: buyers.has(g.id) }));
}

const layerGoals = (plan: Plan, layer: AnswerLayer): Goal[] => layerUnits(plan, layer).flatMap((u) => u.goals);

const LEAVE = "@leave";

/** What you set out to leave, today's dollars: a target; the nest egg when you keep the savings intact; nothing when you spend it all. */
const plannedLeave = (plan: Plan, req: Requirement) => (plan.legacy.mode === "target" ? plan.legacy.target : plan.legacy.mode === "preserve" ? req.nestEgg : 0);

interface Claim {
  kind: Funding["kind"];
  id: string;
  name: string;
  layer: AnswerLayer;
  /** Index of its step. */
  step: number;
}

/** Every goal and what you leave (when there is something to leave) in pay order. */
function answerClaims(plan: Plan, steps: Step[], leaves: boolean): Claim[] {
  return steps.flatMap((s, step): Claim[] =>
    s.layer === "legacy"
      ? leaves
        ? [{ kind: "leave", id: LEAVE, name: "What you leave", layer: "legacy", step }]
        : []
      : layerGoals(plan, s.layer).map((g) => ({ kind: "goal", id: g.id, name: g.name, layer: s.layer, step })),
  );
}

/** The steady path's side of the answer: how much of each layer, and of the core, the projected balance funds; with the flows it pays for and the tiers they come from. */
function onPlanAnswer(laid: Laid, req: Requirement): { answer: OnPlan; flows: Flows; mask: number; plan: Plan } {
  const { plan, cut } = laid;
  const steps = answerSteps(plan.cutOrder);
  const leave = plannedLeave(plan, req);
  const { layers, cost } = layersOf(laid, req, steps);
  const coreNestEgg = claimNeed(plan, cut.of(WANTS), true, req.nestEgg);

  // What the planned path funds in full, layer by layer and then goal by goal in the layer it can't finish, and where that leaves it.
  const contribution = plan.savings.monthlyContribution;
  const pays = payDown(laid, steps, (g, st, p) => {
    const sp = steadyPath(p, g, contribution);
    return { ok: sp.shortAt < 0 && (!st.leave || sp.end >= leaveAmount(p, g, req.nestEgg) * 0.999), end: sp.end, info: true };
  });
  const { f: fm, stage } = pays;
  const paidFor = pays.laid.plan;
  const fin = steadyPath(paidFor, fm, contribution, true);
  const needed = leaveAmount(paidFor, fm, req.nestEgg);
  const kept = stage > 0 && (steps.slice(0, stage).some((st) => st.layer === "legacy") || needed <= 0) ? 1 : stage > 0 ? clamp01(Math.max(0, fin.end) / needed) : 0;
  const total = plan.legacy.mode === "target" ? fin.end + (plan.legacy.countAssets ? fm.assetsLeft : 0) + fm.insuranceLeft : fin.end;
  const { years, feesPerYear } = planYears(paidFor, fm, contribution);
  const paid = new Set(fm.items.map((i) => i.id));
  // A home is bought or it isn't, as the path has it. Where one is left out, what it would have cost reaches further down the list.
  const further = pays.laid === laid ? null : layersOf(pays.laid, req, steps).layers;
  for (const [i, l] of layers.entries()) {
    if (l.layer === "needs") continue;
    if (further) {
      const reach = new Map(further[i].items.map((x) => [x.id, x.funded]));
      for (const x of l.items) x.funded = reach.get(x.id) ?? 0;
    }
    for (const u of layerUnits(plan, l.layer)) if (u.buys) for (const g of u.goals) l.items.find((x) => x.id === g.id)!.funded = Number(paid.has(g.id));
    if (!further) continue;
    const total = l.items.reduce((s, x) => s + (cost.get(x.id) ?? 0), 0);
    l.funded = total > 0 ? l.items.reduce((s, x) => s + (cost.get(x.id) ?? 0) * x.funded, 0) / total : further[i].funded;
  }
  const last = layers.slice(1).flatMap((l) => l.items).at(-1) ?? null;
  const answer: OnPlan = {
    coreCoverage: coreNestEgg > 0 ? clamp01(laid.acc.balance / coreNestEgg) : 1,
    coreNestEgg,
    layers,
    firstCut: last && last.funded < 1 ? last : null,
    wishes: layers.find((l) => l.layer === "wish" && l.items.length > 0) ?? null,
    leave,
    reached: pays.reached > 0 ? steps[pays.reached - 1].layer : null,
    leaving: leave > 0 ? { amount: total, planned: leave, funded: kept } : null,
    path: Array.from(fin.yearEnds!),
    years,
    leftOut: plan.goals.filter((g) => !paid.has(g.id)).map((g) => g.id),
    feesPerYear,
  };
  return { answer, flows: fm, mask: stage > 0 ? steps[stage - 1].mask : 0, plan: paidFor };
}

/** How far the savings reach down the list: each layer's nest egg, the share of it they cover, and what that means for each goal. */
function layersOf({ plan, f, cut, acc: { balance } }: Laid, req: Requirement, steps: Step[]): { layers: LayerFunding[]; cost: Map<string, number> } {
  const leave = plannedLeave(plan, req);
  const { t } = f;
  const r = monthlyRate(returnAfter(plan));
  /** What each goal costs, as a present value at freedom: how a layer's funding is shared out between its goals. */
  const cost = new Map<string, number>();
  for (const i of f.items) {
    // A home's mortgage payments are part of what buying it costs.
    const id = i.source === "goal" ? i.id : i.source === "asset" ? plan.assets.find((a) => `loan-${a.id}` === i.id)?.purchaseGoal : null;
    if (!id) continue;
    let pv = 0;
    let disc = 1;
    for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
      pv += i.flows[m - t.start] * disc;
      disc /= 1 + r;
    }
    cost.set(id, (cost.get(id) ?? 0) + Math.max(0, pv));
  }
  const itemsOf = (layer: AnswerLayer, funded: number): Funding[] => {
    if (layer === "legacy") return leave > 0 ? [{ kind: "leave", id: LEAVE, name: "What you leave", layer, funded }] : [];
    const goals = layerGoals(plan, layer);
    const total = goals.reduce((s, g) => s + (cost.get(g.id) ?? 0), 0);
    let before = 0;
    return goals.map((g) => {
      const share = total > 0 ? (cost.get(g.id) ?? 0) / total : 1 / goals.length;
      const own = funded >= 1 || layer === "needs" ? funded : share > 0 ? clamp01((funded - before) / share) : Number(before <= funded);
      before += share;
      return { kind: "goal", id: g.id, name: g.name, layer, funded: own };
    });
  };
  let prev = 0;
  const layers = steps.map((st): LayerFunding => {
    const need = claimNeed(plan, cut.of(st.mask), st.leave, req.nestEgg);
    const slice = Math.max(0, need - prev);
    const funded = slice > 0 ? clamp01((balance - prev) / slice) : 1;
    prev = Math.max(prev, need);
    return { layer: st.layer, funded, items: itemsOf(st.layer, funded), need, slice };
  });
  return { layers, cost };
}

/** `steadyPath` told year by year: the same arithmetic, with what each year paid, drew and fell short by. */
function planYears(plan: Plan, f: Flows, contribution: number): { years: PlanYearRow[]; feesPerYear: number } {
  const { t } = f;
  const tax = flatTax(plan.assumptions);
  const rPre = monthlyRate(returnBefore(plan));
  const rPost = monthlyRate(returnAfter(plan));
  const { inflation, fees = 0 } = plan.assumptions;
  const builtIn = sum(f.items.filter((i) => i.source === "baseline").map((i) => i.flows), f.goalTotal.length);
  const startYear = yearOfMonth(t.start);
  const years: PlanYearRow[] = [];
  let row: PlanYearRow | undefined;
  let runsOut: Month | null = null;
  let paidInFees = 0;
  let b = plan.savings.balance;
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    const y = yearOfMonth(m);
    if (row?.year !== y) {
      row = { ...newRow(plan, y, m < t.freedom), builtIn: 0, tax: 0, short: 0 };
      years.push(row);
    }
    row.goalSpending += f.goalTotal[k];
    row.builtIn += builtIn[k];
    if (m < t.freedom) {
      b = b * (1 + rPre) + contribution - withdrawal(f, k, f.goalTotal[k], tax) + f.lumpTotal[k];
      row.contributions += contribution;
      row.income += f.lumpTotal[k];
    } else {
      if (row.phase === "saving") row.phase = "transition";
      const w = withdrawal(f, k, f.goalTotal[k] - f.incomeTotal[k], tax) - f.lumpTotal[k];
      b -= w;
      const over = Math.max(0, -b);
      // Costs that couldn't be paid. The tax on money that was never there to withdraw isn't one of them.
      const costs = Math.max(0, f.goalTotal[k] - f.incomeTotal[k] - f.lumpTotal[k]);
      if (over > 0) runsOut ??= m;
      else row.tax += Math.max(0, w + f.lumpTotal[k] - (f.goalTotal[k] - f.incomeTotal[k]));
      b = Math.max(0, b) * (1 + rPost);
      paidInFees += (b * fees) / 12;
      row.income += f.incomeTotal[k] + f.lumpTotal[k];
      row.withdrawals += w - over;
      row.short += Math.min(over, costs);
    }
    row.endBalance = b;
    row.endBalanceNominal = b * Math.pow(1 + inflation, y - startYear + 1);
    row.assets = f.equity[k];
  }
  const goals = new Set(f.items.map((i) => i.id));
  for (const e of planEvents({ ...plan, goals: plan.goals.filter((g) => goals.has(g.id)) }, f, runsOut)) years.find((r) => r.year === yearOfMonth(e.month))?.events.push(e);
  return { years, feesPerYear: paidInFees / Math.max(1 / 12, (t.end - t.freedom) / 12) };
}

const newRow = (plan: Plan, year: number, saving: boolean): YearRow => ({
  year,
  ages: plan.people.map((p) => year - p.birthYear),
  phase: saving ? "saving" : "freedom",
  contributions: 0,
  goalSpending: 0,
  income: 0,
  withdrawals: 0,
  endBalance: 0,
  endBalanceNominal: 0,
  assets: 0,
  events: [],
});

/**
 * Goal by goal, how far into a layer one outcome stops short of: the most goals, first listed first (a home with its
 * upkeep and payments as one), it funds on top of the layers above (`base`). The tax is the plan's with the layer left
 * out, moved towards the plan's with all of it in by the share of the layer included. `probe` tries a set of flows;
 * `whole` stands for the first goal cut when only the whole layer was ever tried. `home`: the goals of the home it stopped at.
 */
function fundGoals<T>(plan: Plan, f: Flows, step: Step, cut: CutFlows, base: Flows, baseEnd: number, probe: (fm: Flows) => { ok: boolean; end: number; info: T }, whole: T) {
  const units = layerUnits(plan, step.layer);
  const next = cut.of(step.mask);
  const flowsOf = new Map(f.items.filter((i) => i.source === "goal").map((i) => [i.id, i.flows]));
  const weight = units.map((u) => u.goals.reduce((n, g) => n + (flowsOf.get(g.id)?.reduce((a, x) => a + Math.abs(x), 0) ?? 0), 0));
  const total = weight.reduce((a, b) => a + b, 0);
  const keep = keepMask(cut.norm(step.mask));
  /** The layers above with the first `n` of this one. */
  const attempt = (n: number) => {
    const included = total > 0 ? weight.slice(0, n).reduce((a, x) => a + x, 0) / total : n / units.length;
    const fm = filterFlows(f, keep, blend(base, next, included), new Set(units.slice(n).flatMap((u) => u.goals.map((g) => g.id))));
    return { f: fm, ...probe(fm) };
  };
  let best = { f: base, end: baseEnd };
  // Everything up to the layer is funded; the whole layer isn't.
  const failed = new Map<number, T>();
  let lo = 0;
  let hi = units.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const r = attempt(mid);
    if (r.ok) {
      lo = mid;
      best = { f: r.f, end: r.end };
    } else {
      hi = mid;
      failed.set(mid, r.info);
    }
  }
  const at = units.at(lo);
  return { ...best, stopped: failed.get(lo + 1) ?? whole, home: at?.buys ? new Set(at.goals.map((g) => g.id)) : null };
}

/** What one outcome pays for, going down the cut order: the flows it funds, how many layers in full, and what stopped it. */
interface Paid<T> {
  laid: Laid;
  f: Flows;
  stage: number;
  /** How many layers of the whole list, any home left out included. */
  reached: number;
  end: number;
  /** The first thing that didn't fit; null when everything did. */
  stopped: T | null;
}

/**
 * Pays layer by layer, then goal by goal in the layer it can't finish. A home that doesn't fit is worked out as if it
 * weren't on the list, so what it would have cost goes to whatever comes next, in its own layer and the ones after.
 */
function payDown<T>(laid: Laid, steps: Step[], trial: (fm: Flows, st: Step, plan: Plan) => { ok: boolean; end: number; info: T }): Paid<T> {
  const { plan, f, cut } = laid;
  let stage = 0;
  let end = 0;
  let stopped: T | null = null;
  for (; stage < steps.length; stage++) {
    const r = trial(cut.of(steps[stage].mask), steps[stage], plan);
    if (!r.ok) {
      stopped = r.info;
      break;
    }
    end = r.end;
  }
  const base = cut.of(stage > 0 ? steps[stage - 1].mask : 0);
  if (stopped === null || stage === 0 || steps[stage].layer === "legacy") return { laid, f: base, stage, reached: stage, end, stopped };
  const st = steps[stage];
  const part = fundGoals(plan, f, st, cut, base, end, (fm) => trial(fm, st, plan), stopped);
  if (part.home) return { ...payDown(laid.without(part.home), steps, trial), reached: stage, stopped: part.stopped };
  return { laid, f: part.f, stage, reached: stage, end: part.end, stopped: part.stopped };
}

const lerp = (a: Float64Array, b: Float64Array, w: number) => a.map((x, k) => x + (b[k] - x) * w);

/** A tax schedule part-way between the plan with a layer's goals left out and with all of them: `w` is the share of the layer included. */
const blend = (a: Flows, b: Flows, w: number): Schedule | null =>
  a.taxCost && b.taxCost && a.conversionTax && b.conversionTax ? { cost: lerp(a.taxCost, b.taxCost, w), conversion: lerp(a.conversionTax, b.conversionTax, w), short: false } : null;

/**
 * Replays every market history with each layer funded in turn (see "answer" above), ranks them by
 * how far down the cut order they reach, and picks the worse (10th percentile) and better (75th) ones.
 * `onPlan`: the steady path's side, for what a better market adds.
 */
function odds(laid: Laid, req: Requirement, runs: number, recordYears: boolean, onPlan: OnPlan): Odds {
  const { plan, f, cut } = laid;
  const contribution = plan.savings.monthlyContribution;
  const rule = plan.investing?.guardrail ?? null;
  const n = Math.max(0, f.t.end - f.t.start);
  // Only recurring wants and wishes can be trimmed in a bad year: one-off purchases, loan payments and premiums can't.
  const recurring = new Set(plan.goals.filter((g) => g.frequency === "recurring").map((g) => g.id));
  const flexFor = (fm: Flows): Flex | undefined => {
    const used = fm.items.filter((i) => i.source === "goal" && recurring.has(i.id) && (i.tier === "want" || i.tier === "wish"));
    return rule && used.length ? { ...rule, flexible: sum(used.map((i) => i.flows), n) } : undefined;
  };
  /** What every history does with only some layers funded. */
  interface LayerRun {
    f: Flows;
    out: SimOut[];
    /** What your savings must still hold at the end to leave what you set out to. */
    leave: number;
  }
  const steps = answerSteps(plan.cutOrder);
  // The layers the planned path funds in full: the warning line is measured on runs that spend what the plan funds.
  const planMask = cut.norm(steps[onPlan.reached ? steps.findIndex((s) => s.layer === onPlan.reached) : 0].mask);
  const fullMask = cut.norm(WANTS | WISHES);
  const layerRuns = new Map<number, LayerRun>();
  const layerRun = (mask: number): LayerRun => {
    const m = cut.norm(mask);
    let lr = layerRuns.get(m);
    if (!lr) {
      const fm = cut.of(m);
      lr = { f: fm, out: simulate(plan, fm, contribution, runs, recordYears && (m === fullMask || m === planMask), flexFor(fm)), leave: leaveAmount(plan, fm, req.nestEgg) };
      layerRuns.set(m, lr);
    }
    return lr;
  };
  const everything = layerRun(WANTS | WISHES);
  const all = everything.out;
  const needs = layerRun(0).out;
  const p10: number[] = [];
  const p50: number[] = [];
  const p90: number[] = [];
  const p25: number[] = [];
  if (recordYears && all.length) {
    const years = all[0].yearEnds!.length;
    const col = new Float64Array(all.length);
    const spent = layerRun(planMask).out;
    for (let y = 0; y < years; y++) {
      for (let r = 0; r < all.length; r++) col[r] = all[r].yearEnds![y];
      col.sort();
      p10.push(percentile(col, 0.1));
      p50.push(percentile(col, 0.5));
      p90.push(percentile(col, 0.9));
      for (let r = 0; r < all.length; r++) col[r] = spent[r].yearEnds![y];
      col.sort();
      p25.push(percentile(col, 0.25));
    }
  }
  const share = (xs: SimOut[], ok: (s: SimOut) => boolean) => (xs.length ? xs.filter(ok).length / xs.length : 1);
  const freedomMonths = Math.max(1, f.t.end - Math.max(f.t.freedom, f.t.start));
  return {
    runs,
    needsLast: share(needs, (s) => s.lasted),
    cutShare: all.length ? all.reduce((s, x) => s + x.cutMonths, 0) / all.length / freedomMonths : 0,
    p10,
    p50,
    p90,
    markets: all.length ? marketsOf(laid, req, onPlan, p25, layerRun, flexFor) : null,
  };
}

/** The ranking, the two picks and the dot grid; `layerRun` replays every history with a layer set funded. */
function marketsOf(
  laid: Laid,
  req: Requirement,
  onPlan: OnPlan,
  p25: number[],
  layerRun: (mask: number) => { f: Flows; out: SimOut[]; leave: number },
  flexFor: (fm: Flows) => Flex | undefined,
): MarketAnswer {
  const { plan, f } = laid;
  const contribution = plan.savings.monthlyContribution;
  const n = Math.max(0, f.t.end - f.t.start);
  const steps = answerSteps(plan.cutOrder);
  const stepRuns = steps.map((s) => layerRun(s.mask));
  const R = stepRuns[0].out.length;
  /** Funded to the end, untrimmed, and (once what you leave counts) with that much left. */
  const reaches = (o: SimOut, s: Step, leave: number) => o.lasted && o.cutMonths === 0 && (!s.leave || o.end >= leave * 0.999);
  const coreStep: Step = { layer: "want", mask: WANTS, leave: true };
  const coreRun = layerRun(WANTS);
  const coreOk = (run: number) => reaches(coreRun.out[run], coreStep, coreRun.leave);

  // How many layers each history funds, and what it has left after the last of them (or, if not even needs, how long the money lasts).
  const stage = new Uint8Array(R);
  const slack = new Float64Array(R);
  let needsHeld = 0;
  let coreHeld = 0;
  for (let r = 0; r < R; r++) {
    let s = 0;
    while (s < steps.length && reaches(stepRuns[s].out[r], steps[s], stepRuns[s].leave)) s++;
    stage[r] = s;
    slack[r] = s === 0 ? -(n - Math.max(0, stepRuns[0].out[r].shortAt)) : stepRuns[s - 1].out[r].end;
    if (s > 0) needsHeld++;
    if (coreOk(r)) coreHeld++;
  }
  const order = Array.from({ length: R }, (_, i) => i).sort((a, b) => stage[a] - stage[b] || slack[a] - slack[b] || a - b);
  const D = Math.min(100, R);
  const dotOf = (position: number) => Math.min(D - 1, Math.floor(((position + 0.5) * D) / R));
  const reached = (run: number): AnswerLayer | null => (stage[run] > 0 ? steps[stage[run] - 1].layer : null);

  const leaves = plannedLeave(plan, req) > 0;
  const claims = answerClaims(plan, steps, leaves);
  const planned = new Map(onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));

  /** The first month a run couldn't pay for what it was asked to, or trimmed it; the last month when only what you leave fell short. */
  const biteMonth = (o: SimOut): Month => {
    const months = [o.shortAt, o.trimAt].filter((k) => k >= 0);
    return f.t.start + (months.length ? Math.min(...months) : n - 1);
  };

  const pick = (position: number): MarketPick => {
    const run = order[position];
    const s = stage[run];
    // The money goes as far down the list as it does on the plan, in this history.
    const pays = payDown(laid, steps, (g, st, p) => {
      const o = simulate(p, g, contribution, 1, false, flexFor(g), run)[0];
      return { ok: reaches(o, st, leaveAmount(p, g, req.nestEgg)), end: o.end, info: o };
    });
    const { f: fm, end, stopped } = pays;
    const paidFor = pays.laid.plan;
    const paid = new Set(fm.items.map((i) => i.id));
    const needed = leaveAmount(paidFor, fm, req.nestEgg);
    const kept = s > 0 && (steps.slice(0, pays.stage).some((st) => st.layer === "legacy") || needed <= 0) ? 1 : s > 0 ? clamp01(Math.max(0, end) / needed) : 0;
    const funding = claims.map(
      (c): Funding => ({
        kind: c.kind,
        id: c.id,
        name: c.name,
        layer: c.layer,
        funded: c.kind === "leave" ? kept : Number(s > 0 && paid.has(c.id)),
      }),
    );
    const cuttable = funding.filter((x) => x.layer !== "needs");
    const total = plan.legacy.mode === "target" ? end + (plan.legacy.countAssets ? fm.assetsLeft : 0) + fm.insuranceLeft : end;
    return {
      run,
      dot: dotOf(position),
      reached: reached(run),
      needs: s > 0,
      core: coreOk(run),
      funding,
      cuts: cuttable.filter((x) => x.funded < 1).reverse(),
      adds: cuttable.filter((x) => x.funded >= 1 && (planned.get(x.id) ?? 0) < 1),
      leave: leaves ? { amount: total, planned: plannedLeave(plan, req), funded: kept } : null,
      cutsFrom: stopped ? Math.min(biteMonth(stopped), ...stepRuns.flatMap((sr, i) => (i > s && !reaches(sr.out[run], steps[i], sr.leave) ? [biteMonth(sr.out[run])] : []))) : null,
      needsFrom: stepRuns[0].out[run].shortAt >= 0 ? f.t.start + stepRuns[0].out[run].shortAt : null,
      path: Array.from(simulate(paidFor, fm, contribution, 1, true, flexFor(fm), run)[0].yearEnds!),
    };
  };

  const at = (q: number) => Math.round(q * (R - 1));
  const worse = pick(at(0.1));
  const better = pick(at(0.75));
  const dotAt = (i: number): MarketDot => {
    const run = order[Math.min(R - 1, Math.floor(((i + 0.5) * R) / D))];
    return { run, reached: reached(run), core: coreOk(run) };
  };
  const dots = Array.from({ length: D }, (_, i) => dotAt(i));
  for (const p of [worse, better]) dots[p.dot] = { run: p.run, reached: p.reached, core: p.core };

  // The planned path takes the place in the ranking its own steady path would: same layers funded, same measure of what's left.
  let planStage = 0;
  let planSlack = 0;
  for (const [i, s] of steps.entries()) {
    const sp = steadyPath(plan, stepRuns[i].f, contribution);
    if (!(sp.shortAt < 0 && (!s.leave || sp.end >= stepRuns[i].leave * 0.999))) break;
    planStage = i + 1;
    planSlack = sp.end;
  }
  if (planStage === 0) planSlack = -(n - Math.max(0, steadyPath(plan, stepRuns[0].f, contribution).shortAt));
  let below = 0;
  for (let r = 0; r < R; r++) if (stage[r] < planStage || (stage[r] === planStage && slack[r] < planSlack)) below++;

  // The warning line: a quarter of the runs that spend what the plan funds fall below p25 in a year, held between the worse market and the plan.
  const noLess = onPlan.path.map((x) => Math.max(0, x));
  const line = p25.map((q, i) => Math.min(noLess[i], Math.max(worse.path[i], q)));
  const firstYear = yearOfMonth(f.t.start);
  let year = -1;
  // Only a year whose line sits clearly under the plan warns of anything: a household on its plan must never be told it is off it.
  const from = f.t.freedom <= f.t.start ? 2 : yearOfMonth(f.t.freedom) - firstYear + 1;
  for (let i = from; i < line.length; i++) if (noLess[i] > 0 && line[i] < noLess[i] * (1 - SEPARATED)) {
    year = i;
    break;
  }

  return {
    runs: R,
    coreHolds: coreHeld / R,
    needsHold: needsHeld / R,
    worse,
    better,
    dots,
    plannedDot: Math.min(D - 1, Math.floor((D * below) / R)),
    warning: { line, callout: year >= 0 ? { year: firstYear + year, amount: line[year] } : null },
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

/** A year on the planned path, with its cuts applied: the balance never goes below zero, and what couldn't be paid is `short`. */
export interface PlanYearRow extends YearRow {
  /** The part of `goalSpending` that is built-in costs. */
  builtIn: number;
  /** The part of `withdrawals` that goes to tax. */
  tax: number;
  short: number;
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
  /** The freedom answer on the planned path: coverage of the core and of each layer and goal. See "answer". */
  onPlan: OnPlan;
  /** Everything freedom costs, line by line; see CostLine. */
  costs: CostLine[];
  /** Average yearly cost of freedom: goals, built-in costs and tax, before income. */
  averageAnnualCost: number;
  odds: Odds;
  events: PlanEvent[];
  years: YearRow[];
  /** The steady path's balance at the end of each month from today, today's dollars; only when asked for. */
  monthly?: Float64Array;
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
   * What heirs receive on the planned path with its cuts applied, today's dollars: savings left after the tax heirs pay
   * on pre-tax accounts and HSAs, plus assets and insurance, less state estate or inheritance tax.
   * The one "to heirs" figure every page shows.
   */
  toHeirs: number;
  /** The part of `toHeirs` that is home, other assets and life insurance, before any state estate tax: not savings. */
  heirsProperty: number;
  /** The tax heirs pay on pre-tax accounts and HSAs behind `toHeirs`: the rate, whether worked out or typed, and what it rests on. */
  heirsTax: HeirsTax;
  /** Of every dollar taken out of savings over the plan, required withdrawals included, the share that goes to tax (the year-by-year tax plan). */
  taxRate: number;
}

function toHeirs(plan: Plan, today: Date, t: Timeline, end: number, f: Flows, ledger: TaxPlan): { amount: number; tax: HeirsTax } {
  const e = ledger.end;
  const preTax = e.preTax.reduce((a, x) => a + x, 0);
  const all = preTax + e.hsa + e.roth + e.taxable + e.cash;
  // The ledger's mix of account kinds, applied to the projection's balance (the same when the plan is funded); with none, all pre-tax.
  const [preTaxEnd, hsaEnd] = all > 0 ? [(end * preTax) / all, (end * e.hsa) / all] : [end, 0];
  const estate = end + f.assetsLeft + f.insuranceLeft;
  const last = t.end - 1;
  const death = stateRules(stateAt(plan, last), plan).estateTax(estate, Math.floor(last / 12), today.getFullYear(), plan.assumptions.inflation);
  const tax = heirsTax(plan, today, preTaxEnd, hsaEnd, last);
  return { amount: end - tax.rate * tax.inherited + f.assetsLeft + f.insuranceLeft - death, tax };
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
  /** Keep the balance at the end of every month too (`Result.monthly`). */
  monthly?: boolean;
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
  /** Today's savings and saving multiplied by this: the plan as it would be with more put away, to price the tax a funded plan pays. */
  fund?: number;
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
  const stopped = retireMonth(plan.people[firstIdx]);
  const began = stopped < t.start;
  const who = plan.people.length > 1 ? `: ${nameOf(plan.people[firstIdx], firstIdx)} stopped working` : "";
  ev.push({ month: Math.max(t.freedom, t.start), kind: "freedom", label: began ? `In freedom since ${monthLabel(stopped)}${who}` : plan.people.length > 1 ? `Freedom begins: ${nameOf(plan.people[firstIdx], firstIdx)} stops working` : "Freedom begins" });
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
    // Income already being paid today isn't news.
    if (within(s) && (s > t.start || start >= t.start)) ev.push({ month: s, kind: "income", label: `${incomeLabel(i, plan.people)} begins, ${estimate(incomeInTodaysDollars(i, annual, start, s, t.start, plan.assumptions.inflation))} a year` });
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
  if (depletion !== null) ev.push({ month: depletion, kind: "depletion", label: "Money runs out" });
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
    const schedule = scheduleFor(at, today, t, { death });
    const f = withSchedule(buildFlows(at, t, death), schedule);
    const acc = accumulate(at, f, c);
    // The same pricing as the plan's own nest egg needed: a funded plan's tax while this saving still runs short.
    f.needTax = fundedTax(at, today, t, { death }, f, schedule, acc.balance);
    const nest = requirement(at, f).nestEgg;
    if (Math.abs(acc.balance - nest) <= 0.001 * Math.max(nest, 1) || (c === 0 && acc.balance >= nest)) {
      // Close enough to stop re-running the tax: step over what is still short, so saving this amount funds the plan.
      if (nest > acc.balance && acc.perDollar > 0) c += (nest - acc.balance) / acc.perDollar;
      break;
    }
    const next = solveRequiredMonthly(at, f, acc);
    if (next === null || next === c) break;
    c = next;
  }
  return c;
}

/** A plan laid out month by month: its flows with their tax, its cut-down versions, and what is saved by freedom. */
interface Laid {
  plan: Plan;
  f: Flows;
  cut: CutFlows;
  ledger: ReturnType<typeof taxPlan>;
  acc: ReturnType<typeof accumulate>;
  /** The same plan without these goals and the homes they buy, taxed as such. */
  without(gone: ReadonlySet<string>): Laid;
}

function layOut(plan: Plan, today: Date, t: Timeline, death: EarlyDeath | undefined): Laid {
  const f = buildFlows(plan, t, death);
  // The year-by-year tax plan: the tax charged each month (when worked out), the tax rate, and what heirs inherit.
  const ledger = taxPlan(plan, today, { death });
  const schedule = scheduleFor(plan, today, t, { death }, ledger);
  withSchedule(f, schedule);
  // Each cut-down version of the plan (needs only, each tier) is charged its own tax, worked out once per version.
  const taxed = new Map<string, Schedule | null>();
  const taxFor = (keep: (x: Tier) => boolean) => {
    const key = TIERS.map((x) => (keep(x) ? "1" : "0")).join("");
    if (!taxed.has(key)) taxed.set(key, scheduleFor(plan, today, t, { death, keep }));
    return taxed.get(key)!;
  };
  const acc = accumulate(plan, f, plan.savings.monthlyContribution);
  f.needTax = fundedTax(plan, today, t, { death }, f, schedule, acc.balance);
  const cut = cutFlows(f, taxFor, (g, keep, s) => {
    g.needTax = fundedTax(plan, today, t, { death, keep }, g, s, acc.balance);
  });
  const lesser = new Map<string, Laid>();
  return {
    plan,
    f,
    cut,
    ledger,
    acc,
    without(gone) {
      const key = [...gone].join();
      let x = lesser.get(key);
      if (!x) {
        x = layOut({ ...plan, goals: plan.goals.filter((g) => !gone.has(g.id)), assets: plan.assets.filter((a) => !a.purchaseGoal || !gone.has(a.purchaseGoal)) }, today, t, death);
        lesser.set(key, x);
      }
      return x;
    },
  };
}

export function project(input: Plan, options: ProjectOptions): Result {
  const today = options.today;
  const runs = options.runs ?? 1000;
  const death = options.earlyDeath;
  const plan = death ? withEarlyDeath(input, death) : input;
  const t = timelineFor(plan, today, freedomMonth(plan));
  const laid = layOut(plan, today, t, death);
  const { f, ledger, acc } = laid;
  const req = requirement(plan, f);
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
      priority: (purchaseOf(plan, g) ?? g).priority,
      annualAtFreedom: recurringAtFreedom[gi],
      beforeFreedom: before,
      nestEggShare: pvNet(goalItems[gi].flows) * grossUp * scale,
    };
  });

  // The answer on your plan, in cut order; worked out when first read, and for the market histories.
  let planned: ReturnType<typeof onPlanAnswer> | undefined;
  const plannedOf = () => (planned ??= onPlanAnswer(laid, req));
  const onPlanOf = () => plannedOf().answer;
  // What heirs get follows the same path. The mix of accounts left is the whole plan's, or, when that runs out, the cut-down plan's.
  let heirs: ReturnType<typeof toHeirs> | undefined;
  const heirsOf = () => {
    if (heirs) return heirs;
    const { answer, flows, mask, plan: paid } = plannedOf();
    const e = ledger.end;
    const empty = e.preTax.reduce((a, x) => a + x, 0) + e.hsa + e.roth + e.taxable + e.cash < 1;
    const end = Math.max(0, answer.path.at(-1) ?? 0);
    return (heirs = toHeirs(plan, today, t, end, flows, empty && end > 0 ? taxPlan(paid, today, { death, keep: keepMask(mask) }) : ledger));
  };

  // Year-by-year steady path.
  const rPre = monthlyRate(returnBefore(plan));
  const years: YearRow[] = [];
  let balance = plan.savings.balance;
  let depletion: Month | null = null;
  let row: YearRow | null = null;
  const startYear = yearOfMonth(t.start);
  const monthly = options.monthly ? new Float64Array(Math.max(0, t.end - t.start)) : undefined;
  for (let m = t.start; m < t.end; m++) {
    const k = m - t.start;
    const y = yearOfMonth(m);
    if (!row || row.year !== y) {
      if (row) years.push(row);
      row = newRow(plan, y, m < t.freedom);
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
    if (monthly) monthly[k] = balance;
    row.endBalance = balance;
    row.endBalanceNominal = balance * Math.pow(1 + inflation, y - startYear + 1);
    row.assets = f.equity[k];
  }
  if (row) years.push(row);

  // The cost of freedom, line by line, priced as the nest egg is.
  const taxed = pricedTax(f);
  const goalsPVNet = f.items.reduce((a, i) => a + pvNet(i.flows), 0);
  const netTax = (flows: Float64Array) => {
    if (taxed) return freedomAverage(taxed);
    let s = 0;
    for (let m = t.freedom; m < t.end; m++) {
      const net = flows[m - t.start];
      if (net > 0) s += (net * tax) / (1 - tax);
    }
    return s / freedomYears;
  };
  const netFlows = new Float64Array(f.goalTotal.length);
  for (let k = 0; k < netFlows.length; k++) netFlows[k] = f.goalTotal[k] - f.incomeTotal[k];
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
      firstYear: taxed ? firstYear(taxed) : Math.max(0, firstYear(netFlows)) * (tax / (1 - tax)),
      nestEggShare: (taxed ? pvNet(taxed) : (goalsPVNet - incomePVNet - assetIncomePV) * (grossUp - 1)) * scale,
    },
    {
      id: "fees",
      label: `Investment fees (${rate(fees)} a year)`,
      group: "fees",
      // What this household's own savings pay, not what a fully funded nest egg would.
      get averageAnnual() {
        return onPlanOf().feesPerYear;
      },
      firstYear: Math.max(0, acc.balance) * fees,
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
      ? odds(laid, req, runs, true, onPlanOf())
      : { runs: 0, needsLast: NaN, cutShare: NaN, p10: [], p50: [], p90: [], markets: null };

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
    get onPlan() {
      return onPlanOf();
    },
    costs,
    averageAnnualCost,
    odds: o,
    events,
    years,
    ...(monthly && { monthly }),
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
    get toHeirs() {
      return heirsOf().amount;
    },
    get heirsProperty() {
      const { flows } = plannedOf();
      return flows.assetsLeft + flows.insuranceLeft;
    },
    get heirsTax() {
      return heirsOf().tax;
    },
    taxRate: ledger.taxShare,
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
  needsLast: number;
}

export interface LeverImpact {
  lever: Lever;
  metrics: Metrics;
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
        dFunded: (m.fundedRatio - base.fundedRatio) * 100,
        dRequiredMonthly: m.requiredMonthly !== null && base.requiredMonthly !== null ? m.requiredMonthly - base.requiredMonthly : null,
        dEarliest: m.earliestFreedom !== null && base.earliestFreedom !== null ? m.earliestFreedom - base.earliestFreedom : null,
      };
    })
    .sort((a, b) => b.dFunded - a.dFunded);
}
