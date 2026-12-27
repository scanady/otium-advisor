import { checkFigures, listFigures, materiality, type Check } from "../figures";
import type { Advisor } from "@kumiren/engine";
import type { DecisionMetrics, Plan } from "@kumiren/engine/plan";
import { buildContext } from "./context";
import { meetsBars } from "./answer";
import { decisionMetrics } from "./objective";
import { solveReach } from "./reach";
import { searchFree, soonerWith, type Free } from "./search";
import { decisionsFor, decisionsIn } from "./registry";
import { isOpen, statusOf } from "./status";
import type { Advice, Decision, Evaluated, Searched, StageId, Status, Urgency } from "./types";

/** Plain-data results posted back by the worker: metrics per decision key and option id. */
export type PricedOptions = Record<string, Record<string, DecisionMetrics>>;

/** The keys of the decisions the projection prices, in order: what can be shared out between workers. */
export const pricedKeys = (plan: Plan, today: Date): string[] => decisionsIn(buildContext(plan, today, null)).filter((d) => d.priced).map((d) => d.key);

/** Prices every option that changes the plan, except those in `have` (or only those of decision `only`, or of the decisions in it). Heavy: run it in a worker. */
export function priceDecisions(plan: Plan, today: Date, searched: Searched | null = null, only?: string | ReadonlySet<string>, have: PricedOptions = {}): PricedOptions {
  const out: PricedOptions = {};
  const base = decisionMetrics(plan, today);
  const wanted = (key: string) => only === undefined || (typeof only === "string" ? key === only : only.has(key));
  for (const d of decisionsIn(buildContext(plan, today, searched))) {
    if (!d.priced || !wanted(d.key)) continue;
    out[d.key] = Object.fromEntries(d.options.map((o) => [o.id, have[d.key]?.[o.id] ?? (o.apply ? decisionMetrics(o.apply(plan), today) : base)]));
  }
  return out;
}

/** Prices every option, with what the long searches find among them. Heavy: run it in a worker. */
export function priceWithSearch(plan: Plan, today: Date): { priced: PricedOptions; searched: Searched } {
  return withSearch(plan, today, priceDecisions(plan, today), searchFree(plan, today));
}

const SEARCHED = new Set(["freedom-date", "social-security", "drawdown"]);

/**
 * The second half of `priceWithSearch`, for options already priced (possibly by several workers at once). When no option of
 * the freedom decision meets both bars, works out what would (see `solveReach`), and how much sooner better free choices
 * would get there; then prices what the searches added.
 */
export function withSearch(plan: Plan, today: Date, priced: PricedOptions, free: Free): { priced: PricedOptions; searched: Searched } {
  const metrics = priced["freedom-date"];
  const freedom = decisionsFor(plan, today).find((d) => d.key === "freedom-date");
  // An option that meets both bars but can't be recommended (ruled out, or needing a saving limit nobody has given) doesn't count.
  const short = !!freedom && !!metrics && !freedom.options.some((o) => !o.ruledOut && !o.needsCap && meetsBars(metrics[o.id], plan.objective));
  const reach = short ? solveReach(plan, today) : null;
  const searched: Searched = { reach, free, sooner: short ? soonerWith(plan, today, reach!.shift) : null };
  return { priced: { ...priced, ...priceDecisions(plan, today, searched, SEARCHED, priced) }, searched };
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
export function advisorView(plan: Plan, priced: PricedOptions | null, material: Map<string, number> | null, today: Date, searched: Searched | null = null): { checks: Check[]; items: DecisionView[] } {
  const ctx = buildContext(plan, today, searched);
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
  searched: Searched;
  /** Points of funding each figure moves at ±10%, by figure key. */
  material: [string, number][];
  /** Decisions to make or look at again, in the order to take them. Only those with every figure worked out. */
  open: OpenDecision[];
}

export function advisorSnapshot(plan: Plan, today: Date): AdvisorSnapshot {
  const { priced, searched } = priceWithSearch(plan, today);
  return snapshotFrom(plan, today, priced, searched, materialFigures(plan, today));
}

/** How much each figure moves the plan, as plain data. */
export const materialFigures = (plan: Plan, today: Date): [string, number][] => [...materiality(plan, listFigures(plan), today)];

/** The snapshot from its parts: what is left once options are priced and figures weighed. Quick. */
export function snapshotFrom(plan: Plan, today: Date, priced: PricedOptions, searched: Searched, material: [string, number][]): AdvisorSnapshot {
  const { items } = advisorView(plan, priced, new Map(material), today, searched);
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
  return { priced, searched, material: [...material], open };
}
