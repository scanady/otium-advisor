import { ACCOUNT_KINDS, type Plan, type TaxBucket } from "./plan.ts";
import { ageAt, deathMonth, monthOf, taxFlows, type Scenario } from "./engine.ts";
import { bracketTop, federalTax, irmaa, rmdAge, rmdDivisor, standardDeduction, type FilingStatus } from "./tax.ts";
import { stateAt, stateRules } from "./states/index.ts";
import { money, percent } from "./format.ts";
import { freedomMarkets } from "./investing.ts";

/*
 * The plan month by month with savings kept by how they're taxed: pre-tax (each person's own),
 * Roth, brokerage, cash and HSA. Savings move on the projection's own timing and returns, so the
 * two agree. Each calendar year it works out what has to come out to pay for the plan, takes
 * required withdrawals (from the prior year-end balance), converts to Roth if the household chose
 * to (only into room the year's withdrawals leave in the bracket), draws the rest in the chosen
 * order, and charges federal tax, state tax, Medicare's income-related premiums and penalties
 * (10% on pre-tax money before 59½, 20% on HSA money not spent on health before 65), paying those
 * too, through the year.
 *
 * What it gives the rest of the app: the tax each month for the projection to charge (taxCost),
 * the share of every dollar withdrawn that goes to tax, and what's left in each kind of account.
 *
 * Simplified: brokerage is half gain when sold (no record of what you paid), and what you paid is
 * kept in today's dollars so inflation gains are taxed; dividends and interest aren't taxed as
 * they're earned; Roth money is reachable any time; the rule of 55 isn't applied (see the bridge
 * decision); take-home pay stands in for wages when filling brackets.
 */

/**
 * Most heirs who aren't a spouse must empty an inherited pre-tax account by the end of the tenth year after the death
 * (IRC §401(a)(9)(H); IRS Pub. 590-B, "Beneficiary" rules for deaths after 2019), which stacks the withdrawals on their own income.
 */
const HEIRS_YEARS = 10;

/** The tax heirs pay on pre-tax accounts and HSAs, and what it rests on. */
export interface HeirsTax {
  /** The share of what's inherited, pre-tax and HSA, that goes to heirs' income tax: `worked` unless the household typed its own. */
  rate: number;
  /** The rate worked out from the plan (0 when nothing is inherited), whether or not it is the one used. */
  worked: number;
  /** True when `rate` is the worked-out one, false when the household typed its own. */
  auto: boolean;
  /** Pre-tax accounts and HSAs left at the last death, today's dollars: what the rate applies to. */
  inherited: number;
  /** How many heirs share it, and each one's own income a year before tax. */
  heirs: number;
  income: number;
}

/**
 * The share of what the savings leave in pre-tax accounts and HSAs (`preTax`, `hsa`, as they stand at `lastMonth`, the month of
 * the last death) that goes to heirs' income tax. Worked out: each of `heirCount` heirs takes an even share of the pre-tax
 * balance out over ten years on top of their own taxable income (`heirIncome`), and an even share of the HSA, taxable in full to a
 * non-spouse heir (IRC §223(f)(8)(B)), in the year of the death; federal tax at a single filer's brackets (today's, in today's
 * dollars), plus the state tax of the home state at the last death. The balance is taken as it stands at the death, with no
 * growth over the ten years. Roth money passes untaxed. The household's own rate (heirsRateAuto off) replaces it.
 */
export function heirsTax(plan: Plan, today: Date, preTax: number, hsa: number, lastMonth: number): HeirsTax {
  const t = plan.tax;
  const inherited = Math.max(0, preTax) + Math.max(0, hsa);
  const heirs = Math.max(1, Math.round(t.heirCount));
  const income = Math.max(0, t.heirIncome);
  let worked = 0;
  if (inherited > 0) {
    const baseYear = today.getFullYear();
    const inflation = plan.assumptions.inflation;
    // Their own adjusted gross income is the taxable income plus the standard deduction, so the deduction is used up before the inheritance is added.
    const wages = income + standardDeduction("single", 0, baseYear);
    const federal = (extra: number) => federalTax({ status: "single", year: baseYear, baseYear, inflation, ordinary: wages + extra, socialSecurity: 0, gains: 0, aged: 0 }).tax;
    const rules = stateRules(stateAt(plan, lastMonth), plan);
    const died = Math.floor(lastMonth / 12);
    const state = (year: number, extra: number) => rules.incomeTax({ year, baseYear, inflation, status: "single", agi: wages + extra, taxableSocialSecurity: 0, gains: 0, retirement: extra, pensions: 0, wages, ages: [] });
    const spread = Math.max(0, preTax) / heirs / HEIRS_YEARS;
    const lump = Math.max(0, hsa) / heirs;
    // One heir's extra tax: the HSA in the year of death, then a tenth of the pre-tax balance in each of the ten years after.
    let owed = federal(lump) - federal(0) + state(died, lump) - state(died, 0);
    const federalYear = federal(spread) - federal(0);
    for (let k = 1; k <= HEIRS_YEARS; k++) owed += federalYear + state(died + k, spread) - state(died + k, 0);
    worked = Math.min(1, (owed * heirs) / inherited);
  }
  return { rate: t.heirsRateAuto ? worked : t.heirsRate, worked, auto: t.heirsRateAuto, inherited, heirs, income };
}

const HEIR_WORDS = ["", "One heir", "Two heirs", "Three heirs", "Four heirs", "Five heirs", "Six heirs"];

/** What the worked-out rate rests on, in words: "Two heirs with about $100,000 of their own taxable income each, emptying it over ten years: about 24% goes to tax." */
export function heirsTaxWords(h: HeirsTax): string {
  if (h.inherited <= 0) return "Nothing is left in pre-tax accounts or an HSA at the end of the plan, so there is nothing for heirs to pay income tax on.";
  const who = HEIR_WORDS[h.heirs] ?? `${h.heirs} heirs`;
  return `${who} with about ${money(h.income)} of their own taxable income${h.heirs === 1 ? "" : " each"}, emptying it over ten years: about ${percent(h.worked)} goes to tax.`;
}

/**
 * What the other heirs save in tax when a charity's share (`charity`, 0 to 1, of everything left) is paid from pre-tax accounts
 * first instead of a share of each account: a charity owes no income tax on them. `left` is what heirs receive in all.
 */
export const charityFirst = (h: HeirsTax, charity: number, left: number): number => h.rate * Math.max(0, Math.min(h.inherited, charity * left) - charity * h.inherited);

/** A heirs' tax bill below this is not worth reorganising savings around. */
export const HEIRS_TAX_MATTERS = 25_000;
/** The federal brackets the plan can convert to Roth in, highest first (the withdrawal-order options). */
const CONVERT_BRACKETS = [0.24, 0.22, 0.12];
/** How far the heirs' rate must sit above a bracket before converting in it is worth saying: the heirs' rate carries state tax and rests on assumptions. */
const HEIRS_MARGIN = 0.03;

/**
 * What the heirs' tax comes to in dollars, and whether the household could move the money out for less: `bracket` is the
 * highest federal bracket to convert in that is still clearly under the heirs' rate, null when none is. `worth` is both a
 * bill that matters and such a bracket. The household's own state tax on a conversion is not counted here; the
 * withdrawal-order decision prices that.
 */
export function heirsStanding(h: HeirsTax): { tax: number; material: boolean; bracket: number | null; worth: boolean } {
  const tax = h.inherited * h.rate;
  const material = tax >= HEIRS_TAX_MATTERS;
  const bracket = CONVERT_BRACKETS.find((b) => h.rate >= b + HEIRS_MARGIN) ?? null;
  return { tax, material, bracket, worth: material && bracket !== null };
}

/** Brokerage withdrawals: the share that's gain, without a record of what you paid. */
const GAIN_SHARE = 0.5;
const EARLY_PENALTY = 0.1;
/** IRC §223(f)(4): HSA money not spent on health before 65 is taxed and charged 20%. */
const HSA_PENALTY = 0.2;

export interface Balances {
  preTax: number[];
  roth: number;
  taxable: number;
  /** What you paid for what's in brokerage. */
  basis: number;
  cash: number;
  hsa: number;
}

export interface TaxYearRow {
  year: number;
  ages: number[];
  status: FilingStatus;
  /** Home state that year (code). */
  home: string;
  /** Social Security, pensions and other income, and pay. */
  income: number;
  /** What savings had to pay this year before tax. */
  need: number;
  /** Tax actually paid this year: federal, state, income-related Medicare premiums and penalties. */
  cost: number;
  /** Taken from each kind of account to pay for the year, tax included. */
  fromPreTax: number;
  fromRoth: number;
  fromTaxable: number;
  fromCash: number;
  fromHsa: number;
  /** Required withdrawals (part of fromPreTax or reinvested). */
  rmd: number;
  converted: number;
  federal: number;
  state: number;
  irmaa: number;
  penalty: number;
  /** Federal bracket on the last dollar of ordinary income. */
  bracket: number;
  agi: number;
  /** Savings at the end of the year, all kinds. */
  balance: number;
  /** Money the plan needed and savings couldn't pay. */
  short: number;
}

export interface TaxPlan {
  years: TaxYearRow[];
  /** Tax paid over the whole plan, from today, today's dollars. */
  lifetimeTax: number;
  /** Tax over what savings paid out to spend, tax included: the flat rate that would raise the same tax. Not a share of withdrawals: tax on required withdrawals nobody spends counts above the line only. */
  effectiveRate: number;
  /** Of every dollar taken out of savings, spent or not, the share that goes to tax: the rate to show. */
  taxShare: number;
  converted: number;
  end: Balances;
  /** What the savings leave heirs after the tax they'd pay on pre-tax accounts and HSAs. */
  heirs: number;
  /** The tax heirs pay on pre-tax accounts and HSAs, and what it rests on. */
  heirsTax: HeirsTax;
  /** First month (months since year 0) of `taxCost`. */
  start: number;
  /**
   * Tax for the projection to charge each month, aligned with its timeline: what the ledger paid,
   * and for months savings couldn't cover, the last fully paid year's rate on what was needed.
   */
  taxCost: Float64Array;
  /** The part of taxCost that is tax on Roth conversions, by month (scales with savings in market histories). */
  conversionCost: Float64Array;
}

const total = (b: Balances) => b.preTax.reduce((a, x) => a + x, 0) + b.roth + b.taxable + b.cash + b.hsa;

/** Today's savings by how they're taxed; pre-tax split by owner (evenly when unknown). */
export function startingBalances(plan: Plan): Balances {
  const n = Math.max(1, plan.people.length);
  const b: Balances = { preTax: plan.people.map(() => 0), roth: 0, taxable: 0, basis: 0, cash: 0, hsa: 0 };
  const s = plan.savings;
  const addPreTax = (owner: number | "joint", amount: number) => {
    if (owner === "joint") b.preTax.forEach((_, i) => (b.preTax[i] += amount / n));
    else b.preTax[Math.min(owner, n - 1)] += amount;
  };
  const add = (bucket: TaxBucket, owner: number | "joint", amount: number) => {
    if (bucket === "pre-tax") addPreTax(owner, amount);
    else if (bucket === "taxable") {
      b.taxable += amount;
      b.basis += amount * (1 - GAIN_SHARE);
    } else b[bucket] += amount;
  };
  if (s.detail === "accounts") for (const a of s.accounts) add(ACCOUNT_KINDS[a.kind].bucket, a.owner, a.balance);
  else if (s.detail === "groups") {
    add("pre-tax", "joint", s.groups.retirement);
    add("taxable", "joint", s.groups.brokerage);
    add("cash", "joint", s.groups.cash);
  } else add("pre-tax", "joint", s.balance);
  return b;
}

/**
 * Each month's saving by where it goes: shares of the total that land in each kind of account. The shares are of what
 * the accounts take in now, so they always add to one: a plan asked to save more than its accounts show (the saving
 * needed, a what-if) sends the extra where saving goes today, or to the first account when nothing goes anywhere yet,
 * the same rule `withMonthlySaving` applies. Counting them against the plan's total instead let a bigger total vanish
 * from the tax plan's balances.
 */
function savingMix(plan: Plan): { preTax: number[]; roth: number; taxable: number; cash: number; hsa: number } {
  const n = Math.max(1, plan.people.length);
  const s = plan.savings;
  const mix = { preTax: plan.people.map(() => 0), roth: 0, taxable: 0, cash: 0, hsa: 0 };
  if (s.detail !== "accounts") {
    mix.preTax = mix.preTax.map(() => 1 / n);
    return mix;
  }
  const taken = s.accounts.reduce((sum, a) => sum + a.monthlyContribution + a.employerMatch, 0);
  s.accounts.forEach((a, i) => {
    const share = taken > 0 ? (a.monthlyContribution + a.employerMatch) / taken : i === 0 ? 1 : 0;
    const bucket = ACCOUNT_KINDS[a.kind].bucket;
    if (bucket === "pre-tax") {
      if (a.owner === "joint") mix.preTax = mix.preTax.map((x) => x + share / n);
      else mix.preTax[Math.min(a.owner, n - 1)] += share;
    } else mix[bucket] += share;
  });
  return mix;
}

/** One month's flows, as the projection sees them. */
interface MonthFlow {
  /** Month index (months since year 0). */
  m: number;
  before: boolean;
  /** Spending less income: what savings pay this month (negative: a surplus that's saved). */
  need: number;
  socialSecurity: number;
  ordinary: number;
  rental: number;
  pay: number;
  health: number;
  lumpPreTax: number;
  lumpAfterTax: number;
  contribution: number;
}

interface Year {
  year: number;
  months: MonthFlow[];
}

/** Who owns HSA money: account owners, or both of you for joint accounts and a single total. */
function hsaOwnersOf(plan: Plan): number[] {
  const all = plan.people.map((_, i) => i);
  if (plan.savings.detail !== "accounts") return all;
  const owners = plan.savings.accounts.filter((a) => a.kind === "hsa").map((a) => a.owner);
  if (!owners.length || owners.includes("joint")) return all;
  return [...new Set(owners as number[])];
}

function yearsOf(plan: Plan, today: Date, scenario: Scenario): { years: Year[]; start: number; end: number } {
  const f = taxFlows(plan, today, scenario);
  const { t } = f;
  const out = new Map<number, Year>();
  for (let k = 0; k < t.end - t.start; k++) {
    const m = t.start + k;
    const before = m < t.freedom;
    // Income counts from freedom, as in the projection; before then pay covers life.
    const ss = before ? 0 : f.socialSecurity[k];
    const ordinary = before ? 0 : f.ordinary[k];
    const pay = before ? 0 : f.pay[k];
    const flow: MonthFlow = {
      m,
      before,
      need: f.spending[k] - ss - ordinary - pay,
      socialSecurity: ss,
      ordinary,
      rental: before ? 0 : f.rental[k],
      pay,
      health: f.health[k],
      lumpPreTax: f.lumpPreTax[k],
      lumpAfterTax: f.lumpAfterTax[k],
      // Saving that stops at a death before freedom never goes in; it isn't a withdrawal.
      contribution: Math.max(0, plan.savings.monthlyContribution * (before ? 1 : f.carry[k]) - f.lostSaving[k]) * (scenario.fund ?? 1),
    };
    const year = Math.floor(m / 12);
    const y = out.get(year) ?? { year, months: [] };
    y.months.push(flow);
    out.set(year, y);
  }
  return { years: [...out.values()], start: t.start, end: t.end };
}

/** What one year takes from each kind of account, before it's spread over the months. */
interface Draw {
  /** Required withdrawals spent on the year's needs. */
  rmd: number;
  /** HSA money spent on health costs: tax-free. */
  hsaMedical: number;
  cash: number;
  taxable: number;
  preTax: number[];
  roth: number;
  /** HSA money spent on anything else: taxed as income. */
  hsaOther: number;
  short: number;
}

const drawTotal = (d: Draw) => d.rmd + d.hsaMedical + d.cash + d.taxable + d.preTax.reduce((s, x) => s + x, 0) + d.roth + d.hsaOther;

/**
 * The plan's tax, year by year, under its own strategy (plan.tax). Savings move month by month on
 * the projection's own timing and returns, so the two agree; tax is worked out for each calendar
 * year and paid through the year with the withdrawals.
 */
export function taxPlan(plan: Plan, today: Date, scenario: Scenario = {}): TaxPlan {
  const { years, start, end } = yearsOf(plan, today, scenario);
  const a = plan.assumptions;
  const fees = a.fees ?? 0;
  const rBefore = Math.pow(1 + a.returnBefore - fees, 1 / 12) - 1;
  const rAfter = Math.pow(1 + freedomMarkets(plan).ret - fees, 1 / 12) - 1;
  const deflateBasis = Math.pow(1 + a.inflation, 1 / 12);
  const baseYear = today.getFullYear();
  const mix = savingMix(plan);
  const b = startingBalances(plan);
  const fund = scenario.fund ?? 1;
  if (fund !== 1) {
    b.preTax = b.preTax.map((x) => x * fund);
    for (const key of ["roth", "taxable", "basis", "cash", "hsa"] as const) b[key] *= fund;
  }
  const people = plan.people;
  const hsaOwners = hsaOwnersOf(plan);
  const { order, convertTo, taxableNow } = plan.tax;
  const marketplace = !!plan.baseline.find((x) => x.id === "health-before-medicare" && x.enabled && x.amount > 0);
  const rows: TaxYearRow[] = [];
  // Each past year's MAGI and filing status. Medicare's premium in year Y reads the Y-2 return, so the Y-2 status sets the thresholds
  // (SSA POMS HI 01101.010 / HI 01101.020): a survivor is billed on joint thresholds while the Y-2 return was joint.
  const magiHistory: { magi: number; status: FilingStatus }[] = [];
  const paidCost = new Float64Array(Math.max(0, end - start));
  const conversionCost = new Float64Array(Math.max(0, end - start));
  const shortNeed = new Float64Array(Math.max(0, end - start));
  let lifetimeTax = 0;
  let needPaid = 0;
  let reinvested = 0;
  let converted = 0;

  for (const y of years) {
    const n = y.months.length;
    const endMonth = monthOf(y.year, 12);
    const alive = people.map((p) => deathMonth(p) > monthOf(y.year, 1));
    const living = alive.filter(Boolean).length;
    const firstAlive = Math.max(0, alive.findIndex(Boolean));
    // A spouse's pre-tax savings roll to the survivor.
    people.forEach((_, i) => {
      if (!alive[i] && b.preTax[i] > 0) {
        const heir = alive.findIndex(Boolean);
        if (heir >= 0) b.preTax[heir] += b.preTax[i];
        else b.taxable += b.preTax[i] * (1 - heirsTax(plan, today, b.preTax[i], 0, monthOf(y.year, 1)).rate);
        b.preTax[i] = 0;
      }
    });
    const status: FilingStatus = living >= 2 ? "joint" : "single";
    const ages = people.map((p) => Math.floor(ageAt(p, endMonth)));
    const aged = people.filter((p, i) => alive[i] && ageAt(p, endMonth) >= 65).length;
    const home = stateAt(plan, monthOf(y.year, 7));
    const rules = stateRules(home, plan);
    const livingAges = people.filter((_, i) => alive[i]).map((p) => ageAt(p, endMonth));
    const stateBase = { year: y.year, baseYear, inflation: a.inflation, status, ages: livingAges, taxableSocialSecurity: 0, gains: 0, retirement: 0, pensions: 0 };
    // Share of the year's withdrawals made while each person is under 59½, and while anyone is under 65 (penalties).
    const spendTotal = y.months.reduce((s, f) => s + Math.max(0, f.need), 0);
    const whileUnder = (test: (m: number) => boolean) => (spendTotal > 0 ? y.months.reduce((s, f) => s + (test(f.m) ? Math.max(0, f.need) : 0), 0) / spendTotal : 0);
    const under59 = people.map((p) => whileUnder((m) => ageAt(p, m) < 59.5));
    // The HSA's 20% applies while its owner is under 65; a joint or unknown owner means either of you.
    const under65 = whileUnder((m) => hsaOwners.some((i) => alive[i] && ageAt(people[i], m) < 65));

    const sum = (key: keyof MonthFlow) => y.months.reduce((s, f) => s + (f[key] as number), 0);
    const ss = sum("socialSecurity");
    const ordinaryIncome = sum("ordinary");
    const rental = sum("rental");
    const pay = sum("pay");
    const health = sum("health");
    const need = y.months.reduce((s, f) => s + Math.max(0, f.need), 0);
    const contributions = sum("contribution");
    const saving = y.months.every((f) => f.before);
    // Person-years on Medicare this year: it starts the month someone turns 65 (as the plan's own Medicare costs do) and ends at death.
    let medicareYears = 0;
    people.forEach((p, i) => {
      for (let month = 1; month <= 12; month++) {
        const m = monthOf(y.year, month);
        if (alive[i] && m < deathMonth(p) && ageAt(p, m) >= 65) medicareYears += 1 / 12;
      }
    });
    const onMarketplace = marketplace && y.months.some((f) => !f.before && people.some((p, i) => alive[i] && ageAt(p, f.m) < 65));

    // Required withdrawals come from the prior year-end balance.
    // A living spouse is taken to be the sole beneficiary, so one more than 10 years younger moves the owner to the joint table.
    const rmds = people.map((p, i) => {
      if (!alive[i] || ages[i] < rmdAge(p.birthYear) || !(b.preTax[i] > 0)) return 0;
      const spouse = people.findIndex((_, k) => k !== i && alive[k]);
      return b.preTax[i] / (rmdDivisor(ages[i], spouse >= 0 ? ages[spouse] : undefined) || 1);
    });
    const rmd = rmds.reduce((s, x) => s + x, 0);

    // What can be drawn this year: start-of-year balances plus this year's money in.
    const avail = {
      preTax: b.preTax.map((x, i) => x - rmds[i] + mix.preTax[i] * contributions + (i === firstAlive ? sum("lumpPreTax") : 0)),
      roth: b.roth + mix.roth * contributions,
      taxable: b.taxable + mix.taxable * contributions + sum("lumpAfterTax"),
      cash: b.cash + mix.cash * contributions,
      hsa: b.hsa + mix.hsa * contributions,
    };

    // Pay fills the brackets: before freedom it's unknown, so this year's taxable income is used if
    // given, for the share of the year still worked; after freedom, the pay of whoever still works.
    const workedShare = y.months.filter((f) => f.before).length / 12;
    const wages = workedShare * ((taxableNow ?? 0) + standardDeduction(status, aged, baseYear)) + pay;
    const baseOrdinary = ordinaryIncome + wages;
    const fedInput = { status, year: y.year, baseYear, inflation: a.inflation, aged };
    const baseTax = federalTax({ ...fedInput, ordinary: wages, socialSecurity: 0, gains: 0 });

    const takeFrom = (amount: number, conversion: number): Draw => {
      const d: Draw = { rmd: 0, hsaMedical: 0, cash: 0, taxable: 0, preTax: people.map(() => 0), roth: 0, hsaOther: 0, short: 0 };
      let left = amount;
      const take = (have: number) => {
        const x = Math.max(0, Math.min(have, left));
        left -= x;
        return x;
      };
      // Conversions leave pre-tax in proportion to what each of you holds.
      const preTotal = avail.preTax.reduce((s, x) => s + Math.max(0, x), 0);
      const pre = avail.preTax.map((x) => Math.max(0, x) - (preTotal > 0 ? (conversion * Math.max(0, x)) / preTotal : 0));
      d.rmd = take(rmd);
      d.hsaMedical = take(Math.min(avail.hsa, health));
      const hsaLeft = avail.hsa - d.hsaMedical;
      if (order === "proportional") {
        // HSA money is kept for health costs: drawn for anything else only once the rest is gone.
        const pool = avail.cash + avail.taxable + pre.reduce((s, x) => s + x, 0) + avail.roth;
        const f = pool > 0 ? Math.min(1, left / pool) : 0;
        d.cash = avail.cash * f;
        d.taxable = avail.taxable * f;
        d.preTax = pre.map((x) => x * f);
        d.roth = avail.roth * f;
        left = Math.max(0, left - pool * f);
        d.hsaOther = take(hsaLeft);
      } else {
        // Cash, brokerage, pre-tax (oldest first: no penalty past 59½), Roth, then HSA for anything else.
        d.cash = take(avail.cash);
        d.taxable = take(avail.taxable);
        for (const i of people.map((_, k) => k).sort((p, q) => ages[q] - ages[p])) d.preTax[i] = take(pre[i]);
        d.roth = take(avail.roth);
        d.hsaOther = take(hsaLeft);
      }
      d.short = left;
      return d;
    };

    const gainShare = (taxable: number) => (avail.taxable > 0 ? taxable * Math.max(0, 1 - b.basis / Math.max(b.taxable, 1)) : 0);
    const incomeOf = (d: Draw, conversion: number) => baseOrdinary + rmd + d.preTax.reduce((s, x) => s + x, 0) + conversion + d.hsaOther;
    const taxesOn = (d: Draw, conversion: number) => {
      const fromPre = d.preTax.reduce((s, x) => s + x, 0);
      const gains = gainShare(d.taxable);
      const fed = federalTax({ ...fedInput, ordinary: incomeOf(d, conversion), socialSecurity: ss, gains, investmentIncome: rental });
      const federal = Math.max(0, fed.tax - baseTax.tax);
      const wagesOnly = rules.incomeTax({ ...stateBase, agi: wages, wages });
      const state = Math.max(0, rules.incomeTax({ ...stateBase, agi: fed.agi, taxableSocialSecurity: fed.taxableSocialSecurity, gains, retirement: rmd + fromPre + conversion + d.hsaOther, pensions: ordinaryIncome, wages }) - wagesOnly);
      const penalty = d.preTax.reduce((s, x, i) => s + x * EARLY_PENALTY * under59[i], 0) + d.hsaOther * HSA_PENALTY * under65;
      const lookback = magiHistory[magiHistory.length - 2];
      const medicare = irmaa(lookback?.magi ?? 0, lookback?.status ?? status, medicareYears, baseYear);
      return { federal, state, penalty, irmaa: medicare, agi: fed.agi, bracket: fed.bracket, ordinaryTaxable: fed.ordinaryTaxable, cost: federal + state + penalty + medicare };
    };

    // The year's withdrawals pay for its needs and their own tax; a conversion fills only the room
    // left in the chosen bracket after those withdrawals. Solved together by iterating.
    let conversion = 0;
    let cost = 0;
    let draw = takeFrom(need, 0);
    for (let outer = 0; outer < 8; outer++) {
      for (let inner = 0; inner < 8; inner++) {
        draw = takeFrom(need + cost, conversion);
        const next = taxesOn(draw, conversion).cost;
        if (Math.abs(next - cost) < 1) break;
        cost = next;
      }
      // Conversions raise the income that sets marketplace premium help (IRC §36B), which can cost
      // more than the conversion saves; the plan doesn't convert while anyone relies on that cover.
      if (convertTo === null || saving || onMarketplace) break;
      const top = bracketTop(convertTo, status, baseYear);
      const room = Math.max(0, avail.preTax.reduce((s, x) => s + Math.max(0, x), 0) - draw.preTax.reduce((s, x) => s + x, 0));
      let lo = 0;
      let hi = room;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (federalTax({ ...fedInput, ordinary: incomeOf(draw, mid), socialSecurity: ss, gains: gainShare(draw.taxable), investmentIncome: rental }).ordinaryTaxable <= top) lo = mid;
        else hi = mid;
      }
      if (Math.abs(lo - conversion) < 1) {
        conversion = lo;
        break;
      }
      conversion = lo;
    }
    const taxes = taxesOn(draw, conversion);
    cost = taxes.cost;
    // The part of the year's tax that comes from converting: it scales with savings, so in a bad
    // market (less to convert) it shrinks; the projection's market histories use this.
    const conversionShare = conversion > 0 && cost > 0 ? Math.max(0, cost - taxesOn(draw, 0).cost) / cost : 0;

    // Year-start moves: required withdrawals out of pre-tax into a pool spent first, conversions to Roth.
    let pool = 0;
    rmds.forEach((x, i) => {
      b.preTax[i] -= x;
      pool += x;
    });
    if (conversion > 0) {
      const preTotal = b.preTax.reduce((s, x) => s + Math.max(0, x), 0);
      if (preTotal > 0) b.preTax = b.preTax.map((x) => x - (conversion * Math.max(0, x)) / preTotal);
      b.roth += conversion;
      converted += conversion;
    }

    // Spread the year over its months, on the projection's timing.
    const drawn = drawTotal(draw);
    const grossUp = need > 0 ? (need + cost) / need : 0;
    const extra = need > 0 ? 0 : cost / n;
    const shares = {
      pool: drawn > 0 ? draw.rmd / drawn : 0,
      hsa: drawn > 0 ? (draw.hsaMedical + draw.hsaOther) / drawn : 0,
      cash: drawn > 0 ? draw.cash / drawn : 0,
      taxable: drawn > 0 ? draw.taxable / drawn : 0,
      preTax: draw.preTax.map((x) => (drawn > 0 ? x / drawn : 0)),
      roth: drawn > 0 ? draw.roth / drawn : 0,
    };
    const out = { pool: 0, hsa: 0, cash: 0, taxable: 0, preTax: people.map(() => 0), roth: 0 };
    let yearShort = 0;
    let yearCost = 0;
    const withdraw = (amount: number): number => {
      // By the year's shares first, then whatever is left, in order.
      let left = amount;
      const upTo = (have: number, want: number) => Math.max(0, Math.min(have, want, left));
      const byShare = (key: "pool" | "hsa" | "cash" | "taxable" | "roth") => {
        const x = upTo(key === "pool" ? pool : b[key], amount * shares[key]);
        if (key === "pool") pool -= x;
        else if (key === "taxable") {
          b.basis -= b.taxable > 0 ? (x * b.basis) / b.taxable : 0;
          b.taxable -= x;
        } else b[key] -= x;
        out[key] += x;
        left -= x;
      };
      (["pool", "hsa", "cash", "taxable", "roth"] as const).forEach(byShare);
      shares.preTax.forEach((s, i) => {
        const x = upTo(b.preTax[i], amount * s);
        b.preTax[i] -= x;
        out.preTax[i] += x;
        left -= x;
      });
      for (const key of ["pool", "cash", "taxable", "preTax", "roth", "hsa"] as const) {
        if (left <= 1e-9) break;
        if (key === "preTax") {
          b.preTax.forEach((x, i) => {
            const t = Math.max(0, Math.min(x, left));
            b.preTax[i] -= t;
            out.preTax[i] += t;
            left -= t;
          });
        } else {
          const have = key === "pool" ? pool : b[key];
          const t = Math.max(0, Math.min(have, left));
          if (key === "pool") pool -= t;
          else if (key === "taxable") {
            b.basis -= b.taxable > 0 ? (t * b.basis) / b.taxable : 0;
            b.taxable -= t;
          } else b[key] -= t;
          out[key] += t;
          left -= t;
        }
      }
      return Math.max(0, left);
    };
    const grow = (r: number) => {
      b.preTax = b.preTax.map((x) => x * (1 + r));
      b.roth *= 1 + r;
      b.taxable *= 1 + r;
      b.cash *= 1 + r;
      b.hsa *= 1 + r;
      pool *= 1 + r;
      b.basis /= deflateBasis;
    };
    for (const f of y.months) {
      const k = f.m - start;
      // Before freedom the projection grows first and then adds the month's flows; from freedom, the reverse.
      if (f.before) grow(rBefore);
      mix.preTax.forEach((s, i) => (b.preTax[alive[i] ? i : firstAlive] += s * f.contribution));
      b.roth += mix.roth * f.contribution;
      b.taxable += mix.taxable * f.contribution + f.lumpAfterTax;
      b.basis += mix.taxable * f.contribution + f.lumpAfterTax;
      b.cash += mix.cash * f.contribution;
      b.hsa += mix.hsa * f.contribution;
      b.preTax[firstAlive] += f.lumpPreTax;
      const spend = Math.max(0, f.need);
      const owed = spend * grossUp + extra;
      const short = withdraw(owed);
      const paid = owed - short;
      // Unpaid money comes off the spending first; the tax is only owed on what was withdrawn.
      const paidSpend = Math.min(spend, paid / (grossUp || 1));
      paidCost[k] = Math.max(0, paid - paidSpend);
      conversionCost[k] = paidCost[k] * conversionShare;
      shortNeed[k] = Math.max(0, spend - paidSpend);
      yearShort += shortNeed[k];
      yearCost += paidCost[k];
      needPaid += paidSpend;
      if (f.need < 0) {
        b.taxable += -f.need;
        b.basis += -f.need;
      }
      if (!f.before) grow(rAfter);
    }
    // Required withdrawals not spent are reinvested in brokerage.
    reinvested += pool;
    b.taxable += pool;
    b.basis += pool;
    magiHistory.push({ magi: taxes.agi, status });
    lifetimeTax += yearCost;

    const paidShare = cost > 0 ? yearCost / cost : 0;
    rows.push({
      year: y.year,
      ages,
      status,
      home,
      income: ss + ordinaryIncome + pay,
      need,
      cost: yearCost,
      fromPreTax: out.preTax.reduce((s, x) => s + x, 0) + out.pool,
      fromRoth: out.roth,
      fromTaxable: out.taxable,
      fromCash: out.cash,
      fromHsa: out.hsa,
      rmd,
      converted: conversion,
      federal: taxes.federal * paidShare,
      state: taxes.state * paidShare,
      irmaa: taxes.irmaa * paidShare,
      penalty: taxes.penalty * paidShare,
      bracket: taxes.bracket,
      agi: taxes.agi,
      balance: total(b),
      short: yearShort,
    });
  }

  // The tax each month as the projection should charge it: what was paid, and for months the money
  // didn't stretch to, the last fully paid year's rate on what was needed (so the nest egg that
  // would pay for everything includes its tax).
  const taxCost = new Float64Array(paidCost.length);
  let rate = 0;
  for (const row of rows) if (row.need > 0 && row.short === 0) {
    rate = row.cost / (row.need + row.cost);
    break;
  }
  for (const row of rows) {
    if (row.need > 0 && row.short === 0) rate = row.cost / (row.need + row.cost);
    for (let m = Math.max(start, row.year * 12); m < Math.min(end, row.year * 12 + 12); m++) {
      const k = m - start;
      taxCost[k] = paidCost[k] + (shortNeed[k] > 0 && rate < 1 ? (shortNeed[k] * rate) / (1 - rate) : 0);
    }
  }

  const endBalances = { ...b, preTax: [...b.preTax] };
  const preTaxEnd = endBalances.preTax.reduce((s, x) => s + x, 0);
  const heirs = heirsTax(plan, today, preTaxEnd, endBalances.hsa, end - 1);
  return {
    years: rows,
    lifetimeTax,
    effectiveRate: needPaid + lifetimeTax > 0 ? lifetimeTax / (needPaid + lifetimeTax) : 0,
    taxShare: needPaid + lifetimeTax + reinvested > 0 ? lifetimeTax / (needPaid + lifetimeTax + reinvested) : 0,
    converted,
    end: endBalances,
    heirs: total(endBalances) - (preTaxEnd + endBalances.hsa) * heirs.rate,
    heirsTax: heirs,
    start,
    taxCost,
    conversionCost,
  };
}

/** The plan with its displayed withdrawal tax worked out by the tax plan, when that's automatic. */
export function withAutoTax(plan: Plan, today: Date): Plan {
  if (!plan.assumptions.withdrawalTaxAuto) return plan;
  const rate = Math.round(taxPlan(plan, today).effectiveRate * 1000) / 1000;
  return rate === plan.assumptions.withdrawalTax ? plan : { ...plan, assumptions: { ...plan.assumptions, withdrawalTax: rate } };
}
