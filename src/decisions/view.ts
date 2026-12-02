import { checkFigures, listFigures, materiality, type Check } from "../figures";
import type { Advisor } from "../engine";
import type { DecisionMetrics, Plan } from "../plan";
import { buildContext } from "./context";
import { decisionMetrics, safe } from "./objective";
import { solveReach } from "./reach";
import { decisionsFor, decisionsIn } from "./registry";
import { isOpen, statusOf } from "./status";
import type { Advice, Decision, Evaluated, Reach, StageId, Status, Urgency } from "./types";

/** Plain-data results posted back by the worker: metrics per decision key and option id. */
export type PricedOptions = Record<string, Record<string, DecisionMetrics>>;

/** Prices every option that changes the plan (or only those of decision `only`). Heavy: run it in a worker. */
export function priceDecisions(plan: Plan, today: Date, reach: Reach | null = null, only?: string): PricedOptions {
  const out: PricedOptions = {};
  const base = decisionMetrics(plan, today);
  for (const d of decisionsIn(buildContext(plan, today, reach))) {
    if (!d.priced || (only && d.key !== only)) continue;
    out[d.key] = Object.fromEntries(d.options.map((o) => [o.id, o.apply ? decisionMetrics(o.apply(plan), today) : base]));
  }
  return out;
}

/**
 * Prices every option; and when no option of the freedom decision keeps needs safe, works out what
 * would (see `solveReach`) and prices that too. Heavy: run it in a worker.
 */
export function priceWithReach(plan: Plan, today: Date): { priced: PricedOptions; reach: Reach | null } {
  const priced = priceDecisions(plan, today);
  const metrics = priced["freedom-date"];
  const freedom = decisionsFor(plan, today).find((d) => d.key === "freedom-date");
  // An option that keeps needs safe but is ruled out (more than could be saved) doesn't count.
  if (!freedom || !metrics || freedom.options.some((o) => !o.ruledOut && safe(metrics[o.id], plan.objective))) return { priced, reach: null };
  const reach = solveReach(plan, today);
  return { priced: { ...priced, ...priceDecisions(plan, today, reach, "freedom-date") }, reach };
}

export interface DecisionView {
  decision: Decision;
  evaluated: Evaluated[];
  advice: Advice;
  status: Status;
}

/** Whether every figure the decision shows is there: always for one the projection doesn't price. */
export const isPriced = (v: DecisionView) => !v.decision.priced || v.evaluated.every((e) => e.metrics);

/** Every decision with its options priced (where `priced` has them), its advice and its status. */
export function advisorView(plan: Plan, priced: PricedOptions | null, material: Map<string, number> | null, today: Date, reach: Reach | null = null): { checks: Check[]; items: DecisionView[] } {
  const ctx = buildContext(plan, today, reach);
  const checks = checkFigures(plan, today, material ?? undefined);
  const decisions = decisionsIn(ctx);
  const items = decisions.map((decision) => {
    const evaluated = decision.options.map((option) => ({ option, metrics: priced?.[decision.key]?.[option.id] ?? null }));
    const advice = decision.advise(evaluated, plan.objective);
    return { decision, evaluated, advice, status: statusOf(ctx, decision, decisions, checks, advice, evaluated) };
  });
  return { checks, items };
}

/** A decision that's still open, as plain data for the pages that point to it. */
export interface OpenDecision {
  key: string;
  stage: StageId;
  question: string;
  why: string;
  advisor: Advisor;
  /** How soon the plan calls for it; null when nothing in the plan does. */
  urgency: Urgency | null;
  questions: string[];
  leverId?: string;
  /** The label of the option the advisor recommends. */
  recommended: string | null;
  /** Why a decision already made is worth another look. */
  revisit: string | null;
  /** A decision that comes first isn't made yet. It can still be recorded. */
  waiting: boolean;
}

/** What the worker posts back: plain data only. */
export interface AdvisorSnapshot {
  priced: PricedOptions;
  /** What it would take to reach the household's bar, when no option of the freedom decision does; null otherwise. */
  reach: Reach | null;
  /** Points of funding each figure moves at ±10%, by figure key. */
  material: [string, number][];
  /** Decisions to make or look at again, in the order to take them. Only those with every figure worked out. */
  open: OpenDecision[];
}

export function advisorSnapshot(plan: Plan, today: Date): AdvisorSnapshot {
  const { priced, reach } = priceWithReach(plan, today);
  const material = materiality(plan, listFigures(plan), today);
  const { items } = advisorView(plan, priced, material, today, reach);
  const open = items
    .filter((v) => isOpen(v.status) && isPriced(v))
    .map(({ decision: d, advice, status }): OpenDecision => ({
      key: d.key,
      stage: d.stage,
      question: d.question,
      why: d.why,
      advisor: d.advisor,
      urgency: d.urgency ?? null,
      questions: d.questions ?? [],
      leverId: d.leverId,
      recommended: d.options.find((o) => o.id === advice.recommended)?.label ?? null,
      revisit: status.revisit[0] ?? null,
      waiting: status.waitingOn.length > 0,
    }));
  return { priced, reach, material: [...material], open };
}

/** Where to send someone to make a decision: the first one open that isn't waiting on another, else the first open. */
export const nextDecision = (advisor: { open: OpenDecision[] } | null): OpenDecision | null => advisor?.open.find((o) => !o.waiting) ?? advisor?.open[0] ?? null;
