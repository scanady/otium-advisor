import { Settings } from "./components/Settings";
import { Lock } from "lucide-react";
import { MainNav } from "./components/MainNav";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { OutcomeBar } from "./components/answer";
import { TodayProvider } from "./components/today";
import { advise, nextSteps } from "./guidance";
import { useAgenda } from "./decide/useAgenda";
import { useSuggestions } from "./assistant/client";
import { patchDraft } from "./pages/decide/checkin/draft";
import { CHECKIN_SUMMARY } from "./pages/decide/checkin/items";
import { decideAt, hrefTo, parseHash, type Route } from "./routes";
import { RepairNotice } from "./components/RepairNotice";
import { hasPricedGoal, isBlankPlan, samplePlan, type Plan, type Repair } from "@kumiren/engine/plan";
import { createSaver } from "@kumiren/ui/saver";
import { fileRevision, openPlan, planChangedElsewhere, putPlan, restoreBackup, UNREACHABLE_SAVE } from "./persist";
import { ASSUMPTION_TABS, AssumptionsPage } from "./pages/AssumptionsPage";
import { GOALS_TABS, GoalsPage } from "./pages/GoalsPage";
import { MONEY_TABS, MoneyPage } from "./pages/MoneyPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PAGES, type PageId, type PageProps, type UpdatePlan } from "./pages/types";
import { YEARS_TABS, YearsPage } from "./pages/YearsPage";
import { useLevers } from "./useLevers";
import { checkedInToday } from "./review";
import { reviewState } from "@kumiren/engine/reviews";
import { applyDerived } from "./derive";
import { SetupPage } from "./pages/SetupPage";
import { DecidePage } from "./pages/DecidePage";
import { AdvicePage } from "./pages/AdvicePage";
import { countOf } from "@kumiren/engine/todo";
import { ToDoPage } from "./pages/ToDoPage";
import { DECIDE_FIRST, EstateSide, useTodos } from "./useTodos";
import { SETUP_STEPS, resumeStep, setupStepIndex } from "./pages/setup/steps";
import { UndoToast, type Undoable } from "@kumiren/ui/UndoToast";
import { useAdvisor } from "./useAdvisor";
import { KeptDraftsNotice, LoadingPage, RecoveredNotice, StalledNotice, StalledPage } from "./components/Notices";
import { useDraft } from "./drafts";
import { dateLong, dateMonth } from "@kumiren/engine/format";
import { clearOwnUnsaved, clearUnsaved, offerUnsaved, readUnsaved, stashUnsaved, type Based, type UnsavedOffer } from "./unsaved";
import { retryFailedWork, useWorkFailure } from "./usePlanJob";
import { useProjection } from "./useProjection";

/** `#/money/assets` → page "money", section "assets". Addresses from before Decide became one session are rewritten in place. `missing` when the address names nothing here. */
const routeFromHash = (): Route & { missing: boolean } => {
  let { route, canonical } = parseHash(location.hash);
  // Set up always opens on a step: `#/setup` goes to where the household left off, as `#/setup/<step>`.
  if (route.page === "setup" && route.section === null) {
    const id = SETUP_STEPS[resumeStep()].id;
    route = { page: "setup", path: [id], section: id };
    canonical = `#/setup/${id}`;
  }
  if (canonical) history.replaceState(history.state, "", canonical);
  const [first] = (canonical ?? location.hash).replace(/^#\/?/, "").split("/").filter(Boolean);
  const tabs = route.page === "goals" ? GOALS_TABS : route.page === "money" ? MONEY_TABS : route.page === "years" ? YEARS_TABS : route.page === "assumptions" ? ASSUMPTION_TABS : null;
  const missing = (first !== undefined && !PAGES.some((p) => p.id === first)) || (route.page === "setup" && route.section !== null && setupStepIndex(route.section) < 0) || (tabs !== null && route.section !== null && !tabs.some((t) => t.id === route.section));
  return { ...route, missing };
};

/** What the tab says: the place first, then the app, so a row of tabs and the history list tell places apart. */
const titleFor = ({ page, path, missing }: Route & { missing: boolean }): string => {
  if (missing) return "Not found · Kumiren Freedom";
  const label = PAGES.find((p) => p.id === page)!.label;
  if (page === "decide") return path[0] === "explore" ? "Decide · Explore freely · Kumiren Freedom" : path[0] === "questions" ? "Decide · Questions to ask · Kumiren Freedom" : "Decide · Kumiren Freedom";
  if (page === "setup") return `Set up · ${SETUP_STEPS[Math.max(0, setupStepIndex(path[0]))].title} · Kumiren Freedom`;
  return `${label} · Kumiren Freedom`;
};

/** Every `id` string in a value, at any depth: the things (goals, accounts, assets) a plan holds. */
function idsIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) idsIn(v, found);
  else if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      if (k === "id" && typeof v === "string") found.add(v);
      else idsIn(v, found);
    }
  }
  return found;
}

/** An address that names nothing here (a mistyped or old link): say so and offer the way home, instead of showing some other page. */
function NotFound() {
  return (
    <section className="not-found" aria-labelledby="not-found-title">
      <h1 id="not-found-title">That page isn't here</h1>
      <p>Nothing in Kumiren Freedom lives at this address. It may be an old link or a typing slip.</p>
      <a className="btn" href="#/overview">
        Go to Overview
      </a>
    </section>
  );
}

type SaveState = "loading" | "saved" | "saving" | "error";

export function App() {
  const [plan, setPlan] = useState<Plan | null>(null);
  // One "today" for everything on screen, fresh each day: the model takes its date from here.
  const day = new Date().toDateString();
  const today = useMemo(() => new Date(), [day]);
  const [route, setRoute] = useState(routeFromHash);
  const { page, section, path } = route;
  const [save, setSave] = useState<SaveState>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  // What opening the file had to change; shown until dismissed. The repaired plan is not written until the person changes something (see `dirty`).
  const [repairs, setRepairs] = useState<Repair[]>([]);
  // Changes that couldn't be saved last time (the server stopped, the folder wasn't writable), kept in this browser and offered back.
  const [recovered, setRecovered] = useState<UnsavedOffer | null>(null);
  // A What-if draft, and the plan as it was when the draft began: adopting copies only what the draft changed.
  // Kept in this browser, so a reload or another page doesn't lose it; the leave notice offers it back (see drafts.ts).
  const planRef = useRef<Plan | null>(null);
  planRef.current = plan;
  const { value: draft, set: keepScenario, discard: dropScenario } = useDraft<{ plan: Plan; base: Plan } | null>("explore", null, { place: "Explore", at: "decide/explore" });
  const scenario = draft?.plan ?? null;
  const setScenario = useCallback(
    (p: Plan | null) => {
      if (p) keepScenario((d) => ({ plan: p, base: d?.base ?? planRef.current ?? p }));
      else dropScenario();
    },
    [keepScenario, dropScenario],
  );
  const dirty = useRef(false);
  // The outcome strip sticks to the top on wide screens: its height is `--topbar-h`, so a table's sticky header can sit just under it (Year by year).
  const topbarRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--topbar-h", getComputedStyle(el).position === "sticky" ? `${Math.ceil(el.getBoundingClientRect().height)}px` : "0px");
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    addEventListener("resize", measure);
    measure();
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      root.style.removeProperty("--topbar-h");
    };
  }, []);
  const routeFromHashPage = useRef(route);
  // Scroll position of each address, so Back returns to where you were rather than the top. Forward navigation starts at the top, as before.
  const scrolls = useRef(new Map<string, number>());
  const restoreTo = useRef<number | null>(null);

  useEffect(() => {
    history.scrollRestoration = "manual";
    // The entries this page makes carry a mark; one without it is new, one with it is being returned to.
    if (history.state?.kumiren !== 1) history.replaceState({ ...history.state, kumiren: 1 }, "");
    const onHash = (e: HashChangeEvent) => {
      scrolls.current.set(new URL(e.oldURL).hash, window.scrollY);
      const returning = history.state?.kumiren === 1;
      if (!returning) history.replaceState({ ...history.state, kumiren: 1 }, "");
      const next = routeFromHash();
      const was = routeFromHashPage.current;
      const saved = returning && next.page !== "setup" ? scrolls.current.get(location.hash) : undefined;
      if (saved !== undefined) restoreTo.current = saved;
      // Switching sections within a page keeps the scroll near the tabs; a new page, or another item in Decide (each its own conversation), starts at the top.
      else if (next.page !== was.page || (next.page === "decide" && next.section !== was.section)) window.scrollTo({ top: 0 });
      routeFromHashPage.current = next;
      setRoute(next);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  useLayoutEffect(() => {
    const y = restoreTo.current;
    if (y === null) return;
    restoreTo.current = null;
    // The page may still be growing to its height: keep trying for a moment.
    let frames = 0;
    const step = () => {
      window.scrollTo({ top: y });
      if (Math.abs(window.scrollY - y) > 2 && ++frames < 40) requestAnimationFrame(step);
    };
    step();
  }, [route]);

  // The plan file as this window last saw it (opened or saved), kept with a copy that couldn't be saved so it can be told from newer saves.
  const based = useRef<Based | null>(null);
  useEffect(() => {
    // StrictMode runs this twice in development: only the last run's answer is used.
    let current = true;
    openPlan()
      .then((opened) => ({ plan: opened?.plan ?? samplePlan(), repairs: opened?.repairs ?? [] }))
      // Values the app works out (the tax rate) follow today's rules and figures from the start.
      .then(({ plan: p, repairs }) => ({ plan: applyDerived(p, p, today), repairs }))
      .then(({ plan: p, repairs }) => {
        if (!current) return;
        setPlan(p);
        setRepairs(repairs);
        setSave("saved");
        based.current = { plan: p, revision: fileRevision() };
        const kept = readUnsaved();
        setRecovered(kept && offerUnsaved(kept, p, fileRevision()));
      })
      .catch((err: Error) => {
        if (!current) return;
        setSaveError(err.message);
        setSave("error");
      });
    return () => {
      current = false;
    };
  }, []);

  const [retrying, setRetrying] = useState(false);
  const saver = useMemo(
    () =>
      createSaver<Plan>(
        (body, sent) =>
          putPlan(body).then(() => {
            based.current = { plan: sent, revision: fileRevision() };
          }),
        (r) => {
          setSave(r.state);
          setSaveError(r.state === "error" ? r.message : null);
          if (r.state !== "saving") setRetrying(false);
        },
      ),
    [],
  );
  const retrySave = () => {
    setRetrying(true);
    saver.flush();
  };

  // Autosave shortly after the last change.
  useEffect(() => {
    if (plan && dirty.current) saver.save(plan);
  }, [plan, saver]);

  // Kumiren Estate may have changed the household's facts while this window was behind it: with nothing of its own to save, the page picks them up.
  useEffect(() => {
    const onFocus = async () => {
      // Until the plan is open there is nothing to compare with.
      if (!based.current) return;
      await saver.flush();
      if (!saver.failed && (await planChangedElsewhere())) location.reload();
    };
    addEventListener("focus", onFocus);
    return () => removeEventListener("focus", onFocus);
  }, [saver]);

  // While saving fails, the latest plan is also kept in this browser, so closing the tab or reloading doesn't lose what was typed.
  useEffect(() => {
    if (!plan || !dirty.current) return;
    if (save === "error" || saver.failed) {
      if (based.current) stashUnsaved(plan, based.current);
    } else if (save === "saved") clearOwnUnsaved();
  }, [plan, save, saver]);

  // Closing or leaving the page doesn't wait out the delay; if the last save failed, the browser asks first.
  useEffect(() => {
    const flush = () => saver.flush();
    const onHidden = () => document.visibilityState === "hidden" && saver.flush();
    const warn = (e: BeforeUnloadEvent) => saver.failed && e.preventDefault();
    addEventListener("pagehide", flush);
    addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      removeEventListener("pagehide", flush);
      removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [saver]);

  // The removals on offer, each with the plan as it was just before it, oldest first. Undoing one puts the plan back to that
  // moment, so it also takes the later ones away; any other change takes them all away.
  const [offers, setOffers] = useState<(Undoable & { before: Plan; onUndo?: () => void })[]>([]);
  const offerIds = useRef(0);
  const update: UpdatePlan = useCallback(
    (fn, options) => {
      const before = planRef.current;
      if (!before) return;
      dirty.current = true;
      const next = applyDerived(before, fn(before), today);
      planRef.current = next;
      setPlan(next);
      const undo = options?.undo;
      setOffers((all) => (undo ? [...all, { id: ++offerIds.current, text: undo, before, onUndo: options.onUndo }] : []));
    },
    [today],
  );
  // After an undo, focus goes to the item that came back (an element carrying its id), else stays where it is; it is moved to the page
  // only when what had it is gone (the Undo button just pressed), without a ring and without scrolling.
  const restored = useRef<string[] | null>(null);
  const undo = useCallback(
    (id: number) => {
      const offer = offers.find((o) => o.id === id);
      if (!offer) return;
      dirty.current = true;
      // What this removal took out: the ids the plan had before it and doesn't have after it.
      const after = offers.find((o) => o.id > id)?.before ?? planRef.current;
      const kept = idsIn(after);
      restored.current = [...idsIn(offer.before)].filter((x) => !kept.has(x));
      planRef.current = offer.before;
      setPlan(offer.before);
      // Going back to before this change also takes back every later one: each of those gets its own undo step too, newest first.
      for (const o of offers.filter((o) => o.id >= id).sort((a, b) => b.id - a.id)) o.onUndo?.();
      setOffers((all) => all.filter((o) => o.id < id));
    },
    [offers],
  );
  useEffect(() => {
    const ids = restored.current;
    if (!ids) return;
    restored.current = null;
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (!el.matches("a[href], button, input, select, textarea, [tabindex]")) el.tabIndex = -1;
      el.focus();
      return;
    }
    if (!document.activeElement || document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true });
  }, [plan]);

  // An earlier copy of the plan file put back as the plan. What this page was still saving goes first, so it can't land on top
  // of the copy; the notice's Undo brings back the plan as it was here, kept changes and all.
  const restoreCopy = useCallback(
    async (name: string, when: string) => {
      await saver.flush();
      const opened = await restoreBackup(name);
      based.current = { plan: opened.plan, revision: fileRevision() };
      setRepairs(opened.repairs);
      update(() => opened.plan, { undo: `Restored the plan from ${when}` });
    },
    [saver, update],
  );

  useEffect(() => {
    document.title = titleFor(route);
  }, [route]);

  // A page change by link leaves nothing focused (the link is gone) and a screen reader hears nothing: once the new page's
  // heading is there, focus goes to it, without a ring and without moving the scroll. Focus that is anywhere else (a navigation
  // link, a Set up step's heading) is left alone.
  const headingDue = useRef(false);
  const firstRoute = useRef(true);
  useEffect(() => {
    // Opening the app is not a page change: focus stays at the top, so the first Tab reaches the skip link.
    if (firstRoute.current) firstRoute.current = false;
    else headingDue.current = true;
  }, [route]);
  useEffect(() => {
    if (!headingDue.current) return;
    const active = document.activeElement;
    if (active && active !== document.body) {
      headingDue.current = false;
      return;
    }
    const h1 = document.querySelector<HTMLElement>("#main h1");
    if (!h1) return;
    headingDue.current = false;
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  });


  // The notices at the foot of the page keep what is focused out from under them: scroll-padding follows their height.
  const watchToasts = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      root.style.setProperty("--toast-h", h > 0 ? `${h + 20}px` : "0px");
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--toast-h");
    };
  }, []);

  const go = useCallback((id: PageId, sub?: string) => {
    location.hash = hrefTo(id, sub);
  }, []);

  const openWhatIf = useCallback(
    (next: Plan, from?: string) => {
      setScenario(next);
      go("decide", from ? decideAt.exploreFrom(from) : decideAt.explore);
    },
    [go, setScenario],
  );

  // Typing stays responsive: projections run on the deferred plan. The steady path (freedom date, funded share, saving needed) is
  // worked out at once; the market histories, the levers and the advisor follow from workers, and `settling` says they are behind.
  const deferred = useDeferredValue(plan);
  const { result, settling, settled } = useProjection(deferred, today);
  const { impacts: levers, ready: leversReady } = useLevers(deferred, today);
  const advisor = useAdvisor(deferred, today);
  // Reminders, to-dos and the nav counts are drawn only from figures that match their plan, and appear once every worker has answered once.
  const reminders = useMemo(() => (settled ? advise(settled.plan, settled.result, today) : []), [settled, today]);
  const recs = useMemo(() => nextSteps(reminders, advisor?.open ?? []), [reminders, advisor]);
  const rankingsReady = settled !== null && advisor !== null && leversReady;
  const reviewNow = useMemo(() => (plan ? reviewState(plan, today) : null), [plan?.reviews, plan?.setupDone, today]);
  // Everything on the table, in the order to take it: decisions, figures to confirm, reminders and a check-in when one is due.
  const suggestions = useSuggestions();
  const { agenda, parking, progress } = useAgenda({ plan, today, advisor, reminders, levers, ready: rankingsReady });

  const gathered = useTodos(plan, today);
  // What is up for another look is decided again before it is carried out.
  const todos = useMemo(() => gathered && { ...gathered, list: gathered.list.map((x) => (x.decision && agenda?.byId.get(x.decision)?.revisit ? { ...x, note: DECIDE_FIRST } : x)) }, [gathered, agenda]);

  // Explore keeps its headline row in view: its height (and its offset) is added to the scroll padding, like the outcome strip's.
  const stuckKey = `${page}/${section}/${result !== null && agenda !== null}`;
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".wi-hero__bar");
    if (!bar) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--stick-h", getComputedStyle(bar).position === "sticky" ? `${Math.ceil(bar.getBoundingClientRect().height) + 12}px` : "0px");
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    addEventListener("resize", measure);
    measure();
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      root.style.removeProperty("--stick-h");
    };
  }, [stuckKey]);

  // The sticky outcome bar compares against the plan as it was when the page opened.
  const checkins = plan?.reviews.history.length ?? 0;
  const [baseline, setBaseline] = useState<{ page: PageId; checkins: number; result: NonNullable<typeof result> } | null>(null);
  // A recorded check-in starts the comparison afresh: the figures it just took stock of are the new starting point.
  useEffect(() => {
    if (result && !settling && (baseline?.page !== page || baseline.checkins !== checkins)) setBaseline({ page, checkins, result });
  }, [page, checkins, result, settling, baseline?.page, baseline?.checkins]);

  const stalled = useWorkFailure();
  // The plan itself couldn't be opened: nothing to show a frame around, so this one speaks alone.
  if (!plan && save === "error") {
    return (
      <div className="boot">
        <div className="boot__error" role="alert">
          <h1>Your plan couldn't be opened</h1>
          <p>{saveError}</p>
          <p>Your last copies are kept in data/backups/ in the Kumiren folder. Nothing was changed.</p>
          <button type="button" className="btn" onClick={() => location.reload()}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Until the plan and its first figures are in, the frame is already there (navigation, status, settings) with placeholders in the page.
  const live = plan && result && agenda && todos ? { plan, result, agenda, todos } : null;
  const props: PageProps | null = live ? { ...live, update, levers, recs, advisor, go, openWhatIf, section, path, agendaReady: rankingsReady, parking, progress, today, save, suggestions } : null;
  // A blank plan's own page says what it needs and offers the way to start: once is enough.
  const blankPage = plan !== null && isBlankPlan(plan) && (page === "advice" || page === "years" || page === "decide");
  const showBar = live !== null && !route.missing && page !== "overview" && page !== "setup" && page !== "goals" && page !== "todo" && !(page === "decide" && section === "explore") && !blankPage;
  const review = reviewNow;
  // A check-in with some steps done is resumed, not started: the sidebar card says so and how far it is.
  const checkinSteps = agenda?.checkin ?? [];
  const checkinDone = checkinSteps.filter((i) => i.state === "done").length;
  const checkinBegun = checkinDone > 0;
  const checkinProgress = checkinBegun ? `${checkinDone} of ${checkinSteps.length} done` : null;
  // The one count: what is in Now on Decide. A quiet placeholder until every worker behind it has answered, so it never changes under you.
  const countable = plan !== null && hasPricedGoal(plan) && (plan.savings.balance > 0 || plan.savings.monthlyContribution > 0);
  const agendaCount = !countable ? 0 : rankingsReady && agenda ? agenda.count : stalled ? 0 : "working";
  // Suggestions from an assistant wait on Decide too, so they are in the same one count.
  const decideCount = typeof agendaCount === "number" && countable ? agendaCount + suggestions.pending.length : agendaCount;
  // One "Set up your plan" per screen: the sample banner, the Overview card or its empty state, the top bar of a blank plan, or this card.
  const pageOffersSetup = !!plan && (plan.synthetic || page === "overview" || page === "setup" || blankPage || (showBar && isBlankPlan(plan)));
  // Likewise for the check-in: it never competes with setting up, Overview has its own prompt, and on Decide it is on the agenda.
  const showReviewCard = !!live && !!review && (review.state === "setup" ? !pageOffersSetup : !(page === "setup" || (page === "overview" && review.state !== "ok") || (page === "decide" && live.agenda.checkin.length > 0)));

  return (
    <div className="app" data-settling={settling ? "" : undefined}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar">
        <a className="brand" href="#/overview">
          <span className="brand__mark" aria-hidden>
            {/* The funded ring with the sun where it is heading: the same drawing as public/favicon.svg. */}
            <svg viewBox="0 0 32 32" width="34" height="34">
              <circle className="brand__track" cx="16" cy="16" r="9.6" />
              <circle className="brand__ring" cx="16" cy="16" r="9.6" strokeDasharray="45.05 60.32" transform="rotate(-90 16 16)" />
              <path d="M10.6 20.2 14.6 13.6l2.1 3.1 1.6-2.1 3.3 5.6Z" fill="currentColor" />
              <circle className="brand__sun" cx="6.57" cy="14.2" r="3" />
            </svg>
          </span>
          Kumiren Freedom
        </a>
        <MainNav page={route.missing ? null : page} decideCount={decideCount} late={todos ? countOf(todos.list, today).late : 0} />
        {showReviewCard && review && (
          <div className={`review-card review-card--${review.state}`}>
            {review.state === "setup" ? (
              <>
                <b>Make it yours</b>
                <span>A guided session, about 20 minutes, to put in your own life and numbers.</span>
                <a className="btn btn--sm" href="#/setup">
                  Set up your plan
                </a>
              </>
            ) : review.state === "due" ? (
              <>
                <b>Check-in due</b>
                <span>{review.last ? `Last one ${dateMonth(new Date(review.last.date))}.` : "Your first check-in."}</span>
                <span>{CHECKIN_SUMMARY}</span>
                {checkinProgress && <span>{checkinProgress}</span>}
                <a className="btn btn--sm" href="#/decide">
                  {checkinBegun ? "Resume the check-in" : "Start the check-in"}
                </a>
              </>
            ) : (
              <>
                <b>Next check-in</b>
                <span>
                  {dateLong(review.due)}
                  {review.state === "soon" ? ", coming up" : ""}
                </span>
                <span>Last: {dateLong(new Date(review.last.date))}</span>
                {checkinProgress && <span>{checkinProgress}</span>}
                {!checkedInToday(plan!, today) && (
                  <a
                    className="link"
                    href="#/decide"
                    onClick={() => {
                      // Starting one early is the same as one being due: its steps appear on the agenda.
                      patchDraft(plan!, () => ({}));
                    }}
                  >
                    {checkinBegun ? "Resume the check-in" : "Check in early"}
                  </a>
                )}
              </>
            )}
          </div>
        )}
        <div className="sidebar__foot">
          <b title={suggestions.enabled ? "Your plan stays on this computer, except what an assistant you turned on in Settings reads. No cloud, no tracking." : "Your plan never leaves this computer: no cloud, no tracking, no AI."}>
            <Lock size={13} strokeWidth={2.2} aria-hidden /> {suggestions.enabled ? "Assistant access on" : "Private by design"}
          </b>
          <span className={`status status--${save}`} role="status">
            <i className="status__dot" aria-hidden />
            {save === "error" ? "Not saved" : save === "saving" ? "Saving…" : save === "loading" ? "Loading…" : "Saved"}
          </span>
        </div>
        <Settings plan={plan} today={today} update={update} onRestore={restoreCopy} />
      </aside>

      <div className="workspace">
        {recovered && plan && (
          <RecoveredNotice
            offer={recovered}
            onApply={() => {
              if (recovered.kind === "unsure") return;
              const next = recovered.kind === "older" ? recovered.apply : () => recovered.plan;
              update(next, { undo: recovered.kind === "older" ? "Applied the changes that weren't saved" : recovered.kind === "whole" ? "Put back the plan that wasn't saved" : "Restored the changes that weren't saved" });
              clearUnsaved();
              setRecovered(null);
            }}
            onDiscard={() => {
              clearUnsaved();
              setRecovered(null);
            }}
          />
        )}
        {repairs.length > 0 && <RepairNotice repairs={repairs} onDismiss={() => setRepairs([])} />}
        {stalled && live && <StalledNotice onRetry={retryFailedWork} />}

        {plan?.synthetic && (
          <div className="sample" role="note">
            <div className="sample__inner">
              <p>
                <b>Sample household:</b> every figure is made up. Replace them with yours; nothing leaves this computer.
              </p>
              <span className="sample__actions">
                {page !== "setup" && (
                  <a className="btn btn--sm" href="#/setup">
                    Set up your plan
                  </a>
                )}
                <button type="button" className="btn btn--line btn--sm" onClick={() => update((p) => ({ ...p, synthetic: false }))}>
                  Edit the sample instead
                </button>
              </span>
            </div>
          </div>
        )}

        {showBar && plan && result && (
          <div className="topbar" ref={topbarRef}>
            <div className="topbar__inner">
              {isBlankPlan(plan) ? (
                <p className="note" role="note">
                  {page === "money" ? (
                    <>
                      Nothing is entered yet. Start below, or let Kumiren walk you through it.{" "}
                      <a className="btn btn--sm" href="#/setup">
                        Set up your plan
                      </a>
                    </>
                  ) : (
                    <>
                      No figures yet: nothing is entered.{" "}
                      <a className="link" href="#/setup">
                        Set up your plan
                      </a>{" "}
                      or{" "}
                      <a className="link" href="#/money">
                        enter it on Money
                      </a>
                      .
                    </>
                  )}
                </p>
              ) : (
                <OutcomeBar plan={plan} result={result} today={today} baseline={baseline?.page === page && baseline.checkins === checkins ? baseline.result : undefined} />
              )}
            </div>
          </div>
        )}

      <main className="main" id="main" tabIndex={-1}>
        <TodayProvider today={today}>
          <EstateSide value={todos?.estate ?? null}>
          {route.missing && <NotFound />}
          {!route.missing && !props && (stalled ? <StalledPage onRetry={retryFailedWork} /> : <LoadingPage />)}
          {!route.missing && props && page === "overview" && <OverviewPage {...props} />}
          {!route.missing && props && page === "goals" && <GoalsPage {...props} />}
          {!route.missing && props && page === "money" && <MoneyPage {...props} />}
          {!route.missing && props && page === "advice" && <AdvicePage {...props} />}
          {!route.missing && props && page === "assumptions" && <AssumptionsPage {...props} />}
          {!route.missing && props && page === "years" && <YearsPage {...props} />}
          {!route.missing && props && page === "decide" && <DecidePage {...props} scenario={scenario} scenarioBase={draft?.base ?? null} setScenario={setScenario} />}
          {!route.missing && props && page === "todo" && <ToDoPage {...props} />}
          {!route.missing && props && page === "setup" && <SetupPage {...props} />}
          </EstateSide>
        </TodayProvider>
      </main>

        <footer className="foot">
          <p>All figures in today's dollars unless marked. Estimates for planning, not advice.</p>
          <p>Your plan is saved in the Kumiren folder on this computer, and nothing leaves it. Changes you haven't kept, progress and worked-out figures stay in this browser; Settings lists them.</p>
        </footer>
      </div>
      <div className="toasts" ref={watchToasts}>
        {save === "error" && (
          <div className="toast toast--error" role="alert">
            <div className="toast__body">
              <b>Not saved</b>
              {saveError?.includes("has changed since") ? (
                <span>
                  {saveError} The change you made in this window is kept in this browser, and will be offered again after you reload.
                </span>
              ) : (
                <>
                  <span>
                    {saveError === UNREACHABLE_SAVE
                      ? "Kumiren Freedom isn't running, so this change isn't saved yet. What you typed is kept in this browser. Start it again, then Try again."
                      : "Couldn't save your plan. Check the Kumiren folder can be written to, then Try again."}
                  </span>
                  <details className="toast__details">
                    <summary>Details</summary>
                    <code>{saveError}</code>
                  </details>
                </>
              )}
            </div>
            {saveError?.includes("has changed since") ? (
              <button type="button" className="toast__action" onClick={() => location.reload()}>
                Reload
              </button>
            ) : (
              <button type="button" className="toast__action" onClick={retrySave} disabled={retrying}>
                {retrying ? "Trying…" : "Try again"}
              </button>
            )}
          </div>
        )}
        <UndoToast offers={offers} onUndo={undo} onDismiss={(id) => setOffers((all) => all.filter((o) => o.id !== id))} />
        <KeptDraftsNotice path={[page, ...route.path].join("/")} />
      </div>
    </div>
  );
}
