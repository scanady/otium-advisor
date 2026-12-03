import { ExternalLink, Lock, RotateCcw } from "lucide-react";
import { Fragment, useDeferredValue, useMemo, useState, type ReactNode } from "react";
import type { AgendaItem } from "../../decide/agenda";
import { describeChanges } from "../../changes";
import { blindSpots, confidenceOf, isUndoable, recordDecision, setActionDone, undoDecision, type Option, type Recorded } from "../../decisions";
import { safe } from "../../decisions/objective";
import { isoDay } from "../../figures";
import { ADVISORS } from "../../guidance";
import { duration, estimate, fundedPercent, futuresChange, monthLabel, outOf100, percent, plural, points, signed } from "../../format";
import { nameOf } from "../../people";
import type { Result } from "../../engine";
import type { DecisionMetrics, Plan } from "../../plan";
import { useProjection } from "../../useProjection";
import type { UpdatePlan } from "../types";
import { betweenFor, type Dial } from "./between";
import { Dock } from "./Dock";
import { useItemDraft } from "./itemDraft";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { AdvisorChip, dateText } from "./shared";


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
/** How many of what an option changes are listed under it; the rest are counted. */
const SHOWN_CHANGES = 3;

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
        {outOf100(m.needsLast)}
        {base && <Change value={(m.needsLast - base.needsLast) * 100} format={futuresChange} better="up" />}
      </span>
      <span className="gd-opt__fig" data-label="Everything funded" data-markets>
        {outOf100(m.lasts)}
        {base && <Change value={(m.lasts - base.lasts) * 100} format={futuresChange} better="up" />}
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
  /** The decision was recorded: the option it recorded, by name. */
  onDecided: (label: string) => void;
  /** Taking the decision back: it no longer counts as done this session. */
  onUndone: () => void;
  /** The undo was itself undone: it counts as done again. */
  onRedone: () => void;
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
export function DecisionPane({ item, plan, result, update, today, checked, onToggle, onDecided, onUndone, onRedone, onExplore, hrefOf, extra, actions }: Props) {
  const view = item.view!;
  const { decision: d, evaluated, advice, status } = view;
  const record = status.record;
  const couple = plan.people.length > 1;
  const [editing, setEditing] = useState(!record);
  const open = editing || status.revisit.length > 0;
  const current = d.options.find((o) => o.current);
  // What the two of you had got to on this item survives a reload, until it is recorded.
  const [saved, keepDraft, dropDraft] = useItemDraft(d.key);
  const [dialled, setDialled] = useState(false);
  const shortfall = advice.shortfall;
  const pending = d.priced && evaluated.some((e) => !e.metrics);
  const known = (id: string | null) => id !== null && d.options.some((o) => o.id === id);
  // Nothing is picked until the figures are in: what is selected never changes under you. The advisor's pick, if it has one; otherwise what the plan does now.
  const choice = dialled ? BETWEEN : known(saved.choice) ? saved.choice : null;
  const picked = choice ?? (pending ? null : (advice.recommended ?? current?.id ?? null));
  const setChoice = (id: string | null) => {
    setDialled(id === BETWEEN);
    keepDraft({ choice: id === BETWEEN ? null : id });
  };
  const note = saved.note;
  const setNote = (text: string) => keepDraft({ note: text });
  const [showAll, setShowAll] = useState(false);

  const spec = useMemo(() => betweenFor(d.key, plan, result, today), [d.key, plan, result, today]);
  const [dial, setDial] = useState<Dial>(() => spec?.initial ?? {});
  const onBetween = picked === BETWEEN && !!spec;
  // The plan with the dial where it is, projected live: the steady path at once, the market histories a moment later.
  const draft = useMemo(() => (onBetween && spec ? spec.apply(plan, dial) : null), [onBetween, spec, plan, dial]);
  const projection = useProjection(useDeferredValue(draft), today, result);
  const betweenMetrics = projection.result ? metricsOf(projection.result) : null;

  const base = evaluated.find((e) => e.option.current)?.metrics ?? null;
  const betweenOption: Option | null = onBetween && spec ? { id: BETWEEN, label: spec.label(dial), detail: "", apply: (p) => spec.apply(p, dial), actions: spec.actions(dial) } : null;
  const pickedOption = onBetween ? betweenOption : (d.options.find((o) => o.id === picked) ?? null);
  const pickedMetrics = onBetween ? betweenMetrics : (evaluated.find((e) => e.option.id === picked)?.metrics ?? null);
  const settling = onBetween && (projection.settling || !betweenMetrics);
  // Ticks were given to one option by name: if what is on the table reads differently now, they are not carried over.
  // While the prices are still coming in nothing is picked to compare with: the ticks kept for it stay shown (and fixed) rather than flashing off on every reload.
  const sameOption = pickedOption ? saved.agreedTo === pickedOption.label : pending && saved.agreedTo !== null;
  const agreed = sameOption && saved.agreed.length === plan.people.length ? saved.agreed : plan.people.map(() => false);
  const allAgree = agreed.every(Boolean);
  // What recording it will change in the plan, in words: shown beside the button that records it.
  const applied = useMemo(() => {
    if (onBetween) return draft;
    const o = d.options.find((x) => x.id === picked);
    return o?.apply && !o.current ? o.apply(plan) : null;
  }, [onBetween, draft, picked, d, plan]);
  const changes = useMemo(() => (applied ? describeChanges(plan, applied) : []), [plan, applied]);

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
    setDialled(false);
    dropDraft();
  };
  const decide = () => {
    if (!pickedOption) return;
    update((p) => recordDecision(p, d, pickedOption, { agreed, note, advice, metrics: pickedMetrics }, today), { undo: `Decided: ${pickedOption.label}` });
    forget();
    onDecided(pickedOption.label);
  };
  const keep = () => {
    if (!current) return;
    update((p) => recordDecision(p, d, { ...current, apply: undefined }, { agreed, note, advice, metrics: base }, today), { undo: `Decided: ${current.label}` });
    forget();
    onDecided(current.label);
  };

  // When nothing keeps needs safe, what would is listed first, and everything that falls short beneath it.
  const rows = showAll ? evaluated : visible;
  const bar = outOf100(plan.objective.needsSafe);
  const reaching = (e: (typeof rows)[number]) => !!e.metrics && safe(e.metrics, plan.objective);
  const groups: { title: string | null; rows: typeof rows }[] = shortfall?.reaches.length
    ? [
        { title: `What would keep needs safe in ${bar} futures`, rows: rows.filter(reaching) },
        { title: `What falls short of ${bar}`, rows: rows.filter((e) => !reaching(e)) },
      ]
    : [{ title: null, rows }];

  const todos = record ? record.actions : [];
  const didApply = record ? (record as Recorded).applied : undefined;
  const undoRecord = () => {
    if (!record) return;
    const { kept } = undoDecision(plan, record.id);
    update((p) => undoDecision(p, record.id).plan, { undo: `Undid: ${record.choiceLabel}${kept ? ` (${kept} later ${plural(kept, "edit", "edits")} kept)` : ""}`, onUndo: onRedone });
    onUndone();
  };
  const confidence = confidenceOf(evaluated, advice, plan.objective, d.priced);
  const spots = blindSpots(d);
  const forPro = d.advisor !== "you" || !!item.asked;
  const unasked = forPro ? item.questions.filter((_, i) => !checked[`${item.id}:${i}`]).length : 0;
  const pro = ADVISORS[item.asked ?? d.advisor].title.toLowerCase();
  const day = isoDay(today);
  const waiting = status.waitingOn.length + status.checks.length > 0;
  const tryable = pickedOption?.apply && !pickedOption.current ? pickedOption.apply : null;
  const who = d.advisor === "you" ? "For the two of you" : `${ADVISORS[d.advisor].title} can help`;
  // What the selected option changes, on its own row: not for the plan as it stands.
  const weighing = (id: string, m: DecisionMetrics | null) => (picked === id && m && base && !d.options.find((o) => o.id === id)?.current ? base : null);
  const fundedNote = (m: DecisionMetrics) => {
    const diff = Math.round((Math.min(m.fundedRatio, 9.99) - Math.min(base!.fundedRatio, 9.99)) * 100);
    return `Steady path ${fundedPercent(m.fundedRatio)} funded${diff !== 0 ? ` (${points(diff)})` : ""}`;
  };
  const hasDetails = !!((pickedOption?.actions && pickedOption.actions.length) || item.questions.length || d.advisor !== "you");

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
        <b>Why now:</b> {d.why}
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
            <b>Decided: {record.choiceLabel}</b>
            {record.metrics && !safe(record.metrics, plan.objective) && <span className="tag gd-tag--short">Best compromise</span>}
            {record.recommended !== null && <span className="note">{record.choice === record.recommended ? " — as recommended" : " — the advisor recommended something else"}</span>}
          </p>
          {record.metrics && !safe(record.metrics, plan.objective) && (
            <p className="note">
              Needs were safe in {outOf100(record.metrics.needsLast)} futures when you chose it, short of your {outOf100(plan.objective.needsSafe)}.
            </p>
          )}
          <p className="note">
            {dateText(record.date)}
            {couple ? `, agreed by ${plan.people.flatMap((p, i) => (record.agreed[i] ? [nameOf(p, i)] : [])).join(" and ")}` : ""}. {record.reason}
            {item.revisitOn && ` Worth another look around ${dateText(item.revisitOn)}.`}
          </p>
          {record.note && <p className="note">“{record.note}”</p>}
          {didApply && didApply.changes.length > 0 && (
            <div className="gd-applied">
              <b>What it changed in the plan</b>
              <ul>
                {didApply.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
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
            <>
              <span className="gd-record__acts">
                <button type="button" className="btn btn--line btn--sm" onClick={() => setEditing(true)}>
                  Decide again
                </button>
                {isUndoable(record) && (
                  <button type="button" className="btn btn--line btn--sm" onClick={undoRecord}>
                    <RotateCcw size={13} aria-hidden /> Undo this decision
                  </button>
                )}
              </span>
              <p className="note gd-again">The plan already has what you chose. Deciding again prices the options from there; it does not take the plan back to how it was.</p>
            </>
          )}
        </section>
      )}

      {open && (
        <>
          {shortfall && (
            <section className="gd-short" aria-label="Where this stands">
              <p>
                <b>
                  No option here keeps needs safe in {bar} futures.
                </b>{" "}
                The plan as it stands manages <span data-markets>{outOf100(shortfall.now)}</span>, short of the {bar} you set as your bar.
              </p>
              <p className="note">
                {shortfall.reaches.length > 0 ? "What would reach it is priced below. " : "No single change here reaches it. "}
                {shortfall.compromise ? `If you won't do that, the best compromise is marked: it improves things but doesn't reach ${bar}.` : ""}
              </p>
            </section>
          )}
          <fieldset className="gd-options">
            <legend className="gd-h">{record ? "Options, priced from the plan as it is now" : "Options, priced on your plan"}</legend>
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
            {groups.map((g) => (
              <Fragment key={g.title ?? "options"}>
                {g.title && <p className="gd-opts__sub">{g.title}</p>}
                {g.rows.map(({ option: o, metrics }) => {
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
                          {shortfall?.compromise === o.id && <span className="tag gd-tag--short">Best compromise</span>}
                        </span>
                        {detail && <span className="note">{detail}</span>}
                        {!showAll && foldedInto.has(o.id) && <span className="note">Comes out the same on every figure: {foldedInto.get(o.id)!.join(", ")}.</span>}
                        {o.ruledOut && <span className="note gd-opt__out">{o.ruledOut}</span>}
                        {advice.recommended === o.id && o.caveat && <span className="note gd-opt__out">{o.caveat}</span>}
                        {against && metrics && <span className="note">{fundedNote(metrics)}</span>}
                        {picked === o.id && changes.length > 0 && (
                          <span className="note gd-opt__changes">
                            <b>What changes:</b> {changes.slice(0, SHOWN_CHANGES).join(" · ")}
                            {changes.length > SHOWN_CHANGES ? ` · and ${changes.length - SHOWN_CHANGES} more` : ""}
                          </span>
                        )}
                      </span>
                      {d.priced && (metrics ? <Figures m={metrics} base={against} /> : <span className="gd-opt__wait note">Working out the figures…</span>)}
                    </label>
                  );
                })}
              </Fragment>
            ))}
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
          {onBetween && settling && <p className="note">Working out the futures for this point…</p>}

          <section className="gd-advice" aria-label="The advisor's view">
            {!shortfall && (
              <p>
                <b>{advice.recommended ? "Why the advisor suggests it" : "The advisor's view"}</b> {advice.reason}
              </p>
            )}
            {confidence && (
              <div className="gd-sure">
                <p>
                  <span className={`tag gd-sure__tag gd-sure__tag--${confidence.kind}`}>{confidence.label}</span> {confidence.text}
                </p>
                {confidence.flip && (
                  <p className="note">
                    <b>What would flip it:</b> {confidence.flip}
                  </p>
                )}
              </div>
            )}
            {(spots.length > 0 || unasked > 0) && (
              <div className="gd-blind">
                <b>What this can't see</b>
                <ul>
                  {spots.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                  {unasked > 0 && (
                    <li>
                      {unasked} {plural(unasked, "question", "questions")} for your {pro} still open.
                    </li>
                  )}
                </ul>
              </div>
            )}
            <RestsOn checks={status.checks} plan={plan} update={update} today={today} hrefOf={hrefOf} />
            {tryable && (
              <button type="button" className="link gd-try" onClick={() => onExplore(tryable)}>
                <ExternalLink size={13} aria-hidden /> Try it in Explore, with everything else
              </button>
            )}
            {hasDetails && (
              <details className="gd-more" open={item.state === "asked"}>
                <summary>{[pickedOption?.actions?.length ? "What follows" : null, pickedOption?.actions?.length ? "who can help" : "Who can help"].filter(Boolean).join(", ")}</summary>
                <div className="gd-more__body">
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
        agreeDisabled={pending}
        onAgree={(a) => keepDraft({ agreed: a, agreedTo: pickedOption?.label ?? null })}
        note={note}
        onNote={setNote}
        decideLabel={pickedOption ? `Decide: ${pickedOption.label.charAt(0).toLowerCase()}${pickedOption.label.slice(1)}` : "Decide"}
        canDecide={!pending && !settling && allAgree && !!pickedOption}
        hint={pending ? "Working out the figures. You can decide once they're in." : !pickedOption ? "Pick an option to record." : allAgree ? null : couple ? "Each of you ticks to agree before it's recorded." : "Tick to record it."}
        onDecide={decide}
        more={
          record && status.revisit.length > 0 && current ? (
            <button type="button" className="btn btn--line" disabled={pending || !allAgree} onClick={keep} title="Record that you've looked again and are keeping what the plan does now">
              Decide: keep what we have
            </button>
          ) : undefined
        }
        actions={actions}
      />
    </article>
  );
}
