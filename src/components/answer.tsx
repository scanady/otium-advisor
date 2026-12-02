import { Info } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { ageAt, firstRetiree, retireMonth, TIER_LABEL, type Result } from "../engine";
import { ageLabel, duration, estimate, fundedPercent, monthLabel, outOf100, percent, points, signed } from "../format";
import { DEFINITIONS, oddsWord, type Segment } from "../narrative";
import { hasPricedGoal, type Plan } from "../plan";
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
    <details className={`def${onHero ? " def--hero" : ""}`} ref={box}>
      <summary className="def__button" aria-label={`What "${term}" means`}>
        <Info size={14} strokeWidth={2} aria-hidden />
      </summary>
      <span className="def__text" role="note">
        {children}
      </span>
    </details>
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
        {known ? percent(p) : "—"}
      </span>
      <span className={labelClass} data-markets>
        needs safe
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
              <b>{TIER_LABEL[t.tier]}</b> <span className="num">{estimate(t.slice)}</span>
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
  children?: ReactNode;
}

/** The four answers in one row; used as the sticky bar and in What if. The first is the headline; the second is the steady path behind it. */
export function OutcomeBar({ plan, result, baseline, label = "Plan outcome", children }: OutcomeProps) {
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
          Needs safe, of 100 futures <Define term="Needs safe">{DEFINITIONS.needsSafe} {DEFINITIONS.everything}</Define>
        </span>
        {priced ? (
          <span className="outcome__value">
            {known ? outOf100(result.odds.needsLast) : "—"} <small>{oddsWord(result.odds.needsLast)}</small>
          </span>
        ) : (
          add
        )}
        {priced && baseline && <Delta value={(result.odds.needsLast - baseline.odds.needsLast) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">
          Steady path, {begun ? "today" : `at ${monthLabel(result.timeline.freedom)}`} <Define term="Steady path">{DEFINITIONS.steady}</Define>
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
        <span className="outcome__label">Saving needed a month</span>
        {priced ? <span className="outcome__value">{begun ? "Not needed" : result.requiredMonthly === null ? "—" : estimate(result.requiredMonthly)}</span> : add}
        {priced && baseline && result.requiredMonthly !== null && baseline.requiredMonthly !== null && (
          <Delta value={result.requiredMonthly - baseline.requiredMonthly} format={(n) => signed(n, estimate)} better="down" />
        )}
      </div>
      <div className="outcome__item" data-markets>
        <span className="outcome__label">{begun ? "Freedom" : "Earliest freedom, today's saving"}</span>
        {priced ? (
        <span className="outcome__value">
          {begun ? `Since ${monthLabel(retireMonth(lead))}` : e === null ? "Not before 80" : `${monthLabel(e)} · ${ageLabel(ageAt(lead, e))}`}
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
