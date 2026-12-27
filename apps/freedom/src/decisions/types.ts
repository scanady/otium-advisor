import type { Advisor, Month, Result } from "@kumiren/engine";
import type { Free } from "./search";
import type { Check, FigureKind } from "../figures";
import type { DecisionMetrics, DecisionRecord, Objective, Person, Plan } from "@kumiren/engine/plan";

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
  /** Set on an option that spends less on goals: the list keeps one in sight, so spending is weighed beside date and saving. */
  lever?: "spending";
  label: string;
  /** What choosing this means in the household's own terms ("Work longer to keep your goals"), said before its figures. */
  lead?: string;
  /** The option as something to do, where its label alone doesn't say what it is about ("claim Social Security with…"). */
  asks?: string;
  detail: string;
  /** What it changes besides the date and the saving, said in its row: "Alex claims Social Security at 70". */
  takes?: string;
  /** Where its figures come from, in one sentence, when the row says the rest ("The least saving that meets both bars."). */
  basis?: string;
  /** The plan with this option taken; omitted when it changes no figure (only actions follow). */
  apply?: (plan: Plan) => Plan;
  /** What the plan does today. */
  current?: boolean;
  /** Said alongside the recommendation when this option is the one recommended. */
  caveat?: string;
  /** A saving this option asks for that the household has not yet seen going in: said whenever the option is on the table. */
  confirm?: string;
  /** Why this option can't be the recommendation (e.g. more saving than the most you could manage). */
  ruledOut?: string;
  /** More saving than today while the most you could save is not known: feasibility is unknown, so it can't be the recommendation until that is said. */
  needsCap?: boolean;
  /** Saves less a month than the plan does today: it asks less of you. */
  savesLess?: boolean;
  actions?: OptionAction[];
  /** One of the changes that would bring the plan to both bars when nothing else does. */
  reaches?: boolean;
}

export interface Evaluated {
  option: Option;
  /** Null for an option the projection doesn't price, or while the figures are still running. */
  metrics: DecisionMetrics | null;
}

export interface Advice {
  /** The recommended option; null when it's for you alone to answer, and when nothing offered meets both bars. */
  recommended: string | null;
  reason: string;
  /** What would change the answer. */
  flip: string | null;
  /** Chosen on what heirs receive rather than on the whole objective: the confidence says so in those terms. */
  onHeirs?: boolean;
  /** Set when no option the household set meets both bars: what it would take, and the best of what falls short. */
  shortfall?: Shortfall;
}

/** No option meets both bars: what would, and the best compromise short of them. */
export interface Shortfall {
  /** How much of the core the plan as it stands funds on your plan, 0–1. */
  core: number;
  /** Share of market histories in which needs hold on the plan as it stands. */
  needs: number;
  /** The household's worse-market bar (`objective.needsHold`). */
  bar: number;
  /** Ids of the options that meet both bars, each priced. */
  reaches: string[];
  /** The id of the best option that falls short, offered as a compromise; null when there is none. */
  compromise: string | null;
}

/**
 * What it would take to meet both bars, found with the market histories (so only in a
 * worker): each is null when no amount of that one change does it.
 */
export interface Reach {
  /** Months later than the plan's freedom date, at today's saving. */
  shift: number | null;
  /** Total saved a month, keeping the plan's freedom date. */
  saving: number | null;
  /** The share of every goal to give up, in whole percents, keeping the date and the saving. */
  trim: number | null;
}

/** What the long searches found, in a worker: null fields until then, or where there is nothing to say. */
export interface Searched {
  reach: Reach | null;
  /** The best claiming ages and the best way to draw and convert, each on the plan as it stands. */
  free: Free | null;
  /** The earliest freedom that meets both bars with the free choices at their best, when that is clearly sooner than without them. */
  sooner: (Free & { shift: number }) | null;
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
  /** What it would take to meet both bars, once a worker has found it for this plan; null until then, and when the plan already meets them. */
  reach: Reach | null;
  free: Free | null;
  sooner: Searched["sooner"];
}

export interface Decision {
  key: string;
  stage: StageId;
  question: string;
  /** Why it matters, in this plan's numbers. */
  why: string;
  /** What needs still lack a year at the best date and saving within reach, when no date is enough. */
  needsShort?: number;
  /** `why` explains the question, not the answer: beside a suggestion, the suggestion's own reason is said instead. */
  whyIsGeneral?: true;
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
