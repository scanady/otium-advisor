import { ACCOUNT_KINDS, type Plan, type TaxBucket } from "./plan";
import { ageAt, deathMonth, monthOf, taxFlows } from "./engine";
import { bracketTop, federalTax, irmaa, rmdAge, rmdDivisor, standardDeduction, type FilingStatus } from "./tax";
import { stateAt, stateRules } from "./states";
import { freedomMarkets } from "./investing";

/*
 * The plan year by year with savings kept by how they're taxed: pre-tax (each person's own),
 * Roth, brokerage, cash and HSA. Each year it works out what has to come out to pay for the
 * plan, takes required withdrawals, converts to Roth if the household chose to, draws the rest
 * in the chosen order, and charges federal tax, state tax, Medicare's income-related premiums
 * and the 10% early-withdrawal penalty, paying those too. Steady returns, today's dollars.
 *
 * What it gives the rest of the app: the share of every dollar withdrawn that goes to tax
 * (the projection's withdrawal tax, when that's automatic), lifetime tax for comparing
 * strategies, and what's left in each kind of account for heirs.
 *
 * Simplified: brokerage is half gain when sold (no record of what you paid); dividends and
 * interest aren't taxed as they're earned; Roth money is reachable any time; the rule of 55 isn't
 * applied (see the bridge decision); take-home pay stands in for wages when filling brackets.
 */

/** What heirs pay on inherited pre-tax accounts, emptied within 10 years: an assumed ordinary rate. */
export const HEIRS_TAX = 0.2;
/** Brokerage withdrawals: the share that's gain, without a record of what you paid. */
const GAIN_SHARE = 0.5;
const EARLY_PENALTY = 0.1;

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
  /** Federal and state tax, income-related Medicare premiums and penalties from freedom on, today's dollars. */
  lifetimeTax: number;
  /** Of every dollar withdrawn in freedom, the share that goes to those. */
  effectiveRate: number;
  converted: number;
  end: Balances;
  /** What the savings leave heirs after the tax they'd pay on pre-tax accounts. */
  heirs: number;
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

/** Each month's saving by where it goes: shares of the total that land in each kind of account. */
function savingMix(plan: Plan): { preTax: number[]; roth: number; taxable: number; cash: number; hsa: number } {
  const n = Math.max(1, plan.people.length);
  const s = plan.savings;
  const mix = { preTax: plan.people.map(() => 0), roth: 0, taxable: 0, cash: 0, hsa: 0 };
  const totalIn = s.monthlyContribution || 1;
  if (s.detail !== "accounts") {
    mix.preTax = mix.preTax.map(() => 1 / n);
    return mix;
  }
  for (const a of s.accounts) {
    const share = (a.monthlyContribution + a.employerMatch) / totalIn;
    const bucket = ACCOUNT_KINDS[a.kind].bucket;
    if (bucket === "pre-tax") {
      if (a.owner === "joint") mix.preTax = mix.preTax.map((x) => x + share / n);
      else mix.preTax[Math.min(a.owner, n - 1)] += share;
    } else mix[bucket] += share;
  }
  return mix;
}

interface Year {
  year: number;
  /** Months of the year before freedom. */
  saving: boolean;
  spending: number;
  socialSecurity: number;
  ordinary: number;
  pay: number;
  lumpPreTax: number;
  lumpAfterTax: number;
  /** Saving that goes in this year. */
  contributions: number;
}

function yearsOf(plan: Plan, today: Date): Year[] {
  const f = taxFlows(plan, today);
  const { t } = f;
  const out = new Map<number, Year>();
  for (let k = 0; k < t.end - t.start; k++) {
    const m = t.start + k;
    const year = Math.floor(m / 12);
    let y = out.get(year);
    if (!y) {
      y = { year, saving: m < t.freedom, spending: 0, socialSecurity: 0, ordinary: 0, pay: 0, lumpPreTax: 0, lumpAfterTax: 0, contributions: 0 };
      out.set(year, y);
    }
    const before = m < t.freedom;
    y.spending += f.spending[k];
    // Income counts from freedom, as in the projection; before then pay covers life.
    if (!before) {
      y.socialSecurity += f.socialSecurity[k];
      y.ordinary += f.ordinary[k];
      y.pay += f.pay[k];
    }
    y.lumpPreTax += f.lumpPreTax[k];
    y.lumpAfterTax += f.lumpAfterTax[k];
    y.contributions += plan.savings.monthlyContribution * (before ? 1 : f.carry[k]);
  }
  return [...out.values()];
}

/** The plan's tax, year by year, under its own strategy (plan.tax). */
export function taxPlan(plan: Plan, today: Date = new Date()): TaxPlan {
  const years = yearsOf(plan, today);
  const a = plan.assumptions;
  const fees = a.fees ?? 0;
  const baseYear = today.getFullYear();
  const mix = savingMix(plan);
  const b = startingBalances(plan);
  const people = plan.people;
  const { order, convertTo, taxableNow } = plan.tax;
  const rows: TaxYearRow[] = [];
  const magiHistory: number[] = [];
  let lifetimeTax = 0;
  let netNeedTotal = 0;
  let converted = 0;

  for (const y of years) {
    const endMonth = monthOf(y.year, 12);
    const alive = people.map((p) => deathMonth(p) > monthOf(y.year, 1));
    const living = alive.filter(Boolean).length;
    // A spouse's pre-tax savings roll to the survivor.
    people.forEach((_, i) => {
      if (!alive[i] && b.preTax[i] > 0) {
        const heir = alive.findIndex(Boolean);
        if (heir >= 0) b.preTax[heir] += b.preTax[i];
        else b.taxable += b.preTax[i] * (1 - HEIRS_TAX);
        b.preTax[i] = 0;
      }
    });
    const status: FilingStatus = living >= 2 ? "joint" : "single";
    const ages = people.map((p) => Math.floor(ageAt(p, endMonth)));
    const aged = people.filter((p, i) => alive[i] && ageAt(p, endMonth) >= 65).length;
    const r = (y.saving ? a.returnBefore : freedomMarkets(plan).ret) - fees;
    const home = stateAt(plan, monthOf(y.year, 7));
    const rules = stateRules(home, plan);
    const livingAges = people.filter((_, i) => alive[i]).map((p) => ageAt(p, endMonth));
    const stateBase = { year: y.year, baseYear, inflation: a.inflation, status, ages: livingAges, taxableSocialSecurity: 0, gains: 0, retirement: 0, pensions: 0 };

    // Money in: saving, lump sums.
    mix.preTax.forEach((share, i) => (b.preTax[alive[i] ? i : Math.max(0, alive.findIndex(Boolean))] += share * y.contributions));
    b.roth += mix.roth * y.contributions;
    b.taxable += mix.taxable * y.contributions;
    b.basis += mix.taxable * y.contributions;
    b.cash += mix.cash * y.contributions;
    b.hsa += mix.hsa * y.contributions;
    b.preTax[Math.max(0, alive.findIndex(Boolean))] += y.lumpPreTax;
    b.taxable += y.lumpAfterTax;
    b.basis += y.lumpAfterTax;

    // Before freedom, pay is unknown but fills the brackets: use this year's taxable income if given.
    const wages = y.saving ? (taxableNow ?? 0) + standardDeduction(status, aged, baseYear) : y.pay;
    const baseOrdinary = y.ordinary + wages;
    const baseTax = federalTax({ status, year: y.year, baseYear, inflation: a.inflation, ordinary: wages, socialSecurity: 0, gains: 0, aged });
    const need = y.spending - y.socialSecurity - y.ordinary - y.pay;

    // Required withdrawals, and Roth conversion up to the chosen bracket.
    const rmds = people.map((p, i) => (alive[i] && ages[i] >= rmdAge(p.birthYear) && b.preTax[i] > 0 ? b.preTax[i] / (rmdDivisor(ages[i]) || 1) : 0));
    const rmd = rmds.reduce((s, x) => s + x, 0);

    const takeFrom = (draw: number, budget: Balances) => {
      // Order: cash, brokerage, pre-tax (oldest first: no penalty past 59½), HSA, Roth; or in proportion.
      const out = { cash: 0, taxable: 0, preTax: people.map(() => 0), hsa: 0, roth: 0 };
      let left = draw;
      const avail = {
        cash: budget.cash,
        taxable: budget.taxable,
        preTax: budget.preTax.map((x, i) => x - rmds[i]),
        hsa: budget.hsa,
        roth: budget.roth,
      };
      if (order === "proportional") {
        const pool = avail.cash + avail.taxable + avail.preTax.reduce((s, x) => s + Math.max(0, x), 0) + avail.hsa + avail.roth;
        if (pool <= 0) return { out, short: left };
        const f = Math.min(1, left / pool);
        out.cash = avail.cash * f;
        out.taxable = avail.taxable * f;
        out.preTax = avail.preTax.map((x) => Math.max(0, x) * f);
        out.hsa = avail.hsa * f;
        out.roth = avail.roth * f;
        return { out, short: Math.max(0, left - pool) };
      }
      const take = (have: number) => {
        const x = Math.max(0, Math.min(have, left));
        left -= x;
        return x;
      };
      out.cash = take(avail.cash);
      out.taxable = take(avail.taxable);
      const byAge = people.map((_, i) => i).sort((i, j) => ages[j] - ages[i]);
      for (const i of byAge) out.preTax[i] = take(avail.preTax[i]);
      out.hsa = take(avail.hsa);
      out.roth = take(avail.roth);
      return { out, short: left };
    };

    const taxesOn = (draw: ReturnType<typeof takeFrom>["out"], conversion: number) => {
      const fromPre = draw.preTax.reduce((s, x) => s + x, 0);
      const gains = draw.taxable * (1 - (b.taxable > 0 ? b.basis / b.taxable : 1));
      const ordinary = baseOrdinary + rmd + fromPre + conversion;
      const fed = federalTax({ status, year: y.year, baseYear, inflation: a.inflation, ordinary, socialSecurity: y.socialSecurity, gains, aged });
      const federal = Math.max(0, fed.tax - baseTax.tax);
      const wagesOnly = rules.incomeTax({ ...stateBase, agi: wages, wages });
      const state = Math.max(0, rules.incomeTax({ ...stateBase, agi: fed.agi, taxableSocialSecurity: fed.taxableSocialSecurity, gains, retirement: rmd + fromPre + conversion, pensions: y.ordinary, wages }) - wagesOnly);
      const penalty = draw.preTax.reduce((s, x, i) => s + (ageAt(people[i], endMonth) < 59.5 ? x * EARLY_PENALTY : 0), 0);
      const onMedicare = people.filter((p, i) => alive[i] && ageAt(p, endMonth) >= 65).length;
      const medicare = irmaa(magiHistory[magiHistory.length - 2] ?? 0, status, onMedicare, baseYear);
      return { federal, state, penalty, irmaa: medicare, agi: fed.agi, bracket: fed.bracket, cost: federal + state + penalty + medicare };
    };

    // How much to convert: fill ordinary taxable income to the top of the chosen bracket.
    let conversion = 0;
    const convertible = b.preTax.reduce((s, x) => s + x, 0) - rmd;
    if (convertTo !== null && !y.saving && convertible > 0) {
      const top = bracketTop(convertTo, status, baseYear);
      let lo = 0;
      let hi = convertible;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        const fed = federalTax({ status, year: y.year, baseYear, inflation: a.inflation, ordinary: baseOrdinary + rmd + mid, socialSecurity: y.socialSecurity, gains: 0, aged });
        if (fed.taxableIncome <= top) lo = mid;
        else hi = mid;
      }
      conversion = lo;
    }

    // What has to come out: the year's net need, plus its own tax, solved by iterating.
    let cost = 0;
    let draw = takeFrom(0, b);
    let taxes = taxesOn(draw.out, conversion);
    for (let i = 0; i < 8; i++) {
      const want = Math.max(0, need - rmd) + cost;
      draw = takeFrom(want, b);
      taxes = taxesOn(draw.out, conversion);
      if (Math.abs(taxes.cost - cost) < 1) break;
      cost = taxes.cost;
    }

    // Apply: required withdrawals beyond the need go to brokerage after tax; conversions move to Roth.
    const fromPre = draw.out.preTax.reduce((s, x) => s + x, 0);
    const gainShare = b.taxable > 0 ? b.basis / b.taxable : 1;
    b.cash -= draw.out.cash;
    b.basis -= draw.out.taxable * gainShare;
    b.taxable -= draw.out.taxable;
    b.hsa -= draw.out.hsa;
    b.roth -= draw.out.roth;
    draw.out.preTax.forEach((x, i) => (b.preTax[i] -= x + rmds[i]));
    const spareRmd = Math.max(0, rmd - Math.max(0, need));
    b.taxable += spareRmd;
    b.basis += spareRmd;
    const preTotal = b.preTax.reduce((s, x) => s + x, 0);
    if (conversion > 0 && preTotal > 0) {
      b.preTax = b.preTax.map((x) => x - conversion * (x / preTotal));
      b.roth += conversion;
      converted += conversion;
    }
    // A surplus year: what's left over goes to brokerage.
    if (need < 0) {
      b.taxable += -need;
      b.basis += -need;
    }
    magiHistory.push(taxes.agi);

    // Growth.
    for (let i = 0; i < b.preTax.length; i++) b.preTax[i] = Math.max(0, b.preTax[i]) * (1 + r);
    b.roth = Math.max(0, b.roth) * (1 + r);
    b.taxable = Math.max(0, b.taxable) * (1 + r);
    b.basis = Math.max(0, Math.min(b.basis, b.taxable));
    b.cash = Math.max(0, b.cash);
    b.hsa = Math.max(0, b.hsa) * (1 + r);

    if (!y.saving) {
      lifetimeTax += taxes.cost;
      netNeedTotal += Math.max(0, Math.max(0, need) - draw.short);
    }
    rows.push({
      year: y.year,
      ages,
      status,
      home,
      income: y.socialSecurity + y.ordinary + y.pay,
      fromPreTax: fromPre + Math.min(rmd, Math.max(0, need)),
      fromRoth: draw.out.roth,
      fromTaxable: draw.out.taxable,
      fromCash: draw.out.cash,
      fromHsa: draw.out.hsa,
      rmd,
      converted: conversion,
      federal: taxes.federal,
      state: taxes.state,
      irmaa: taxes.irmaa,
      penalty: taxes.penalty,
      bracket: taxes.bracket,
      agi: taxes.agi,
      balance: total(b),
      short: draw.short,
    });
  }

  const end = { ...b, preTax: [...b.preTax] };
  const preTaxEnd = end.preTax.reduce((s, x) => s + x, 0);
  return {
    years: rows,
    lifetimeTax,
    effectiveRate: netNeedTotal + lifetimeTax > 0 ? lifetimeTax / (netNeedTotal + lifetimeTax) : 0,
    converted,
    end,
    heirs: total(end) - preTaxEnd * HEIRS_TAX,
  };
}

/** The plan with its withdrawal tax worked out by the tax plan, when that's automatic. */
export function withAutoTax(plan: Plan, today: Date = new Date()): Plan {
  if (!plan.assumptions.withdrawalTaxAuto) return plan;
  const rate = Math.round(taxPlan(plan, today).effectiveRate * 1000) / 1000;
  return rate === plan.assumptions.withdrawalTax ? plan : { ...plan, assumptions: { ...plan.assumptions, withdrawalTax: rate } };
}

