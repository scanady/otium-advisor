import { advisorSnapshot, advisorView, decisionsFor, priceDecisions } from "../decisions";
import { coreFunded, cutsText, meetsBars } from "../decisions/answer";
import { searchFree } from "../decisions/search";
import { withSearch } from "../decisions/view";
import { URGENCY_LABEL } from "../decide/agenda";
import { chancePercent, estimate, fundedPercent, monthLabelLong } from "@kumiren/engine/format";
import { advisorTitle } from "../guidance";
import type { DecisionMetrics, Plan } from "@kumiren/engine/plan";

/*
 * The decisions Kumiren raises (the Decide agenda's items), for an assistant: which are open, and for one of them every
 * option priced the way the page prices it, with the advisor's own suggestion. Choosing is the household's; an assistant
 * can only propose changes (propose_changes), which Kumiren prices again.
 */

export interface OpenItem {
  key: string;
  question: string;
  why: string;
  from: string;
  /** "Act now", "Act before freedom", "Worth doing"; null when nothing in the plan calls for it. */
  urgency: string | null;
  suggested: string | null;
  lookAgain: string | null;
  /** A decision that comes first isn't made yet; it can still be taken. */
  waitsOnAnother: boolean;
}

/** Heavy: prices every option of every decision. */
export function openDecisions(plan: Plan, today: Date): OpenItem[] {
  return advisorSnapshot(plan, today).open.map((d) => ({
    key: d.key,
    question: d.question,
    why: d.why,
    from: advisorTitle(d.advisor, plan.people),
    urgency: d.urgency ? URGENCY_LABEL[d.urgency] : null,
    suggested: d.recommended,
    lookAgain: d.revisit,
    waitsOnAnother: d.waiting,
  }));
}

const figuresOf = (m: DecisionMetrics, plan: Plan) => ({
  core: coreFunded(m) ? "Funded" : `${fundedPercent(m.coreOnPlan)} funded`,
  needsLastToTheEnd: `${chancePercent(m.needsHold)} of market runs`,
  freedom: monthLabelLong(m.freedom),
  cutInAWorseMarket: cutsText(m.worse),
  leftForHeirs: estimate(m.legacy),
  meetsBothBars: meetsBars(m, plan.objective),
});

export interface DecisionDetail {
  key: string;
  question: string;
  why: string;
  from: string;
  options: { id: string; label: string; says: string; thisIsTodaysPlan: boolean; ruledOut: string | null; suggested: boolean; figures: ReturnType<typeof figuresOf> | null }[];
  suggestion: { option: string | null; reason: string; whatWouldChangeIt: string | null };
  decided: { date: string; chose: string } | null;
}

/** One decision with each option priced; null when there is no such decision. Heavy. */
export function decisionDetail(plan: Plan, today: Date, key: string): DecisionDetail | null {
  if (!decisionsFor(plan, today).some((d) => d.key === key)) return null;
  const { priced, searched } = withSearch(plan, today, priceDecisions(plan, today, null, key), searchFree(plan, today));
  const view = advisorView(plan, priced, null, today, searched).items.find((v) => v.decision.key === key);
  if (!view) return null;
  const { decision: d, evaluated, advice, status } = view;
  return {
    key,
    question: d.question,
    why: d.why,
    from: advisorTitle(d.advisor, plan.people),
    options: evaluated.map(({ option: o, metrics }) => ({
      id: o.id,
      label: o.label,
      says: o.detail,
      thisIsTodaysPlan: !!o.current,
      ruledOut: o.ruledOut ?? null,
      suggested: advice.recommended === o.id,
      figures: metrics ? figuresOf(metrics, plan) : null,
    })),
    suggestion: { option: d.options.find((o) => o.id === advice.recommended)?.label ?? null, reason: advice.reason, whatWouldChangeIt: advice.flip },
    decided: status.record ? { date: status.record.date, chose: status.record.choiceLabel } : null,
  };
}
