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
  /** Pre-flight: listed above the numbered steps and left out of the count, still a step you can open. */
  pre?: boolean;
}

interface Props {
  /** e.g. "Set up your plan". Omit when the page around the wizard already has its heading. */
  title?: string;
  /** Heading level of `title`: 2 when the page has its own h1. */
  titleLevel?: 1 | 2;
  /** One line under the title. */
  intro?: ReactNode;
  steps: WizardStep[];
  current: number;
  /** Steps up to this index can be jumped to. */
  reached: number;
  onStep: (index: number) => void;
  /** Leave the session; no button when omitted. */
  onExit?: () => void;
  exitLabel?: string;
  /** The step's heading and lead-in. */
  heading: string;
  lead?: ReactNode;
  /** Live preview beside the step (optional). */
  aside?: ReactNode;
  next: { label: string; onClick: () => void; disabled?: boolean; /** Why Next is off, in words beside it. */ reason?: string };
  children: ReactNode;
}

/** A guided session: step list, one focused step, and a live preview of the plan. */
export function Wizard({ title, titleLevel = 1, intro, steps, current, reached, onStep, onExit, exitLabel, heading, lead, aside, next, children }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepsRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  // The footer sticks to the bottom on a phone: its height is `--dock-h`, so scroll padding keeps a focused field above it and
  // notices sit above it. Where it doesn't stick (a very short window) it is 0.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--dock-h", getComputedStyle(nav).position === "sticky" ? `${Math.ceil(nav.getBoundingClientRect().height)}px` : "0px");
    const watch = new ResizeObserver(measure);
    watch.observe(nav);
    addEventListener("resize", measure);
    measure();
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      root.style.removeProperty("--dock-h");
    };
  }, []);
  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
    // The step list scrolls sideways on a narrow screen: bring the current step into it.
    const list = stepsRef.current;
    const now = list?.querySelector<HTMLElement>(".wiz__step.is-current");
    if (list && now && list.scrollWidth > list.clientWidth) list.scrollLeft = now.offsetLeft - list.offsetLeft - 12;
  }, [current]);

  const Title = titleLevel === 1 ? "h1" : "h2";
  const Heading = titleLevel === 1 ? "h2" : "h3";
  const preCount = steps.filter((s) => s.pre).length;
  const numbered = steps.length - preCount;
  const onPre = !!steps[current]?.pre;

  const stepButton = (s: WizardStep, i: number) => {
    const state = i < current ? "done" : i === current ? "current" : "todo";
    return (
      <li key={s.id}>
        <button type="button" className={`wiz__step is-${state}${s.pre ? " is-pre" : ""}`} aria-current={i === current ? "step" : undefined} disabled={i > reached} onClick={() => onStep(i)}>
          <span className="wiz__num" aria-hidden>
            {s.pre ? null : state === "done" ? <Check size={14} strokeWidth={3} /> : i - preCount + 1}
          </span>
          <span className="wiz__step-text">
            <b>{s.title}</b>
            {s.summary && (i < current || s.summaryAlways) && <small>{s.summary}</small>}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="wiz">
      {(title || onExit) && (
        <header className="wiz__top">
          <div>
            {title && <Title className="wiz__title">{title}</Title>}
            {intro && <p className="wiz__intro">{intro}</p>}
          </div>
          {onExit && (
            <button type="button" className="btn btn--line btn--sm" onClick={onExit}>
              <X size={15} strokeWidth={2} aria-hidden /> {exitLabel}
            </button>
          )}
        </header>
      )}

      <div className="wiz__progress" role="progressbar" aria-valuemin={0} aria-valuemax={numbered} aria-valuenow={Math.max(0, current - preCount + 1)} aria-label="Progress">
        <span style={{ width: `${(Math.max(0, current - preCount + 1) / numbered) * 100}%` }} />
      </div>

      <div className={`wiz__body${aside ? " has-aside" : ""}`}>
        <nav className="wiz__steps" aria-label="Steps" ref={stepsRef}>
          {preCount > 0 && (
            <>
              <p className="wiz__group">Before you start</p>
              <ol>{steps.flatMap((s, i) => (s.pre ? [stepButton(s, i)] : []))}</ol>
              <p className="wiz__group">Steps</p>
            </>
          )}
          <ol>{steps.flatMap((s, i) => (s.pre ? [] : [stepButton(s, i)]))}</ol>
          {reached < steps.length - 1 && <p className="wiz__later">Later steps open as you go.</p>}
        </nav>

        <section className="wiz__panel" aria-labelledby="wiz-heading">
          <p className="wiz__count">
            {onPre ? "Before you start" : `Step ${current - preCount + 1} of ${numbered}`}
            <span className="wiz__count-title"> · {steps[current]?.title}</span>
          </p>
          <Heading id="wiz-heading" className="wiz__heading" tabIndex={-1} ref={headingRef}>
            {heading}
          </Heading>
          {lead && <div className="wiz__lead">{lead}</div>}
          <div className="wiz__content">{children}</div>
          <footer className="wiz__nav" ref={navRef}>
            {next.disabled && next.reason && (
              <p className="wiz__reason" id="wiz-reason" role="status">
                {next.reason}
              </p>
            )}
            {current > 0 && (
              <button type="button" className="btn btn--line wiz__back" aria-label="Back" onClick={() => onStep(current - 1)}>
                <ChevronLeft size={16} strokeWidth={2.2} aria-hidden /> <span>Back</span>
              </button>
            )}
            <button type="button" className="btn" onClick={next.onClick} disabled={next.disabled} aria-describedby={next.disabled && next.reason ? "wiz-reason" : undefined}>
              {next.label} <ChevronRight size={16} strokeWidth={2.2} aria-hidden />
            </button>
          </footer>
        </section>

        {aside && <aside className="wiz__aside">{aside}</aside>}
      </div>
    </div>
  );
}
