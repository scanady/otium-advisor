import type { Goal, IncomeStream, Person, Plan, Until, When } from "./plan";

/**
 * Deterministic monthly projection in today's (real) dollars.
 *
 * Model:
 * - Before freedom: balance grows at `returnBefore`, receives the monthly contribution,
 *   and pays any goal costs that fall before freedom.
 * - From freedom: each month's goal costs minus income are withdrawn at the start of the
 *   month, grossed up for withdrawal tax; the rest grows at `returnAfter`.
 * - The plan runs until the last person reaches their life expectancy.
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
    case "year":
      return monthOf(w.year, 1);
    case "age": {
      const p = people[w.person] ?? people[0];
      return monthAtAge(p, w.age);
    }
  }
}

export function resolveUntil(u: Until, people: Person[], freedom: Month): Month {
  return u.type === "end" ? Number.POSITIVE_INFINITY : resolveWhen(u, people, freedom);
}

export function planEnd(people: Person[]): Month {
  return Math.max(...people.map((p) => monthAtAge(p, p.lifeExpectancy + 1)));
}

export function freedomMonth(plan: Plan): Month {
  const p = plan.people[plan.freedom.person] ?? plan.people[0];
  return monthAtAge(p, plan.freedom.age);
}

/** Monthly cash flow of one goal, in today's dollars. */
function goalFlows(g: Goal, t: Timeline, people: Person[]): Float64Array {
  const flows = new Float64Array(t.end - t.start);
  const s = resolveWhen(g.start, people, t.freedom);
  const total = g.amount * g.count;
  if (g.frequency === "once") {
    if (s >= t.start && s < t.end) flows[s - t.start] = total;
    return flows;
  }
  const e = Math.min(resolveUntil(g.end, people, t.freedom), t.end);
  for (let m = Math.max(s, t.start); m < e; m++) flows[m - t.start] = total / 12;
  return flows;
}

/** Monthly income of one stream; counted from the freedom date only. */
function incomeFlows(i: IncomeStream, t: Timeline, people: Person[]): Float64Array {
  const flows = new Float64Array(t.end - t.start);
  const s = Math.max(resolveWhen(i.start, people, t.freedom), t.freedom, t.start);
  const e = Math.min(resolveUntil(i.end, people, t.freedom), t.end);
  for (let m = s; m < e; m++) flows[m - t.start] = i.amount / 12;
  return flows;
}

interface Flows {
  t: Timeline;
  goals: Float64Array[];
  income: Float64Array[];
  goalTotal: Float64Array;
  incomeTotal: Float64Array;
}

function buildFlows(plan: Plan, t: Timeline): Flows {
  const n = Math.max(0, t.end - t.start);
  const goals = plan.goals.map((g) => goalFlows(g, t, plan.people));
  const income = plan.income.map((i) => incomeFlows(i, t, plan.people));
  const goalTotal = new Float64Array(n);
  const incomeTotal = new Float64Array(n);
  for (const f of goals) for (let k = 0; k < n; k++) goalTotal[k] += f[k];
  for (const f of income) for (let k = 0; k < n; k++) incomeTotal[k] += f[k];
  return { t, goals, income, goalTotal, incomeTotal };
}

/** Portfolio withdrawal needed to cover `net` after tax. Surpluses are reinvested untaxed. */
const gross = (net: number, tax: number) => (net > 0 ? net / (1 - tax) : net);

export interface Requirement {
  /** Nest egg needed on the freedom date. */
  nestEgg: number;
  /** Present value at freedom of everything withdrawn (before legacy). */
  spendingPV: number;
  /** Present value at freedom of the legacy commitment. */
  legacyPV: number;
}

function requirement(plan: Plan, f: Flows): Requirement {
  const { t } = f;
  const r = monthlyRate(plan.assumptions.returnAfter);
  const tax = plan.assumptions.withdrawalTax;
  let pv = 0;
  let disc = 1;
  for (let m = Math.max(t.freedom, t.start); m < t.end; m++) {
    const k = m - t.start;
    pv += gross(f.goalTotal[k] - f.incomeTotal[k], tax) * disc;
    disc /= 1 + r;
  }
  // `disc` is now the discount factor over the whole freedom period.
  const vT = disc;
  const { mode, target } = plan.legacy;
  if (mode === "preserve") {
    // Principal N must survive intact: N = PV + N·vT.
    const nestEgg = Math.max(0, vT < 1 ? pv / (1 - vT) : pv);
    return { nestEgg, spendingPV: pv, legacyPV: nestEgg - pv };
  }
  const legacyPV = mode === "target" ? target * vT : 0;
  return { nestEgg: Math.max(0, pv + legacyPV), spendingPV: pv, legacyPV };
}

/** Balance on the freedom date given a monthly contribution, plus its sensitivity to that contribution. */
function accumulate(plan: Plan, f: Flows, contribution: number) {
  const { t } = f;
  const r = monthlyRate(plan.assumptions.returnBefore);
  let balance = plan.savings.balance;
  let perDollar = 0; // balance at freedom per $1/month of contribution
  for (let m = t.start; m < t.freedom && m < t.end; m++) {
    const k = m - t.start;
    balance = balance * (1 + r) + contribution - f.goalTotal[k];
    perDollar = perDollar * (1 + r) + 1;
  }
  return { balance, perDollar };
}

export interface YearRow {
  year: number;
  ages: number[];
  phase: "saving" | "transition" | "freedom";
  contributions: number;
  goalSpending: number;
  income: number;
  withdrawals: number;
  /** Real (today's dollars). */
  endBalance: number;
  /** Same balance in that year's dollars. */
  endBalanceNominal: number;
  events: string[];
}

export interface GoalImpact {
  id: string;
  name: string;
  /** Annual cost in the first freedom year (recurring goals). */
  annualAtFreedom: number;
  /** Total paid before the freedom date (reduces savings). */
  beforeFreedom: number;
  /** Share of the nest egg this goal accounts for. */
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
  /** Annual goal spending and income in the first 12 months of freedom. */
  spendingAtFreedom: number;
  incomeAtFreedom: number;
  /** Month the money runs out on the current path, or null if it lasts. */
  depletion: Month | null;
  /** Earliest freedom month the current path funds, or null if none before the search limit. */
  earliestFreedom: Month | null;
  goals: GoalImpact[];
  incomePV: number;
  years: YearRow[];
}

function timelineFor(plan: Plan, today: Date, freedom: Month): Timeline {
  const start = monthOf(today.getFullYear(), today.getMonth() + 1);
  return { start, freedom: Math.max(freedom, start), end: planEnd(plan.people) };
}

function evaluate(plan: Plan, today: Date, freedom: Month) {
  const t = timelineFor(plan, today, freedom);
  const f = buildFlows(plan, t);
  return { f, req: requirement(plan, f), acc: accumulate(plan, f, plan.savings.monthlyContribution) };
}

const SEARCH_LIMIT_AGE = 80;

function findEarliestFreedom(plan: Plan, today: Date): Month | null {
  const p = plan.people[plan.freedom.person] ?? plan.people[0];
  const start = monthOf(today.getFullYear(), today.getMonth() + 1);
  const last = Math.min(monthAtAge(p, SEARCH_LIMIT_AGE), planEnd(plan.people) - 1);
  for (let m = start; m <= last; m++) {
    const { req, acc } = evaluate(plan, today, m);
    if (acc.balance >= req.nestEgg) return m;
  }
  return null;
}

export function project(plan: Plan, today: Date = new Date()): Result {
  const { f, req, acc } = evaluate(plan, today, freedomMonth(plan));
  const { t } = f;
  const { returnBefore, returnAfter, inflation, withdrawalTax: tax } = plan.assumptions;

  const gap = req.nestEgg - acc.balance;
  const requiredMonthly =
    acc.perDollar > 0 ? Math.max(0, plan.savings.monthlyContribution + gap / acc.perDollar) : null;

  // First 12 months of freedom.
  let spendingAtFreedom = 0;
  let incomeAtFreedom = 0;
  for (let m = t.freedom; m < Math.min(t.freedom + 12, t.end); m++) {
    const k = m - t.start;
    incomeAtFreedom += f.incomeTotal[k];
  }
  const recurringAtFreedom = plan.goals.map((g, gi) => {
    if (g.frequency === "once") return 0;
    let sum = 0;
    for (let m = t.freedom; m < Math.min(t.freedom + 12, t.end); m++) sum += f.goals[gi][m - t.start];
    return sum;
  });
  spendingAtFreedom = recurringAtFreedom.reduce((a, b) => a + b, 0);

  // Attribute the nest egg to goals by present value at freedom (tax grossed up).
  const rPost = monthlyRate(returnAfter);
  const pvOf = (flows: Float64Array) => {
    let pv = 0;
    let disc = 1;
    for (let m = t.freedom; m < t.end; m++) {
      pv += flows[m - t.start] * disc;
      disc /= 1 + rPost;
    }
    return pv / (1 - tax);
  };
  const goalPVs = f.goals.map(pvOf);
  const incomePV = f.income.map(pvOf).reduce((a, b) => a + b, 0);
  const scale = plan.legacy.mode === "preserve" && req.spendingPV > 0 ? req.nestEgg / req.spendingPV : 1;
  const goals: GoalImpact[] = plan.goals.map((g, gi) => {
    let before = 0;
    for (let m = t.start; m < t.freedom && m < t.end; m++) before += f.goals[gi][m - t.start];
    return {
      id: g.id,
      name: g.name,
      annualAtFreedom: recurringAtFreedom[gi],
      beforeFreedom: before,
      nestEggShare: goalPVs[gi] * scale,
    };
  });

  // Year-by-year simulation of the current path.
  const rPre = monthlyRate(returnBefore);
  const events = new Map<number, string[]>();
  const addEvent = (m: Month, label: string) => {
    const y = yearOfMonth(m);
    const list = events.get(y) ?? [];
    list.push(label);
    events.set(y, list);
  };
  addEvent(t.freedom, "Freedom begins");
  for (const g of plan.goals) {
    const s = resolveWhen(g.start, plan.people, t.freedom);
    if (s >= t.start && s < t.end && !(g.frequency === "annual" && s === t.freedom)) addEvent(s, g.name);
    if (g.frequency === "once" && s === t.freedom) addEvent(s, g.name);
  }
  for (const i of plan.income) {
    const s = Math.max(resolveWhen(i.start, plan.people, t.freedom), t.freedom);
    if (s > t.freedom && s < t.end) addEvent(s, `${i.name} starts`);
  }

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
        events: events.get(y) ?? [],
      };
    }
    if (m < t.freedom) {
      balance = balance * (1 + rPre) + plan.savings.monthlyContribution - f.goalTotal[k];
      row.contributions += plan.savings.monthlyContribution;
      row.goalSpending += f.goalTotal[k];
    } else {
      if (row.phase === "saving") row.phase = "transition";
      const w = gross(f.goalTotal[k] - f.incomeTotal[k], tax);
      balance = (balance - w) * (1 + rPost);
      row.goalSpending += f.goalTotal[k];
      row.income += f.incomeTotal[k];
      row.withdrawals += w;
    }
    if (balance < 0 && depletion === null && m >= t.freedom) depletion = m;
    row.endBalance = balance;
    row.endBalanceNominal = balance * Math.pow(1 + inflation, y - startYear + 1);
  }
  if (row) years.push(row);

  return {
    timeline: t,
    requirement: req,
    projectedAtFreedom: acc.balance,
    fundedRatio: req.nestEgg > 0 ? acc.balance / req.nestEgg : 1,
    gap,
    requiredMonthly,
    spendingAtFreedom,
    incomeAtFreedom,
    depletion,
    earliestFreedom: findEarliestFreedom(plan, today),
    goals,
    incomePV,
    years,
  };
}
