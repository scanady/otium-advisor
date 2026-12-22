import { describeChanges } from "../changes";
import { chanceSentence, coreFunded, listNames, meetsBars, needsHeld, planSentence } from "../decisions/answer";
import { metricsOf } from "../decisions/objective";
import { project } from "@kumiren/engine";
import { estimate, monthLabelLong, percent, savingNeeded } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import { applyOps, type Op } from "./ops";

/*
 * What an assistant is told about a plan, and what a proposal would do to it. Every figure is worked out by the engine
 * and worded through `format.ts` and the answer sentences the screens use, so the assistant repeats what the household
 * would read, and never has to write a number of its own.
 */

export interface Figures {
  /** "On your plan, freedom is funded." or "On your plan, the core is 53% funded." */
  onYourPlan: string;
  /** "Needs last to the end in 67% of market runs." */
  inMarkets: string;
  freedom: string;
  /** The household's bar for needs in a worse market, as a percentage. */
  needsBar: string;
  coreFunded: boolean;
  needsHeld: boolean;
  /** Both bars met. */
  meetsBars: boolean;
  /** What is not fully funded on the plan, first cut first. */
  cutOnYourPlan: string;
  /** What a worse market cuts. */
  cutInAWorseMarket: string;
  savingNow: string;
  /** The saving that funds the core on the plan; null when freedom has begun. */
  savingToFundIt: string | null;
  toHeirs: string;
}

/** The headline figures of a plan, with the market runs. Heavy: about as much work as the page does for Overview. */
export function figuresOf(plan: Plan, today: Date): Figures {
  const r = project(plan, { today, skipEarliest: true });
  const m = metricsOf(r);
  return {
    onYourPlan: planSentence(m),
    inMarkets: chanceSentence(m),
    freedom: monthLabelLong(m.freedom),
    needsBar: percent(plan.objective.needsHold),
    coreFunded: coreFunded(m),
    needsHeld: needsHeld(m, plan.objective),
    meetsBars: meetsBars(m, plan.objective),
    cutOnYourPlan: m.planCuts.length ? listNames(m.planCuts, 5) : "nothing",
    cutInAWorseMarket: m.worse.cuts.length ? listNames(m.worse.cuts, 5) : "nothing",
    savingNow: `${estimate(plan.savings.monthlyContribution)} a month`,
    savingToFundIt: r.requiredMonthly === null ? null : `${savingNeeded(r.requiredMonthly)} a month`,
    toHeirs: estimate(r.toHeirs),
  };
}

export interface Impact {
  before: Figures;
  after: Figures;
  /** Plain sentences for everything that differs, as Explore and the check-in say them. */
  changes: string[];
  /** Each op in words. */
  text: string[];
  /** Each op as the plan read when this was worked out. */
  saw: string[];
  problems: { at: number; why: string }[];
}

/** What taking these ops would do: the figures before and after, and the changes in words. */
export function impactOf(plan: Plan, ops: Op[], today: Date): Impact {
  const applied = applyOps(plan, ops);
  return { before: figuresOf(plan, today), after: figuresOf(applied.plan, today), changes: describeChanges(plan, applied.plan), text: applied.text, saw: applied.saw, problems: applied.problems };
}
