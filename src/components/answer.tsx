import type { ReactNode } from "react";
import { ageAt, firstRetiree, TIER_LABEL, type Result } from "../engine";
import { ageLabel, duration, estimate, monthLabel, percent, points, signed } from "../format";
import { oddsWord, type Segment } from "../narrative";
import type { Plan } from "../plan";

/** Renders narrative segments with their emphasis. */
export function Sentence({ segments, as: Tag = "p", className }: { segments: Segment[]; as?: "p" | "h1" | "h2"; className?: string }) {
  return (
    <Tag className={className}>
      {segments.map((s, i) =>
        s.tone ? (
          <span key={i} className={`em em--${s.tone}`} data-markets={s.markets}>
            {s.text}
          </span>
        ) : (
          <span key={i} data-markets={s.markets}>
            {s.text}
          </span>
        ),
      )}
    </Tag>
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
 * Solid = paid for by today's path; hatched = not yet.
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
          Projected at freedom <b className="num">{estimate(projected)}</b> of <span className="num">{estimate(total)}</span> needed. Solid is paid for by today's path;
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

/** The four answers in one row; used as the sticky bar and in What if. */
export function OutcomeBar({ plan, result, baseline, label = "Plan outcome", children }: OutcomeProps) {
  const lead = plan.people[firstRetiree(plan.people)];
  const e = result.earliestFreedom;
  const be = baseline?.earliestFreedom ?? null;
  return (
    <section className="outcome" aria-label={label} aria-live="polite">
      <div className="outcome__item" data-markets>
        <span className="outcome__label">Everything funded, across markets</span>
        <span className="outcome__value">
          {percent(result.odds.lasts)} <small>{oddsWord(result.odds.lasts)}</small>
        </span>
        {baseline && <Delta value={(result.odds.lasts - baseline.odds.lasts) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">Funded at {monthLabel(result.timeline.freedom)}</span>
        <span className="outcome__value">{percent(Math.max(0, result.fundedRatio))}</span>
        {baseline && <Delta value={(result.fundedRatio - baseline.fundedRatio) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">Saving needed a month</span>
        <span className="outcome__value">{result.requiredMonthly === null ? "—" : estimate(result.requiredMonthly)}</span>
        {baseline && result.requiredMonthly !== null && baseline.requiredMonthly !== null && (
          <Delta value={result.requiredMonthly - baseline.requiredMonthly} format={(n) => signed(n, estimate)} better="down" />
        )}
      </div>
      <div className="outcome__item" data-markets>
        <span className="outcome__label">Earliest freedom, today's saving</span>
        <span className="outcome__value">{e === null ? "Not before 80" : `${monthLabel(e)} · ${ageLabel(ageAt(lead, e))}`}</span>
        {baseline && e !== null && be !== null && <Delta value={e - be} format={(n) => `${n > 0 ? "+" : "−"}${duration(n)}`} better="down" />}
      </div>
      {children}
    </section>
  );
}
