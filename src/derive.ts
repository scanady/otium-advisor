import { followSources } from "./figures";
import type { Plan } from "./plan";
import { withAutoTax } from "./taxplan";

/**
 * Values the app can work out for you stay worked out until you set your own.
 * Runs after every edit: `prev` is the plan before the edit, `next` after it.
 *
 * - Tax on withdrawals is worked out year by year (taxplan.ts) while `withdrawalTaxAuto` is on.
 *   Typing a rate yourself turns it off; "use the worked-out rate" turns it back on.
 * - A figure you change becomes your estimate as of today, unless the same edit says where it
 *   came from (see followSources).
 */
export function applyDerived(prev: Plan, next: Plan, today: Date = new Date()): Plan {
  let a = next.assumptions;
  const editedTax = a.withdrawalTax !== prev.assumptions.withdrawalTax && a.withdrawalTaxAuto === prev.assumptions.withdrawalTaxAuto;
  if (editedTax && a.withdrawalTaxAuto) a = { ...a, withdrawalTaxAuto: false };
  const withTax = withAutoTax(a === next.assumptions ? next : { ...next, assumptions: a }, today);
  return followSources(prev, withTax, today);
}
