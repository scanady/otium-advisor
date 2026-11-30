import { HardDrive, LayoutDashboard, Lock, SlidersHorizontal, Target, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { project } from "./engine";
import { blankPlan, samplePlan, type Plan } from "./plan";
import { AssumptionsPage } from "./pages/AssumptionsPage";
import { GoalsPage } from "./pages/GoalsPage";
import { IncomePage } from "./pages/IncomePage";
import { PlanPage } from "./pages/PlanPage";
import { SummaryStrip } from "./components/SummaryStrip";

const PAGES = [
  { id: "plan", label: "Plan", icon: LayoutDashboard },
  { id: "goals", label: "Goals", icon: Target },
  { id: "income", label: "Income & savings", icon: Wallet },
  { id: "assumptions", label: "Assumptions", icon: SlidersHorizontal },
] as const;
type PageId = (typeof PAGES)[number]["id"];

const pageFromHash = (): PageId => {
  const id = location.hash.replace(/^#\/?/, "");
  return PAGES.find((p) => p.id === id)?.id ?? "plan";
};

type SaveState = "loading" | "saved" | "saving" | "error";

export type UpdatePlan = (fn: (p: Plan) => Plan) => void;

export function App() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [page, setPage] = useState<PageId>(pageFromHash);
  const [save, setSave] = useState<SaveState>("loading");
  const [saveError, setSaveError] = useState<string | null>(null);
  const dirty = useRef(false);

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    fetch("/api/plan")
      .then(async (res) => {
        if (res.status === 404) return samplePlan();
        if (!res.ok) throw new Error(`Could not read data/plan.json (${res.status}).`);
        return (await res.json()) as Plan;
      })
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

  const update: UpdatePlan = useCallback((fn) => {
    dirty.current = true;
    setPlan((p) => (p ? fn(p) : p));
  }, []);

  const result = useMemo(() => (plan ? project(plan) : null), [plan]);

  if (!plan || !result) {
    return (
      <div className="boot">
        {save === "error" ? <p role="alert">{saveError}</p> : <p>Opening your plan…</p>}
      </div>
    );
  }

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Sections">
        <div className="brand">
          <span className="brand__mark" aria-hidden>
            <svg viewBox="0 0 20 20" width="20" height="20">
              <path d="M2 17 8 7l3.5 5L14 9l4 8Z" fill="currentColor" />
            </svg>
          </span>
          Haus Advisor
        </div>
        <ul className="nav">
          {PAGES.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <a href={`#/${id}`} className="nav__link" aria-current={page === id ? "page" : undefined}>
                <Icon size={18} strokeWidth={1.75} aria-hidden />
                {label}
              </a>
            </li>
          ))}
        </ul>
        <div className="sidebar__foot">
          <p className="privacy">
            <Lock size={14} strokeWidth={2} aria-hidden />
            <span>
              Private. Saved only to <code>data/plan.json</code> on this computer. Nothing is sent anywhere.
            </span>
          </p>
          <p className={`save save--${save}`} role="status">
            <HardDrive size={14} strokeWidth={2} aria-hidden />
            {save === "saving" && "Saving…"}
            {save === "saved" && "All changes saved"}
            {save === "error" && (saveError ?? "Not saved")}
            {save === "loading" && "Loading…"}
          </p>
        </div>
      </nav>

      <main className="main">
        {page !== "plan" && <SummaryStrip key={page} plan={plan} result={result} />}
        {plan.synthetic && (
          <div className="sample-banner" role="note">
            <p>
              <strong>This is a made-up household.</strong> Every number here is sample data. Replace them with your own; they stay on this computer.
            </p>
            <div className="sample-banner__actions">
              <button type="button" className="btn btn--ghost" onClick={() => update(() => blankPlan())}>
                Start from blank
              </button>
              <button type="button" className="btn" onClick={() => update((p) => ({ ...p, synthetic: false }))}>
                I'm entering my numbers
              </button>
            </div>
          </div>
        )}
        {page === "plan" && <PlanPage plan={plan} result={result} />}
        {page === "goals" && <GoalsPage plan={plan} result={result} update={update} />}
        {page === "income" && <IncomePage plan={plan} update={update} />}
        {page === "assumptions" && <AssumptionsPage plan={plan} update={update} />}
      </main>
    </div>
  );
}
