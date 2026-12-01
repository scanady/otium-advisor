import { Check as CheckIcon, CircleAlert, Info, Lock, RotateCcw } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { NumberField, Segmented, Slider, WhenPicker } from "../components/fields";
import { Wizard, type WizardStep } from "../components/Wizard";
import { advisorView, canRecord, recordDecision, setActionDone, STAGES, standingActions, type DecisionView, type StageId } from "../decisions";
import type { Advisor } from "../engine";
import { FIGURE_KIND_LABEL, figureStatus, isoDay, listFigures, MATERIAL_POINTS, type Check, type Figure } from "../figures";
import { ADVISORS } from "../guidance";
import { money, moneyShort, monthLabel, percent } from "../format";
import type { DecisionMetrics, Plan, Residence, SourceKind } from "../plan";
import { STATES, stateRules } from "../states";
import { taxTable } from "../tax";
import { taxPlan } from "../taxplan";
import type { PageProps } from "./types";
import "./DecidePage.css";

type StepId = "choose" | "figures" | StageId | "journal";
const STEP_IDS: StepId[] = ["choose", "figures", ...STAGES.map((s) => s.id), "journal"];

const ADVISOR_INITIALS: Record<Advisor, string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };

const dateText = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const pct = (n: number) => percent(Math.max(0, Math.min(n, 9.99)));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function AdvisorChip({ who }: { who: Advisor }) {
  return (
    <span className={`dc-avatar dc-avatar--${who}`} title={ADVISORS[who].title}>
      {ADVISOR_INITIALS[who]}
    </span>
  );
}

/* ------------------------------------------------------------- choose */

function ChooseStep({ plan, update, needsNow }: { plan: Plan; update: PageProps["update"]; needsNow: number }) {
  const obj = plan.objective;
  const setObj = (patch: Partial<Plan["objective"]>) => update((p) => ({ ...p, objective: { ...p.objective, ...patch } }));
  return (
    <>
      <section className="dc-group" aria-labelledby="dc-order">
        <h3 id="dc-order" className="dc-group__title">
          How the advisor weighs every choice, in this order
        </h3>
        <ol className="dc-rules">
          <li>
            <b>Needs are safe.</b> Your needs and built-in costs are paid in at least the share of market histories you set below. An option that misses it loses to one that makes it.
          </li>
          <li>
            <b>Everything is funded, as early as possible.</b> Then the most of your wants and wishes paid for, at the earliest freedom date.
          </li>
          <li>
            <b>The most is left for your heirs.</b> What's left at the end, after the tax your heirs would pay on retirement accounts.
          </li>
        </ol>
        <p className="note">Some choices are yours alone, like whether a goal is a need, or how much to leave. There the advisor starts from what you say and only steers you off it when needs wouldn't be safe.</p>
      </section>

      <section className="dc-group" aria-labelledby="dc-safe">
        <h3 id="dc-safe" className="dc-group__title">
          How sure do you want to be that needs are paid?
        </h3>
        <div className="dc-ask">
          <Slider label="Needs safe in this share of market histories" value={obj.needsSafe} min={0.7} max={0.95} step={0.05} onChange={(v) => setObj({ needsSafe: Math.round(v * 100) / 100 })} format={percent} />
          <p className="note">
            Today needs last in <b>{percent(needsNow)}</b> of 1,000 market histories. 85% is a common bar: high enough to sleep at night, without working years longer for the last few bad histories, where you'd cut back anyway.
          </p>
        </div>
      </section>

      <section className="dc-group" aria-labelledby="dc-max">
        <h3 id="dc-max" className="dc-group__title">
          What's the most you could save a month?
        </h3>
        <div className="dc-ask">
          {obj.maxMonthlySaving === null ? (
            <div className="dc-row">
              <span className="note">Not said yet. Without it, the advisor can recommend saving more than you can manage, and will say so.</span>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setObj({ maxMonthlySaving: Math.round(plan.savings.monthlyContribution) })}>
                Set an amount
              </button>
            </div>
          ) : (
            <div className="dc-row">
              <NumberField kind="money" label="Most you could save a month" value={obj.maxMonthlySaving} min={0} onChange={(n) => setObj({ maxMonthlySaving: n })} width="9rem" />
              <span className="note">a month, with employer matches. Today: {money(plan.savings.monthlyContribution)}.</span>
              <button type="button" className="link" onClick={() => setObj({ maxMonthlySaving: null })}>
                Not sure
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/* ------------------------------------------------------------ figures */

const SEVERITY_LABEL: Record<Check["severity"], string> = { fix: "Fix", check: "Check", note: "Note" };

function CheckList({ checks, go }: { checks: Check[]; go: PageProps["go"] }) {
  return (
    <ul className="dc-checks">
      {checks.map((c) => (
        <li key={c.id} className={`dc-check dc-check--${c.severity}`}>
          <span className="dc-check__icon" aria-hidden>
            {c.severity === "note" ? <Info size={16} /> : <CircleAlert size={16} />}
          </span>
          <span className="dc-check__text">
            <b>
              <span className={`dc-sev dc-sev--${c.severity}`}>{SEVERITY_LABEL[c.severity]}</span> {c.title}
            </b>
            <span>{c.detail}</span>
          </span>
          <button type="button" className="btn btn--line btn--sm" onClick={() => go(c.where.page, c.where.section)}>
            {c.where.page === "goals" ? "Open Goals" : "Open Money"}
          </button>
        </li>
      ))}
    </ul>
  );
}

function FigureRow({ fig, plan, update, pts, today }: { fig: Figure; plan: Plan; update: PageProps["update"]; pts: number | undefined; today: Date }) {
  const source = plan.sources[fig.key];
  const status = figureStatus(source, today);
  const set = (kind: SourceKind, asOf: string) => update((p) => ({ ...p, sources: { ...p.sources, [fig.key]: { kind, asOf } } }));
  return (
    <li className={`dc-fig dc-fig--${status}`}>
      <span className="dc-fig__name">
        <b>{fig.label}</b>
        <small>
          {FIGURE_KIND_LABEL[fig.kind]} · check against {fig.statement}
        </small>
      </span>
      <span className="dc-fig__value num">
        {moneyShort(fig.value)}
        {fig.unit === "year" && <small> a year</small>}
      </span>
      <span className="dc-fig__weight" title="How much funding moves if this figure is 10% higher or lower">
        {pts === undefined ? "…" : pts < 0.5 ? "<1 pt" : `±${Math.round(pts)} ${Math.round(pts) === 1 ? "pt" : "pts"}`}
      </span>
      <span className="dc-fig__source">
        <Segmented size="sm" label={`Where ${fig.label} comes from`} value={source?.kind ?? ("" as SourceKind)} options={[{ value: "statement", label: "Statement" }, { value: "estimate", label: "Estimate" }]} onChange={(k) => set(k, source?.asOf ?? isoDay(today))} />
        <input type="date" className="text-input dc-fig__date" aria-label={`Date of ${fig.label}`} value={source?.asOf ?? ""} max={isoDay(today)} onChange={(e) => e.target.value && set(source?.kind ?? "statement", e.target.value)} />
      </span>
      <span className="dc-fig__status">
        {status === "checked" ? (
          <span className="tag dc-tag--ok">
            <CheckIcon size={12} strokeWidth={3} aria-hidden /> Checked
          </span>
        ) : (
          <button type="button" className="btn btn--sm" onClick={() => set(source?.kind ?? "estimate", isoDay(today))}>
            {status === "stale" ? "Still right" : "It's right"}
          </button>
        )}
      </span>
    </li>
  );
}

const STATE_CHOICES = [...STATES.map((s) => ({ code: s.code, name: s.name })), { code: "other", name: "Another state (flat rate)" }];

function StateSelect({ value, onChange, label }: { value: string; onChange: (code: string) => void; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {STATE_CHOICES.map((s) => (
        <option key={s.code} value={s.code}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

/** Where you live for tax, this year's taxable income: what the tax engine needs beyond the accounts. */
function TaxSettings({ plan, update }: { plan: Plan; update: PageProps["update"] }) {
  const t = plan.tax;
  const set = (patch: Partial<Plan["tax"]>) => update((p) => ({ ...p, tax: { ...p.tax, ...patch } }));
  const setHome = (i: number, patch: Partial<Residence>) => set({ homes: t.homes.map((h, k) => (k === i ? { ...h, ...patch } : h)) });
  const usesOther = t.homes.some((h) => !STATES.some((s) => s.code === h.state));
  return (
    <section className="dc-group" aria-labelledby="dc-tax">
      <h3 id="dc-tax" className="dc-group__title">
        Your tax
      </h3>
      <ul className="dc-homes">
        {t.homes.map((h, i) => (
          <li key={i} className="dc-row">
            <span className="dc-homes__when">{i === 0 ? "Home state now" : "Then, from"}</span>
            {i > 0 && h.from && <WhenPicker label="Moving when" value={h.from} people={plan.people} onChange={(from) => setHome(i, { from })} />}
            <StateSelect label={i === 0 ? "Home state now" : "Moving to"} value={STATES.some((s) => s.code === h.state) ? h.state : "other"} onChange={(state) => setHome(i, { state })} />
            <span className="note">{stateRules(h.state, plan).summary}</span>
            {i > 0 && (
              <button type="button" className="link" onClick={() => set({ homes: t.homes.filter((_, k) => k !== i) })}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="dc-row">
        <button type="button" className="btn btn--line btn--sm" onClick={() => set({ homes: [...t.homes, { state: STATES.find((s) => s.code !== t.homes.at(-1)?.state)?.code ?? "other", from: { type: "freedom" } }] })}>
          Add a move
        </button>
        {usesOther && (
          <>
            <NumberField kind="percent" label="Flat rate for another state" value={t.stateRate} min={0} max={0.15} onChange={(n) => set({ stateRate: n })} width="6rem" />
            <span className="note">For a state without full rules yet: a flat rate on what's federally taxed, other than Social Security.</span>
          </>
        )}
      </div>
      <p className="note">Each year is taxed by the state that's home in the middle of it; part-year returns aren't split.</p>
      <div className="dc-row">
        {t.taxableNow === null ? (
          <button type="button" className="btn btn--line btn--sm" onClick={() => set({ taxableNow: 0 })}>
            Add this year's taxable income
          </button>
        ) : (
          <NumberField kind="money" label="Taxable income this year" value={t.taxableNow} min={0} onChange={(n) => set({ taxableNow: n })} width="9rem" />
        )}
        <span className="note">Last year's Form 1040, line 15, is a good guide. It sets your bracket now, for Roth or traditional, and for tax on anything you draw before freedom.</span>
      </div>
    </section>
  );
}

/** The tax plan year by year under the strategy the plan uses now. */
function TaxYears({ plan, today }: { plan: Plan; today: Date }) {
  const tp = useMemo(() => taxPlan(plan, today), [plan, today]);
  const rows = tp.years.filter((y) => y.fromPreTax + y.fromTaxable + y.fromCash + y.fromRoth + y.fromHsa + y.converted + y.federal > 0);
  if (!rows.length) return null;
  return (
    <details className="dc-more dc-taxyears">
      <summary>
        Year by year as the plan stands: {percent(tp.effectiveRate)} of withdrawals to tax, {moneyShort(tp.lifetimeTax)} in all
      </summary>
      <div className="dc-taxyears__scroll">
        <table>
          <thead>
            <tr>
              <th>Year</th>
              <th>Ages</th>
              <th>Home</th>
              <th>Income</th>
              <th>From pre-tax</th>
              <th>Required</th>
              <th>To Roth</th>
              <th>From other</th>
              <th>Federal</th>
              <th>State tax</th>
              <th>Medicare extra</th>
              <th>Penalty</th>
              <th>Bracket</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((y) => (
              <tr key={y.year} className={y.short > 0 ? "is-short" : undefined}>
                <td>{y.year}</td>
                <td>{y.ages.join(" / ")}</td>
                <td>{y.home === "other" ? "Other" : y.home}</td>
                <td>{moneyShort(y.income)}</td>
                <td>{moneyShort(y.fromPreTax)}</td>
                <td>{y.rmd > 0 ? moneyShort(y.rmd) : "–"}</td>
                <td>{y.converted > 0 ? moneyShort(y.converted) : "–"}</td>
                <td>{moneyShort(y.fromTaxable + y.fromCash + y.fromRoth + y.fromHsa)}</td>
                <td>{moneyShort(y.federal)}</td>
                <td>{y.state > 0 ? moneyShort(y.state) : "–"}</td>
                <td>{y.irmaa > 0 ? moneyShort(y.irmaa) : "–"}</td>
                <td>{y.penalty > 0 ? moneyShort(y.penalty) : "–"}</td>
                <td>{percent(y.bracket)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Today's dollars, steady returns. Brackets, deductions, gains rates, tax on Social Security, Medicare's income-related premiums and required withdrawals follow federal law for {taxTable(today.getFullYear()).year} ({taxTable(today.getFullYear()).sources.join("; ")}). Brokerage is taken as half gain; dividends aren't taxed as earned. Rows in red are years savings fall short.
      </p>
    </details>
  );
}

function FiguresStep({ plan, update, go, checks, material, today }: { plan: Plan; update: PageProps["update"]; go: PageProps["go"]; checks: Check[]; material: Map<string, number> | null; today: Date }) {
  const figures = useMemo(() => listFigures(plan), [plan]);
  const weight = (f: Figure) => material?.get(f.key) ?? 0;
  const sorted = [...figures].sort((a, b) => weight(b) - weight(a));
  const big = sorted.filter((f) => weight(f) >= MATERIAL_POINTS);
  const small = sorted.filter((f) => weight(f) < MATERIAL_POINTS);
  const problems = checks.filter((c) => !c.id.startsWith("unchecked-"));
  const unchecked = big.filter((f) => figureStatus(plan.sources[f.key], today) !== "checked").length;
  return (
    <>
      <TaxSettings plan={plan} update={update} />

      {problems.length > 0 && (
        <section className="dc-group" aria-labelledby="dc-problems">
          <h3 id="dc-problems" className="dc-group__title">
            {problems.some((c) => c.severity !== "note") ? plural(problems.filter((c) => c.severity !== "note").length, "thing doesn't add up", "things don't add up") : "Worth knowing"}
          </h3>
          <CheckList checks={problems} go={go} />
        </section>
      )}

      <section className="dc-group" aria-labelledby="dc-figs">
        <div className="dc-group__head">
          <h3 id="dc-figs" className="dc-group__title">
            The figures that move the answer
          </h3>
          <span className="dc-group__aside">{material ? (unchecked ? `${unchecked} to check` : "All checked") : "Weighing the figures…"}</span>
        </div>
        <p className="note">
          Each is weighed by how far funding moves if it's 10% off. Compare it with its statement, set where it came from and its date, and say it's right. A figure older than a year needs checking again. Change a figure on Money or Goals and it counts as your estimate, as of that day. A spreadsheet import with <b>Source</b> and <b>As of</b> columns fills these in too.
        </p>
        {big.length > 0 ? (
          <ul className="dc-figs">
            {big.map((f) => (
              <FigureRow key={f.key} fig={f} plan={plan} update={update} pts={material?.get(f.key)} today={today} />
            ))}
          </ul>
        ) : (
          <p className="comment">{material ? "No single figure moves funding by a point or more." : "Weighing the figures…"}</p>
        )}
        {small.length > 0 && (
          <details className="dc-more">
            <summary>{plural(small.length, "other figure", "other figures")}, each moving funding by less than a point</summary>
            <ul className="dc-figs">
              {small.map((f) => (
                <FigureRow key={f.key} fig={f} plan={plan} update={update} pts={material?.get(f.key)} today={today} />
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}

/* ----------------------------------------------------------- decisions */

function MetricsRow({ m, base }: { m: DecisionMetrics; base: DecisionMetrics | null }) {
  const d = base ? Math.round((Math.min(m.fundedRatio, 9.99) - Math.min(base.fundedRatio, 9.99)) * 100) : 0;
  return (
    <span className="dc-metrics">
      <span>
        <small>Needs safe</small>
        <b>{percent(m.needsLast)}</b>
      </span>
      <span>
        <small>Everything lasts</small>
        <b>{percent(m.lasts)}</b>
      </span>
      <span>
        <small>Funded</small>
        <b>
          {pct(m.fundedRatio)}
          {d !== 0 && <i className={d > 0 ? "dc-up" : "dc-down"}>{d > 0 ? `+${d}` : `−${-d}`}</i>}
        </b>
      </span>
      <span>
        <small>Freedom</small>
        <b>{monthLabel(m.freedom)}</b>
      </span>
      <span>
        <small>To heirs, after tax</small>
        <b>{moneyShort(m.legacy)}</b>
      </span>
      {m.tax !== undefined && (
        <span>
          <small>Lifetime tax</small>
          <b>{moneyShort(m.tax)}</b>
        </span>
      )}
      {m.cutShare !== undefined && m.cutShare > 0.005 && (
        <span>
          <small>Years trimming</small>
          <b>{percent(m.cutShare)}</b>
        </span>
      )}
    </span>
  );
}

function DecisionCard({ view, plan, update, go }: { view: DecisionView; plan: Plan; update: PageProps["update"]; go: PageProps["go"] }) {
  const { decision: d, evaluated, advice, status } = view;
  const record = status.record;
  const [editing, setEditing] = useState(!record);
  const open = editing || status.revisit.length > 0;
  const current = d.options.find((o) => o.current);
  const [choice, setChoice] = useState<string | null>(null);
  const picked = choice ?? advice.recommended ?? current?.id ?? null;
  const [agreed, setAgreed] = useState<boolean[]>(() => plan.people.map(() => false));
  const [note, setNote] = useState("");
  const ready = canRecord(status);
  const base = evaluated.find((e) => e.option.current)?.metrics ?? null;
  const pickedOption = d.options.find((o) => o.id === picked);
  const allAgree = agreed.length === plan.people.length && agreed.every(Boolean);
  const couple = plan.people.length > 1;

  const record_ = () => {
    if (!pickedOption) return;
    const metrics = evaluated.find((e) => e.option.id === pickedOption.id)?.metrics ?? null;
    update((p) => recordDecision(p, d, pickedOption, { agreed, note, advice, metrics }));
    setEditing(false);
    setChoice(null);
    setAgreed(plan.people.map(() => false));
    setNote("");
  };

  const state = !record ? (ready ? "open" : "waiting") : status.revisit.length ? "revisit" : "decided";
  const STATE_TEXT = { open: "To decide", waiting: "Waiting", revisit: "Worth another look", decided: `Decided ${record ? dateText(record.date) : ""}` };

  return (
    <article className={`dc-card dc-card--${state}`} aria-labelledby={`dc-q-${d.key}`}>
      <header className="dc-card__head">
        <AdvisorChip who={d.advisor} />
        <div className="dc-card__title">
          <h3 id={`dc-q-${d.key}`}>{d.question}</h3>
          <span className="dc-card__tags">
            <span className={`tag dc-state dc-state--${state}`}>{STATE_TEXT[state]}</span>
            {d.provisional && <span className="tag dc-tag--prov" title={d.provisional}>Provisional</span>}
            <span className="dc-card__who">{ADVISORS[d.advisor].title}</span>
          </span>
        </div>
      </header>

      <p className="comment">{d.why}</p>

      {record && (
        <div className="dc-record">
          <p>
            <b>You chose: {record.choiceLabel}</b>
            {record.recommended !== null && <span className="note">{record.choice === record.recommended ? " — as recommended" : " — the advisor recommended something else"}</span>}
          </p>
          <p className="note">
            {dateText(record.date)}
            {couple ? `, agreed by ${plan.people.filter((_, i) => record.agreed[i]).map((p) => p.name).join(" and ")}` : ""}. {record.reason}
          </p>
          {record.note && <p className="note">“{record.note}”</p>}
          {status.revisit.length > 0 && (
            <ul className="dc-revisit">
              {status.revisit.map((r, i) => (
                <li key={i}>
                  <RotateCcw size={14} aria-hidden /> {r}
                </li>
              ))}
            </ul>
          )}
          {!open && (
            <button type="button" className="link" onClick={() => setEditing(true)}>
              Look at it again
            </button>
          )}
        </div>
      )}

      {open && (
        <>
          {!ready && (
            <div className="dc-blocked">
              <Lock size={15} aria-hidden />
              <div>
                <b>{record ? "Before deciding again" : "Before this one"}</b>
                <ul>
                  {status.waitingOn.map((w) => (
                    <li key={w.key}>
                      Decide first: <button type="button" className="link" onClick={() => go("decide", w.stage)}>{w.question}</button>
                    </li>
                  ))}
                  {status.checks.map((c) => (
                    <li key={c.id}>
                      {c.title}{" "}
                      <button type="button" className="link" onClick={() => go("decide", "figures")}>
                        Check the figures
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <fieldset className="dc-options">
            <legend className="sr-only">Options</legend>
            {evaluated.map(({ option: o, metrics }) => (
              <label key={o.id} className={`dc-opt${picked === o.id ? " is-picked" : ""}${o.ruledOut ? " is-out" : ""}`}>
                <input type="radio" name={`dc-${d.key}`} value={o.id} checked={picked === o.id} onChange={() => setChoice(o.id)} />
                <span className="dc-opt__body">
                  <span className="dc-opt__label">
                    <b>{o.label}</b>
                    {o.current && <span className="tag">Now</span>}
                    {advice.recommended === o.id && <span className="tag dc-tag--rec">Recommended</span>}
                  </span>
                  {o.detail && <span className="note">{o.detail}</span>}
                  {o.ruledOut && <span className="note dc-opt__out">{o.ruledOut}</span>}
                  {d.priced && (metrics ? <MetricsRow m={metrics} base={o.current ? null : base} /> : <span className="note">Working out the figures…</span>)}
                </span>
              </label>
            ))}
          </fieldset>

          <div className="dc-advice">
            <p>
              <b>{advice.recommended ? "Why the advisor recommends it" : "The advisor's view"}</b> {advice.reason}
            </p>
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
              <div className="dc-follow">
                <b>What follows</b>
                <ul>
                  {pickedOption.actions.map((a, i) => (
                    <li key={i}>
                      <AdvisorChip who={a.who} /> {a.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="dc-sign">
            <div className="dc-sign__agree" role="group" aria-label="Agreement">
              {plan.people.map((p, i) => (
                <label key={i} className="dc-agree">
                  <input type="checkbox" checked={!!agreed[i]} onChange={(e) => setAgreed((a) => plan.people.map((_, k) => (k === i ? e.target.checked : !!a[k])))} />
                  {couple ? `${p.name} agrees` : "I've decided"}
                </label>
              ))}
            </div>
            <textarea rows={2} placeholder="Why you chose it, in your words (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
            <div className="dc-sign__actions">
              {record && (
                <button type="button" className="btn btn--line" onClick={() => setEditing(false)} disabled={status.revisit.length > 0}>
                  Cancel
                </button>
              )}
              {record && status.revisit.length > 0 && current && (
                <button
                  type="button"
                  className="btn btn--line"
                  disabled={!ready || !allAgree}
                  title="Record that you've looked again and are keeping what the plan does now"
                  onClick={() => {
                    setChoice(current.id);
                    update((p) => recordDecision(p, d, { ...current, apply: undefined }, { agreed, note, advice, metrics: base }));
                    setAgreed(plan.people.map(() => false));
                    setNote("");
                  }}
                >
                  Keep what we have
                </button>
              )}
              <button type="button" className="btn" disabled={!ready || !allAgree || !pickedOption} onClick={record_}>
                Record this decision
              </button>
            </div>
            {ready && !allAgree && <p className="note">{couple ? "Each of you ticks to agree before it's recorded." : "Tick to record it."}</p>}
          </div>
        </>
      )}
    </article>
  );
}

function StageStep({ items, plan, update, go, empty }: { items: DecisionView[]; plan: Plan; update: PageProps["update"]; go: PageProps["go"]; empty: string }) {
  if (!items.length) return <p className="comment">{empty}</p>;
  return (
    <div className="dc-cards">
      {items.map((v) => (
        <DecisionCard key={`${v.decision.key}:${v.status.record?.id ?? "new"}`} view={v} plan={plan} update={update} go={go} />
      ))}
    </div>
  );
}

const EMPTY: Record<StageId, string> = {
  basics: "Nothing to decide here.",
  goals: "You see every goal the same way, so there's nothing to settle. Priorities can still be changed on Goals.",
  freedom: "Nothing to decide here.",
  bridge: "Both of you will be 59½ or older at freedom and working to 65, so there's no gap to bridge.",
  saving: "Enter savings account by account, and the advisor can say where new saving should go.",
  "social-security": "No Social Security left to claim.",
  withdrawals: "Nothing is in pre-tax accounts, so there's no withdrawal order or Roth conversion to choose. Roth, brokerage and cash come out with little or no tax.",
  investing: "Nothing to decide here.",
  legacy: "Nothing to decide here.",
};

/* -------------------------------------------------------------- journal */

function JournalStep({ plan, update }: { plan: Plan; update: PageProps["update"] }) {
  const todos = standingActions(plan);
  const open = todos.filter((t) => !t.action.done);
  const history = [...plan.decisions].reverse();
  const today = isoDay(new Date());
  return (
    <>
      <section className="dc-group" aria-labelledby="dc-todo">
        <div className="dc-group__head">
          <h3 id="dc-todo" className="dc-group__title">
            What to do
          </h3>
          <span className="dc-group__aside">{open.length ? plural(open.length, "open", "open") : "Nothing open"}</span>
        </div>
        {todos.length ? (
          <ul className="dc-todos">
            {todos.map(({ action: a, record }) => (
              <li key={a.id} className={a.done ? "is-done" : a.due && a.due < today ? "is-late" : undefined}>
                <input type="checkbox" checked={!!a.done} aria-label={a.text} onChange={(e) => update((p) => setActionDone(p, a.id, e.target.checked))} />
                <AdvisorChip who={a.who} />
                <span className="dc-todos__text">
                  <b>{a.text}</b>
                  <small>
                    {record.question}
                    {a.done ? ` · done ${dateText(a.done)}` : a.due ? ` · by ${dateText(a.due)}` : ""}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="comment">Decisions you record bring their to-dos here.</p>
        )}
      </section>

      <section className="dc-group" aria-labelledby="dc-hist">
        <h3 id="dc-hist" className="dc-group__title">
          Every decision, newest first
        </h3>
        {history.length ? (
          <ol className="dc-history">
            {history.map((r) => (
              <li key={r.id}>
                <span className="dc-history__date">{dateText(r.date)}</span>
                <span>
                  <b>{r.question}</b>
                  <span>
                    {r.choiceLabel}
                    {r.recommended !== null && (r.choice === r.recommended ? " (as recommended)" : " (not the recommendation)")}
                    {r.provisional && " · provisional"}
                  </span>
                  {r.note && <small>“{r.note}”</small>}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="comment">Nothing recorded yet.</p>
        )}
      </section>
    </>
  );
}

/* ----------------------------------------------------------------- page */

export function DecidePage({ plan, result, update, go, section, advisor }: PageProps) {
  const [today] = useState(() => new Date());
  const material = useMemo(() => (advisor ? new Map(advisor.material) : null), [advisor]);
  const view = useMemo(() => advisorView(plan, advisor?.priced ?? null, material, today), [plan, advisor, material, today]);
  const step = Math.max(0, STEP_IDS.indexOf((section ?? "choose") as StepId));
  const goStep = (i: number) => go("decide", STEP_IDS[Math.max(0, Math.min(STEP_IDS.length - 1, i))]);

  const unchecked = view.checks.filter((c) => c.severity !== "note").length;
  const stageItems = (id: StageId) => view.items.filter((i) => i.decision.stage === id);
  const openTodos = standingActions(plan).filter((t) => !t.action.done).length;

  const steps: (WizardStep & { heading: string; lead: ReactNode })[] = [
    { id: "choose", title: "How we'll choose", summary: `Needs safe in ${percent(plan.objective.needsSafe)}`, heading: "What \"best\" means for you", lead: "Every recommendation follows these rules, so set them first. You can change them any time; recommendations follow." },
    {
      id: "figures",
      title: "Check the figures",
      summary: material ? (unchecked ? `${unchecked} to resolve` : "All checked") : undefined,
      heading: "Are the figures right?",
      lead: "Advice is only as good as what it rests on. Anything that doesn't add up, or moves the answer and hasn't been checked in the last year, holds up the decisions that rest on it.",
    },
    ...STAGES.map((s) => {
      const items = stageItems(s.id);
      const decided = items.filter((i) => i.status.record && !i.status.revisit.length).length;
      return { id: s.id, title: s.title, summary: items.length ? `${decided} of ${items.length} decided` : "Nothing to decide", heading: s.heading, lead: s.lead };
    }),
    { id: "journal", title: "Decisions and to-dos", summary: `${openTodos} open`, heading: "What you decided, and what to do", lead: "Tick things off as you do them. Check-ins bring back anything still open, and any decision worth another look." },
  ];

  const s = steps[step];
  const id = STEP_IDS[step];
  let body: ReactNode;
  if (id === "choose") body = <ChooseStep plan={plan} update={update} needsNow={result.odds.needsLast} />;
  else if (id === "figures") body = <FiguresStep plan={plan} update={update} go={go} checks={view.checks} material={material} today={today} />;
  else if (id === "journal") body = <JournalStep plan={plan} update={update} />;
  else
    body = (
      <>
        <StageStep items={stageItems(id)} plan={plan} update={update} go={go} empty={EMPTY[id]} />
        {id === "withdrawals" && <TaxYears plan={plan} today={today} />}
      </>
    );

  return (
    <div className="dc">
      <Wizard
        title="Decisions"
        intro="The decisions a good advisor would walk you through, in the order they depend on each other. Each option is priced on your plan, one is recommended with its reasons, and nothing is recorded until both of you agree."
        steps={steps}
        current={step}
        reached={steps.length - 1}
        onStep={goStep}
        onExit={() => go("overview")}
        exitLabel="Close"
        heading={s.heading}
        lead={s.lead}
        next={step === steps.length - 1 ? { label: "Back to Overview", onClick: () => go("overview") } : { label: `Next: ${steps[step + 1].title}`, onClick: () => goStep(step + 1) }}
      >
        {body}
      </Wizard>
    </div>
  );
}
