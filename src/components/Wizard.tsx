import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import "./Wizard.css";

export interface WizardStep {
  id: string;
  title: string;
  /** Shown under the title in the step list once the step is done, e.g. "2 people". */
  summary?: string;
  /** Show the summary before the step is reached too (a running count rather than a result). */
  summaryAlways?: boolean;
}

interface Props {
  /** e.g. "Set up your plan" */
  title: string;
  /** One line under the title. */
  intro: ReactNode;
  steps: WizardStep[];
  current: number;
  /** Steps up to this index can be jumped to. */
  reached: number;
  onStep: (index: number) => void;
  onExit: () => void;
  exitLabel: string;
  /** The step's heading and lead-in. */
  heading: string;
  lead?: ReactNode;
  /** Live preview beside the step (optional). */
  aside?: ReactNode;
  next: { label: string; onClick: () => void; disabled?: boolean };
  children: ReactNode;
}

/** A guided session: step list, one focused step, and a live preview of the plan. */
export function Wizard({ title, intro, steps, current, reached, onStep, onExit, exitLabel, heading, lead, aside, next, children }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [current]);

  return (
    <div className="wiz">
      <header className="wiz__top">
        <div>
          <h1 className="wiz__title">{title}</h1>
          <p className="wiz__intro">{intro}</p>
        </div>
        <button type="button" className="btn btn--line btn--sm" onClick={onExit}>
          <X size={15} strokeWidth={2} aria-hidden /> {exitLabel}
        </button>
      </header>

      <div className="wiz__progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={current + 1} aria-label="Progress">
        <span style={{ width: `${((current + 1) / steps.length) * 100}%` }} />
      </div>

      <div className={`wiz__body${aside ? " has-aside" : ""}`}>
        <nav className="wiz__steps" aria-label="Steps">
          <ol>
            {steps.map((s, i) => {
              const state = i < current ? "done" : i === current ? "current" : "todo";
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={`wiz__step is-${state}`}
                    aria-current={i === current ? "step" : undefined}
                    disabled={i > reached}
                    onClick={() => onStep(i)}
                  >
                    <span className="wiz__num" aria-hidden>
                      {state === "done" ? <Check size={14} strokeWidth={3} /> : i + 1}
                    </span>
                    <span className="wiz__step-text">
                      <b>{s.title}</b>
                      {s.summary && (i < current || s.summaryAlways) && <small>{s.summary}</small>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="wiz__panel" aria-labelledby="wiz-heading">
          <p className="wiz__count">
            Step {current + 1} of {steps.length}
          </p>
          <h2 id="wiz-heading" className="wiz__heading" tabIndex={-1} ref={headingRef}>
            {heading}
          </h2>
          {lead && <div className="wiz__lead">{lead}</div>}
          <div className="wiz__content">{children}</div>
          <footer className="wiz__nav">
            <button type="button" className="btn btn--line" onClick={() => onStep(current - 1)} disabled={current === 0}>
              <ChevronLeft size={16} strokeWidth={2.2} aria-hidden /> Back
            </button>
            <button type="button" className="btn" onClick={next.onClick} disabled={next.disabled}>
              {next.label} <ChevronRight size={16} strokeWidth={2.2} aria-hidden />
            </button>
          </footer>
        </section>

        {aside && <aside className="wiz__aside">{aside}</aside>}
      </div>
    </div>
  );
}
