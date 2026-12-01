import { describeChanges } from "../../changes";
import { ageLabel, money, rate } from "../../format";
import { blankPlan, ASSUMPTION_PRESETS, type Assumptions, type Plan, type Until, type When } from "../../plan";
import { PLACEHOLDER_YEAR, isOther, isSocialSecurity, nameOf, plural } from "./shared";
import { stateName } from "../../states";

/** A blank plan for one or two people, with no names yet. */
export function blankFor(n: 1 | 2): Plan {
  const b = blankPlan();
  const people = b.people.slice(0, n).map((p) => ({ ...p, name: "", birthYear: PLACEHOLDER_YEAR }));
  return {
    ...b,
    people,
    goals: b.goals.map((g) => ({ ...g, votes: people.map(() => null) })),
    legacy: { mode: "target", target: 250_000, countAssets: true },
  };
}

export function withPartner(p: Plan): Plan {
  if (p.people.length > 1) return p;
  const first = p.people[0];
  return {
    ...p,
    people: [...p.people, { name: "", birthYear: first.birthYear, birthMonth: first.birthMonth, lifeExpectancy: first.lifeExpectancy, retireAge: first.retireAge, workIncome: 0, vision: "" }],
    goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
  };
}

/** Dates tied to the second person, or to both of you, point at the one who's left. */
const demote = <T extends When | Until>(w: T): T =>
  w.type === "retire" || w.type === "all-retired" ? ({ type: "freedom" } as T) : w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w;

export function withoutPartner(p: Plan): Plan {
  if (p.people.length < 2) return p;
  return {
    ...p,
    people: p.people.slice(0, 1),
    goals: p.goals.map((g) => ({ ...g, votes: g.votes.slice(0, 1), start: demote(g.start), end: demote(g.end) })),
    income: p.income
      .filter((s) => !(isSocialSecurity(s) && s.person === 1))
      .map((s) => (isOther(s) ? { ...s, start: demote(s.start), end: demote(s.end) } : s)),
    policies: p.policies.filter((x) => x.insured !== 1).map((x) => (x.insured === "both" ? { ...x, insured: 0 as const, ends: x.ends && demote(x.ends) } : x)),
  };
}

const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;
export const matchingPreset = (a: Assumptions) => ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => Math.abs(p.values[k] - a[k]) < 1e-9));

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
  lines.push(`${matchingPreset(p.assumptions)?.label ?? "Custom"} assumptions, ${rate(p.assumptions.withdrawalTax)} tax on withdrawals`);
  lines.push(p.tax.homeSaid ? `Home state: ${stateName(p.tax.homes[0]?.state ?? "other")}` : "Home state not chosen yet");
  return lines;
}
