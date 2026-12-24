import { freedomMonth, monthOf, type Advisor, type LeverImpact } from "@kumiren/engine";
import type { Check } from "../figures";
import { ADVISORS, advisorTitle, type Recommendation } from "../guidance";
import { chancePercent, fundedPercent } from "@kumiren/engine/format";
import { nameOf, oneOfYou } from "@kumiren/engine/people";
import { isBlankPlan, type DecisionMetrics, type Plan } from "@kumiren/engine/plan";
import { coreFunded, GOALS_ID, isOpen, meetsBars, type DecisionView, type StageId, type Urgency } from "../decisions";

/*
 * What an advisor would put on the table, as one agenda: the decisions still open, the figures
 * that need a check (one item), the reminders no decision settles and, when one is due, the
 * check-in. It is ordered by how soon the plan calls for each and by what each rests on, and
 * split into what to look at now, what can wait, and what is decided. Nothing here is locked: an
 * item that is best after another says so and can still be taken first.
 */

export type AgendaKind = "decision" | "figure" | "reminder" | "checkin";

/** now: the few that matter most. later: can wait. decided: settled, kept with its to-dos and revisit date. */
export type AgendaGroup = "now" | "later" | "decided";

export type AgendaState =
  /** Not decided yet. */
  | "open"
  /** Decided, and worth another look. */
  | "revisit"
  /** Moved to Later on purpose. */
  | "later"
  /** Marked for someone who can help. */
  | "asked"
  /** Decided, or (for a reminder) handled. */
  | "decided"
  /** A check-in step, or the figures, done. */
  | "done";

/** How an item asks to be taken, in the one wording every page uses (Decide, Overview, Advice, Set up): never "Now", which names the agenda's group. */
export const URGENCY_LABEL: Record<Urgency, string> = { now: "Act now", soon: "Act before freedom", later: "Worth doing" };

/** What the household has set aside or handed on, kept on this machine (see `parking.ts`). */
export interface Parked {
  /** Moved to Later on purpose: item id (or a figure check's id) → ISO day. */
  later: Record<string, string>;
  /** Marked for someone who can help: item id → who. */
  asked: Record<string, Advisor>;
  /** Reminders the household has dealt with: item id → ISO day. */
  handled: Record<string, string>;
}

export const NOTHING_PARKED: Parked = { later: {}, asked: {}, handled: {} };

/** A step of the check-in, as the check-in supplies it (see `pages/decide/checkin/items.tsx`). */
export interface CheckinStep {
  id: string;
  title: string;
  why: string;
  done: boolean;
}

/** Something finished this session that no longer needs doing, so it has no state of its own to show (the figures, once confirmed). */
export interface Finished {
  id: string;
  title: string;
  kind: AgendaKind;
}

/** The one item that gathers every figure check. */
export const FIGURES_ID = "figures";

export interface AgendaItem {
  /** What the address carries: `#/decide/<id>`. A decision's key, a reminder's id, a check-in step's id, or `figures` / `goals`. */
  id: string;
  kind: AgendaKind;
  /** For a list, with a count where the item gathers several. */
  title: string;
  /** The same without the count: how other items refer to it. */
  label: string;
  /** What the item is about, as a phrase to put mid-sentence ("your freedom date"). */
  lead: string;
  /** The question being asked, in full. */
  question: string;
  /** Why now, in this plan's numbers. */
  why: string;
  /** Who can help. */
  advisor: Advisor;
  /** Who it is from, as this household says it: the role's name, with "The two of you" for a couple and "You" for one person. */
  who: string;
  urgency: Urgency;
  group: AgendaGroup;
  state: AgendaState;
  /** Part of the check-in that is due: listed first, under its own heading. */
  checkin: boolean;
  /** Who it was handed to, when it was. */
  asked: Advisor | null;
  /** Questions to bring to whoever can help. */
  questions: string[];
  /** What it is best decided after, one entry per item (never the figures). Advisory: it can be taken first. */
  bestAfter: { id: string; title: string }[];
  /** How many other items it holds up: the more, the earlier it belongs. */
  holdsUp: number;
  stage?: StageId;
  /** The decision, with its options, advice and status. */
  view?: DecisionView;
  /** The decisions an item gathers, still open (or all of them, once it is decided): one per goal. */
  views?: DecisionView[];
  /** Keys of every decision it gathers, so an old address for one lands on it. */
  members?: string[];
  /** The checks behind the figures item. */
  checks?: Check[];
  /** The reminder behind a reminder item. */
  rec?: Recommendation;
  /** The What if move that tries it, with what it does. */
  lever?: LeverImpact;
  /** The label of the option the advisor recommends. */
  recommended: string | null;
  /** That option as something to do, and the reason for it where the item's own `why` is about the question. */
  asks?: string | null;
  because?: string;
  /** Why a decision already made is worth another look. */
  revisit: string | null;
  /** ISO date a decision was made, and when it is worth looking at again. */
  decidedOn: string | null;
  revisitOn: string | null;
  /** To-dos from the decision still open. */
  todos: number;
}

export interface Agenda {
  /** Every open item, in the order to take them. */
  items: AgendaItem[];
  /** The check-in's steps, when one is due: they head Now. */
  checkin: AgendaItem[];
  now: AgendaItem[];
  later: AgendaItem[];
  decided: AgendaItem[];
  /** Check-in steps not done yet, plus Now: the one count shown for Decide. */
  count: number;
  /** One sentence on where they stand and what to look at first. */
  framing: string;
  /** What to open first: the first of the check-in, Now, then Later. */
  first: AgendaItem | null;
  byId: Map<string, AgendaItem>;
}

export interface AgendaInput {
  plan: Plan;
  /** Every decision with its status (see `advisorView`), and the checks on the figures. */
  view: { checks: Check[]; items: DecisionView[] };
  /** What `advise` found: reminders and tasks no decision settles. Any that point to a decision are left to the decision. */
  reminders: Recommendation[];
  /** The What if moves, to carry onto the items they try. */
  levers: LeverImpact[];
  /** The check-in's steps; empty when none is due or in progress. */
  checkin: CheckinStep[];
  parked: Parked;
  /** What has been in Now this session, in order: it stays there until dealt with, and what joins comes after. */
  held?: string[];
  /** What was finished this session and has left the agenda. */
  finished?: Finished[];
  /**
   * Items the plan wants looked at now, by id, each with why: the moves for an invested total under the warning line.
   * They go in Now, and one already decided is open again.
   */
  raised?: Record<string, string>;
  /** Today, to tell whether freedom has begun: once it has, nothing is "before freedom". Absent: nothing is treated as past. */
  today?: Date;
  /** Where the plan stands on the household's two bars (see `standingOf`); absent: as the freedom decision has priced it in `view`. */
  standing?: DecisionMetrics | null;
}

/** How many decisions and reminders make up Now when it is first drawn: few enough to hold in your head. */
export const MAX_NOW = 4;
/** Of a family of like decisions (one per person), how many are in Now at once. */
export const MAX_PER_FAMILY = 1;

const URGENCY_RANK: Record<Urgency, number> = { now: 0, soon: 1, later: 2 };

/** The decision about the date freedom starts and what is saved until then: what closes a gap in the plan. */
const FREEDOM_DATE = "freedom-date";

/** How the plan as it stands meets the household's two bars, from the freedom decision's own pricing of it; null until that is priced. */
export function standingOf(view: { items: DecisionView[] }): DecisionMetrics | null {
  return view.items.find((v) => v.decision.key === FREEDOM_DATE)?.evaluated.find((e) => e.option.current)?.metrics ?? null;
}

/* The names decisions go by in a list, and as the thing to start with. */
const TITLES: Record<string, string> = {
  "emergency-cash": "Cash for surprises",
  "long-term-care": "Paying for care",
  "estate-documents": "Wills and documents",
  "freedom-date": "Freedom date and saving",
  "bridge-59": "Money before 59½",
  "health-bridge": "Health cover until Medicare",
  "next-dollar": "Where the next dollar goes",
  "contribution-type": "Roth or traditional",
  "social-security": "Social Security timing",
  drawdown: "Order of withdrawals",
  "home-state": "Home state for tax",
  outlook: "Market outlook",
  fees: "Investment fees",
  mix: "Stocks in freedom",
  guardrail: "Spending after a bad run",
  legacy: "What you leave",
  home: "Stay or downsize",
  "purchase-timing": "Timing a big purchase",
};

const LEADS: Record<string, string> = {
  "emergency-cash": "cash for surprises",
  "long-term-care": "how to pay for care",
  "estate-documents": "your wills and documents",
  "freedom-date": "your freedom date",
  "bridge-59": "the years before 59½",
  "health-bridge": "health cover until Medicare",
  "next-dollar": "where the next dollar goes",
  "contribution-type": "Roth or traditional",
  "social-security": "when to claim Social Security",
  drawdown: "the order you draw on your accounts",
  "home-state": "your home state for tax",
  outlook: "the market outlook",
  fees: "what you pay to invest",
  mix: "your mix of stocks and bonds",
  guardrail: "spending less after a bad run",
  legacy: "what you mean to leave",
  home: "whether to stay or downsize",
  "purchase-timing": "when to make the big purchase",
};

const baseKey = (key: string) => key.split(":")[0];
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function decisionTitle(plan: Plan, key: string, question: string): string {
  const [base, subject] = key.split(":");
  if (base === "life-cover") {
    const p = plan.people[Number(subject)];
    return p ? `Life insurance on ${nameOf(p, Number(subject))}` : "Life insurance";
  }
  return TITLES[base] ?? question;
}

function decisionLead(plan: Plan, key: string, title: string): string {
  const [base, subject] = key.split(":");
  if (base === "life-cover") {
    const p = plan.people[Number(subject)];
    return `life insurance on ${p ? nameOf(p, Number(subject)) : oneOfYou(plan.people)}`;
  }
  return LEADS[base] ?? lowerFirst(title);
}

const GERUNDS: Record<string, string> = { Protect: "protecting", Coordinate: "coordinating", Check: "checking", Decide: "deciding", Review: "reviewing", Plan: "planning", Get: "getting" };

/** A reminder's title (an instruction) as something to start with: "Protect against…" → "protecting against…". */
function reminderLead(title: string): string {
  const [verb, ...rest] = title.split(" ");
  return GERUNDS[verb] ? [GERUNDS[verb], ...rest].join(" ") : lowerFirst(title);
}

export const firstSentence = (text: string) => text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text;

const addMonths = (iso: string, months: number): string => {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
};

const GOAL_PREFIX = "goal-priority:";

type Draft = Omit<AgendaItem, "group" | "state" | "asked" | "holdsUp" | "bestAfter" | "checkin" | "who"> & { prereqs: string[]; urgencyRank: number; order: number };

/** Builds the agenda: see the file comment. */
export function buildAgenda(input: AgendaInput): Agenda {
  const { plan, view, reminders, levers, checkin, parked, held = [], finished = [], today } = input;
  // Nothing entered yet: any advice would be built from nothing, so nothing is put on the table.
  if (isBlankPlan(plan)) return { items: [], checkin: [], now: [], later: [], decided: [], count: 0, framing: "", first: null, byId: new Map() };
  const leverOf = (id: string | undefined) => (id ? levers.find((l) => l.lever.id === id) : undefined);
  const isParked = (id: string) => id in parked.later || id in parked.asked;

  // Where the plan stands. While the core isn't funded on the plan, or needs miss the household's bar, the decision that closes the gap comes first.
  const standing = input.standing !== undefined ? input.standing : standingOf(view);
  const behind = !!standing && !meetsBars(standing, plan.objective);
  const shortBy = standing ? (coreFunded(standing) ? `needs last to the end in ${chancePercent(standing.needsHold)} of market runs, short of your bar of ${chancePercent(plan.objective.needsHold)}` : `your core is ${fundedPercent(standing.coreOnPlan)} funded on your plan`) : "";
  // Nothing is "before freedom" once it has begun: what the plan still calls for is "now" when the plan is short, else it is worth doing.
  const begun = !!today && freedomMonth(plan) <= monthOf(today.getFullYear(), today.getMonth() + 1);
  const asOf = (u: Urgency): Urgency => (u === "soon" && begun ? (behind ? "now" : "later") : u);

  const drafts: Draft[] = [];
  const decided: AgendaItem[] = [];
  let order = 0;

  const asItem = (d: Draft, group: AgendaGroup, state: AgendaState): AgendaItem => ({
    ...d,
    who: advisorTitle(d.advisor, plan.people),
    group,
    state,
    checkin: false,
    asked: parked.asked[d.id] ?? null,
    holdsUp: 0,
    bestAfter: [],
  });

  /* figures: every check that needs confirming or fixing, as one item */
  const checks = view.checks.filter((c) => c.severity !== "note" && !(c.id in parked.later));
  const figuresPending = checks.length > 0;
  const fixes = checks.filter((c) => c.severity === "fix");
  const mustFix = fixes.length > 0;
  const checkIds = new Set(checks.map((c) => c.id));
  // What an item rests on that isn't a decision: the figures, once, however many checks it names.
  const restsOnFigures = (cs: Check[]) => cs.some((c) => checkIds.has(c.id));
  // A decision already made still rests on figures nobody has checked: they stay in Now until checked or set aside, so deciding never hides the caveat it came with.
  let decidedOnFigures = false;

  /* decisions */
  const goalViews = view.items.filter((v) => v.decision.key.startsWith(GOAL_PREFIX));
  const groupOf = (key: string) => (key.startsWith(GOAL_PREFIX) ? GOALS_ID : key);
  for (const v of view.items) {
    if (v.decision.key.startsWith(GOAL_PREFIX)) continue;
    const { decision: d, advice, status } = v;
    const rec = status.record;
    const title = decisionTitle(plan, d.key, d.question);
    const raisedWhy = input.raised?.[d.key];
    const revisit = status.revisit[0] ?? raisedWhy ?? null;
    const urgency: Urgency = raisedWhy || (behind && d.key === FREEDOM_DATE) ? "now" : asOf(revisit ? "soon" : (d.urgency ?? "later"));
    const base: Draft = {
      id: d.key,
      kind: "decision",
      title,
      label: title,
      lead: decisionLead(plan, d.key, title),
      question: d.question,
      why: revisit ? `${revisit} ${d.why}` : d.why,
      advisor: d.advisor,
      urgency,
      stage: d.stage,
      view: v,
      lever: leverOf(d.leverId),
      questions: d.questions ?? [],
      recommended: d.options.find((o) => o.id === advice.recommended)?.label ?? null,
      asks: d.options.find((o) => o.id === advice.recommended)?.asks ?? null,
      because: d.whyIsGeneral && advice.recommended ? advice.reason : undefined,
      revisit,
      decidedOn: rec?.date ?? null,
      revisitOn: rec && d.revisitMonths !== null ? addMonths(rec.date, d.revisitMonths) : null,
      todos: rec ? rec.actions.filter((a) => !a.done).length : 0,
      prereqs: [...new Set([...status.waitingOn.map((w) => groupOf(w.key)), ...(restsOnFigures(status.checks) ? [FIGURES_ID] : [])])],
      urgencyRank: behind && d.key === FREEDOM_DATE ? -1 : revisit ? Math.min(URGENCY_RANK[urgency], URGENCY_RANK.soon) : URGENCY_RANK[urgency],
      order: order++,
    };
    if (isOpen(status) || raisedWhy) drafts.push(base);
    else {
      decided.push(asItem(base, "decided", "decided"));
      if (restsOnFigures(status.checks)) decidedOnFigures = true;
    }
  }

  /* the goals you see differently: one conversation */
  if (goalViews.length) {
    const open = goalViews.filter((v) => isOpen(v.status));
    const dates = goalViews.flatMap((v) => (v.status.record ? [v.status.record.date] : [])).sort();
    const title = "Agree what each goal is";
    const raisedWhy = input.raised?.[GOALS_ID];
    const base: Draft = {
      id: GOALS_ID,
      kind: "decision",
      title: open.length ? `${title} (${open.length})` : title,
      label: title,
      lead: "what each goal is to the plan",
      question: "What is each goal to the plan: a need, a want or a wish?",
      why: "You see these goals differently, and the plan uses one priority for each. A need is funded before anything else, so this moves every figure after it.",
      advisor: "you",
      urgency: raisedWhy ? "now" : asOf("soon"),
      stage: "goals",
      view: goalViews[0],
      views: open.length ? open : goalViews,
      members: goalViews.map((v) => v.decision.key),
      // One goal is asked about by name; several are asked about together, never as if the first were the only one.
      questions:
        open.length > 1
          ? [`What would we each give up to keep the ${open.length} goals we see differently?`, "Where we differ, is it about the goal itself, or its size or timing?"]
          : ((open[0] ?? goalViews[0]).decision.questions ?? []),
      recommended: null,
      revisit: open.find((v) => v.status.record)?.status.revisit[0] ?? raisedWhy ?? null,
      decidedOn: dates.at(-1) ?? null,
      revisitOn: null,
      todos: 0,
      prereqs: restsOnFigures(open.flatMap((v) => v.status.checks)) ? [FIGURES_ID] : [],
      urgencyRank: raisedWhy ? URGENCY_RANK.now : URGENCY_RANK[asOf("soon")],
      order: order++,
    };
    if (open.length || raisedWhy) drafts.push(base);
    else {
      decided.push(asItem(base, "decided", "decided"));
      if (restsOnFigures(goalViews.flatMap((v) => v.status.checks))) decidedOnFigures = true;
    }
  }

  /* the figures */
  if (figuresPending) {
    const n = checks.length;
    const title = "Check the figures the plan rests on";
    drafts.push({
      id: FIGURES_ID,
      kind: "figure",
      title: `${title} (${n})`,
      label: title,
      lead: "the figures the plan rests on",
      question: title,
      why: mustFix
        ? fixes.length === 1
          ? `${fixes[0].title}. Decisions that rest on it can't be trusted until it's fixed.`
          : `${fixes.length} entries can't be right, starting with: ${fixes[0].title}. Decisions that rest on them can't be trusted until they're fixed.`
        : `${n === 1 ? "One figure moves" : `${n} figures move`} the answer and ${n === 1 ? "hasn't" : "haven't"} been checked against a statement in the last year. Each decision that rests on one is only as good as it is.`,
      advisor: "you",
      urgency: mustFix ? "now" : asOf("soon"),
      checks,
      questions: [],
      recommended: null,
      revisit: null,
      decidedOn: null,
      revisitOn: null,
      todos: 0,
      prereqs: [],
      urgencyRank: URGENCY_RANK[mustFix ? "now" : asOf("soon")],
      order: order++,
    });
  }

  /* reminders no decision settles */
  for (const r of reminders) {
    if (r.decision) continue;
    const handled = parked.handled[r.id];
    const base: Draft = {
      id: r.id,
      kind: "reminder",
      title: r.title,
      label: r.title,
      lead: reminderLead(r.title),
      question: r.title,
      why: [r.finding, r.matters].filter(Boolean).join(" "),
      advisor: r.advisor,
      urgency: asOf(r.urgency),
      rec: r,
      lever: leverOf(r.leverId),
      questions: r.questions,
      recommended: null,
      revisit: null,
      decidedOn: handled ?? null,
      revisitOn: null,
      todos: 0,
      prereqs: [],
      urgencyRank: URGENCY_RANK[asOf(r.urgency)],
      order: order++,
    };
    if (handled) decided.push(asItem(base, "decided", "decided"));
    else drafts.push(base);
  }

  /* the order: by urgency, then as the choices come; what an item rests on comes before it. */
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const kindRank = (d: Draft) => (d.kind === "decision" ? 0 : d.kind === "reminder" ? 1 : 2);
  const ranked = [...drafts].sort((a, b) => a.urgencyRank - b.urgencyRank || kindRank(a) - kindRank(b) || a.order - b.order);
  const sequence: Draft[] = [];
  const seen = new Set<string>();
  const place = (d: Draft) => {
    if (seen.has(d.id)) return;
    seen.add(d.id);
    // The figures first, then the decisions, each as the choices come.
    const rest = d.prereqs.map((id) => byId.get(id)).filter((x): x is Draft => !!x);
    for (const p of rest.sort((a, b) => Number(b.kind === "figure") - Number(a.kind === "figure") || a.order - b.order)) place(p);
    sequence.push(d);
  };
  for (const d of ranked) place(d);

  // Now: the few decisions and reminders the plan calls for soonest, the figures if any of them rests on them, and whatever was already here.
  const family = new Map<string, number>();
  const seeds = ranked
    .filter((d) => d.kind !== "figure" && d.urgencyRank <= 1 && !isParked(d.id))
    .filter((d) => {
      const f = baseKey(d.id);
      family.set(f, (family.get(f) ?? 0) + 1);
      return d.kind !== "decision" || family.get(f)! <= MAX_PER_FAMILY;
    })
    .slice(0, MAX_NOW);
  const nowIds = new Set(seeds.map((d) => d.id));
  const figures = byId.get(FIGURES_ID);
  for (const id of held) if (byId.has(id) && !isParked(id)) nowIds.add(id);
  // What something in Now is best taken after comes with it, unless it was set aside on purpose: never "best after" something left in Later.
  const pull = (id: string) => {
    for (const p of byId.get(id)?.prereqs ?? []) {
      if (p === FIGURES_ID || !byId.has(p) || isParked(p) || nowIds.has(p)) continue;
      nowIds.add(p);
      pull(p);
    }
  };
  for (const id of [...nowIds]) pull(id);
  // The figures join when anything in Now rests on them (including what stayed from before, or was pulled in), or a decision already made does.
  if (figures && !isParked(FIGURES_ID) && (figures.urgencyRank === 0 || decidedOnFigures || [...nowIds].some((id) => byId.get(id)?.prereqs.includes(FIGURES_ID)))) nowIds.add(FIGURES_ID);
  // What was in Now stays, in its place; what joins comes after, or ahead of the first thing that rests on it.
  const nowOrder = held.filter((id) => nowIds.has(id));
  for (const id of sequence.map((d) => d.id).filter((id) => nowIds.has(id) && !held.includes(id))) {
    const before = nowOrder.findIndex((x) => byId.get(x)!.prereqs.includes(id));
    if (before >= 0) nowOrder.splice(before, 0, id);
    else nowOrder.push(id);
  }
  // The decision that closes the gap leads Now, whatever else is there and however it is tagged.
  const gap = behind ? byId.get(FREEDOM_DATE) : undefined;
  if (gap && nowIds.has(gap.id)) nowOrder.splice(0, nowOrder.length, gap.id, ...nowOrder.filter((id) => id !== gap.id));

  const labelOf = new Map<string, string>([...sequence.map((d): [string, string] => [d.id, d.label]), ...decided.map((d): [string, string] => [d.id, d.label])]);
  const heldUp = new Map<string, number>();
  for (const d of sequence) for (const p of d.prereqs) heldUp.set(p, (heldUp.get(p) ?? 0) + 1);

  const make = (d: Draft): AgendaItem => {
    const state: AgendaState = d.revisit ? "revisit" : parked.asked[d.id] ? "asked" : d.id in parked.later ? "later" : "open";
    const item = asItem(d, nowIds.has(d.id) ? "now" : "later", state);
    item.holdsUp = heldUp.get(d.id) ?? 0;
    // The figures are one item that comes first anyway: never named as something to wait for.
    item.bestAfter = d.prereqs.filter((p) => p !== FIGURES_ID && byId.has(p) && !isParked(p)).map((p) => ({ id: p, title: labelOf.get(p) ?? p }));
    return item;
  };
  const made = new Map(sequence.map((d) => [d.id, make(d)]));
  const now = nowOrder.map((id) => made.get(id)!);
  const later = sequence.filter((d) => !nowIds.has(d.id)).map((d) => made.get(d.id)!);

  const checkinItems = checkin.map(
    (s): AgendaItem => ({
      id: s.id,
      kind: "checkin",
      title: s.title,
      label: s.title,
      lead: s.title.toLowerCase(),
      question: s.title,
      why: s.why,
      advisor: "you",
      who: advisorTitle("you", plan.people),
      urgency: asOf("soon"),
      group: "now",
      state: s.done ? "done" : "open",
      checkin: true,
      asked: null,
      questions: [],
      bestAfter: [],
      holdsUp: 0,
      recommended: null,
      revisit: null,
      decidedOn: null,
      revisitOn: null,
      todos: 0,
    }),
  );

  // Done this session and gone from the agenda: still shown as decided, for the sense of progress.
  const live = new Set([...made.keys(), ...decided.map((d) => d.id), ...checkin.map((c) => c.id)]);
  for (const f of finished) {
    if (live.has(f.id)) continue;
    decided.push({
      id: f.id,
      kind: f.kind,
      title: f.title,
      label: f.title,
      lead: lowerFirst(f.title),
      question: f.title,
      why: "",
      advisor: "you",
      who: advisorTitle("you", plan.people),
      urgency: asOf("soon"),
      group: "decided",
      state: "done",
      checkin: false,
      asked: null,
      questions: [],
      bestAfter: [],
      holdsUp: 0,
      recommended: null,
      revisit: null,
      decidedOn: null,
      revisitOn: null,
      todos: 0,
    });
  }

  decided.sort((a, b) => (b.decidedOn ?? "").localeCompare(a.decidedOn ?? ""));
  const all = [...checkinItems, ...now, ...later, ...decided];
  const first = checkinItems.find((i) => i.state !== "done") ?? now[0] ?? later[0] ?? decided[0] ?? null;
  const agenda: Agenda = {
    items: [...checkinItems, ...now, ...later],
    checkin: checkinItems,
    now,
    later,
    decided,
    count: checkinItems.filter((i) => i.state !== "done").length + now.length,
    framing: "",
    first,
    byId: new Map(all.map((i) => [i.id, i])),
  };
  agenda.framing = frame(agenda, gap && agenda.now[0]?.id === gap.id ? shortBy : null);
  return agenda;
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const word = (n: number) => WORDS[n] ?? String(n);

/** Why this is the first thing to look at, as the end of "Start with …: ". */
function reasonFor(a: Agenda, lead: AgendaItem): string {
  const dependents = a.now.filter((i) => i !== lead && i.bestAfter.some((b) => b.id === lead.id)).length;
  if (lead.kind === "figure") return "what follows rests on them";
  if (dependents > 0) return dependents === a.now.length - 1 ? "the other choices build on it" : `${dependents === 1 ? "one other choice builds" : `${word(dependents).toLowerCase()} other choices build`} on it`;
  if (lead.state === "revisit") return "it's worth another look";
  if (lead.urgency === "now") return "it affects whether your needs are funded";
  return "it's the soonest thing the plan calls for";
}

/** The advisor's opening: where they stand, and what to look at first. It counts what Now holds, and names its first item. `gap` says how the plan falls short, when the freedom decision leads because of it. */
function frame(a: Agenda, gap: string | null): string {
  const undone = a.checkin.filter((i) => i.state !== "done");
  const n = a.now.length;
  if (undone.length) {
    const steps = `${word(undone.length).toLowerCase()} ${undone.length === 1 ? "step" : "steps"}`;
    return `Your check-in is due. Start there: ${steps} to bring the plan up to date${n ? `, then ${n === 1 ? "one thing" : `${word(n).toLowerCase()} things`} that matter most` : ""}.`;
  }
  const lead = a.now[0];
  if (!lead) {
    if (a.later[0]) return "Nothing is pressing right now. Take up whatever you like from the agenda.";
    return a.decided.length ? "Everything the plan calls for is decided. Open any of it to look again, or explore freely." : "Nothing stands out right now.";
  }
  return `${n === 1 ? "One thing matters" : `${word(n)} things matter`} most right now. Start with ${lead.lead}: ${gap ? `${gap}, and the date and saving are what close the gap` : reasonFor(a, lead)}.`;
}

/** What an address names: an item by id (or by one of the decisions it gathers), or a stage (the first of its items still open, else the first). */
export function resolveItem(a: Agenda, segment: string | undefined): AgendaItem | null {
  if (!segment) return null;
  const direct = a.byId.get(segment);
  if (direct) return direct;
  const all = [...a.items, ...a.decided];
  return all.find((i) => i.members?.includes(segment)) ?? all.find((i) => i.stage === segment) ?? null;
}

/** The sequence "Next" walks: the check-in's steps still to do, then Now. Later is for what you choose to open, never what "Next" sends you to. */
const walk = (a: Agenda) => [...a.checkin.filter((i) => i.state !== "done"), ...a.now];

/**
 * The item after this one in the order to take them, wrapping round; null when Now holds nothing else.
 * `before` is the agenda as it was while `id` was in front of you: the order to follow, when `a` is what it became after.
 */
export function nextAfter(a: Agenda, id: string, before: Agenda = a): AgendaItem | null {
  const was = walk(before);
  const at = was.findIndex((i) => i.id === id);
  const rest = at < 0 ? was : [...was.slice(at + 1), ...was.slice(0, at)];
  const live = new Map(walk(a).map((i) => [i.id, i]));
  for (const i of rest) if (i.id !== id && live.has(i.id)) return live.get(i.id)!;
  return walk(a).find((i) => i.id !== id) ?? null;
}

export type MovedOn = "decided" | "later" | "asked" | "handled" | "done";

/** Why `next` comes after `from`, in a line. */
export function whyNext(from: AgendaItem, next: AgendaItem): string {
  if (next.bestAfter.some((b) => b.id === from.id)) return `${next.label} comes next because it builds on ${from.label.toLowerCase()}.`;
  if (next.checkin) return `${next.label} is the next step of your check-in.`;
  if (next.state === "revisit") return `${next.label} comes next: it's worth another look.`;
  if (next.kind === "figure") return `${next.label} comes next because the decisions after it rest on them.`;
  if (next.urgency === "now") return `${next.label} comes next: it decides whether your needs are funded.`;
  if (next.urgency === "soon") return `${next.label} comes next: the plan calls for it before freedom.`;
  return `${next.label} is next in line.`;
}

/**
 * What to say, and where to go, after setting an item down. `a` is the agenda as it is now, after what
 * you did; `before` the agenda you were looking at, which says where "next" was.
 */
export function moveOn(a: Agenda, from: AgendaItem, how: MovedOn, before: Agenda = a, chose?: string): { next: AgendaItem | null; text: string } {
  const next = nextAfter(a, from.id, before);
  const did: Record<MovedOn, string> = {
    decided: chose ? `Decided: ${from.label}. You chose: ${chose}.` : `Decided: ${from.label}.`,
    later: `${from.label} is in Later.`,
    asked: `${from.label} is marked for your ${(from.asked ? ADVISORS[from.asked].title : "professional").toLowerCase()}.`,
    handled: `${from.label} is handled.`,
    done: from.kind === "figure" ? "The figures are checked." : `${from.label} is done.`,
  };
  const last = a.later.length > 0 ? "Nothing else is in Now; open anything from Later when you like." : "That was the last thing on the agenda.";
  return { next, text: next ? `${did[how]} ${whyNext(from, next)}` : `${did[how]} ${last}` };
}
