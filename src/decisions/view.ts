import { checkFigures, listFigures, materiality, type Check } from "../figures";
import type { Advisor } from "../engine";
import type { DecisionMetrics, Plan } from "../plan";
import { buildContext } from "./context";
import { decisionMetrics } from "./objective";
import { decisionsFor, decisionsIn } from "./registry";
import { isOpen, statusOf } from "./status";
import type { Advice, Decision, Evaluated, StageId, Status, Urgency } from "./types";

/** Plain-data results posted back by the worker: metrics per decision key and option id. */
export type PricedOptions = Record<string, Record<string, DecisionMetrics>>;

/** Prices every option that changes the plan. Heavy: run it in a worker. */
export function priceDecisions(plan: Plan, today: Date = new Date()): PricedOptions {
  const out: PricedOptions = {};
  const base = decisionMetrics(plan, today);
  for (const d of decisionsFor(plan, today)) {
    if (!d.priced) continue;
    out[d.key] = Object.fromEntries(d.options.map((o) => [o.id, o.apply ? decisionMetrics(o.apply(plan), today) : base]));
  }
  return out;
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
export function advisorView(plan: Plan, priced: PricedOptions | null, material: Map<string, number> | null, today: Date = new Date()): { checks: Check[]; items: DecisionView[] } {
  const ctx = buildContext(plan, today);
  const checks = checkFigures(plan, today, material ?? undefined);
  const decisions = decisionsIn(ctx);
  const items = decisions.map((decision) => {
    const evaluated = decision.options.map((option) => ({ option, metrics: priced?.[decision.key]?.[option.id] ?? null }));
    const advice = decision.advise(evaluated, plan.objective);
    return { decision, evaluated, advice, status: statusOf(ctx, decision, decisions, checks, advice) };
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
  /** Points of funding each figure moves at ±10%, by figure key. */
  material: [string, number][];
  /** Decisions to make or look at again, in the order to take them. Only those with every figure worked out. */
  open: OpenDecision[];
}

export function advisorSnapshot(plan: Plan, today: Date = new Date()): AdvisorSnapshot {
  const priced = priceDecisions(plan, today);
  const material = materiality(plan, listFigures(plan), today);
  const { items } = advisorView(plan, priced, material, today);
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
  return { priced, material: [...material], open };
}

/** Where to send someone to make a decision: the first one open that isn't waiting on another, else the first open. */
export const nextDecision = (advisor: { open: OpenDecision[] } | null): OpenDecision | null => advisor?.open.find((o) => !o.waiting) ?? advisor?.open[0] ?? null;
