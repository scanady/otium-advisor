import type { UpdatePlan } from "../App";
import { Field, NumberField } from "../components/fields";
import type { LegacyMode, Plan } from "../plan";
import { useDeferredValue, useMemo, type ReactNode } from "react";
import { Delta } from "../components/answer";
import { NumberField } from "../components/fields";
import { MAX_RUNS, project } from "../engine";
import { money, moneyShort, percent, points, signed } from "../format";
import { ASSUMPTION_PRESETS, type Assumptions, type LegacyMode, type Plan } from "../plan";
import type { PageProps } from "./types";
import "./AssumptionsPage.css";

interface Props {
  plan: Plan;
  update: UpdatePlan;
type Key = keyof Assumptions;

/** One decimal only when it matters: 5% and 6.5%. */
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

function matchingPreset(a: Assumptions) {
  return ASSUMPTION_PRESETS.find((p) => (Object.keys(p.values) as (keyof typeof p.values)[]).every((k) => same(p.values[k], a[k])));
}

const LEGACY: { mode: LegacyMode; title: string; body: string }[] = [
  { mode: "preserve", title: "Live off returns", body: "Spend only what the money earns. The full nest egg passes to the next generation, in today's dollars." },
  { mode: "target", title: "Leave a set amount", body: "Spend down, but keep a chosen amount for heirs or causes at the end of the plan." },
  { mode: "spend", title: "Spend it all", body: "Use everything by the end of the plan. The smallest nest egg, and no margin past the last year." },
interface FieldSpec {
  key: Key;
  label: string;
  /** Change that makes this number worse, in fraction points. Null when the number doesn't touch any result. */
  worse: number | null;
  min: number;
  max: number;
}

const FIELDS: FieldSpec[] = [
  { key: "returnBefore", label: "Return while saving", worse: -0.01, min: -0.05, max: 0.15 },
  { key: "returnAfter", label: "Return in freedom", worse: -0.01, min: -0.05, max: 0.15 },
  { key: "volatilityBefore", label: "Swings while saving", worse: 0.01, min: 0, max: 0.5 },
  { key: "volatilityAfter", label: "Swings in freedom", worse: 0.01, min: 0, max: 0.5 },
  { key: "inflation", label: "Inflation", worse: null, min: 0, max: 0.15 },
  { key: "withdrawalTax", label: "Tax on withdrawals", worse: 0.01, min: 0, max: 0.6 },
];

export function AssumptionsPage({ plan, update }: Props) {
function explanation(key: Key, a: Assumptions): string {
  switch (key) {
    case "returnBefore":
      return `Average yearly growth of your investments before freedom, after inflation. ${pct(a.returnBefore)} here is about ${pct((1 + a.returnBefore) * (1 + a.inflation) - 1)} before inflation.`;
    case "returnAfter":
      return `Average yearly growth once you're drawing the money down. It is usually lower than while saving because most people hold safer investments by then. About ${pct((1 + a.returnAfter) * (1 + a.inflation) - 1)} before inflation.`;
    case "volatilityBefore":
      return `How far a typical year strays from the average. At ${pct(a.volatilityBefore)}, about two years in three land within ${pct(a.volatilityBefore)} of it. This doesn't move the steady projection; it widens the range of outcomes.`;
    case "volatilityAfter":
      return `The same, once you're withdrawing. Bad years early in freedom hurt most, because you're selling while prices are down. This is what turns "money lasts" into a percentage.`;
    case "inflation":
      return "Only converts between today's dollars and future dollars. Every figure in the plan is in today's dollars, so changing it doesn't change what you can afford.";
    case "withdrawalTax":
      return "The share of each withdrawal from savings that goes to tax. Income such as Social Security is treated as already after tax. One flat rate is a stand-in; a tax advisor can replace it with a real withdrawal order.";
  }
}

interface Snap {
  funded: number;
  lasts: number;
  monthly: number | null;
}

const snap = (p: Plan): Snap => {
  const r = project(p, { runs: 300, skipEarliest: true });
  return { funded: r.fundedRatio, lasts: r.odds.lasts, monthly: r.requiredMonthly };
};

interface Sensitivity {
  funded: number;
  lasts: number;
  monthly: number | null;
}

/** How much each assumption moves the answers if it turns out one point worse. */
function sensitivities(plan: Plan): Partial<Record<Key, Sensitivity>> {
  const base = snap(plan);
  const out: Partial<Record<Key, Sensitivity>> = {};
  for (const f of FIELDS) {
    if (f.worse === null) continue;
    const s = snap({ ...plan, assumptions: { ...plan.assumptions, [f.key]: plan.assumptions[f.key] + f.worse } });
    out[f.key] = {
      funded: (s.funded - base.funded) * 100,
      lasts: (s.lasts - base.lasts) * 100,
      monthly: s.monthly !== null && base.monthly !== null ? s.monthly - base.monthly : null,
    };
  }
  return out;
}

function SensItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="as-sens__item">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Sens({ field, s, stale }: { field: FieldSpec; s: Sensitivity | undefined; stale: boolean }) {
  if (field.worse === null) {
    return <p className="note">Changing this moves none of the results above. It only changes the future-dollar figures on Year by year.</p>;
  }
  const dir = field.worse > 0 ? "higher" : "lower";
  const unit = `${Math.round(Math.abs(field.worse) * 100)} point ${dir}`;
  if (!s) return <p className="note">Working out what a {unit} number would change…</p>;
  const none = <span className="grey">no change</span>;
  return (
    <div className={`as-sens${stale ? " is-stale" : ""}`}>
      <p className="as-sens__title">If this is {unit}</p>
      <dl>
        <SensItem label="Funded">{Math.abs(s.funded) < 0.5 ? none : <Delta value={s.funded} format={points} better="up" />}</SensItem>
        <SensItem label="Chance money lasts">{Math.abs(s.lasts) < 0.5 ? none : <Delta value={s.lasts} format={points} better="up" />}</SensItem>
        <SensItem label="Saving needed">
          {s.monthly === null || Math.abs(s.monthly) < 0.5 ? none : <Delta value={s.monthly} format={(n) => `${signed(n)}/mo`} better="down" />}
        </SensItem>
      </dl>
    </div>
  );
}

const LEGACY: { mode: LegacyMode; title: string; text: string }[] = [
  {
    mode: "preserve",
    title: "Live off the returns",
    text: "Spend what the money earns and leave the nest egg you retire with untouched, in today's dollars. The safest for your heirs and the most expensive for you.",
  },
  {
    mode: "target",
    title: "Leave a set amount",
    text: "Plan to end with an amount you choose, in today's dollars. Everything above it is yours to spend.",
  },
  {
    mode: "spend",
    title: "Spend it all",
    text: "Plan to end at zero by the last age in the plan. The smallest nest egg needed, with no cushion if you live longer or markets disappoint.",
  },
];

export function AssumptionsPage({ plan, result, update, go }: PageProps) {
  const a = plan.assumptions;
  const setA = (patch: Partial<Plan["assumptions"]>) => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...patch } }));
  const preset = matchingPreset(a);
  const middle = ASSUMPTION_PRESETS[1].values;

  const deferred = useDeferredValue(plan);
  const sens = useMemo(() => sensitivities(deferred), [deferred]);
  const stale = deferred !== plan;

  // What each legacy choice asks of the nest egg, on today's other assumptions.
  const needed = useMemo(() => {
    const out = {} as Record<LegacyMode, number>;
    for (const l of LEGACY) out[l.mode] = project({ ...deferred, legacy: { ...deferred.legacy, mode: l.mode } }, { runs: 0, skipEarliest: true }).requirement.nestEgg;
    return out;
  }, [deferred]);

  const setAssumption = (key: Key, value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));
  const lastAge = Math.max(...plan.people.map((p) => p.lifeExpectancy));

  const rowOf = (v: Pick<Assumptions, "returnBefore" | "returnAfter" | "volatilityBefore" | "volatilityAfter" | "inflation">) => (
    <span className="as-vals">
      <span>
        <i>Return, saving</i>
        <b className="num">{pct(v.returnBefore)}</b>
      </span>
      <span>
        <i>Return, freedom</i>
        <b className="num">{pct(v.returnAfter)}</b>
      </span>
      <span>
        <i>Swings</i>
        <b className="num">
          {pct(v.volatilityBefore)} / {pct(v.volatilityAfter)}
        </b>
      </span>
      <span>
        <i>Inflation</i>
        <b className="num">{pct(v.inflation)}</b>
      </span>
    </span>
  );

  return (
    <div className="page">
      <header className="page__head">
        <h1>Assumptions</h1>
        <p className="page__lede">The few numbers everything else rests on. Change one and the summary above shows what it moves.</p>
    <div className="stack as">
      <header className="page-head">
        <h1>The few numbers everything rests on</h1>
        <p>
          Nobody knows what markets or prices will do, so every plan leans on a handful of guesses. The defaults are the Middle preset: moderate returns and typical swings. Change one and the sensitivity beside it
          shows how much that guess matters; the bar above shows what it did to your plan.
        </p>
      </header>

      <section className="card">
        <div className="card__head">
          <h2>Legacy</h2>
      <section className="sec" aria-labelledby="as-presets">
        <div className="sec__head">
          <h2 className="sec__title" id="as-presets">
            Start from a preset
          </h2>
          <span className="sec__aside">{preset ? `Your plan is on ${preset.label}` : "Your plan is on Custom numbers"}</span>
        </div>
        <div className="choice-group" role="radiogroup" aria-label="Legacy">
          {LEGACY.map((o) => (
            <label key={o.mode} className={`choice${plan.legacy.mode === o.mode ? " is-selected" : ""}`}>
              <input
                type="radio"
                name="legacy"
                value={o.mode}
                checked={plan.legacy.mode === o.mode}
                onChange={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: o.mode } }))}
              />
              <span className="choice__title">{o.title}</span>
              <span className="choice__body">{o.body}</span>
            </label>
        <div className="as-choices" role="radiogroup" aria-label="Assumption preset">
          {ASSUMPTION_PRESETS.map((pr) => (
            <button
              key={pr.id}
              type="button"
              role="radio"
              aria-checked={preset?.id === pr.id}
              className="as-choice as-choice--preset"
              onClick={() => update((p) => ({ ...p, assumptions: { ...pr.values, withdrawalTax: p.assumptions.withdrawalTax } }))}
            >
              <span className="as-dot" aria-hidden />
              <span className="as-choice__main">
                <b>
                  {pr.label}
                  {pr.id === "middle" && <small> · default</small>}
                </b>
                <span className="as-choice__text">{pr.summary}</span>
              </span>
              {rowOf(pr.values)}
            </button>
          ))}
          {!preset && (
            <button type="button" role="radio" aria-checked className="as-choice as-choice--preset" disabled>
              <span className="as-dot" aria-hidden />
              <span className="as-choice__main">
                <b>Custom</b>
                <span className="as-choice__text">Your own numbers, set below. Choosing a preset replaces them (tax on withdrawals stays as it is).</span>
              </span>
              {rowOf(a)}
            </button>
          )}
        </div>
        <p className="note as-note">Swings are shown as while saving / in freedom. Returns are after inflation; tax on withdrawals is set separately below.</p>
      </section>

      <section className="sec" aria-labelledby="as-fields">
        <div className="sec__head">
          <h2 className="sec__title" id="as-fields">
            The six numbers <small>and what each one is worth</small>
          </h2>
          <span className="sec__aside">Sensitivity is measured on your plan as it stands, 300 market histories each</span>
        </div>
        <div className="as-rows">
          {FIELDS.map((f) => {
            const dflt = f.key === "withdrawalTax" ? null : middle[f.key as keyof typeof middle];
            return (
              <div className="as-row" key={f.key}>
                <div className="as-row__what">
                  <h3>{f.label}</h3>
                  <p className="comment">{explanation(f.key, a)}</p>
                  {f.key === "withdrawalTax" && (
                    <button type="button" className="link" onClick={() => go("next")}>
                      Who can turn this into a real strategy
                    </button>
                  )}
                </div>
                <div className="as-row__input">
                  <NumberField kind="percent" label={`${f.label}, percent`} value={a[f.key]} min={f.min} max={f.max} onChange={(n) => setAssumption(f.key, n)} width="8rem" />
                  {dflt !== null && !same(dflt, a[f.key]) ? (
                    <button type="button" className="link as-row__reset" onClick={() => setAssumption(f.key, dflt)}>
                      Use Middle’s {pct(dflt)}
                    </button>
                  ) : dflt !== null ? (
                    <span className="note">Same as Middle</span>
                  ) : (
                    <span className="note">Not in any preset</span>
                  )}
                </div>
                <div className="as-row__sens">
                  <Sens field={f} s={sens[f.key]} stale={stale} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="sec" aria-labelledby="as-legacy">
        <div className="sec__head">
          <h2 className="sec__title" id="as-legacy">
            What you want left at the end
          </h2>
          <span className="sec__aside">Plan runs to age {lastAge}, the later of your two life expectancies</span>
        </div>
        <div className="as-choices" role="radiogroup" aria-label="What to leave behind">
          {LEGACY.map((l) => {
            const on = plan.legacy.mode === l.mode;
            return (
              <button
                key={l.mode}
                type="button"
                role="radio"
                aria-checked={on}
                className="as-choice as-choice--legacy"
                onClick={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: l.mode } }))}
              >
                <span className="as-dot" aria-hidden />
                <span className="as-choice__main">
                  <b>{l.title}</b>
                  <span className="as-choice__text">{l.text}</span>
                </span>
                <span className="as-figure">
                  <i>Nest egg needed at freedom</i>
                  <b className="num">{moneyShort(needed[l.mode])}</b>
                </span>
              </button>
            );
          })}
        </div>
        {plan.legacy.mode === "target" && (
          <Field label="Amount to leave, in today's dollars">
            <NumberField kind="money" label="Legacy amount" value={plan.legacy.target} min={0} width="11rem" onChange={(target) => update((p) => ({ ...p, legacy: { ...p.legacy, target } }))} />
          </Field>
          <div className="as-target">
            <label className="as-target__field">
              <span>Amount to leave, in today's dollars</span>
              <NumberField kind="money" label="Amount to leave" value={plan.legacy.target} min={0} onChange={(n) => update((p) => ({ ...p, legacy: { ...p.legacy, target: n } }))} width="11rem" />
            </label>
          </div>
        )}
        <p className="comment as-legacy-comment">
          {plan.legacy.mode === "spend" ? (
            <>
              You're planning to end at zero. In <b>{percent(result.odds.lasts)}</b> of the {MAX_RUNS.toLocaleString("en-US")} market histories the money lasts, but anything left is incidental.
            </>
          ) : (
            <>
              You'd retire with a nest egg of <b>{money(result.requirement.nestEgg)}</b>, and plan to leave{" "}
              <b>{money(plan.legacy.mode === "target" ? plan.legacy.target : result.requirement.nestEgg)}</b> in today's dollars. In <b>{percent(result.odds.legacy)}</b> of {MAX_RUNS.toLocaleString("en-US")} market
              histories you still have that much at the end.
            </>
          )}{" "}
          An estate attorney makes sure what you leave reaches the people you mean it for, in the least costly way.{" "}
          <button type="button" className="link" onClick={() => go("next")}>
            See next steps
          </button>
        </p>
      </section>

      <section className="card">
        <div className="card__head">
          <h2>Markets and taxes</h2>
        </div>
        <div className="assumption-grid">
          <Field label="Return while saving" hint="After inflation, averaged over many years. Lower is more cautious.">
            <NumberField kind="percent" label="Return while saving" value={a.returnBefore} min={-0.05} max={0.15} width="6rem" onChange={(returnBefore) => setA({ returnBefore })} />
          </Field>
          <Field label="Return in freedom" hint="After inflation. Often set lower than while saving, since the mix usually gets safer once you draw on it.">
            <NumberField kind="percent" label="Return in freedom" value={a.returnAfter} min={-0.05} max={0.15} width="6rem" onChange={(returnAfter) => setA({ returnAfter })} />
          </Field>
          <Field label="Inflation" hint="Only converts today's dollars into future dollars for display. The plan itself is in today's dollars.">
            <NumberField kind="percent" label="Inflation" value={a.inflation} min={0} max={0.15} width="6rem" onChange={(inflation) => setA({ inflation })} />
          </Field>
          <Field label="Tax on withdrawals" hint="One blended rate across traditional (taxed), Roth (untaxed) and brokerage money.">
            <NumberField kind="percent" label="Tax on withdrawals" value={a.withdrawalTax} min={0} max={0.6} width="6rem" onChange={(withdrawalTax) => setA({ withdrawalTax })} />
          </Field>
      <section className="sec" aria-labelledby="as-how">
        <div className="sec__head">
          <h2 className="sec__title" id="as-how">
            How the plan works
          </h2>
        </div>
        <dl className="as-how">
          <div>
            <dt>The steady projection</dt>
            <dd>
              Month by month, your savings grow at the average return, you add your monthly saving until freedom, and pay for each goal when it falls due. Everything is in today's dollars, so a figure for 2050
              means what it would buy today. This path gives the funded percentage, the nest egg needed and the saving needed.
            </dd>
          </div>
          <div>
            <dt>Market histories</dt>
            <dd>
              Real markets don't move in a straight line. The chance the money lasts comes from replaying your plan through {MAX_RUNS.toLocaleString("en-US")} made-up market histories: each month's return is drawn at random
              around your average, with the swings you chose. Every plan, and every what-if, is run through the same histories, so a difference between two plans comes from the plans and not from luck.
            </dd>
          </div>
          <div>
            <dt>Needs, wants and wishes</dt>
            <dd>
              The nest egg is built in layers: needs first, then wants, then wishes. "Funded" asks how many layers today's path pays for, and the odds are checked for needs alone as well as for everything.
            </dd>
          </div>
          <div>
            <dt>Money out and money in</dt>
            <dd>
              Income such as Social Security is treated as already after tax and reduces what you draw. What you do draw from savings is taxed at the flat rate above. If income exceeds spending in a month, the surplus is
              reinvested untaxed.
            </dd>
          </div>
          <div>
            <dt>What isn't modelled</dt>
            <dd>
              Separate accounts and required withdrawals, tax law changes, tax on Social Security, healthcare costs rising faster than inflation, a surviving partner's reduced benefits, selling or downsizing a home,
              investment fees, and years of unusually high or low inflation. A fee-only planner can test the ones that matter for you.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
