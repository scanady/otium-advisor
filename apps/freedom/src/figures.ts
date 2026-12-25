import { accountLabel, syncTotals } from "@kumiren/engine/accounts";
import { ageAt, freedomMonth, monthOf, project, resolveWhen, retireMonth, yearOfMonth } from "@kumiren/engine";
import { ageLabel, estimate, money, percent, rate } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { taxTable, type FilingStatus } from "@kumiren/engine/tax";
import { taxPlan } from "@kumiren/engine/taxplan";
import { limitsFor } from "@kumiren/engine/limits";
import { ACCOUNT_KINDS, assetLabel, incomeLabel, policyLabel, type AccountKind, type FigureSource, type Plan } from "@kumiren/engine/plan";

/*
 * The figures a plan rests on, where each came from, and whether they hang together.
 * A figure is keyed by what it belongs to: `account:<id>`, `savings` (a total or groups),
 * `pay:<person>`, `income:<id>` (Social Security or other income), `asset:<id>`, `policy:<id>`
 * and `goal:<id>` (what a goal costs). One source covers every number on that thing. `return` is last
 * year's federal return (tax and income), kept to check the plan against; it feeds nothing.
 */

export type FigureKind = "savings" | "pay" | "social-security" | "income" | "asset" | "policy" | "spending" | "tax";

export const FIGURE_KIND_LABEL: Record<FigureKind, string> = {
  savings: "Savings",
  pay: "Pay",
  "social-security": "Social Security",
  income: "Other income",
  asset: "Home and other assets",
  policy: "Life insurance",
  spending: "Spending",
  tax: "Tax",
};

/** The label on the link to where a figure is edited. */
export const OPEN_WHERE: Record<Where["page"], string> = { money: "Open Money", goals: "Open Goals", assumptions: "Open Assumptions" };

/** Where a figure is edited: a page and, on Money or Goals, the tab. */
export interface Where {
  page: "money" | "goals" | "assumptions";
  section?: string;
}

export interface Figure {
  key: string;
  kind: FigureKind;
  label: string;
  /** What to show: a balance or value, or an amount a year. */
  value: number;
  unit: "balance" | "year";
  /** What a statement for it looks like. */
  statement: string;
  where: Where;
  /** The plan with this figure multiplied by `f`. */
  scale: (plan: Plan, f: number) => Plan;
  /** The numbers a statement would confirm, as text: when they change, the figure is your estimate as of that day. */
  facts: string;
}

/** Older than this, a checked figure needs checking again. */
export const STALE_MONTHS = 12;

/** A Social Security figure this old is asked for again, whatever it moves: the SSA re-estimates it from each year's earnings. */
const SS_OLD_MONTHS = 24;
/**
 * A benefit at full retirement age above this share of annual take-home pay is suspect. Social Security
 * replaces about 40% of career-average earnings for the average earner (SSA, Understanding the Benefits, pub. 05-10024),
 * and the benefit formula (42 U.S.C. §415(a)(1)) pays 90% of only the lowest slice of earnings, 32% of the next and
 * 15% of the rest, so a benefit above 60% of take-home pay is rare.
 */
const SS_SHARE_OF_PAY = 0.6;

/** A figure moving ±10% that shifts funding by at least this many points matters. */
export const MATERIAL_POINTS = 1;

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

/** The source key for last year's return. */
export const RETURN_KEY = "return";

export function listFigures(plan: Plan): Figure[] {
  const out: Figure[] = [];
  const s = plan.savings;
  if (s.detail === "accounts") {
    for (const a of s.accounts) {
      out.push({
        key: `account:${a.id}`,
        facts: JSON.stringify([a.balance]),
        kind: "savings",
        label: accountLabel(a, plan.people, s.accounts),
        value: a.balance,
        unit: "balance",
        statement: "the latest account statement",
        where: { page: "money", section: "assets" },
        scale: (p, f) => ({ ...p, savings: syncTotals({ ...p.savings, accounts: p.savings.accounts.map((x) => (x.id === a.id ? { ...x, balance: x.balance * f } : x)) }) }),
      });
    }
  } else {
    out.push({
      key: "savings",
      facts: JSON.stringify([s.balance, s.groups]),
      kind: "savings",
      label: s.detail === "groups" ? "Savings, in three groups" : "Savings, as one total",
      value: s.balance,
      unit: "balance",
      statement: "your latest statements, added up",
      where: { page: "money", section: "assets" },
      scale: (p, f) =>
        p.savings.detail === "groups"
          ? { ...p, savings: syncTotals({ ...p.savings, groups: { retirement: p.savings.groups.retirement * f, brokerage: p.savings.groups.brokerage * f, cash: p.savings.groups.cash * f } }) }
          : { ...p, savings: { ...p.savings, balance: p.savings.balance * f } },
    });
  }

  // Pay only enters the plan while one of you works after the other has stopped.
  if (plan.people.length > 1) {
    const freedom = freedomMonth(plan);
    plan.people.forEach((person, i) => {
      if (retireMonth(person) <= freedom) return;
      out.push({
        key: `pay:${i}`,
        facts: JSON.stringify([person.workIncome]),
        kind: "pay",
        label: `${nameOf(person, i)}'s take-home pay`,
        value: person.workIncome,
        unit: "year",
        statement: "recent pay stubs",
        where: { page: "money", section: "people" },
        scale: (p, f) => ({ ...p, people: p.people.map((x, k) => (k === i ? { ...x, workIncome: x.workIncome * f } : x)) }),
      });
    });
  }

  for (const inc of plan.income) {
    const ss = inc.kind === "social-security";
    out.push({
      key: `income:${inc.id}`,
      facts: JSON.stringify([inc.amount]),
      kind: ss ? "social-security" : "income",
      label: incomeLabel(inc, plan.people),
      value: inc.amount,
      unit: inc.kind === "other" && inc.payout === "once" ? "balance" : "year",
      statement: ss ? "the Social Security statement at ssa.gov/myaccount" : "the pension or annuity statement",
      where: { page: "money", section: "income" },
      scale: (p, f) => ({ ...p, income: p.income.map((x) => (x.id === inc.id ? { ...x, amount: x.amount * f } : x)) }),
    });
  }

  for (const a of plan.assets.filter((x) => x.purchaseGoal === null)) {
    out.push({
      key: `asset:${a.id}`,
      facts: JSON.stringify([a.value, a.basis, a.loan, a.income, a.depreciated]),
      kind: "asset",
      label: assetLabel(a, plan),
      value: a.value,
      unit: "balance",
      statement: a.kind === "home" || a.kind === "property" ? "a recent appraisal or sales of similar homes, and the loan statement" : "a recent valuation, and any loan statement",
      where: { page: "money", section: "assets" },
      scale: (p, f) => ({ ...p, assets: p.assets.map((x) => (x.id === a.id ? { ...x, value: x.value * f } : x)) }),
    });
  }

  for (const pol of plan.policies) {
    out.push({
      key: `policy:${pol.id}`,
      facts: JSON.stringify([pol.benefit, pol.premium]),
      kind: "policy",
      label: policyLabel(pol, plan.people),
      value: pol.benefit,
      unit: "balance",
      statement: "the policy's annual statement",
      where: { page: "money", section: "protection" },
      scale: (p, f) => ({ ...p, policies: p.policies.map((x) => (x.id === pol.id ? { ...x, benefit: x.benefit * f } : x)) }),
    });
  }

  for (const g of plan.goals) {
    if (g.amount * g.count <= 0) continue;
    const recurring = g.frequency === "recurring";
    out.push({
      key: `goal:${g.id}`,
      facts: JSON.stringify([g.amount, g.count, g.everyYears]),
      kind: "spending",
      label: g.name,
      value: recurring ? (g.amount * g.count) / Math.max(1, g.everyYears) : g.amount * g.count,
      unit: recurring ? "year" : "balance",
      statement: recurring ? "a year of bank and card statements" : "a quote or recent prices",
      where: { page: "goals" },
      scale: (p, f) => ({ ...p, goals: p.goals.map((x) => (x.id === g.id ? { ...x, amount: x.amount * f } : x)) }),
    });
  }

  const t = plan.tax;
  if (t.lastYearTax !== null || t.lastYearIncome !== null) {
    out.push({
      key: RETURN_KEY,
      facts: JSON.stringify([t.lastYearTax, t.lastYearIncome]),
      kind: "tax",
      label: "Last year's federal tax return",
      value: t.lastYearTax ?? 0,
      unit: "year",
      statement: "last year's Form 1040: total tax on line 24, total income on line 9",
      where: { page: "assumptions", section: "also" },
      // Nothing in the plan is built from it, so there is nothing to scale.
      scale: (p) => p,
    });
  }
  return out;
}

export type FigureStatus = "checked" | "stale" | "unchecked";

/** Whole months from the source's date to `today`; NaN when the date can't be read. */
const monthsSince = (source: FigureSource, today: Date) => {
  const at = parseDay(source.asOf);
  return (today.getFullYear() - at.getFullYear()) * 12 + (today.getMonth() - at.getMonth()) - (today.getDate() < at.getDate() ? 1 : 0);
};

export function figureStatus(source: FigureSource | undefined, today: Date): FigureStatus {
  if (!source) return "unchecked";
  // A date that can't be read can't vouch for the figure.
  const months = monthsSince(source, today);
  return Number.isNaN(months) || months >= STALE_MONTHS ? "stale" : "checked";
}

/**
 * How many points of the core's funding each figure moves when it's 10% higher or lower, whichever moves
 * more. Steady path only, so it's quick enough to run on every edit.
 */
export function materiality(plan: Plan, figures: Figure[], today: Date): Map<string, number> {
  const opts = { today, runs: 0, skipEarliest: true };
  // The core funded on your plan, capped at all of it: past that is surplus, and a figure only matters where it moves what's paid for.
  const funded = (p: Plan) => project(p, opts).onPlan.coreCoverage;
  const base = funded(plan);
  const out = new Map<string, number>();
  for (const fig of figures) {
    if (fig.kind === "tax") {
      out.set(fig.key, 0);
      continue;
    }
    const up = funded(fig.scale(plan, 1.1));
    const down = funded(fig.scale(plan, 0.9));
    out.set(fig.key, Math.max(Math.abs(up - base), Math.abs(down - base)) * 100);
  }
  return out;
}

/**
 * Keeps sources in step with an edit: a figure whose numbers changed, unless its source was set in
 * the same edit (a statement entered, an import), becomes your estimate as of today; sources for
 * things that no longer exist are dropped.
 */
export function followSources(prev: Plan, next: Plan, today: Date): Plan {
  const before = new Map(listFigures(prev).map((f) => [f.key, f.facts]));
  const figures = listFigures(next);
  const keys = new Set(figures.map((f) => f.key));
  let sources = next.sources;
  const set = (key: string, value: FigureSource | undefined) => {
    if (sources === next.sources) sources = { ...sources };
    if (value) sources[key] = value;
    else delete sources[key];
  };
  for (const f of figures) {
    if (before.get(f.key) === f.facts || next.sources[f.key] !== prev.sources[f.key]) continue;
    set(f.key, { kind: "estimate", asOf: isoDay(today) });
  }
  for (const k of Object.keys(next.sources)) if (!keys.has(k)) set(k, undefined);
  return sources === next.sources ? next : { ...next, sources };
}

/* ---------------------------------------------------------------- checks */

/**
 * fix: two figures can't both be right, or one is impossible; decisions that rest on it wait.
 * check: a figure that moves the answer hasn't been checked in the last year; decisions wait.
 * note: worth knowing, nothing waits.
 */
export type Severity = "fix" | "check" | "note";

export interface Check {
  id: string;
  severity: Severity;
  kind: FigureKind | "people";
  /** The figure it's about, when there is one. */
  figure?: string;
  title: string;
  detail: string;
  where: Where;
  /**
   * The row says why in its own words (`detail`) instead of the generic "compare it with", and
   * "It's right" records a statement: the answer to a figure that looks wrong is its statement.
   */
  verify?: boolean;
}

const DEFERRAL_KINDS: AccountKind[] = ["401k", "403b", "roth-401k"];
const IRA_KINDS: AccountKind[] = ["traditional-ira", "roth-ira"];
const JOINTLESS: AccountKind[] = ["401k", "403b", "457b", "traditional-ira", "sep-ira", "roth-401k", "roth-ira", "hsa", "retirement-other"];

/* ---------------------------------------------------------------- last year's return */

/** Freedom income this much under last year's counts as clearly lower. */
const CLEARLY_LOWER = 0.9;
/** Percentage points the plan's federal rate must exceed last year's before it is called a conflict: itemized deductions and the plan's simplifications can account for a few. */
const CLEAR_GAP = 0.05;
/** A worked-out rate under this, with pre-tax withdrawals this many times the standard deduction, can't be right. */
const LOW_RATE = 0.02;
const LARGE_WITHDRAWALS = 3;
/** Freedom years compared: the first ten, before required withdrawals and Social Security have changed what a year looks like. */
const FREEDOM_YEARS = 10;

export interface ReturnComparison {
  /** What the household actually paid last year: federal tax ÷ total income. */
  paid: number;
  /** The share of each dollar withdrawn in freedom that the plan sends to tax: worked out, or the household's own rate. */
  planned: number;
  /** Set only when the two can't both be right. */
  flag: string | null;
}

/**
 * Last year's return beside the plan. They are not the same measure, so they are shown, not equated:
 * the return is the federal tax on a working year's income (payroll taxes aren't on line 24); the plan's rate
 * is on money taken from savings in freedom and includes state tax and Medicare's income-related premiums.
 * A flag is raised in two cases only, both a contradiction whatever the difference in measure:
 * (1) in the first years of freedom the plan's federal tax is a larger share of a clearly smaller income than
 *     last year's: brackets rise with income, so lower income at a higher rate means something is mis-entered;
 * (2) the plan's rate on withdrawals is under 2% while it draws pre-tax money, taxed as ordinary income
 *     (IRC §61, §408(d)), well above the standard deduction (3× the year's amount), where the 10% bracket alone
 *     (IRC §1) would tax far more than 2% of it.
 * Null when either figure is missing or income isn't above zero.
 */
export function compareReturn(plan: Plan, today: Date): ReturnComparison | null {
  const { lastYearTax: tax, lastYearIncome: income } = plan.tax;
  if (tax === null || income === null || income <= 0) return null;
  const paid = tax / income;
  const tp = taxPlan(plan, today);
  const planned = plan.assumptions.withdrawalTaxAuto ? tp.taxShare : plan.assumptions.withdrawalTax;
  const own = !plan.assumptions.withdrawalTaxAuto;
  const rows = tp.years.filter((r) => r.year >= yearOfMonth(freedomMonth(plan))).slice(0, FREEDOM_YEARS);
  const agi = rows.reduce((t, r) => t + r.agi, 0);
  let flag: string | null = null;
  if (rows.length > 0 && agi > 0) {
    const avgAgi = agi / rows.length;
    const federal = rows.reduce((t, r) => t + r.federal, 0) / agi;
    const preTax = rows.reduce((t, r) => t + r.fromPreTax, 0) / rows.length;
    const status: FilingStatus = rows[0].status;
    const deduction = taxTable(today.getFullYear()).standardDeduction[status];
    if (avgAgi < income * CLEARLY_LOWER && federal > paid + CLEAR_GAP) {
      flag = `In its first years of freedom the plan taxes about ${percent(federal)} of income federally, more than the ${percent(paid)} you paid last year, on a lower income (about ${estimate(avgAgi)} a year, against ${money(income)}). Brackets rise with income, so that is unusual. Check the pre-tax accounts, pensions and other income in the plan, and the two figures from your return.`;
    } else if (planned < LOW_RATE && preTax > deduction * LARGE_WITHDRAWALS) {
      flag = `${own ? "Your own rate" : "The worked-out rate"} sends ${percent(planned)} of withdrawals to tax, but the plan draws about ${estimate(preTax)} a year from pre-tax accounts, taxed as income above the ${money(deduction)} standard deduction. That rate is too low to be right: ${own ? "check the rate you typed" : "check the account types, income and home state"}.`;
    }
  }
  return { paid, planned, flag };
}

/** The two rates side by side, with why they differ. */
export const returnSentence = (c: ReturnComparison, tax: number, income: number) =>
  `Last year you paid ${percent(c.paid)} of your income in federal tax (${money(tax)} on ${money(income)}). In freedom the plan sends about ${percent(c.planned)} of what you withdraw to tax. They differ because last year was working years and this is freedom, and the plan's rate includes state tax and Medicare's income-related premiums; payroll taxes are in neither.`;

/** Figures that are impossible, inconsistent or missing, then figures that matter and need checking. */
export function checkFigures(plan: Plan, today: Date, material?: Map<string, number>): Check[] {
  const out: Check[] = [];
  const year = today.getFullYear();
  const lim = limitsFor(year);
  const nowMonth = monthOf(year, today.getMonth() + 1);
  const where = (section: string): Where => ({ page: "money", section });

  plan.people.forEach((p, i) => {
    const age = ageAt(p, nowMonth);
    const name = nameOf(p, i);
    if (p.lifeExpectancy <= age) {
      out.push({ id: `life-${i}`, severity: "fix", kind: "people", title: `${name}'s plan-through age has passed`, detail: `The plan runs to ${p.lifeExpectancy}, but ${name} is ${Math.floor(age)}. Plan to an age well beyond today; 95 is a sensible default.`, where: where("people") });
    } else if (p.retireAge >= p.lifeExpectancy) {
      out.push({ id: `retire-${i}`, severity: "fix", kind: "people", title: `${name} would stop working after the plan ends`, detail: `${name} stops working at ${ageLabel(p.retireAge)} but the plan runs only to ${p.lifeExpectancy}, so there's no freedom to plan. Lower the age they stop working, or plan to a later age.`, where: where("people") });
    }
  });

  const s = plan.savings;
  if (s.detail !== "accounts") {
    out.push({
      id: "savings-detail",
      severity: "note",
      kind: "savings",
      title: "Enter savings account by account",
      detail: "With each account, the advisor can check contributions against this year's limits, see what you can reach before 59½, and estimate tax from your mix of accounts.",
      where: where("assets"),
    });
  } else {
    for (const a of s.accounts) {
      if (a.owner === "joint" && JOINTLESS.includes(a.kind)) {
        out.push({
          id: `joint-${a.id}`,
          severity: "fix",
          kind: "savings",
          figure: `account:${a.id}`,
          title: `Say whose ${ACCOUNT_KINDS[a.kind].label} this is`,
          detail: `${accountLabel(a, plan.people, s.accounts)} is entered as joint, but retirement accounts and HSAs belong to one person. Choose whose it is.`,
          where: where("assets"),
        });
      }
    }
    plan.people.forEach((p, i) => {
      if (retireMonth(p) <= nowMonth) return;
      const age = year - p.birthYear; // age at the end of this year
      const name = nameOf(p, i);
      // Saving stops when work does, so a person who stops partway through the year saves only for the months before.
      const months = Math.max(0, Math.min(12, retireMonth(p) - monthOf(year, 1)));
      const yearly = (kinds: AccountKind[]) => s.accounts.filter((a) => a.owner === i && kinds.includes(a.kind)).reduce((t, a) => t + a.monthlyContribution * months, 0);
      const catchUp = age >= 60 && age <= 63 ? lim.catchUp60to63 : age >= 50 ? lim.catchUp50 : 0;
      const over = (id: string, kinds: AccountKind[], cap: number, what: string) => {
        const amount = yearly(kinds);
        if (amount <= cap * 1.005) return;
        out.push({
          id: `limit-${id}-${i}`,
          severity: "fix",
          kind: "savings",
          title: `${name} is saving more than ${what} allows`,
          detail: `${money(amount)} in ${lim.year} at today's rate; the limit for ${name} at ${age} is ${money(cap)}. Payroll usually stops at the limit, so the rest would land in a regular account or be spent. Lower the monthly amount, or move the excess to brokerage.`,
          where: where("assets"),
        });
      };
      over("deferral", DEFERRAL_KINDS, lim.deferral + catchUp, "401(k) and 403(b) together");
      over("457", ["457b"], lim.deferral457 + catchUp, "a 457(b)");
      over("ira", IRA_KINDS, lim.ira + (age >= 50 ? lim.iraCatchUp50 : 0), "IRAs together");
      over("hsa", ["hsa"], lim.hsaFamily + (age >= 55 ? lim.hsaCatchUp55 : 0), "an HSA, even with family cover");
    });
  }

  const ssMax = lim.socialSecurityMaxAtFullAge * 12;
  // Figures with a check of their own, so the general "check it again" row doesn't say it twice.
  const covered = new Set<string>();
  plan.people.forEach((p, i) => {
    const ss = plan.income.find((x) => x.kind === "social-security" && x.person === i);
    const name = nameOf(p, i);
    if (!ss) {
      out.push({
        id: `ss-missing-${i}`,
        severity: "note",
        kind: "social-security",
        title: `No Social Security for ${name}`,
        detail: `If ${name} has worked about 10 years in jobs that pay into Social Security, there's a benefit to add. The estimate is at ssa.gov/myaccount.`,
        where: where("income"),
      });
      return;
    }
    const key = `income:${ss.id}`;
    if (ss.amount > ssMax * 1.01) {
      out.push({
        id: `ss-max-${i}`,
        severity: "fix",
        kind: "social-security",
        figure: key,
        title: `${name}'s Social Security is above the maximum`,
        detail: `${money(ss.amount)} a year at full retirement age, but the most anyone gets is about ${money(ssMax)}. Enter the "at full retirement age" figure from the statement, per month × 12, in today's dollars.`,
        where: where("income"),
      });
      return;
    }
    // What a statement could have said otherwise: a figure its owner has vouched for from the statement stands.
    const source = plan.sources[key];
    const vouched = source?.kind === "statement" && figureStatus(source, today) === "checked";
    const find = `Find it at ssa.gov, my Social Security: the benefit "at full retirement age", a month × 12, in today's dollars.`;
    const row = (id: string, title: string, detail: string) => {
      covered.add(key);
      out.push({ id: `${id}-${i}`, severity: "check", kind: "social-security", figure: key, title, detail, where: where("income"), verify: true });
    };
    const pay = p.workIncome;
    const nearClaiming = year - p.birthYear >= 52; // within ten years of 62
    if (vouched) return;
    if (pay > 0 && ss.amount > pay * SS_SHARE_OF_PAY) {
      row("ss-high", `${name}'s Social Security looks high for their pay`, `${money(ss.amount)} a year at full retirement age is ${percent(ss.amount / pay)} of ${name}'s take-home pay of ${money(pay)}. Benefits are usually well under that share. ${find}`);
    } else if (pay > 0 && ss.amount <= 0 && nearClaiming) {
      row("ss-zero", `${name} has pay but no Social Security`, `${name} is within ten years of 62 and earning, so a benefit is likely. At $0 the plan counts none, the cautious choice, but it understates what comes in. ${find}`);
    } else if (source && monthsSince(source, today) >= SS_OLD_MONTHS) {
      row("ss-old", `${name}'s Social Security figure is over two years old`, `It was last checked ${source.asOf}. Benefits are re-estimated from earnings each year, and the figure is worth refreshing. ${find}`);
    }
  });

  const ret = compareReturn(plan, today);
  if (ret) {
    const { lastYearTax: tax, lastYearIncome: income } = plan.tax;
    const sentence = returnSentence(ret, tax ?? 0, income ?? 0);
    const source = plan.sources[RETURN_KEY];
    // Flagged until the household says it matches the return: "it's right" records a statement.
    const vouched = source?.kind === "statement" && figureStatus(source, today) === "checked";
    out.push({
      id: "return",
      severity: ret.flag && !vouched ? "check" : "note",
      kind: "tax",
      figure: RETURN_KEY,
      title: ret.flag && !vouched ? "Last year's tax doesn't fit the plan's" : "Last year's tax beside the plan's",
      detail: ret.flag && !vouched ? `${ret.flag} ${sentence}` : sentence,
      where: { page: "assumptions", section: "also" },
      verify: true,
    });
  }

  for (const a of plan.assets.filter((x) => x.purchaseGoal === null)) {
    const label = assetLabel(a, plan);
    if (a.loan && a.loan.balance > 0) {
      const interest = (a.loan.balance * a.loan.rate) / 12;
      if (a.loan.monthlyPayment <= interest) {
        out.push({
          id: `loan-${a.id}`,
          severity: "fix",
          kind: "asset",
          figure: `asset:${a.id}`,
          title: `The loan on ${label} never gets paid off`,
          detail: `A payment of ${money(a.loan.monthlyPayment)} a month doesn't cover the ${money(interest)} of interest on ${money(a.loan.balance)} at ${rate(a.loan.rate)}. Check the balance, rate and payment against the loan statement (principal and interest only).`,
          where: where("assets"),
        });
      } else if (a.loan.balance > a.value) {
        out.push({ id: `underwater-${a.id}`, severity: "note", kind: "asset", figure: `asset:${a.id}`, title: `${label} is worth less than its loan`, detail: `Owed ${money(a.loan.balance)}, worth ${money(a.value)}. If that's right, selling it costs money rather than freeing it.`, where: where("assets") });
      }
    }
    const sells = a.sale !== null || plan.assets.some((x) => x.replaces === a.id);
    if (sells && a.basis <= 0 && a.value > 0) {
      out.push({
        id: `basis-${a.id}`,
        severity: "check",
        kind: "asset",
        figure: `asset:${a.id}`,
        title: `What you paid for ${label}`,
        detail: "The plan sells it, and the tax on the sale is measured from what you paid plus improvements. With nothing entered, the whole price counts as gain.",
        where: where("assets"),
      });
    }
  }

  const freedom = freedomMonth(plan);
  for (const pol of plan.policies) {
    if (pol.kind !== "term" || !pol.ends) continue;
    if (resolveWhen(pol.ends, plan.people, freedom) <= nowMonth) {
      out.push({
        id: `policy-ended-${pol.id}`,
        severity: "fix",
        kind: "policy",
        figure: `policy:${pol.id}`,
        title: `${policyLabel(pol, plan.people)} has already ended`,
        detail: "Term life insurance that has ended pays nothing. Remove it, or update the end date if it was renewed.",
        where: where("protection"),
      });
    }
  }

  // Figures that move the answer and haven't been checked in the last year.
  if (material) {
    for (const fig of listFigures(plan)) {
      const pts = material.get(fig.key) ?? 0;
      if (pts < MATERIAL_POINTS || covered.has(fig.key)) continue;
      const status = figureStatus(plan.sources[fig.key], today);
      if (status === "checked") continue;
      out.push({
        id: `unchecked-${fig.key}`,
        severity: "check",
        kind: fig.kind,
        figure: fig.key,
        title: status === "stale" ? `Check ${fig.label} again` : `Check ${fig.label}`,
        detail: `10% either way moves funding by ${Math.round(pts)} ${Math.round(pts) === 1 ? "point" : "points"}. Compare it with ${fig.statement}.`,
        where: fig.where,
      });
    }
  }

  const rank: Record<Severity, number> = { fix: 0, check: 1, note: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Checks that hold up decisions resting on these kinds of figure. */
export const blocking = (checks: Check[], kinds: readonly (FigureKind | "people")[]) => checks.filter((c) => c.severity !== "note" && (c.kind === "people" || kinds.includes(c.kind)));
