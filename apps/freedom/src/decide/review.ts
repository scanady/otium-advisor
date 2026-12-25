import type { Advisor, Result } from "@kumiren/engine";
import { chancePercent } from "@kumiren/engine/format";
import { ADVISOR_ORDER } from "../guidance";
import { planHasRoomToSpare } from "../narrative";
import { alignment } from "../votes";
import { listedGoals, hasPricedGoal, type Plan } from "@kumiren/engine/plan";
import type { Urgency } from "../decisions";
import { URGENCY_LABEL, type Agenda, type AgendaItem } from "./agenda";

/**
 * The plan, reviewed: each role that can help looks at it through its own lens and says where it
 * stands (a verdict from its own open items, so the review and the agenda never disagree), the
 * finding that matters most, and what is working. Rules over this plan's figures; nothing is
 * worked out here that the plan hasn't already worked out.
 */

export type Verdict = Urgency | "ok";

/** How an item, or a whole lens, asks to be taken: the agenda's own wording, plus "On track" for a lens with nothing open. */
export const VERDICT_LABEL: Record<Verdict, string> = { ...URGENCY_LABEL, ok: "On track" };

export interface Lens {
  who: Advisor;
  verdict: Verdict;
  /** The open item that sets the verdict: its finding is the lens's headline. */
  lead: AgendaItem | null;
  /** Open items for this role, most urgent first; set-aside ones left out. */
  items: AgendaItem[];
  /** What is working, when it is earned. */
  strength: string | null;
}

const RANK: Record<Urgency, number> = { now: 0, soon: 1, later: 2 };

/** Open items that count toward a verdict: in Now or Later, not set aside or handed on. */
function counted(agenda: Agenda): AgendaItem[] {
  return [...agenda.now, ...agenda.later].filter((i) => !i.checkin && i.kind !== "figure" && (i.state === "open" || i.state === "revisit"));
}

/** What is working through each lens, from figures the plan has already worked out. */
function strengthOf(who: Advisor, plan: Plan, r: Result): string | null {
  if (!hasPricedGoal(plan)) return null;
  const markets = r.odds.markets;
  switch (who) {
    case "planner":
      if (r.onPlan.coreCoverage >= 1) return planHasRoomToSpare(r) ? "The core is fully funded on your plan, with room to spare." : "The core is fully funded on your plan.";
      if (markets && markets.needsHold >= plan.objective.needsHold) return `Needs last to the end in ${chancePercent(markets.needsHold)} of market runs, above your bar.`;
      return null;
    case "tax":
      return plan.assumptions.withdrawalTaxAuto ? "Tax is worked out year by year from your accounts and income, not guessed." : null;
    case "estate": {
      const legacy = r.onPlan.layers.find((l) => l.layer === "legacy");
      if (plan.legacy.mode === "spend") return null;
      // What you leave can sit above needs in no order the household chose: never good news while built-in costs and needs go unpaid.
      const needs = r.onPlan.layers.find((l) => l.layer === "needs");
      return legacy && legacy.items.length && legacy.funded >= 0.995 && (needs?.funded ?? 1) >= 0.995 && r.onPlan.reached !== null ? "What you mean to leave is funded on your plan." : null;
    }
    case "insurance":
      return plan.policies.length > 0 ? `${plan.policies.length === 1 ? "A policy is" : `${plan.policies.length} policies are`} in the plan, so the early-death check counts it.` : null;
    case "you": {
      if (plan.people.length < 2) return null;
      const goals = listedGoals(plan);
      const agreed = goals.filter((g) => alignment(g, true) === "agree").length;
      return goals.length > 0 && agreed / goals.length >= 0.75 ? `You agree on ${agreed} of ${goals.length} goals.` : null;
    }
  }
}

/** One lens per role, in the order the roles are always listed. */
export function reviewPlan(plan: Plan, r: Result, agenda: Agenda): Lens[] {
  const open = counted(agenda);
  return ADVISOR_ORDER.map((who) => {
    const items = open.filter((i) => i.advisor === who).sort((a, b) => RANK[a.urgency] - RANK[b.urgency]);
    const lead = items[0] ?? null;
    return { who, verdict: lead ? lead.urgency : "ok", lead, items, strength: strengthOf(who, plan, r) };
  });
}
