import type { Month } from "../engine.ts";
import { freedomMonth, resolveWhen } from "../engine.ts";
import type { Plan } from "../plan.ts";
import { rate } from "../format.ts";
import { FL } from "./fl.ts";
import { NC } from "./nc.ts";
import type { StateIncome, StateRules } from "./types.ts";
export type { StateIncome, StateRules } from "./types.ts";

/** States with full rules. To add one, write its module and list it here. */
export const STATES: StateRules[] = [FL, NC];

/** What to pick from when asking where someone lives: states with full rules, then a flat rate for any other. */
export const STATE_CHOICES: { code: string; name: string }[] = [...STATES.map((s) => ({ code: s.code, name: s.name })), { code: "other", name: "Another state (flat rate)" }];

/** A state without full rules: a flat rate on federal AGI less Social Security, no estate tax. */
export function flatState(flat: number): StateRules {
  return {
    code: "other",
    name: "Another state",
    summary: `Flat ${rate(flat)} you set, on what's federally taxed other than Social Security`,
    year: 0,
    sources: [],
    limits: "One flat rate stands in for the state's own brackets, deductions and retirement-income rules, and no estate or inheritance tax is counted.",
    incomeTax: (x) => flat * Math.max(0, x.agi - x.taxableSocialSecurity),
    estateTax: () => 0,
  };
}

export function stateRules(code: string, plan: Pick<Plan, "tax">): StateRules {
  return STATES.find((s) => s.code === code) ?? flatState(plan.tax.stateRate);
}

export const stateName = (code: string) => STATES.find((s) => s.code === code)?.name ?? "Another state";

/** The state that's home in `month`: of the moves that have happened by then, the latest. */
export function stateAt(plan: Plan, month: Month): string {
  const freedom = freedomMonth(plan);
  let code = plan.tax.homes[0]?.state ?? "other";
  let latest = Number.NEGATIVE_INFINITY;
  for (const h of plan.tax.homes.slice(1)) {
    if (!h.from) continue;
    const at = resolveWhen(h.from, plan.people, freedom);
    if (at <= month && at >= latest) {
      latest = at;
      code = h.state;
    }
  }
  return code;
}

/** The state's rate on the next dollar of ordinary income at federal AGI `agi`. */
export function stateMarginal(code: string, plan: Plan, agi: number, x: Omit<StateIncome, "agi" | "taxableSocialSecurity" | "gains" | "retirement" | "pensions" | "wages" | "ages">): number {
  const rules = stateRules(code, plan);
  const at = (a: number) => rules.incomeTax({ ...x, agi: a, taxableSocialSecurity: 0, gains: 0, retirement: a, pensions: 0, wages: 0, ages: [] });
  return (at(agi + 1_000) - at(agi)) / 1_000;
}
