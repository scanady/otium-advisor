import { CalendarCheck, CalendarRange, Compass, Gauge, ListChecks, Lock, Milestone, Mountain, SlidersHorizontal, Sparkles, Wallet, type LucideIcon } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { OutcomeBar } from "./components/answer";
import { TodayProvider } from "./components/today";
import { project } from "./engine";
import { advise, nextSteps } from "./guidance";
import { isBlankPlan, normalizePlan, samplePlan, type Plan } from "./plan";
import { AssumptionsPage } from "./pages/AssumptionsPage";
import { GoalsPage } from "./pages/GoalsPage";
import { MoneyPage } from "./pages/MoneyPage";
import { NextStepsPage } from "./pages/NextStepsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PAGES, type PageId, type PageProps, type UpdatePlan } from "./pages/types";
import { WhatIfPage } from "./pages/WhatIfPage";
import { YearsPage } from "./pages/YearsPage";
import { useLevers } from "./useLevers";
import { reviewState } from "./review";
import { applyDerived } from "./derive";
import { SetupPage } from "./pages/SetupPage";
import { CheckInPage } from "./pages/CheckInPage";
import { DecidePage } from "./pages/DecidePage";
import { useAdvisor } from "./useAdvisor";

const NAV_ICON: Record<PageId, LucideIcon> = {
  overview: Compass,
  goals: Mountain,
  money: Wallet,
  whatif: SlidersHorizontal,
  next: ListChecks,
  decide: Milestone,
  years: CalendarRange,
  assumptions: Gauge,
  checkin: CalendarCheck,
  setup: Sparkles,
};

const NAV_GROUPS: { label: string; pages: PageId[] }[] = [
  { label: "Your plan", pages: ["overview", "goals", "money"] },
  { label: "Decide", pages: ["decide", "whatif", "next", "checkin"] },
  { label: "Detail", pages: ["years", "assumptions"] },
];

/** `#/money/assets` → page "money", section "assets". */
const routeFromHash = (): { page: PageId; section: string | null } => {
  const [id, section] = location.hash.replace(/^#\/?/, "").split("/");
  const page = PAGES.find((p) => p.id === id)?.id;
  return page ? { page, section: section || null } : { page: "overview", section: null };
};

type SaveState = "loading" | "saved" | "saving" | "error";

export function App() {
  const [plan, setPlan] = useState<Plan | null>(null);
  // One "today" for everything on screen, fresh each day: the model takes its date from here.
  const day = new Date().toDateString();
  const today = useMemo(() => new Date(), [day]);
  const [route, setRoute] = useState(routeFromHash);
  const { page, section } = route;
  const [save, setSave] = useState<SaveState>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  // A What-if draft, and the plan as it was when the draft began: adopting copies only what the draft changed.
  const [draft, setDraft] = useState<{ plan: Plan; base: Plan } | null>(null);
  const planRef = useRef<Plan | null>(null);
  planRef.current = plan;
  const scenario = draft?.plan ?? null;
  const setScenario = useCallback((p: Plan | null) => setDraft((d) => (p ? { plan: p, base: d?.base ?? planRef.current ?? p } : null)), []);
  const dirty = useRef(false);
  const routeFromHashPage = useRef(route.page);

  useEffect(() => {
    const onHash = () => {
      const next = routeFromHash();
      // Switching sections within a page keeps the scroll near the tabs; a new page starts at the top.
      if (next.page !== routeFromHashPage.current) window.scrollTo({ top: 0 });
      routeFromHashPage.current = next.page;
      setRoute(next);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    fetch("/api/plan")
      .then(async (res) => {
        if (res.status === 404) return samplePlan();
        if (!res.ok) throw new Error(`Could not read data/plan.json (${res.status}).`);
        const p = (await res.json()) as Plan;
        // Version 2 files are brought up to date by normalizePlan.
        if (![2, 3].includes(p.version)) throw new Error("data/plan.json was saved by an older version of Freedom Advisor. Move it aside to start fresh.");
        return normalizePlan(p);
      })
      // Values the app works out (the tax rate) follow today's rules and figures from the start.
      .then((p) => applyDerived(p, p, today))
      .then((p) => {
        setPlan(p);
        setSave("saved");
      })
      .catch((err: Error) => {
        setSaveError(err.message);
        setSave("error");
      });
  }, []);

  // Autosave shortly after the last change.
  useEffect(() => {
    if (!plan || !dirty.current) return;
    setSave("saving");
    const timer = setTimeout(() => {
      fetch("/api/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan) })
        .then(async (res) => {
          if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Save failed (${res.status}).`);
          setSave("saved");
          setSaveError(null);
        })
        .catch((err: Error) => {
          setSave("error");
          setSaveError(err.message);
        });
    }, 500);
    return () => clearTimeout(timer);
  }, [plan]);

  const update: UpdatePlan = useCallback(
    (fn) => {
      dirty.current = true;
      setPlan((p) => (p ? applyDerived(p, fn(p), today) : p));
    },
    [today],
  );

  const go = useCallback((id: PageId, sub?: string) => {
    location.hash = sub ? `#/${id}/${sub}` : `#/${id}`;
  }, []);

  const openWhatIf = useCallback(
    (next: Plan) => {
      setScenario(next);
      go("whatif");
    },
    [go, setScenario],
  );

  // Typing stays responsive: projections run on the deferred plan.
  const deferred = useDeferredValue(plan);
  const result = useMemo(() => (deferred ? project(deferred, { today }) : null), [deferred, today]);
  const levers = useLevers(deferred, today);
  const advisor = useAdvisor(deferred, today);
  const reminders = useMemo(() => (deferred && result ? advise(deferred, result, today) : []), [deferred, result, today]);
  const recs = useMemo(() => nextSteps(reminders, advisor?.open ?? [], levers), [reminders, advisor, levers]);

  // The sticky outcome bar compares against the plan as it was when the page opened.
  const [baseline, setBaseline] = useState<{ page: PageId; result: NonNullable<typeof result> } | null>(null);
  useEffect(() => {
    if (result && baseline?.page !== page) setBaseline({ page, result });
  }, [page, result, baseline?.page]);

  if (!plan || !result) {
    return (
      <div className="boot">
        <p role={save === "error" ? "alert" : undefined}>{save === "error" ? saveError : "Opening your plan…"}</p>
      </div>
    );
  }

  const props: PageProps = { plan, result, update, levers, recs, advisor, go, openWhatIf, section, today };
  const showBar = page !== "overview" && page !== "whatif" && page !== "setup";
  const review = reviewState(plan, today);

  const nowCount = recs.filter((r) => r.urgency === "now").length;
  const navLink = (id: PageId) => {
    const meta = PAGES.find((p) => p.id === id)!;
    const Icon = NAV_ICON[id];
    return (
      <li key={id}>
        <a href={`#/${id}`} aria-current={page === id ? "page" : undefined}>
          <Icon size={18} strokeWidth={1.9} aria-hidden />
          {meta.label}
          {id === "checkin" && review.state === "due" && (
            <span className="nav__step" aria-label="Check-in due">
              Due
            </span>
          )}
          {id === "next" && nowCount > 0 && (
            <span className="nav__step" aria-label={`${nowCount} to do now`}>
              {nowCount}
            </span>
          )}
          {id === "decide" && advisor && advisor.open.length > 0 && (
            <span className="nav__step" aria-label={`${advisor.open.length} decisions to make or revisit`}>
              {advisor.open.length}
            </span>
          )}
        </a>
      </li>
    );
  };

  return (
    <div className="app">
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
            <svg viewBox="0 0 20 20" width="18" height="18">
              <path d="M1.5 16.5 7 7.5l3 4.6 2.4-3.4 6.1 7.8Z" fill="currentColor" />
              <circle cx="14.6" cy="4.6" r="1.8" fill="currentColor" />
            </svg>
          </span>
          Freedom Advisor
        </a>
        <nav aria-label="Sections" className="nav-groups">
          {NAV_GROUPS.map((g) => (
            <div className="nav-group" key={g.label}>
              <p className="nav-group__label">{g.label}</p>
              <ul className="nav">{g.pages.map(navLink)}</ul>
            </div>
          ))}
        </nav>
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
              <span>{review.last ? `Last one ${new Date(review.last.date).toLocaleDateString("en-US", { month: "short", year: "numeric" })}.` : "Your first check-in."} Update balances, spending and goals.</span>
              <a className="btn btn--sm" href="#/checkin">
                Start check-in
              </a>
            </>
          ) : (
            <>
              <b>Next check-in</b>
              <span>
                {review.due.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                {review.state === "soon" ? ", coming up" : ""}
              </span>
              <a className="link" href="#/checkin">
                Check in early
              </a>
            </>
          )}
        </div>
        <div className="sidebar__foot">
          <b>
            <Lock size={13} strokeWidth={2.2} aria-hidden /> Private by design
          </b>
          <span>Your plan never leaves this computer: no cloud, no tracking, no AI.</span>
          <span className={`status status--${save}`} role="status">
            <i className="status__dot" aria-hidden />
            {save === "error" ? saveError ?? "Not saved" : save === "saving" ? "Saving…" : save === "loading" ? "Loading…" : "Saved"}
          </span>
        </div>
      </aside>

      <div className="workspace">
        {showBar && (
          <div className="topbar">
            <div className="topbar__inner">
              {isBlankPlan(plan) ? (
                <p className="note" role="note">
                  No figures yet: nothing is entered.{" "}
                  <a className="link" href="#/setup">
                    Set up your plan
                  </a>{" "}
                  or{" "}
                  <a className="link" href="#/money">
                    add savings on Money
                  </a>
                  .
                </p>
              ) : (
                <OutcomeBar plan={plan} result={result} baseline={baseline?.page === page ? baseline.result : undefined} />
              )}
            </div>
          </div>
        )}

        {plan.synthetic && (
          <div className="sample" role="note">
            <div className="sample__inner">
              <p>
                <b>Sample household.</b> Every figure is made up. Replace them with yours; nothing leaves this computer.
              </p>
              <span className="sample__actions">
                <a className="btn btn--sm" href="#/setup">
                  Set up your plan
                </a>
                <button type="button" className="btn btn--line btn--sm" onClick={() => update((p) => ({ ...p, synthetic: false }))}>
                  Edit the sample instead
                </button>
              </span>
            </div>
          </div>
        )}

      <main className="main" id="main" tabIndex={-1}>
        <TodayProvider today={today}>
          {page === "overview" && <OverviewPage {...props} />}
          {page === "goals" && <GoalsPage {...props} />}
          {page === "whatif" && <WhatIfPage {...props} scenario={scenario} scenarioBase={draft?.base ?? null} setScenario={setScenario} />}
          {page === "money" && <MoneyPage {...props} />}
          {page === "assumptions" && <AssumptionsPage {...props} />}
          {page === "years" && <YearsPage {...props} />}
          {page === "next" && <NextStepsPage {...props} />}
          {page === "decide" && <DecidePage {...props} />}
          {page === "setup" && <SetupPage {...props} />}
          {page === "checkin" && <CheckInPage {...props} />}
        </TodayProvider>
      </main>

        <footer className="foot">
          <p>All figures in today's dollars unless marked. Estimates for planning, not advice.</p>
          <p>
            Your plan is stored in <code>data/plan.json</code> in this folder, and also cached in this browser's localStorage.
          </p>
        </footer>
      </div>
    </div>
  );
}
