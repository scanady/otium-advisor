import { describeChanges } from "../changes";
import { withConfirmedSaving } from "../decisions/status";
import { diffPlan, type Recorded } from "../decisions/undo";
import { newId, type Plan } from "@kumiren/engine/plan";
import { applyOps } from "./ops";
import type { Proposal } from "./types";

/** The key an approved proposal is recorded under: one per proposal, never one of the decisions Kumiren raises itself. */
export const recordKey = (p: Pick<Proposal, "id">) => `assistant:${p.id}`;

/**
 * The plan with the changes the household kept, and the decision written down: who agreed, what changed and the exact values
 * it replaced, so it appears in the history and can be taken back like any other. `kept` is positions in `proposal.ops`.
 */
export function approve(plan: Plan, proposal: Proposal, kept: number[], agreed: boolean[], note: string, today: Date): Plan {
  const skip = new Set(proposal.ops.map((_, i) => i).filter((i) => !kept.includes(i)));
  const applied = applyOps(plan, proposal.ops, skip);
  const next = withConfirmedSaving(plan, applied.plan);
  const record: Recorded = {
    id: newId(),
    key: recordKey(proposal),
    date: today.toISOString(),
    question: proposal.title,
    choice: "approved",
    choiceLabel: kept.map((i) => applied.text[i]).join("; "),
    recommended: null,
    reason: proposal.rationale,
    provisional: false,
    agreed,
    note: note.trim(),
    metrics: null,
    basis: "",
    actions: [],
    applied: { changes: describeChanges(plan, next), revert: diffPlan(plan, next) },
  };
  return { ...next, decisions: [...next.decisions, record] };
}
