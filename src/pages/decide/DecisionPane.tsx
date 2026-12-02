import { ExternalLink, Lock, RotateCcw } from "lucide-react";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import type { AgendaItem } from "../../decide/agenda";
import { recordDecision, setActionDone, type Option } from "../../decisions";
import { isoDay } from "../../figures";
import { ADVISORS } from "../../guidance";
import { duration, estimate, monthLabel, percent, points, signed } from "../../format";
import { nameOf } from "../../people";
import type { Result } from "../../engine";
import type { DecisionMetrics, Plan } from "../../plan";
import { useProjection } from "../../useProjection";
import type { UpdatePlan } from "../types";
import { betweenFor, type Dial } from "./between";
import { Dock } from "./Dock";
import { Questions } from "./Questions";
import { AdvisorChip, dateText } from "./shared";

const pct = (n: number) => percent(Math.max(0, Math.min(n, 9.99)));

/** What an option does, as the figures every option is priced in. */
const metricsOf = (r: Result): DecisionMetrics => ({
  fundedRatio: r.fundedRatio,
  lasts: r.odds.lasts,
  needsLast: r.odds.needsLast,
  freedom: r.timeline.freedom,
  legacy: r.toHeirs,
  cutShare: r.odds.cutShare,
  taxRate: r.taxRate,
});

/** What an option does beyond the four figures every option has. */
function extras(m: DecisionMetrics): string[] {
  const out: string[] = [];
  if (m.taxRate !== undefined) out.push(`${percent(m.taxRate)} of withdrawals to tax`);
  if (m.cutShare !== undefined && m.cutShare > 0.005) out.push(`trims in ${percent(m.cutShare)} of years`);
  return out;
}

const BETWEEN = "between";

/** A change against what the plan does today: better in green, worse only as a plain figure, never an alarm on a choice you are weighing. */
function Change({ value, format, better }: { value: number; format: (n: number) => string; better: "up" | "down" }) {
  if (Math.abs(value) < 0.5) return null;
  const good = better === "up" ? value > 0 : value < 0;
  return <span className={`gd-chg${good ? " gd-chg--good" : ""}`}>{format(value)}</span>;
}

/** The four figures, in the columns options are compared in; on the option you're weighing, each with what it changes. */
function Figures({ m, base }: { m: DecisionMetrics; base: DecisionMetrics | null }) {
  return (
    <span className="gd-opt__figs">
      <span className="gd-opt__fig" data-label="Needs safe" data-markets>
        {percent(m.needsLast)}
        {base && <Change value={(m.needsLast - base.needsLast) * 100} format={points} better="up" />}
      </span>
      <span className="gd-opt__fig" data-label="Everything funded" data-markets>
        {percent(m.lasts)}
        {base && <Change value={(m.lasts - base.lasts) * 100} format={points} better="up" />}
      </span>
      <span className="gd-opt__fig" data-label="Freedom">
        {monthLabel(m.freedom)}
        {base && <Change value={m.freedom - base.freedom} format={(n) => `${duration(Math.abs(n))} ${n < 0 ? "sooner" : "later"}`} better="down" />}
      </span>
      <span className="gd-opt__fig" data-label="To heirs, after tax">
        {estimate(m.legacy)}
        {base && <Change value={m.legacy - base.legacy} format={(n) => signed(n, estimate)} better="up" />}
      </span>
    </span>
  );
}

interface Props {
  item: AgendaItem;
  plan: Plan;
  result: Result;
  update: UpdatePlan;
  today: Date;
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
  /** The decision was recorded. */
  onDecided: (label: string) => void;
  /** Open the sandbox with this change made. */
  onExplore: (change: (plan: Plan) => Plan) => void;
  /** Links to the item a decision rests on. */
  hrefOf: (id: string) => string;
  /** Something to show under the options, for decisions with their own figures. */
  extra?: ReactNode;
  /** Not now, Ask a pro, Next: they sit with the agreement at the foot. */
  actions: ReactNode;
}

/**
 * One decision, in place: the options priced side by side, what the one you select does to the plan
 * on its own row, a dial for what lies between them where the decision has one, and the advisor's
 * view. Nothing is recorded until both of you agree.
 */
export function DecisionPane({ item, plan, result, update, today, checked, onToggle, onDecided, onExplore, hrefOf, extra, actions }: Props) {
  const view = item.view!;
  const { decision: d, evaluated, advice, status } = view;
  const record = status.record;
  const couple = plan.people.length > 1;
  const [editing, setEditing] = useState(!record);
  const open = editing || status.revisit.length > 0;
  const current = d.options.find((o) => o.current);
  const [choice, setChoice] = useState<string | null>(null);
  const picked = choice ?? advice.recommended ?? current?.id ?? null;
  const [agreed, setAgreed] = useState<boolean[]>(() => plan.people.map(() => false));
  const [note, setNote] = useState("");
  const [showAll, setShowAll] = useState(false);

  const spec = useMemo(() => betweenFor(d.key, plan, result, today), [d.key, plan, result, today]);
  const [dial, setDial] = useState<Dial>(() => spec?.initial ?? {});
  const onBetween = picked === BETWEEN && !!spec;
  // The plan with the dial where it is, projected live: the steady path at once, the market histories a moment later.
  const draft = useMemo(() => (onBetween && spec ? spec.apply(plan, dial) : null), [onBetween, spec, plan, dial]);
  const projection = useProjection(useDeferredValue(draft), today, result);
  const betweenMetrics = projection.result ? metricsOf(projection.result) : null;

  const base = evaluated.find((e) => e.option.current)?.metrics ?? null;
  const pending = d.priced && evaluated.some((e) => !e.metrics);
  const betweenOption: Option | null = onBetween && spec ? { id: BETWEEN, label: spec.label(dial), detail: "", apply: (p) => spec.apply(p, dial), actions: spec.actions(dial) } : null;
  const pickedOption = onBetween ? betweenOption : (d.options.find((o) => o.id === picked) ?? null);
  const pickedMetrics = onBetween ? betweenMetrics : (evaluated.find((e) => e.option.id === picked)?.metrics ?? null);
  const settling = onBetween && (projection.settling || !betweenMetrics);
  const allAgree = agreed.length === plan.people.length && agreed.every(Boolean);

  // Options that come out exactly alike on every figure are one choice: fold them into the first, unless
  // you're on one, it's recommended or it's picked.
  const mustShow = (e: (typeof evaluated)[number]) => !e.metrics || e.option.current || advice.recommended === e.option.id || picked === e.option.id;
  const shown = evaluated.filter(mustShow);
  const foldedInto = new Map<string, string[]>();
  const visible = evaluated.filter((e) => {
    if (mustShow(e)) return true;
    const twin = shown.find((s) => JSON.stringify(s.metrics) === JSON.stringify(e.metrics));
    if (twin) {
      foldedInto.set(twin.option.id, [...(foldedInto.get(twin.option.id) ?? []), e.option.label]);
      return false;
    }
    shown.push(e);
    return true;
  });

  const forget = () => {
    setEditing(false);
    setChoice(null);
    setAgreed(plan.people.map(() => false));
    setNote("");
  };
  const decide = () => {
    if (!pickedOption) return;
    update((p) => recordDecision(p, d, pickedOption, { agreed, note, advice, metrics: pickedMetrics }, today));
    forget();
    onDecided(pickedOption.label);
  };
  const keep = () => {
    if (!current) return;
    update((p) => recordDecision(p, d, { ...current, apply: undefined }, { agreed, note, advice, metrics: base }, today));
    forget();
    onDecided(current.label);
  };

  const todos = record ? record.actions : [];
  const day = isoDay(today);
  const waiting = status.waitingOn.length + status.checks.length > 0;
  const tryable = pickedOption?.apply && !pickedOption.current ? pickedOption.apply : null;
  const who = d.advisor === "you" ? "For the two of you" : `${ADVISORS[d.advisor].title} can help`;
  // What the selected option changes, on its own row: not for the plan as it stands.
  const weighing = (id: string, m: DecisionMetrics | null) => (picked === id && m && base && !d.options.find((o) => o.id === id)?.current ? base : null);
  const fundedNote = (m: DecisionMetrics) => {
    const diff = Math.round((Math.min(m.fundedRatio, 9.99) - Math.min(base!.fundedRatio, 9.99)) * 100);
    return `Goals paid for ${pct(m.fundedRatio)}${diff !== 0 ? ` (${diff > 0 ? "+" : "−"}${Math.abs(diff)} pts)` : ""}`;
  };
  const hasDetails = !!(advice.flip || d.provisional || (pickedOption?.actions && pickedOption.actions.length) || item.questions.length || d.advisor !== "you");

  return (
    <article className="gd-decision" aria-labelledby={`gd-q-${d.key}`}>
      <header className="gd-head">
        <AdvisorChip who={d.advisor} />
        <div>
          <h2 id={`gd-q-${d.key}`}>{d.question}</h2>
          <p className="gd-head__tags">
            <span>{who}</span>
            {d.provisional && (
              <span className="tag" title={d.provisional}>
                Provisional
              </span>
            )}
            {item.state === "revisit" && <span className="tag tag--soon">Worth another look</span>}
            {item.state === "asked" && item.asked && <span className="tag">With your {ADVISORS[item.asked].title.toLowerCase()}</span>}
          </p>
        </div>
      </header>

      <p className="comment gd-why">
        <b>Why now.</b> {d.why}
      </p>

      {waiting && item.bestAfter.length > 0 && (
        <p className="gd-after note">
          <Lock size={13} aria-hidden /> <b>Best after:</b>{" "}
          {item.bestAfter.map((b, i) => (
            <span key={b.id}>
              <a className="link" href={hrefOf(b.id)}>
                {b.title}
              </a>
              {i < item.bestAfter.length - 1 ? ", " : ""}
            </span>
          ))}
          {". You can still decide this now."}
        </p>
      )}

      {record && (
        <section className="gd-record" aria-label="What you decided">
          <p>
            <b>You chose: {record.choiceLabel}</b>
            {record.recommended !== null && <span className="note">{record.choice === record.recommended ? " — as recommended" : " — the advisor recommended something else"}</span>}
          </p>
          <p className="note">
            {dateText(record.date)}
            {couple ? `, agreed by ${plan.people.flatMap((p, i) => (record.agreed[i] ? [nameOf(p, i)] : [])).join(" and ")}` : ""}. {record.reason}
            {item.revisitOn && ` Worth another look around ${dateText(item.revisitOn)}.`}
          </p>
          {record.note && <p className="note">“{record.note}”</p>}
          {status.revisit.length > 0 && (
            <ul className="gd-revisit">
              {status.revisit.map((r, i) => (
                <li key={i}>
                  <RotateCcw size={14} aria-hidden /> {r}
                </li>
              ))}
            </ul>
          )}
          {todos.length > 0 && (
            <ul className="dc-todos">
              {todos.map((a) => (
                <li key={a.id} className={a.done ? "is-done" : a.due && a.due < day ? "is-late" : undefined}>
                  <input type="checkbox" checked={!!a.done} aria-label={a.text} onChange={(e) => update((p) => setActionDone(p, a.id, e.target.checked, today))} />
                  <AdvisorChip who={a.who} />
                  <span className="dc-todos__text">
                    <b>{a.text}</b>
                    <small>{a.done ? `Done ${dateText(a.done)}` : a.due ? `By ${dateText(a.due)}` : "No deadline"}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!open && (
            <button type="button" className="btn btn--line btn--sm" onClick={() => setEditing(true)}>
              Look at it again
            </button>
          )}
        </section>
      )}

      {open && (
        <>
          <fieldset className="gd-options">
            <legend className="gd-h">{record ? "Options, if you look again" : "Options, priced on your plan"}</legend>
            {d.priced && (
              <div className="gd-options__cols" aria-hidden>
                <i />
                <i />
                <span className="gd-opt__figs">
                  <span>Needs safe</span>
                  <span>Everything funded</span>
                  <span>Freedom</span>
                  <span>To heirs, after tax</span>
                </span>
              </div>
            )}
            {(showAll ? evaluated : visible).map(({ option: o, metrics }) => {
              const detail = [o.detail, ...(metrics ? extras(metrics) : [])].filter(Boolean).join(" · ");
              const against = weighing(o.id, metrics);
              return (
                <label key={o.id} className={`gd-opt${picked === o.id ? " is-picked" : ""}${o.ruledOut ? " is-out" : ""}`}>
                  <input type="radio" name={`gd-${d.key}`} value={o.id} checked={picked === o.id} onChange={() => setChoice(o.id)} />
                  <span className="gd-opt__main">
                    <span className="gd-opt__label">
                      <b>{o.label}</b>
                      {o.current && <span className="tag">Now</span>}
                      {advice.recommended === o.id && <span className="tag gd-tag--rec">Advisor suggests</span>}
                    </span>
                    {detail && <span className="note">{detail}</span>}
                    {!showAll && foldedInto.has(o.id) && <span className="note">Comes out the same on every figure: {foldedInto.get(o.id)!.join(", ")}.</span>}
                    {o.ruledOut && <span className="note gd-opt__out">{o.ruledOut}</span>}
                    {against && metrics && <span className="note">{fundedNote(metrics)}</span>}
                  </span>
                  {d.priced && (metrics ? <Figures m={metrics} base={against} /> : <span className="gd-opt__wait note">Working out the figures…</span>)}
                </label>
              );
            })}
            {spec && (
              <div className={`gd-opt gd-opt--between${onBetween ? " is-picked" : ""}`} data-settling={settling ? "" : undefined}>
                <label className="gd-opt__pick">
                  <input type="radio" name={`gd-${d.key}`} value={BETWEEN} checked={onBetween} onChange={() => setChoice(BETWEEN)} />
                  <span className="gd-opt__main">
                    <span className="gd-opt__label">
                      <b>Something between</b>
                    </span>
                    <span className="note">{onBetween ? spec.label(dial) : "Stop anywhere between the options above, and see what the plan does."}</span>
                    {onBetween && betweenMetrics && base && <span className="note">{fundedNote(betweenMetrics)}</span>}
                  </span>
                </label>
                {onBetween && betweenMetrics && <Figures m={betweenMetrics} base={base} />}
                {onBetween && <div className="gd-dials">{spec.controls(dial, (patch) => setDial((v) => ({ ...v, ...patch })))}</div>}
              </div>
            )}
          </fieldset>
          {foldedInto.size > 0 && (
            <button type="button" className="link gd-fold" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? "Fold the options that come out the same" : "Show the options that come out the same"}
            </button>
          )}
          {onBetween && settling && <p className="note">Working out the market histories for this point…</p>}

          <section className="gd-advice" aria-label="The advisor's view">
            <p>
              <b>{advice.recommended ? "Why the advisor suggests it" : "The advisor's view"}</b> {advice.reason}
            </p>
            {tryable && (
              <button type="button" className="link gd-try" onClick={() => onExplore(tryable)}>
                <ExternalLink size={13} aria-hidden /> Try it in Explore, with everything else
              </button>
            )}
            {hasDetails && (
              <details className="gd-more" open={item.state === "asked"}>
                <summary>
                  {[advice.flip ? "What would change it" : null, pickedOption?.actions?.length ? "what follows" : null, "who can help"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}
                </summary>
                <div className="gd-more__body">
                  {advice.flip && (
                    <p className="note">
                      <b>What would change it:</b> {advice.flip}
                    </p>
                  )}
                  {d.provisional && (
                    <p className="note">
                      <b>Provisional:</b> {d.provisional}
                    </p>
                  )}
                  {pickedOption?.actions && pickedOption.actions.length > 0 && (
                    <div className="gd-follow">
                      <b>What follows</b>
                      <ul>
                        {pickedOption.actions.map((a, i) => (
                          <li key={i}>
                            <AdvisorChip who={a.who} size={24} /> {a.text}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <Questions item={item} checked={checked} onToggle={onToggle} />
                </div>
              </details>
            )}
          </section>
        </>
      )}

      {!open && <Questions item={item} checked={checked} onToggle={onToggle} />}
      {extra}

      <Dock
        plan={plan}
        signing={open}
        agreed={agreed}
        onAgree={setAgreed}
        note={note}
        onNote={setNote}
        decideLabel={couple ? "We both agree: decide" : "Decide"}
        canDecide={!pending && !settling && allAgree && !!pickedOption}
        hint={pending ? "Working out the figures. You can decide once they're in." : allAgree ? null : couple ? "Each of you ticks to agree before it's recorded." : "Tick to record it."}
        onDecide={decide}
        more={
          record && status.revisit.length > 0 && current ? (
            <button type="button" className="btn btn--line" disabled={pending || !allAgree} onClick={keep} title="Record that you've looked again and are keeping what the plan does now">
              Keep what we have
            </button>
          ) : undefined
        }
        actions={actions}
      />
    </article>
  );
}
