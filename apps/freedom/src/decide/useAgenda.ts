import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LeverImpact } from "@kumiren/engine";
import type { Recommendation } from "../guidance";
import { whatYouCanDo } from "../decisions";
import type { DecisionMetrics, Plan } from "@kumiren/engine/plan";
import { trackingOf } from "../review";
import { checkinItems } from "../pages/decide/checkin/items";
import { useDraftVersion } from "../pages/decide/checkin/draft";
import type { AdvisorState } from "../useAdvisor";
import { buildAgenda, standingOf, type Agenda, type AgendaItem, type Finished } from "./agenda";
import { markDone, unmarkDone } from "./progress";
import { stableView, type Said } from "./stableView";
import { useParking, type Parking } from "./parking";

const HELD_KEY = "kumiren-agenda-now";

function loadHeld(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HELD_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** How long an edit has to sit still before the agenda is worked out again: it is a hundred milliseconds of work, not something to repeat for every keystroke. */
const SETTLE_MS = 300;
/** Away from Decide the agenda only feeds a count, so it waits for a longer pause: typing in a field never lands in the middle of it. */
const SETTLE_AWAY_MS = 1500;

/**
 * The plan the agenda is worked out from. A decision or a review recorded shows at once, since
 * that is the household's own act and the agenda must answer it; every other edit (typing a balance,
 * dragging a slider) waits until it pauses.
 */
function useSteadyPlan(plan: Plan | null): Plan | null {
  const [shown, setShown] = useState<Plan | null>(null);
  const now = !plan || !shown || plan.decisions !== shown.decisions || plan.reviews !== shown.reviews || plan.setupDone !== shown.setupDone;
  useEffect(() => {
    if (plan === shown) return;
    if (now) return setShown(plan);
    const t = setTimeout(() => setShown(plan), /^#\/decide/.test(location.hash) ? SETTLE_MS : SETTLE_AWAY_MS);
    return () => clearTimeout(t);
  }, [plan, shown, now]);
  return now ? plan : shown;
}

export interface AgendaInputs {
  plan: Plan | null;
  today: Date;
  /** Every decision priced and every figure weighed, from a worker. */
  advisor: AdvisorState | null;
  /** The reminders from `advise`, for the plan the workers have settled on. */
  reminders: Recommendation[];
  levers: LeverImpact[];
  /** Every worker has answered at least once: only then does Now start to hold what it shows. */
  ready: boolean;
}

/** What has been finished this session, so there is a sense of progress. */
export interface Progress {
  /** How many items were decided, handled or finished since the page opened. */
  done: number;
  /** Notes that this item has been dealt with. */
  finish: (item: AgendaItem) => void;
  /** Takes `finish` back: the item was undone. */
  unfinish: (item: AgendaItem) => void;
  /** What Now holds, in order, to put back if a move is undone. */
  nowHeld: () => string[];
  restoreNow: (ids: string[]) => void;
}

/** The agenda for the page and for the count in the navigation, the household's shelf of what it has set aside, and progress this session. */
export function useAgenda({ plan, today, advisor, reminders, levers, ready }: AgendaInputs): { agenda: Agenda | null; parking: Parking; progress: Progress } {
  const parking = useParking(today);
  const steady = useSteadyPlan(plan);
  // The check-in's steps are kept in this browser; reading them live means marking one done shows at once.
  const draft = useDraftVersion();
  const said = useRef<Said>(new Map());
  const view = useMemo(() => {
    if (!steady) return null;
    const out = stableView(steady, advisor, said.current, today);
    said.current = out.said;
    return out.view;
  }, [steady, advisor, today]);
  const steps = useMemo(() => (steady ? checkinItems(steady, today) : []), [steady, today, draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // What has been in Now stays there until it is dealt with; what joins comes after.
  // Kept in this browser, like the shelf: Now holds the same items in the same order after a reload.
  const held = useRef<string[]>(loadHeld());
  const [heldVersion, setHeldVersion] = useState(0);
  const [finished, setFinished] = useState<Finished[]>([]);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  // Where each item stood in Now when it left, so taking back what sent it away puts it in the same place, not after the others.
  const places = useRef(new Map<string, string[]>());
  // How the plan stood on the household's two bars the last time the figures were worked out: the prices go for a moment after every edit, and the order of Now must not move with them.
  const lastStanding = useRef<DecisionMetrics | null>(null);
  const standing = useMemo(() => {
    const now = view ? standingOf(view) : null;
    if (now) lastStanding.current = now;
    return now ?? lastStanding.current;
  }, [view]);
  // A check-in that finds the invested total under the warning line puts the moves that help in a worse market in Now.
  const raised = useMemo(() => {
    if (!steady || !advisor || advisor.updating || steps.length === 0 || !trackingOf(steady, today)?.under) return undefined;
    const why: Record<string, string> = {};
    for (const m of whatYouCanDo(steady, advisor.priced, today)) why[m.itemId] ??= `Your invested total is under the warning line, so a worse market is the likelier path. ${m.label}: in a worse market, ${m.effect}.`;
    return Object.keys(why).length ? why : undefined;
  }, [steady, advisor, steps, today]);
  const agenda = useMemo(
    () =>
      steady && view
        ? buildAgenda({ plan: steady, view, reminders, levers, checkin: steps.map(({ id, title, why, done: d }) => ({ id, title, why, done: d })), parked: parking.parked, held: held.current, finished, raised, today, standing })
        : null,
    [steady, view, reminders, levers, steps, parking.parked, finished, heldVersion, raised, today, standing],
  );
  useEffect(() => {
    if (!agenda || !ready) return;
    const next = agenda.now.filter((i) => !i.checkin).map((i) => i.id);
    for (const id of held.current) if (!next.includes(id)) places.current.set(id, held.current);
    held.current = next;
    try {
      localStorage.setItem(HELD_KEY, JSON.stringify(held.current));
    } catch {
      /* storage unavailable: it lasts until the page closes */
    }
  }, [agenda, ready]);

  // A check-in step is not a decision: the check-in shows its own progress, and "done this session" counts only what was settled.
  const finish = useCallback((item: AgendaItem) => {
    if (item.checkin) return;
    setDoneIds((d) => markDone(d, item.id));
    // A figure check or a reminder leaves the agenda altogether; keep a note of it.
    if (item.kind === "figure") setFinished((f) => (f.some((x) => x.id === item.id) ? f : [...f, { id: item.id, title: item.label, kind: item.kind }]));
  }, []);
  const unfinish = useCallback((item: AgendaItem) => {
    if (item.checkin) return;
    setDoneIds((d) => unmarkDone(d, item.id));
    if (item.kind === "figure") setFinished((f) => f.filter((x) => x.id !== item.id));
    // Back in Now where it was: ahead of whatever stood after it, if that is still there.
    const was = places.current.get(item.id);
    if (was && !held.current.includes(item.id)) {
      const after = was.slice(was.indexOf(item.id) + 1).find((id) => held.current.includes(id));
      const at = after ? held.current.indexOf(after) : held.current.length;
      held.current = [...held.current.slice(0, at), item.id, ...held.current.slice(at)];
      setHeldVersion((v) => v + 1);
    }
    places.current.delete(item.id);
  }, []);
  const nowHeld = useCallback(() => [...held.current], []);
  const restoreNow = useCallback((ids: string[]) => {
    held.current = ids;
    setHeldVersion((v) => v + 1);
  }, []);
  return { agenda, parking, progress: { done: doneIds.length, finish, unfinish, nowHeld, restoreNow } };
}
