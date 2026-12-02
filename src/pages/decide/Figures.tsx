import { Check as CheckIcon, CircleAlert, Info } from "lucide-react";
import { useMemo } from "react";
import { NumberField, Segmented, WhenPicker } from "../../components/fields";
import { FIGURE_KIND_LABEL, figureStatus, isoDay, type Check, type Figure } from "../../figures";
import { estimate, money, percent } from "../../format";
import type { Plan, Residence, SourceKind } from "../../plan";
import { STATES, stateRules } from "../../states";
import { taxTable } from "../../tax";
import { taxPlan } from "../../taxplan";
import type { PageProps } from "../types";

const SEVERITY_LABEL: Record<Check["severity"], string> = { fix: "Fix", check: "Check", note: "Note" };

export function CheckList({ checks, go }: { checks: Check[]; go: PageProps["go"] }) {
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

export function FigureRow({ fig, plan, update, pts, today, onConfirm }: { fig: Figure; plan: Plan; update: PageProps["update"]; pts: number | undefined; today: Date; onConfirm?: () => void }) {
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
        {money(fig.value)}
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
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => {
              set(source?.kind ?? "estimate", isoDay(today));
              onConfirm?.();
            }}
          >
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
export function TaxSettings({ plan, update }: { plan: Plan; update: PageProps["update"] }) {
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
export function TaxYears({ plan, today }: { plan: Plan; today: Date }) {
  const tp = useMemo(() => taxPlan(plan, today), [plan, today]);
  const rows = tp.years.filter((y) => y.fromPreTax + y.fromTaxable + y.fromCash + y.fromRoth + y.fromHsa + y.converted + y.federal > 0);
  if (!rows.length) return null;
  return (
    <details className="dc-more dc-taxyears">
      <summary>
        Year by year as the plan stands: {percent(tp.effectiveRate)} of withdrawals go to tax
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
                <td>{estimate(y.income)}</td>
                <td>{estimate(y.fromPreTax)}</td>
                <td>{y.rmd > 0 ? estimate(y.rmd) : "–"}</td>
                <td>{y.converted > 0 ? estimate(y.converted) : "–"}</td>
                <td>{estimate(y.fromTaxable + y.fromCash + y.fromRoth + y.fromHsa)}</td>
                <td>{estimate(y.federal)}</td>
                <td>{y.state > 0 ? estimate(y.state) : "–"}</td>
                <td>{y.irmaa > 0 ? estimate(y.irmaa) : "–"}</td>
                <td>{y.penalty > 0 ? estimate(y.penalty) : "–"}</td>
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
