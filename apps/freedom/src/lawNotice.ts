import { LIMITS_LAW } from "@kumiren/engine/limits";
import { stateRules } from "@kumiren/engine/states";
import { TAX_LAW, lawAge } from "@kumiren/engine/tax";
import type { Plan } from "@kumiren/engine/plan";

/**
 * Which year's law the plan's tax is worked out under, and whether that is out of date. The app
 * makes no network requests and runs for years, so the rules it ships go stale: past the latest
 * year they cover, they are held level in today's dollars and this says so in plain words.
 */

export interface LawLine {
  /** What the rules are: "Uses 2027 federal rules…" while current, the stale warning once they are not. */
  text: string;
  stale: boolean;
  /** Where the figures come from, for an expander. */
  sources: string[];
}

export interface LawNotice {
  federal: LawLine;
  /** One per state with full rules that the plan is taxed under; a state without a year of its own has none. */
  states: LawLine[];
  /** Any line is stale. */
  stale: boolean;
}

/** The states in `plan`'s home list that have full rules (and so a law year), once each. */
export function planStates(plan: Pick<Plan, "tax">) {
  const codes = [...new Set(plan.tax.homes.map((h) => h.state))];
  return codes.map((c) => stateRules(c, plan)).filter((s) => s.year > 0);
}

export function lawNotice(today: Date, plan?: Pick<Plan, "tax">): LawNotice {
  const now = today.getFullYear();
  const fedAge = lawAge(today);
  const federal: LawLine = {
    text:
      fedAge > 0
        ? `These rules are from ${TAX_LAW.year}; this is ${now}. Brackets and Medicare premiums have changed since: treat tax figures as approximate and update Kumiren.`
        : `Uses ${TAX_LAW.year} federal rules, held level in today's dollars.`,
    stale: fedAge > 0,
    sources: [...TAX_LAW.sources, ...LIMITS_LAW.sources.map((s) => `${s} (${LIMITS_LAW.year} contribution limits and Social Security maximum)`)],
  };
  const states = plan
    ? planStates(plan).map(
        (s): LawLine => ({
          text:
            lawAge(today, s.year) > 0
              ? `${s.name}'s rules are from ${s.year}; this is ${now}. Its rules may have changed since: treat its tax figures as approximate and update Kumiren.`
              : `${s.name}'s rules are for ${s.year}.`,
          stale: lawAge(today, s.year) > 0,
          sources: s.sources,
        }),
      )
    : [];
  return { federal, states, stale: federal.stale || states.some((s) => s.stale) };
}
