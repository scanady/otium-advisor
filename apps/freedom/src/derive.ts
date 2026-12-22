import { monthOf, retireMonth } from "@kumiren/engine";
import { followSources } from "./figures";
import { confirmedSaving, type Asset, type Objective, type Plan } from "@kumiren/engine/plan";
import { standardDeduction } from "@kumiren/engine/tax";
import { withAutoTax } from "@kumiren/engine/taxplan";

/**
 * Values the app can work out for you stay worked out until you set your own.
 * Runs after every edit: `prev` is the plan before the edit, `next` after it.
 *
 * - Tax on withdrawals is worked out year by year (taxplan.ts) while `withdrawalTaxAuto` is on.
 *   Typing a rate yourself turns it off; "use the worked-out rate" turns it back on.
 * - The most you could save a month follows take-home pay (see suggestedMaxSaving) while
 *   `maxMonthlySavingAuto` is on. Typing your own figure turns it off.
 * - Where you live for tax and the state of your home are one fact: whichever you say, the
 *   other follows (see syncHome).
 * - A figure you change becomes your estimate as of today, unless the same edit says where it
 *   came from (see followSources).
 */
export function applyDerived(prev: Plan, next: Plan, today: Date): Plan {
  let a = next.assumptions;
  // Starting over or importing swaps the whole plan; its rates and caps aren't something someone typed.
  const replaced = next.goals !== prev.goals && next.people !== prev.people;
  const editedTax = !replaced && a.withdrawalTax !== prev.assumptions.withdrawalTax && a.withdrawalTaxAuto === prev.assumptions.withdrawalTaxAuto;
  if (editedTax && a.withdrawalTaxAuto) a = { ...a, withdrawalTaxAuto: false };
  let plan = a === next.assumptions ? next : { ...next, assumptions: a };
  plan = syncHome(prev, plan);
  plan = withSavingCap(prev, plan, today, replaced);
  return followSources(prev, withAutoTax(plan, today), today);
}

/* ------------------------------------------------------------------ saving */

/** Headroom above today's saving, as a share of take-home pay, that the default "most you could save" allows. */
export const SAVING_HEADROOM = 0.2;

/** The people who are still working today. */
const working = (plan: Plan, today: Date) => plan.people.filter((p) => retireMonth(p) > monthOf(today.getFullYear(), today.getMonth() + 1));

/**
 * The most you could save a month, from pay: what you save now plus a fifth of take-home pay,
 * to the nearest $50. Null unless every one of you still working has given take-home pay.
 */
export function suggestedMaxSaving(plan: Plan, today: Date): number | null {
  const earners = working(plan, today);
  if (!earners.length || earners.some((p) => p.workIncome <= 0)) return null;
  const monthlyPay = earners.reduce((s, p) => s + p.workIncome, 0) / 12;
  // From what is confirmed, never from an increase that is only agreed: an unmade change can't raise its own ceiling.
  return Math.round((confirmedSaving(plan) + SAVING_HEADROOM * monthlyPay) / 50) * 50;
}

function withSavingCap(prev: Plan, plan: Plan, today: Date, replaced: boolean): Plan {
  let o: Objective = plan.objective;
  const edited = !replaced && o.maxMonthlySaving !== prev.objective.maxMonthlySaving && o.maxMonthlySavingAuto === prev.objective.maxMonthlySavingAuto;
  if (edited && o.maxMonthlySavingAuto) o = { ...o, maxMonthlySavingAuto: false };
  if (o.maxMonthlySavingAuto) {
    const suggested = suggestedMaxSaving(plan, today);
    if (suggested !== o.maxMonthlySaving) o = { ...o, maxMonthlySaving: suggested };
  }
  return o === plan.objective ? plan : { ...plan, objective: o };
}

/* -------------------------------------------------------------- home state */

/** The home you own today: its state is where you live for tax. */
export const homeAsset = (plan: Pick<Plan, "assets">): Asset | undefined => plan.assets.find((a) => a.kind === "home" && !a.purchaseGoal);

/** Says where you live for tax: the first home's state and the state of the home you own, together. */
export function setHomeState(plan: Plan, state: string): Plan {
  const asset = homeAsset(plan);
  return {
    ...plan,
    tax: { ...plan.tax, homeSaid: true, homes: plan.tax.homes.map((h, i) => (i === 0 ? { ...h, state } : h)) },
    assets: plan.assets.map((a) => (a === asset ? { ...a, state } : a)),
  };
}

/**
 * Keeps "where you live for tax" and the home asset's state as one fact. A state you pick on
 * either side wins and the other follows; with nothing picked, a home that names its state
 * answers the question. Saying a state, or a flat rate for another one, marks it as said.
 */
function syncHome(prev: Plan, plan: Plan): Plan {
  const t = plan.tax;
  const home = t.homes[0];
  if (!home) return plan;
  const was = prev.tax.homes[0];
  const asset = homeAsset(plan);
  const assetBefore = homeAsset(prev);
  // A change that also flips "said" replaced the whole plan (start over, import); it isn't someone picking a state.
  const homeEdited = t.homeSaid === prev.tax.homeSaid && (home.state !== was?.state || (home.state === "other" && t.stateRate !== prev.tax.stateRate));
  const assetEdited = asset !== undefined && asset.state !== "" && (asset.id !== assetBefore?.id || asset.state !== assetBefore.state);

  let state = home.state;
  let said = t.homeSaid;
  let assetState = asset?.state ?? "";
  if (assetEdited && asset) {
    state = asset.state;
    said = true;
  } else if (homeEdited) {
    said = true;
    if (asset) assetState = state;
  } else if (!said && asset && asset.state !== "") {
    state = asset.state;
    said = true;
  } else if (said && asset && asset.state === "") assetState = state;

  const homeChanged = state !== home.state || said !== t.homeSaid;
  const assetChanged = asset !== undefined && assetState !== asset.state;
  if (!homeChanged && !assetChanged) return plan;
  return {
    ...plan,
    tax: homeChanged ? { ...t, homeSaid: said, homes: t.homes.map((h, i) => (i === 0 ? { ...h, state } : h)) } : t,
    assets: assetChanged ? plan.assets.map((a) => (a === asset ? { ...a, state: assetState } : a)) : plan.assets,
  };
}

/* ---------------------------------------------------------- taxable income */

/** What pay, tax and payroll saving leave of a dollar of take-home plus saving: a rough blended 22% goes to federal, FICA and state tax. */
const KEPT_OF_GROSS = 0.78;

/**
 * A rough guess at this year's taxable income from take-home pay, for someone without last
 * year's return to hand: pay before tax, less what's saved before tax and the standard
 * deduction. Null unless everyone still working has given take-home pay.
 */
export function estimateTaxableNow(plan: Plan, today: Date): number | null {
  const earners = working(plan, today);
  if (!earners.length || earners.some((p) => p.workIncome <= 0)) return null;
  const saved = plan.savings.monthlyContribution * 12;
  const gross = (earners.reduce((s, p) => s + p.workIncome, 0) + saved) / KEPT_OF_GROSS;
  const taxable = gross - saved - standardDeduction(plan.people.length > 1 ? "joint" : "single", 0, today.getFullYear());
  return Math.max(0, Math.round(taxable / 1_000) * 1_000);
}
