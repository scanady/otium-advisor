import { Info } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ageAt, firstRetiree, retireMonth, type LayerFunding, type Result } from "../engine";
import type { Driver } from "../drivers";
import { figureStatus } from "../figures";
import { ageLabel, chanceChange, chancePercent, duration, estimate, fundedPercent, money, monthLabel, percent, points, savingNeeded, signed } from "../format";
import { assumptionsName, DEFINITIONS, planHasRoomToSpare, type Segment } from "../narrative";
import { nameOf } from "../people";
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
export type Metric = "coverage" | "holds" | "nestEgg" | "monthly" | "earliest" | "runsOut" | "annualCost" | "needed" | "income";

/** How far a driver moves when the money runs out: the months it comes sooner, or a very large number when it starts to run out at all. */
const runsOutSize = (e: Sensitivity) => (e.runsOut.was === e.runsOut.now ? null : e.runsOut.was === null ? "none" : e.runsOut.now === null ? 0 : e.runsOut.now - e.runsOut.was);

const METRIC: Record<Metric, { moves: string; of: (e: Sensitivity) => number | "none" | null; worth: (n: number | "none" | null) => boolean; text: (n: number | "none", e: Sensitivity) => string }> = {
  coverage: { moves: "how much of the core is funded", of: (e) => e.coreCoverage, worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => `${points(n as number)} funded` },
  holds: { moves: "the chance needs last to the end", of: (e) => (Number.isFinite(e.needsHold) ? e.needsHold : null), worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => chanceChange(n as number) },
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
 * The answer ring: how much of the core (built-in costs, needs, wants, what you leave) your plan funds. A coverage
 * figure, worked out from the planned path, so it is there before the markets are. One figure for the hero of Overview,
 * Goals and setup; the chance across the markets sits beside it as detail, never in the ring.
 */
export function AnswerRing({ plan, result, size, stroke, className, pctClass, labelClass }: { plan: Plan; result: Result; size: number; stroke: number; className: string; pctClass: string; labelClass: string }) {
  // With no priced goal nothing is being asked of the money, so "funded" would only read as a pass.
  if (!hasPricedGoal(plan))
    return (
      <Ring value={0} size={size} stroke={stroke} className={className}>
        <span className={pctClass}>—</span>
        <span className={labelClass}>add a priced goal</span>
      </Ring>
    );
  const c = result.onPlan.coreCoverage;
  return (
    <Ring value={c} size={size} stroke={stroke} className={className}>
      <span className={pctClass}>{fundedPercent(c)}</span>
      <span className={labelClass}>core funded</span>
    </Ring>
  );
}

/**
 * A change against a reference value; colour says better or worse, not up or down. A change smaller than
 * `immaterial` (in the value's own units) is still said but neutral: it is not worth a colour.
 */
export function Delta({ value, format, better, immaterial = 0 }: { value: number; format: (n: number) => string; better: "up" | "down"; immaterial?: number }) {
  if (Math.abs(value) < 0.5) return null;
  if (Math.abs(value) < immaterial) return <span className="delta delta--flat">{format(value)}</span>;
  const good = better === "up" ? value > 0 : value < 0;
  return <span className={`delta ${good ? "delta--good" : "delta--bad"}`}>{format(value)}</span>;
}

/** What each layer of the plan is called where the bar and its legend name it. */
const LAYER_LABEL: Record<LayerFunding["layer"], string> = { needs: "Built-in costs and needs", want: "Wants", wish: "Wishes", legacy: "What you leave" };

/**
 * The layers of the plan in the order it protects them, as one bar at the scale of everything freedom needs.
 * Solid = funded on your plan; the lighter rest isn't yet.
 */
export function TierBar({ result, compact }: { result: Result; compact?: boolean }) {
  const layers = result.onPlan.layers.filter((l) => l.slice > 0);
  const total = result.onPlan.layers.at(-1)?.need || 1;
  const projected = Math.max(0, result.projectedAtFreedom);
  const marker = Math.min(1, projected / total);
  return (
    <figure className={`tiers${compact ? " tiers--compact" : ""}`}>
      <div className="tiers__bar" role="img" aria-label={layers.map((l) => `${LAYER_LABEL[l.layer]} ${percent(l.funded)} funded`).join(", ")}>
        {layers.map((l) => (
          <span key={l.layer} className={`tiers__seg tiers__seg--${l.layer}`} style={{ flexGrow: l.slice }}>
            <span className="tiers__fill" style={{ width: `${l.funded * 100}%` }} />
          </span>
        ))}
        <i className="tiers__marker" style={{ left: `${marker * 100}%` }} />
      </div>
      {/* A flowing legend, not proportional columns: thin layers would otherwise collide. */}
      <ul className="tiers__labels">
        {layers.map((l) => (
          <li key={l.layer} className="tiers__label">
            <i className={`tiers__key tiers__key--${l.layer}`} aria-hidden />
            <b>{LAYER_LABEL[l.layer]}</b>
            <span className={`tiers__state${l.funded >= 0.995 ? " is-funded" : ""}`}>{l.funded >= 0.995 ? "funded" : l.funded <= 0.005 ? "not funded" : `${percent(l.funded)} funded`}</span>
          </li>
        ))}
      </ul>
      {!compact && (
        <figcaption className="tiers__caption">
          Projected at freedom <b className="num">{estimate(projected)}</b> of <span className="num">{estimate(total)}</span> needed. Solid is funded on your plan; the rest isn't yet.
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
  /** Announce changes: only where the person is trying things out (Explore), not on every keystroke in a form. */
  live?: boolean;
  children?: ReactNode;
}

/** The four answers in one row; used as the sticky bar and in What if. The first is the headline on your plan; the second is the chance across the markets. */
export function OutcomeBar({ plan, result, baseline, label = "Plan outcome", today, live, children }: OutcomeProps) {
  const leadIndex = firstRetiree(plan.people);
  const lead = plan.people[leadIndex];
  const e = result.earliestFreedom;
  const be = baseline?.earliestFreedom ?? null;
  const markets = result.odds.markets;
  const baseMarkets = baseline?.odds.markets ?? null;
  const coverage = result.onPlan.coreCoverage;
  // "Room to spare" only for a clear margin over what the core needs; a razor-thin one is "funded".
  const roomy = coverage >= 1 && planHasRoomToSpare(result);
  // Whose age: the person whose stopping starts freedom, named when there are two of you.
  const whose = plan.people.length > 1 ? `${nameOf(lead, leadIndex)} is` : "you are";
  const priced = hasPricedGoal(plan);
  const add = <span className="outcome__value">Add a priced goal</span>;
  // Already stopped working: there is no saving to find and no date to move.
  const begun = result.timeline.freedom <= result.timeline.start;
  const earliestText = begun ? `Since ${monthLabel(retireMonth(lead))}` : e === null ? `Not before ${whose} 80` : `${monthLabel(e)} · ${whose} ${ageLabel(ageAt(lead, e))}`;
  return (
    <section className="outcome" aria-label={label} aria-live={live ? "polite" : undefined}>
      <div className="outcome__item">
        <span className="outcome__label">
          Core funded on your plan{" "}
          <DefineFigure term="On your plan" plan={plan} metric="coverage" today={today}>
            {DEFINITIONS.onYourPlan} {DEFINITIONS.core} It rests on {assumptionsName(plan)}.
          </DefineFigure>
        </span>
        {priced ? (
          <span className="outcome__value">
            {fundedPercent(coverage)} <small>{roomy ? "funded, with room to spare" : "funded"}</small>
          </span>
        ) : (
          add
        )}
        {priced && baseline && <Delta value={(coverage - baseline.onPlan.coreCoverage) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item" data-markets>
        <span className="outcome__label">
          Needs last to the end{" "}
          <DefineFigure term="Needs last to the end in N% of market runs" plan={plan} metric="holds" today={today}>
            {DEFINITIONS.holds} {DEFINITIONS.worse} {DEFINITIONS.better}
          </DefineFigure>
        </span>
        {priced ? (
          <span className="outcome__value">
            {markets ? chancePercent(markets.needsHold) : "—"} <small>{markets ? "of market runs" : ""}</small>
          </span>
        ) : (
          add
        )}
        {priced && markets && baseMarkets && <Delta value={(markets.needsHold - baseMarkets.needsHold) * 100} format={points} better="up" />}
      </div>
      <div className="outcome__item">
        <span className="outcome__label">
          Saving needed a month{" "}
          <DefineFigure term="Saving needed" plan={plan} metric="monthly" today={today}>
            {DEFINITIONS.monthly}
          </DefineFigure>
        </span>
        {priced ? (
          <span className="outcome__value">
            {begun ? "Not needed" : result.requiredMonthly === null ? "—" : savingNeeded(result.requiredMonthly)}
            {/* What is being saved now, beside what is needed: after a decision saves more than the least that funds the core, the two differ and the words say why. */}
            {!begun && result.requiredMonthly !== null && <small> saving {money(plan.savings.monthlyContribution)} now</small>}
          </span>
        ) : (
          add
        )}
        {priced && baseline && result.requiredMonthly !== null && baseline.requiredMonthly !== null && (
          // A change under 1% of what was needed (the $45 a step of rounding moves it) is said plainly, not as an alarm.
          <Delta value={result.requiredMonthly - baseline.requiredMonthly} format={(n) => signed(n, estimate)} better="down" immaterial={Math.max(100, Math.abs(baseline.requiredMonthly) * 0.01)} />
        )}
      </div>
      <div className="outcome__item" data-markets>
        <span className="outcome__label">
          {begun ? "Freedom" : "Earliest freedom, fully funded"}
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
        <span className="outcome__value" title={earliestText}>
          {earliestText}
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
