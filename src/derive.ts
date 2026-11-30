import { estimatedWithdrawalTax } from "./accounts";
import type { Plan } from "./plan";

/**
 * Values the app can work out for you stay worked out until you set your own.
 * Runs after every edit: `prev` is the plan before the edit, `next` after it.
 *
 * - Tax on withdrawals follows the account mix while `withdrawalTaxAuto` is on. Typing a
 *   rate yourself turns it off; "use automatic" turns it back on.
 */
export function applyDerived(prev: Plan, next: Plan): Plan {
  let a = next.assumptions;
  const editedTax = a.withdrawalTax !== prev.assumptions.withdrawalTax && a.withdrawalTaxAuto === prev.assumptions.withdrawalTaxAuto;
  if (editedTax && a.withdrawalTaxAuto) a = { ...a, withdrawalTaxAuto: false };
  if (a.withdrawalTaxAuto) {
    const est = estimatedWithdrawalTax(next.savings);
    if (est !== null) {
      const rate = Math.round(est * 100) / 100;
      if (rate !== a.withdrawalTax) a = { ...a, withdrawalTax: rate };
    }
  }
  return a === next.assumptions ? next : { ...next, assumptions: a };
}
