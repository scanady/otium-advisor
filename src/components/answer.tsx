import { Info } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ageAt, firstRetiree, retireMonth, TIER_LABEL, type Result } from "../engine";
import type { Driver } from "../drivers";
import { figureStatus } from "../figures";
import { ageLabel, duration, estimate, fundedPercent, futuresChange, monthLabel, outOf100, percent, points, signed } from "../format";
import { DEFINITIONS, oddsWord, type Segment } from "../narrative";
import { hasPricedGoal, type Plan } from "../plan";
import type { Sensitivity } from "../sensitivities";
import { useDrivers } from "../useDrivers";
import { Ring } from "./viz";
import "./viz.css";

/** Renders narrative segments with their emphasis. */
export function Sentence({ segments, as, className, children, onHero }: { segments: Segment[]; as?: "p" | "h1" | "h2"; className?: string; children?: ReactNode; onHero?: boolean }) {
  // A definition disclosure is a <details>, which a <p> cannot hold.
  const Tag = as ?? (children ? "div" : "p");
  const piece = (s: Segment, text: string, key: number | string) =>
    s.tone ? (
      <span key={key} className={`em em--${s.tone}`} data-markets={s.markets}>
        {text}
      </span>
    ) : (
      <span key={key} data-markets={s.markets}>
        {text}
      </span>
    );
  // The children (a definition icon) stay glued to the last word, so the icon never wraps alone.
  const last = segments.at(-1);
  const cut = last ? last.text.trimEnd().lastIndexOf(" ") + 1 : 0;
  const glue = children && last ? (
    <span key="glue" style={{ whiteSpace: "nowrap" }}>
      {piece(last, last.text.slice(cut).trimEnd(), "w")}
      {children}
    </span>
  ) : null;
  return (
    <Tag className={onHero ? `sentence--hero${className ? ` ${className}` : ""}` : className}>
      {glue ? [...segments.slice(0, -1).map((s, i) => piece(s, s.text, i)), ...(cut > 0 ? [piece(last!, last!.text.slice(0, cut), "h")] : []), glue] : segments.map((s, i) => piece(s, s.text, i))}
      {glue ? null : children}
    </Tag>
  );
}

/**
 * A definition one step away: a small info button that opens the words under it (no hover needed, so it works by touch and keyboard).
 * Escape or a click elsewhere closes it.
 */
export function Define({ term, children, onHero }: { term: string; children: ReactNode; onHero?: boolean }) {
  const box = useRef<HTMLDetailsElement>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const close = (e: Event) => {
      if (!el.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        el.querySelector("summary")?.focus();
      } else if (e.target instanceof Node && el.contains(e.target)) return;
      el.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);
  return (
    <details className={`def${onHero ? " def--hero" : ""}`} ref={box} onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="def__button" aria-label={`What "${term}" means`}>
        <Info size={14} strokeWidth={2} aria-hidden />
      </summary>
      <span className="def__text" role="note">
        <WhenOpened.Provider value={opened}>{children}</WhenOpened.Provider>
      </span>
    </details>
  );
}

/** Whether the definition holding this has been opened yet: what it rests on is only asked for once someone looks. */
const WhenOpened = createContext(true);

/** The answers a driver can move, each with how a move reads and how big a move is worth a row. */
export type Metric = "needsSafe" | "lasts" | "funded" | "nestEgg" | "monthly" | "earliest" | "runsOut" | "annualCost" | "needed" | "income";

/** How far a driver moves when the money runs out: the months it comes sooner, or a very large number when it starts to run out at all. */
const runsOutSize = (e: Sensitivity) => (e.runsOut.was === e.runsOut.now ? null : e.runsOut.was === null ? "none" : e.runsOut.now === null ? 0 : e.runsOut.now - e.runsOut.was);

const METRIC: Record<Metric, { moves: string; of: (e: Sensitivity) => number | "none" | null; worth: (n: number | "none" | null) => boolean; text: (n: number | "none", e: Sensitivity) => string }> = {
  needsSafe: { moves: "needs safe", of: (e) => e.needsSafe, worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => futuresChange(n as number) },
  lasts: { moves: "everything funded", of: (e) => e.lasts, worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => futuresChange(n as number) },
  funded: { moves: "the steady path", of: (e) => e.funded, worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => `${points(n as number)} funded` },
  nestEgg: { moves: "the nest egg at freedom", of: (e) => e.nestEgg, worth: (n) => typeof n === "number" && Math.abs(n) >= 1000, text: (n) => signed(n as number, estimate) },
  monthly: { moves: "the saving needed", of: (e) => e.monthly, worth: (n) => typeof n === "number" && Math.abs(n) >= 50, text: (n) => `${signed(n as number, estimate)} a month` },
  earliest: {
    moves: "the earliest freedom",
    of: (e) => e.earliest,
    worth: (n) => n === "none" || (typeof n === "number" && Math.abs(n) >= 1),
    text: (n) => (n === "none" ? "not before 80" : `${duration(n)} ${n > 0 ? "later" : "sooner"}`),
  },
  runsOut: {
    moves: "when the money runs out",
    of: runsOutSize,
    worth: (n) => n !== null,
    text: (_, e) => (e.runsOut.now === null ? "lasts to the end" : `runs out ${monthLabel(e.runsOut.now)}`),
  },
  needed: { moves: "the nest egg needed", of: (e) => e.needed, worth: (n) => typeof n === "number" && Math.abs(n) >= 1000, text: (n) => signed(n as number, estimate) },
  income: { moves: "the income at freedom", of: (e) => e.income, worth: (n) => typeof n === "number" && Math.abs(n) >= 500, text: (n) => `${signed(n as number, estimate)} a year` },
  annualCost: { moves: "what a year of freedom costs", of: (e) => e.annualCost, worth: (n) => typeof n === "number" && Math.abs(n) >= 500, text: (n) => `${signed(n as number, estimate)} a year` },
};

/** Where an input came from, in a few words: the figure's own source, not the model's. */
function provenance(plan: Plan, d: Driver, today: Date): string | null {
  if (d.kind !== "figure") return null;
  const source = plan.sources[d.key];
  const status = figureStatus(source, today);
  if (!source) return "Not checked";
  if (source.kind === "statement") return status === "stale" ? "Statement over a year old" : "From a statement";
  return "Your estimate";
}

const ROWS = 4;

/**
 * "What it rests on", for one answer: the inputs it depends on, and how far it moves if each turns out worse (a figure
 * 10% off, an assumption a point off). Worked out in a worker on the same market histories as the headline; the saved
 * plan's figures, so it is quiet while the answer on the page is for a draft.
 */
export function Rests({ plan, metric, today, title = "What it rests on" }: { plan: Plan; metric: Metric; today?: Date; title?: string }) {
  const opened = useContext(WhenOpened);
  const now = useRef(today ?? new Date()).current;
  const { drivers, stale } = useDrivers(plan, now, opened);
  const m = METRIC[metric];
  const size = (d: Driver) => {
    const v = m.of(d.effect);
    return v === "none" ? Infinity : v === null ? 0 : Math.abs(v);
  };
  const rows = drivers?.filter((d) => m.worth(m.of(d.effect))).sort((a, b) => size(b) - size(a)) ?? null;
  const shown = rows?.slice(0, ROWS) ?? [];
  return (
    <span className={`rests${stale ? " is-stale" : ""}`}>
      <b className="rests__title">{title}</b>
      {rows === null ? (
        <span className="rests__note">Working out what it rests on…</span>
      ) : shown.length === 0 ? (
        <span className="rests__note">Nothing you entered moves it by much.</span>
      ) : (
        <>
          <span className="rests__lead">If one turns out worse, {m.moves} moves by:</span>
          <span className="rests__list" role="list">
            {shown.map((d) => {
              const where = d.where.page === "assumptions" ? "#/assumptions" : `#/${d.where.page}${"section" in d.where && d.where.section ? `/${d.where.section}` : ""}`;
              const note = provenance(plan, d, now);
              return (
                <span key={d.key} className="rests__row" role="listitem">
                  <span className="rests__what">
                    <a href={where}>{d.label}</a>
                    <small>
                      {d.tried}
                      {note ? ` · ${note}` : ""}
                    </small>
                  </span>
                  <b className="num">{m.text(m.of(d.effect) as number | "none", d.effect)}</b>
                </span>
              );
            })}
          </span>
          {(drivers?.length ?? 0) > shown.length && <span className="rests__note">Everything else moves it less.</span>}
        </>
      )}
    </span>
  );
}

/** A definition with what it rests on under it: for a figure the plan works out. */
export function DefineFigure({ term, plan, metric, today, onHero, children, also }: { term: string; plan: Plan; metric: Metric; today?: Date; onHero?: boolean; children: ReactNode; also?: { metric: Metric; title: string } }) {
  return (
    <Define term={term} onHero={onHero}>
      {children}
      {hasPricedGoal(plan) && (
        <>
          <Rests plan={plan} metric={metric} today={today} title={also ? "What the projection rests on" : undefined} />
          {also && <Rests plan={plan} metric={also.metric} today={today} title={also.title} />}
        </>
      )}
    </Define>
  );
}

/**
 * The answer ring: the share of simulated futures in which needs are safe. One figure for the hero of Overview, Goals and
 * setup; the steady-path funding sits beside it as detail, never in the ring.
 */
export function AnswerRing({ plan, result, size, stroke, className, pctClass, labelClass }: { plan: Plan; result: Result; size: number; stroke: number; className: string; pctClass: string; labelClass: string }) {
  const p = result.odds.needsLast;
  // With no priced goal nothing is being asked of the money, so "safe" would only read as a pass.
  if (!hasPricedGoal(plan))
    return (
      <Ring value={0} size={size} stroke={stroke} className={className}>
        <span className={pctClass}>—</span>
        <span className={labelClass}>add a priced goal</span>
      </Ring>
    );
  const known = result.odds.runs > 0 && Number.isFinite(p);
  return (
    <Ring value={known ? p : 0} size={size} stroke={stroke} className={className}>
      <span className={pctClass} data-markets>
        {known ? Math.min(100, Math.max(0, Math.round(p * 100))) : "—"}
      </span>
      <span className={labelClass} data-markets>
        of 100 · needs safe
      </span>
    </Ring>
  );
}

/** A change against a reference value; colour says better or worse, not up or down. */
export function Delta({ value, format, better }: { value: number; format: (n: number) => string; better: "up" | "down" }) {
  if (Math.abs(value) < 0.5) return null;
  const good = better === "up" ? value > 0 : value < 0;
  return <span className={`delta ${good ? "delta--good" : "delta--bad"}`}>{format(value)}</span>;
}

/**
 * Built-in costs → needs → wants → wishes as one bar at the scale of the full nest egg.
 * Solid = funded by the steady path; hatched = not yet.
 */
export function TierBar({ result, compact }: { result: Result; compact?: boolean }) {
  const total = result.tiers.at(-1)!.cumulativeNestEgg || 1;
  const projected = Math.max(0, result.projectedAtFreedom);
  const marker = Math.min(1, projected / total);
  return (
    <figure className={`tiers${compact ? " tiers--compact" : ""}`}>
      <div className="tiers__bar" role="img" aria-label={result.tiers.map((t) => `${TIER_LABEL[t.tier]} ${percent(t.covered)} funded`).join(", ")}>
        {result.tiers.map((t) =>
          t.slice > 0 ? (
            <span key={t.tier} className={`tiers__seg tiers__seg--${t.tier}`} style={{ flexGrow: t.slice }}>
              <span className="tiers__fill" style={{ width: `${t.covered * 100}%` }} />
            </span>
          ) : null,
        )}
        <i className="tiers__marker" style={{ left: `${marker * 100}%` }} />
      </div>
      {/* A flowing legend, not proportional columns: thin layers would otherwise collide. */}
      <ul className="tiers__labels">
        {result.tiers.map((t) =>
          t.slice > 0 ? (
            <li key={t.tier} className="tiers__label">
              <i className={`tiers__key tiers__key--${t.tier}`} aria-hidden />
              <b>{TIER_LABEL[t.tier]}</b>
              <span className={`tiers__state${t.covered >= 0.995 ? " is-funded" : ""}`}>
                {t.covered >= 0.995 ? "funded" : t.covered <= 0.005 ? "not funded" : `${percent(t.covered)} funded`}
              </span>
            </li>
          ) : null,
        )}
      </ul>
      {!compact && (
        <figcaption className="tiers__caption">
          Projected at freedom <b className="num">{estimate(projected)}</b> of <span className="num">{estimate(total)}</span> needed. Solid is funded on the steady path;
          hatched isn't yet.
        </figcaption>
      )}
    </figure>
  );
}

interface OutcomeProps {
  plan: Plan;
  result: Result;
  /** When given, each figure shows its change against this. */
  baseline?: Result;
  label?: string;
  /** The date the plan is worked out from, when the page has one. */
  today?: Date;
  children?: ReactNode;
}

/** The four answers in one row; used as the sticky bar and in What if. The first is the headline; the second is the steady path behind it. */
export function OutcomeBar({ plan, result, baseline, label = "Plan outcome", today, children }: OutcomeProps) {
  const lead = plan.people[firstRetiree(plan.people)];
  const e = result.earliestFreedom;
  const be = baseline?.earliestFreedom ?? null;
  const known = result.odds.runs > 0 && Number.isFinite(result.odds.needsLast);
  const room = result.fundedRatio >= 1;
  const priced = hasPricedGoal(plan);
  const add = <span className="outcome__value">Add a priced goal</span>;
  // Already stopped working: there is no saving to find and no date to move.
  const begun = result.timeline.freedom <= result.timeline.start;
  return (
    <section className="outcome" aria-label={label} aria-live="polite">
      <div className="outcome__item" data-markets>
        <span className="outcome__label">
          Needs safe in futures{" "}
          <DefineFigure term="Needs safe" plan={plan} metric="needsSafe" today={today}>
            {DEFINITIONS.needsSafe} {DEFINITIONS.everything}
          </DefineFigure>
        </span>
        {priced ? (
          <span className="outcome__value">
            {known ? outOf100(result.odds.needsLast) : "—"} <small>{oddsWord(result.odds.needsLast)}</small>
          </span>
        ) : (
          add
        )}
        {priced && baseline && <Delta value={(result.odds.needsLast - baseline.odds.needsLast) * 100} format={futuresChange} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">
          Steady path, {begun ? "today" : `at ${monthLabel(result.timeline.freedom)}`}{" "}
          <DefineFigure term="Steady path" plan={plan} metric="funded" today={today}>
            {DEFINITIONS.steady}
          </DefineFigure>
        </span>
        {priced ? (
          <span className="outcome__value">
            {fundedPercent(result.fundedRatio)} <small>{room ? "room to spare" : "funded"}</small>
          </span>
        ) : (
          add
        )}
        {priced && baseline && <Delta value={(Math.min(1, result.fundedRatio) - Math.min(1, baseline.fundedRatio)) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">
          Saving needed a month{" "}
          <DefineFigure term="Saving needed" plan={plan} metric="monthly" today={today}>
            {DEFINITIONS.monthly}
          </DefineFigure>
        </span>
        {priced ? <span className="outcome__value">{begun ? "Not needed" : result.requiredMonthly === null ? "—" : estimate(result.requiredMonthly)}</span> : add}
        {priced && baseline && result.requiredMonthly !== null && baseline.requiredMonthly !== null && (
          <Delta value={result.requiredMonthly - baseline.requiredMonthly} format={(n) => signed(n, estimate)} better="down" />
        )}
      </div>
      <div className="outcome__item" data-markets>
        <span className="outcome__label">
          {begun ? "Freedom" : "Earliest freedom, today's saving"}
          {!begun && (
            <>
              {" "}
              <DefineFigure term="Earliest freedom" plan={plan} metric="earliest" today={today}>
                {DEFINITIONS.earliest}
              </DefineFigure>
            </>
          )}
        </span>
        {priced ? (
        <span className="outcome__value">
          {begun ? `Since ${monthLabel(retireMonth(lead))}` : e === null ? "Not before 80" : `${monthLabel(e)} · age ${ageLabel(ageAt(lead, e))}`}
        </span>
        ) : (
          add
        )}
        {priced && baseline && e !== null && be !== null && <Delta value={e - be} format={(n) => `${n > 0 ? "+" : "−"}${duration(n)}`} better="down" />}
      </div>
      {children}
    </section>
  );
}
