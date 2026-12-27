import { advisorView, type DecisionView, type PricedOptions, type Searched } from "../decisions";
import type { Check } from "../figures";
import type { Plan } from "@kumiren/engine/plan";

/** How a decision's status begins when the advisor would now choose something else (see `statusOf`). */
const WOULD_CHOOSE = "The advisor would now choose";

/** What the advisor would now choose, per decision, as last worked out for the plan it was worked out for: the decision's record, and what it said. */
export type Said = Map<string, { record: string; text: string }>;

/** The prices and figure weights a worker made, and the plan they belong to. */
export interface Priced {
  plan: Plan;
  priced: PricedOptions;
  searched: Searched;
  material: [string, number][];
}

export interface StableView {
  view: { checks: Check[]; items: DecisionView[] };
  said: Said;
}

/**
 * The advisor's view of every decision, for grouping the agenda. Prices belong to the plan they were
 * worked out for: on any other plan none are used, so a decision just recorded is never flagged for
 * "the advisor would now choose" by the change it made itself. While they are worked out again, what
 * the advisor last said about each decision that hasn't changed since stays said, so Now holds still.
 */
export function stableView(plan: Plan, worked: Priced | null, said: Said, today: Date): StableView {
  const fresh = worked !== null && worked.plan === plan;
  const view = advisorView(plan, fresh ? worked.priced : null, worked ? new Map(worked.material) : null, today, fresh ? worked.searched : null);
  if (fresh) {
    const now: Said = new Map(
      view.items.flatMap((i) => {
        const text = i.status.record ? i.status.revisit.find((r) => r.startsWith(WOULD_CHOOSE)) : undefined;
        return text ? [[i.decision.key, { record: i.status.record!.id, text }] as const] : [];
      }),
    );
    return { view, said: now };
  }
  const items = view.items.map((i) => {
    const kept = said.get(i.decision.key);
    return kept && kept.record === i.status.record?.id ? { ...i, status: { ...i.status, revisit: [...i.status.revisit, kept.text] } } : i;
  });
  return { view: { ...view, items }, said };
}
