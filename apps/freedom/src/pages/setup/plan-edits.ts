import { describeChanges } from "../../changes";
import { ageLabel, money, percent, plural } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { blankPlan, newId, type Goal, type Person, type Plan, type PersonIndex, type Until, type When } from "@kumiren/engine/plan";
import { matchingPreset } from "../../presets";
import { stateName } from "@kumiren/engine/states";
import { isOther, isSocialSecurity } from "./shared";

/** A blank plan for one or two people, with no names yet. */
export function blankFor(n: 1 | 2, today: Date): Plan {
  const b = blankPlan(today);
  const people = b.people.slice(0, n).map((p) => ({ ...p, name: "" }));
  return {
    ...b,
    people,
    goals: b.goals.map((g) => ({ ...g, votes: people.map(() => null) })),
  };
}

export function withPartner(p: Plan): Plan {
  if (p.people.length > 1) return p;
  const first = p.people[0];
  return {
    ...p,
    people: [...p.people, { id: newId(), name: "", birthYear: first.birthYear, birthMonth: first.birthMonth, lifeExpectancy: first.lifeExpectancy, retireAge: first.retireAge, workIncome: 0, vision: "" }],
    goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
  };
}

/** Dates tied to the second person, or to both of you, point at the one who's left. */
const demote = <T extends When | Until>(w: T): T =>
  w.type === "retire" || w.type === "all-retired" ? ({ type: "freedom" } as T) : w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w;

/**
 * Drops the second person. What they owned stays in the household, under the one who's left:
 * nothing may keep pointing at person 1, who no longer exists.
 */
export function withoutPartner(p: Plan): Plan {
  if (p.people.length < 2) return p;
  const owned = <T extends { owner: PersonIndex | "joint" }>(x: T): T => (x.owner === 1 ? { ...x, owner: 0 } : x);
  return {
    ...p,
    people: p.people.slice(0, 1),
    savings: { ...p.savings, accounts: p.savings.accounts.map(owned) },
    tax: { ...p.tax, homes: p.tax.homes.map((h) => ({ ...h, from: h.from && demote(h.from) })) },
    assets: p.assets.map((a) => ({
      ...owned(a),
      sale: a.sale && { ...a.sale, when: demote(a.sale.when) },
      borrow: a.borrow && { ...a.borrow, when: demote(a.borrow.when) },
    })),
    goals: p.goals.map((g) => ({ ...g, votes: g.votes.slice(0, 1), start: demote(g.start), end: demote(g.end) })),
    income: p.income
      // What is theirs alone goes with them.
      .filter((s) => !(isSocialSecurity(s) ? s.person === 1 : s.owner === 1))
      .map((s) => (isOther(s) ? { ...s, start: demote(s.start), end: demote(s.end) } : s)),
    policies: p.policies
      .filter((x) => x.insured !== 1)
      .map((x) => ({ ...x, insured: x.insured === "both" ? (0 as const) : x.insured, ends: x.ends && demote(x.ends) })),
  };
}

/** What the plan holds, for the step list and for the review record. */
export function summaryLines(p: Plan, start: { plan: Plan; rerun: boolean }): string[] {
  if (start.rerun) {
    const changes = describeChanges(start.plan, p);
    return changes.length > 0 ? changes : ["Went through every step; nothing changed."];
  }
  const lines = [p.people.length === 1 ? "1 person" : "2 people"];
  lines.push(`${p.goals.length} ${plural(p.goals.length, "goal", "goals")}`);
  lines.push(p.people.length === 1 ? `Stop working at ${ageLabel(p.people[0].retireAge)}` : p.people.map((q, i) => `${nameOf(q, i)} stops at ${ageLabel(q.retireAge)}`).join(", "));
  lines.push(`${money(p.savings.balance)} invested`);
  lines.push(`Saving ${money(p.savings.monthlyContribution)} a month`);
  const ss = p.income.filter((s) => isSocialSecurity(s) && s.amount > 0).length;
  if (ss > 0) lines.push(`Social Security for ${ss === 1 ? "1 person" : `${ss} people`}`);
  const other = p.income.filter(isOther).length;
  if (other > 0) lines.push(`${other} other ${plural(other, "income", "incomes")}`);
  const on = p.baseline.filter((b) => b.enabled).length;
  lines.push(`${on} of ${p.baseline.length} built-in costs included`);
  lines.push(`${matchingPreset(p.assumptions)?.label ?? "Custom"} assumptions, ${percent(p.assumptions.withdrawalTax)} tax on withdrawals`);
  lines.push(p.tax.homeSaid ? `Home state: ${stateName(p.tax.homes[0]?.state ?? "other")}` : "Home state not chosen yet");
  return lines;
}

/** What the listed goals cost: repeating ones per year, one-offs added up on their own, so the total says only what it holds. */
export function goalsCost(goals: Goal[]): { yearly: number; oneOff: number } {
  let yearly = 0;
  let oneOff = 0;
  for (const g of goals) {
    if (g.amount <= 0) continue;
    if (g.frequency === "once") oneOff += g.amount * g.count;
    else yearly += (g.amount * g.count) / Math.max(1, Math.round(g.everyYears));
  }
  return { yearly, oneOff };
}

/** The household's take-home pay a year, rounded to the nearest thousand: 0 when nobody said. */
export function takeHomePay(people: Person[]): number {
  return Math.round(people.reduce((sum, p) => sum + p.workIncome, 0) / 1000) * 1000;
}
