import type { Advisor, Month, Result } from "../engine";
import type { Check, FigureKind } from "../figures";
import type { DecisionMetrics, DecisionRecord, Objective, Person, Plan } from "../plan";

export type StageId = "basics" | "goals" | "freedom" | "bridge" | "saving" | "social-security" | "withdrawals" | "investing" | "legacy";

/** now: affects whether needs are safe. soon: before the freedom date. later: worth doing, not urgent. */
export type Urgency = "now" | "soon" | "later";

export interface OptionAction {
  text: string;
  who: Advisor;
  /** Days from today; null for no deadline. */
  dueDays: number | null;
}

export interface Option {
  /** Short and stable: a recorded decision finds its option again by this id, so it never encodes figures that drift. */
  id: string;
  label: string;
  detail: string;
  /** The plan with this option taken; omitted when it changes no figure (only actions follow). */
  apply?: (plan: Plan) => Plan;
  /** What the plan does today. */
  current?: boolean;
  /** Said alongside the recommendation when this option is the one recommended. */
  caveat?: string;
  /** Why this option can't be the recommendation (e.g. more saving than you said you can manage). */
  ruledOut?: string;
  actions?: OptionAction[];
}

export interface Evaluated {
  option: Option;
  /** Null for an option the projection doesn't price, or while the figures are still running. */
  metrics: DecisionMetrics | null;
}

export interface Advice {
  /** The recommended option; null when it's for you alone to answer. */
  recommended: string | null;
  reason: string;
  /** What would change the answer. */
  flip: string | null;
}

/**
 * What every stage module reads: the plan, today, and the projection worked out once for all of
 * them (without market histories: the options are priced separately, in a worker).
 */
export interface DecisionContext {
  plan: Plan;
  today: Date;
  /** The projection of `plan` without market histories. */
  result: Result;
  timeline: Result["timeline"];
  /** The month `today` falls in. */
  nowMonth: Month;
  couple: boolean;
  /** Who is still working. */
  working: Person[];
  /** Who stops working under 59½ (and is still under it when freedom starts). */
  early: Person[];
  /** The decision recorded last for this key. */
  latest: (key: string) => DecisionRecord | null;
}

export interface Decision {
  key: string;
  stage: StageId;
  question: string;
  /** Why it matters, in this plan's numbers. */
  why: string;
  advisor: Advisor;
  /** Kinds of figure it rests on: unresolved checks on them hold it up. */
  needs: readonly FigureKind[];
  /** Keys (or key prefixes, e.g. "goal-priority") of decisions that come first. Advisory: they can still be recorded out of order. */
  after: string[];
  /** Why the answer may change once the projection can see more; null when it can't. */
  provisional: string | null;
  /** True when options are priced by the projection. */
  priced: boolean;
  options: Option[];
  advise: (ev: Evaluated[], obj: Objective) => Advice;
  /**
   * The inputs it rests on, as text, worked out from the context of the plan it describes (never
   * from the plan it was built from); when this changes, the decision is worth another look.
   */
  basisOf: (ctx: DecisionContext) => string;
  /** Bump when `basisOf` changes shape, so records made before aren't all flagged. Default 1. */
  basisVersion?: number;
  /** Look again after this many months even if nothing has changed; null for never. */
  revisitMonths: number | null;
  /** How soon the plan calls for it. Absent: nothing in the plan calls for it, so Next steps leaves it out. */
  urgency?: Urgency;
  /** Questions to take to the advisor (or to ask each other). */
  questions?: string[];
  /** A What if lever that tries this. */
  leverId?: string;
}

/** One stage of the decisions: what it's called, and the decisions it has for this plan. */
export interface StageModule {
  id: StageId;
  title: string;
  heading: string;
  lead: string;
  decide: (ctx: DecisionContext) => Decision[];
}

export interface Status {
  record: DecisionRecord | null;
  /** Why a recorded decision is worth another look; empty when it isn't. */
  revisit: string[];
  /** Checks on the figures it rests on that hold it up. Advisory: it can still be recorded. */
  checks: Check[];
  /** Decisions that come first and aren't decided yet. Advisory: it can still be recorded. */
  waitingOn: Decision[];
}
