import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LeverImpact } from "../engine";
import type { Recommendation } from "../guidance";
import type { Plan } from "../plan";
import { checkinItems } from "../pages/decide/checkin/items";
import { useDraftVersion } from "../pages/decide/checkin/draft";
import type { AdvisorState } from "../useAdvisor";
import { buildAgenda, type Agenda, type AgendaItem, type Finished } from "./agenda";
import { stableView, type Said } from "./stableView";
import { useParking, type Parking } from "./parking";

/** How long an edit has to sit still before the agenda is worked out again: it is a hundred milliseconds of work, not something to repeat for every keystroke. */
const SETTLE_MS = 300;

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
    const t = setTimeout(() => setShown(plan), SETTLE_MS);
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
  const held = useRef<string[]>([]);
  const [finished, setFinished] = useState<Finished[]>([]);
  const [done, setDone] = useState(0);
  const agenda = useMemo(
    () =>
      steady && view
        ? buildAgenda({ plan: steady, view, reminders, levers, checkin: steps.map(({ id, title, why, done: d }) => ({ id, title, why, done: d })), parked: parking.parked, held: held.current, finished })
        : null,
    [steady, view, reminders, levers, steps, parking.parked, finished],
  );
  useEffect(() => {
    if (agenda && ready) held.current = agenda.now.filter((i) => !i.checkin).map((i) => i.id);
  }, [agenda, ready]);

  const finish = useCallback((item: AgendaItem) => {
    setDone((n) => n + 1);
    // A figure check or a reminder leaves the agenda altogether; keep a note of it.
    if (item.kind === "figure") setFinished((f) => (f.some((x) => x.id === item.id) ? f : [...f, { id: item.id, title: item.label, kind: item.kind }]));
  }, []);
  return { agenda, parking, progress: { done, finish } };
}
