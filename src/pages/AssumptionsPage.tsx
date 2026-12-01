import { taxPlan } from "../taxplan";
import { useDeferredValue, useMemo, type ReactNode } from "react";
import { Delta } from "../components/answer";
import { NumberField, Segmented } from "../components/fields";
import { RadioGroup } from "../components/RadioGroup";
import { LEVER_RUNS, MAX_RUNS, project } from "../engine";
import { count, money, percent, points, rate, signed } from "../format";
import { ASSUMPTION_PRESETS, DEFAULT_FEES, DEFAULT_GAINS_TAX, DEFAULT_INVESTING, type Assumptions, type LegacyMode, type Plan } from "../plan";
import type { PageProps } from "./types";
import { setSavings, switchDetail } from "../accounts";
import { HeirsRateField, HomeStateField } from "../components/TaxBasics";
import { suggestedMaxSaving } from "../derive";
import { BASE_STOCKS, freedomMarkets } from "../investing";
import { matchingPreset, sameNumber } from "../presets";
import "./AssumptionsPage.css";

type Key = Exclude<keyof Assumptions, "withdrawalTaxAuto">;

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
  { key: "gainsTax", label: "Tax on gains when you sell", worse: 0.05, min: 0, max: 0.5 },
  { key: "fees", label: "Investment and advice fees", worse: 0.0075, min: 0, max: 0.05 },
];

function explanation(key: Key, a: Assumptions): string {
  switch (key) {
    case "returnBefore":
      return `Typical yearly growth of your investments before freedom, after inflation: the median year over a long run, so half of market histories do better and half worse. ${rate(a.returnBefore)} here is about ${rate((1 + a.returnBefore) * (1 + a.inflation) - 1)} before inflation.`;
    case "returnAfter":
      return `Typical (median) yearly growth once you're drawing the money down. It is usually lower than while saving because most people hold safer investments by then. About ${rate((1 + a.returnAfter) * (1 + a.inflation) - 1)} before inflation.`;
    case "volatilityBefore":
      return `How far a typical year strays from the average. At ${rate(a.volatilityBefore)}, about two years in three land within ${rate(a.volatilityBefore)} of it. This doesn't move the steady projection; it widens the range of outcomes.`;
    case "volatilityAfter":
      return `The same, once you're withdrawing. Bad years early in freedom hurt most, because you're selling while prices are down. This is what turns "everything funded" into a share of market histories.`;
    case "inflation":
      return "Only converts between today's dollars and future dollars. Every figure in the plan is in today's dollars, so changing it doesn't change what you can afford.";
    case "withdrawalTax":
      return "The share of each withdrawal from savings that goes to tax. Worked out year by year from your accounts, income and strategy: federal brackets, tax on Social Security, required withdrawals, Medicare's income-related premiums, any early-withdrawal penalty and your state's rate. Type your own to override it.";
    case "gainsTax":
      return "Tax on the gain when you sell a property, business or other asset, after selling costs. 15% is the federal long-term rate for most households; add your state's rate. Up to $250,000 of gain each ($500,000 for a couple) on the home you live in is tax-free.";
    case "fees":
      return `Fund expense ratios plus any advisor fee charged as a percentage of your assets. A 1% advisory fee is common; low-cost index funds can be under 0.1%. The returns above are before fees, and the plan subtracts ${rate(a.fees)} a year from your balance.`;
  }
}

interface Snap {
  funded: number;
  lasts: number;
  monthly: number | null;
}

const snap = (p: Plan, today: Date): Snap => {
  const r = project(p, { runs: LEVER_RUNS, skipEarliest: true, today });
  return { funded: r.fundedRatio, lasts: r.odds.lasts, monthly: r.requiredMonthly };
};

interface Sensitivity {
  funded: number;
  lasts: number;
  monthly: number | null;
}

/** How much each assumption moves the answers if it turns out one point worse. */
function sensitivities(plan: Plan, today: Date): Partial<Record<Key, Sensitivity>> {
  const base = snap(plan, today);
  // The worked-out tax doesn't read the typed rate, so its sensitivity compares a flat rate with one a point higher.
  const flat = { ...plan, assumptions: { ...plan.assumptions, withdrawalTaxAuto: false } };
  const out: Partial<Record<Key, Sensitivity>> = {};
  for (const f of FIELDS) {
    if (f.worse === null) continue;
    const from = f.key === "withdrawalTax" ? flat : plan;
    const b = f.key === "withdrawalTax" ? snap(flat, today) : base;
    const s = snap({ ...from, assumptions: { ...from.assumptions, [f.key]: from.assumptions[f.key] + f.worse } }, today);
    out[f.key] = {
      funded: (s.funded - b.funded) * 100,
      lasts: (s.lasts - b.lasts) * 100,
      monthly: s.monthly !== null && b.monthly !== null ? s.monthly - b.monthly : null,
    };
  }
  return out;
}

function Sens({ field, s, stale, scale }: { field: FieldSpec; s: Sensitivity | undefined; stale: boolean; scale: number }) {
  if (field.worse === null) {
    return <p className="note">Changing this moves none of the results above. It only changes the future-dollar figures on Year by year.</p>;
  }
  const dir = field.worse > 0 ? "higher" : "lower";
  const size = Math.round(Math.abs(field.worse) * 10000) / 100;
  const unit = `${size} ${size === 1 ? "point" : "points"} ${dir}`;
  const eg = field.key === "fees" ? " (e.g. a 1% advisor)" : "";
  if (!s) return <p className="note">Working out what a {unit} number would change…</p>;
  const pills: ReactNode[] = [];
  if (Math.abs(s.funded) >= 0.5) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.funded} format={points} better="up" />
        <small>funded</small>
      </span>,
    );
  }
  if (Math.abs(s.lasts) >= 0.5) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.lasts} format={points} better="up" />
        <small>everything funded</small>
      </span>,
    );
  }
  if (s.monthly !== null && Math.abs(s.monthly) >= 0.5) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.monthly} format={(n) => `${signed(n)}/mo`} better="down" />
        <small>saving needed</small>
      </span>,
    );
  }
  return (
    <div className={`as-sens${stale ? " is-stale" : ""}`}>
      <p className="as-sens__title">
        If this is {unit}
        {eg}:
      </p>
      {pills.length === 0 ? (
        <p className="as-sens__none">No change to any result</p>
      ) : (
        <div className="as-sens__pills">
          {pills.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      )}
      {Math.abs(s.funded) >= 0.5 && (
        <span className="as-meter" aria-hidden>
          <i style={{ width: `${Math.min(100, (Math.abs(s.funded) / scale) * 100)}%` }} />
        </span>
      )}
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

export function AssumptionsPage({ plan, result, update, go, today }: PageProps) {
  const a = plan.assumptions;
  const taxEstimate = useMemo(() => taxPlan(plan, today).effectiveRate, [plan, today]);
  const preset = matchingPreset(a);
  const middle = ASSUMPTION_PRESETS[1].values;
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const mix = freedomMarkets(plan);
  const suggestedMax = useMemo(() => suggestedMaxSaving(plan, today), [plan, today]);

  const deferred = useDeferredValue(plan);
  const sens = useMemo(() => sensitivities(deferred, today), [deferred, today]);
  const stale = deferred !== plan;

  // What each legacy choice asks of the nest egg, on today's other assumptions.
  const needed = useMemo(() => {
    const out = {} as Record<LegacyMode, number>;
    for (const l of LEGACY) out[l.mode] = project({ ...deferred, legacy: { ...deferred.legacy, mode: l.mode } }, { runs: 0, skipEarliest: true, today }).requirement.nestEgg;
    return out;
  }, [deferred, today]);
  // The biggest swing in funding, so each row's meter reads against the others.
  const scale = Math.max(1, ...Object.values(sens).map((s) => Math.abs(s.funded)));

  const setAssumption = (key: Key, value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));
  const lastAge = Math.max(...plan.people.map((p) => p.lifeExpectancy));

  const rowOf = (v: Pick<Assumptions, "returnBefore" | "returnAfter" | "volatilityBefore" | "volatilityAfter" | "inflation">) => (
    <span className="as-vals">
      <span>
        <i>Return, saving</i>
        <b className="num">{rate(v.returnBefore)}</b>
      </span>
      <span>
        <i>Return, freedom</i>
        <b className="num">{rate(v.returnAfter)}</b>
      </span>
      <span>
        <i>Swings</i>
        <b className="num">
          {rate(v.volatilityBefore)} / {rate(v.volatilityAfter)}
        </b>
      </span>
      <span>
        <i>Inflation</i>
        <b className="num">{rate(v.inflation)}</b>
      </span>
    </span>
  );

  return (
    <div className="stack as">
      <header className="page-head">
        <h1>The few numbers everything rests on</h1>
        <p>Nobody knows what markets or prices will do, so every plan leans on a handful of guesses. Change one and see how much it matters to yours.</p>
      </header>

      <section className="sec" aria-labelledby="as-presets">
        <div className="sec__head">
          <h2 className="sec__title" id="as-presets">
            Start from a preset
          </h2>
          <span className="sec__aside">{preset ? `Your plan is on ${preset.label}` : "Your plan is on Custom numbers"}</span>
        </div>
        <RadioGroup className="as-cards" label="Assumption preset">
          {ASSUMPTION_PRESETS.map((pr) => (
            <button
              key={pr.id}
              type="button"
              role="radio"
              aria-checked={preset?.id === pr.id}
              className="as-card"
              onClick={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }))}
            >
              <span className="as-card__top">
                <b className="as-card__title">{pr.label}</b>
                {pr.id === "middle" && <span className="tag tag--need">Default</span>}
                <span className="as-dot" aria-hidden />
              </span>
              <span className="as-card__text">{pr.summary}</span>
              {rowOf(pr.values)}
            </button>
          ))}
          {!preset && (
            <button type="button" role="radio" aria-checked className="as-card as-card--custom" disabled>
              <span className="as-card__top">
                <b className="as-card__title">Custom</b>
                <span className="as-dot" aria-hidden />
              </span>
              <span className="as-card__text">Your own numbers, set below. Choosing a preset replaces them (fees and tax on withdrawals stay as they are).</span>
              {rowOf(a)}
            </button>
          )}
        </RadioGroup>
        <p className="note as-note">Swings are shown as while saving / in freedom. Returns are after inflation and before fees; fees and tax on withdrawals are set separately below.</p>
      </section>

      <section className="sec" aria-labelledby="as-fields">
        <div className="sec__head">
          <h2 className="sec__title" id="as-fields">
            The seven numbers <small>and what each one is worth</small>
          </h2>
          <span className="sec__aside">Each sensitivity is measured on your plan as it stands, {count(LEVER_RUNS)} market histories each</span>
        </div>
        <div className="as-rows">
          {FIELDS.map((f) => {
            const dflt = f.key === "withdrawalTax" ? null : f.key === "fees" ? DEFAULT_FEES : f.key === "gainsTax" ? DEFAULT_GAINS_TAX : middle[f.key as keyof typeof middle];
            return (
              <div className="as-row" key={f.key}>
                <div className="as-row__what">
                  <h3>{f.label}</h3>
                  <p className="comment">{explanation(f.key, a)}</p>
                  {f.key === "withdrawalTax" && (
                    <button type="button" className="link" onClick={() => go("decide", "withdrawals")}>
                      Choose how you draw and convert
                    </button>
                  )}
                </div>
                <div className="as-row__input">
                  <NumberField kind="percent" label={`${f.label}, percent`} value={a[f.key]} min={f.min} max={f.max} onChange={(n) => setAssumption(f.key, n)} width="8rem" />
                  {dflt !== null && !sameNumber(dflt, a[f.key]) ? (
                    <button type="button" className="link as-row__reset" onClick={() => setAssumption(f.key, dflt)}>
                      {f.key === "fees" || f.key === "gainsTax" ? `Use the default ${rate(dflt)}` : `Use Middle’s ${rate(dflt)}`}
                    </button>
                  ) : dflt !== null ? (
                    <span className="as-same">{f.key === "fees" || f.key === "gainsTax" ? "Same as the default" : "Same as Middle"}</span>
                  ) : f.key === "withdrawalTax" ? (
                    a.withdrawalTaxAuto ? (
                      <span className="as-same">Worked out year by year</span>
                    ) : (
                      <button type="button" className="link as-row__reset" onClick={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, withdrawalTaxAuto: true } }))}>
                        Use the worked-out {rate(taxEstimate)}
                      </button>
                    )
                  ) : (
                    <span className="as-same">Not in any preset</span>
                  )}
                </div>
                <div className="as-row__sens">
                  <Sens field={f} s={sens[f.key]} stale={stale} scale={scale} />
                  {f.key === "fees" && feeCost !== undefined && (
                    <p className="as-fees-cost">
                      At {rate(a.fees)}, fees cost you about <b className="num">{money(Math.abs(feeCost))}</b> a year on average in freedom.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="sec" aria-labelledby="as-choices">
        <div className="sec__head">
          <h2 className="sec__title" id="as-choices">
            Choices beside the numbers
          </h2>
          <span className="sec__aside">Each one changes your results; say so if the plan has it wrong</span>
        </div>
        <div className="as-rows">
          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>Stocks and bonds in freedom</h3>
              <p className="comment">
                The share held in stocks once you've stopped working, the rest in bonds. The freedom return and swings above describe {percent(BASE_STOCKS)} stocks; another mix moves them by the stock premium.
              </p>
            </div>
            <div className="as-row__input">
              <NumberField kind="percent" label="Share in stocks in freedom" value={plan.investing.stocksAfter} min={0} max={1} onChange={(stocksAfter) => update((p) => ({ ...p, investing: { ...p.investing, stocksAfter } }))} width="8rem" />
              <span className="note">
                {percent(1 - plan.investing.stocksAfter)} bonds. About {rate(mix.ret)} a year after inflation, swinging about {rate(mix.swing)} in a typical year.
              </span>
              {!sameNumber(plan.investing.stocksAfter, DEFAULT_INVESTING.stocksAfter) && (
                <button type="button" className="link as-row__reset" onClick={() => update((p) => ({ ...p, investing: { ...p.investing, stocksAfter: DEFAULT_INVESTING.stocksAfter } }))}>
                  Use {percent(DEFAULT_INVESTING.stocksAfter)} stocks
                </button>
              )}
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>Where you live</h3>
              <p className="comment">State income tax and estate tax follow the state you live in. Your home's state under Assets answers it; otherwise choose it here.</p>
            </div>
            <div className="as-row__input">
              <HomeStateField plan={plan} update={update} />
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>Spending after a bad run</h3>
              <p className="comment">A guardrail: in a year that starts with savings well behind where the plan expected, wants and wishes are trimmed until they recover. Needs are never touched.</p>
            </div>
            <div className="as-row__input">
              <Segmented
                label="Spending guardrail"
                value={plan.investing.guardrail ? "on" : "off"}
                options={[
                  { value: "off", label: "Spend as planned" },
                  { value: "on", label: "Trim after a bad run" },
                ]}
                onChange={(v) => update((p) => ({ ...p, investing: { ...p.investing, guardrail: v === "on" ? (p.investing.guardrail ?? { behind: 0.2, cut: 0.1 }) : null } }))}
              />
              {plan.investing.guardrail && (
                <>
                  <label className="as-inline">
                    <span>Trim when savings are behind by more than</span>
                    <NumberField kind="percent" label="Guardrail: behind the plan by" value={plan.investing.guardrail.behind} min={0.05} max={0.6} width="6rem" onChange={(behind) => update((p) => ({ ...p, investing: { ...p.investing, guardrail: p.investing.guardrail && { ...p.investing.guardrail, behind } } }))} />
                  </label>
                  <label className="as-inline">
                    <span>Trim wants and wishes by</span>
                    <NumberField kind="percent" label="Guardrail: cut" value={plan.investing.guardrail.cut} min={0.05} max={0.5} width="6rem" onChange={(cut) => update((p) => ({ ...p, investing: { ...p.investing, guardrail: p.investing.guardrail && { ...p.investing.guardrail, cut } } }))} />
                  </label>
                </>
              )}
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>What your heirs pay</h3>
              <p className="comment">This decides whether Roth conversions help them, and what inherited pre-tax accounts are worth after tax.</p>
            </div>
            <div className="as-row__input">
              <HeirsRateField plan={plan} update={update} />
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>The most you could save a month</h3>
              <p className="comment">The advisor won't recommend saving more than this. Without your own figure it's your saving today plus a fifth of your take-home pay.</p>
            </div>
            <div className="as-row__input">
              {plan.objective.maxMonthlySaving === null ? (
                <span className="note">Not known yet: add each person's take-home pay on Money, or set an amount.</span>
              ) : (
                <NumberField kind="money" label="Most you could save a month" value={plan.objective.maxMonthlySaving} min={0} width="9rem" onChange={(n) => update((p) => ({ ...p, objective: { ...p.objective, maxMonthlySaving: n } }))} />
              )}
              {plan.objective.maxMonthlySavingAuto ? (
                plan.objective.maxMonthlySaving !== null && <span className="as-same">Worked out from take-home pay</span>
              ) : suggestedMax !== null ? (
                <button type="button" className="link as-row__reset" onClick={() => update((p) => ({ ...p, objective: { ...p.objective, maxMonthlySavingAuto: true } }))}>
                  Use {money(suggestedMax)} from take-home pay
                </button>
              ) : (
                <span className="as-same">Set by you</span>
              )}
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>How your savings are taxed</h3>
              <p className="comment">
                {plan.savings.detail === "total"
                  ? "Your savings are one total, so the plan counts all of it as pre-tax: every dollar withdrawn is taxed as ordinary income. That overstates the tax if some is Roth, brokerage or cash."
                  : plan.savings.detail === "groups"
                    ? "Three groups: retirement accounts count as pre-tax, brokerage as taxable and cash as cash. Roth money can't be told apart, so it's counted as pre-tax."
                    : "Each account is taxed by its type: pre-tax, Roth, taxable, cash or HSA."}
              </p>
            </div>
            <div className="as-row__input">
              {plan.savings.detail !== "accounts" ? (
                <button
                  type="button"
                  className="btn btn--line btn--sm"
                  onClick={() => {
                    update((p) => setSavings(p, (s) => switchDetail(s, "accounts")));
                    go("money", "assets");
                  }}
                >
                  Add account detail
                </button>
              ) : (
                <span className="as-same">Entered account by account</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="as-legacy">
        <div className="sec__head">
          <h2 className="sec__title" id="as-legacy">
            What you want left at the end
          </h2>
          <span className="sec__aside">Plan runs to age {lastAge}, the later of your two life expectancies</span>
        </div>
        <RadioGroup className="as-cards" label="What to leave behind">
          {LEGACY.map((l) => {
            const on = plan.legacy.mode === l.mode;
            return (
              <button
                key={l.mode}
                type="button"
                role="radio"
                aria-checked={on}
                className="as-card as-card--legacy"
                onClick={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: l.mode } }))}
              >
                <span className="as-card__top">
                  <b className="as-card__title">{l.title}</b>
                  <span className="as-dot" aria-hidden />
                </span>
                <span className="as-card__text">{l.text}</span>
                <span className="as-figure">
                  <i>Nest egg needed at freedom</i>
                  <b className="num">{money(needed[l.mode])}</b>
                </span>
              </button>
            );
          })}
        </RadioGroup>
        {plan.legacy.mode === "target" && (
          <div className="as-target">
            <label className="as-target__field">
              <span>Amount to leave, in today's dollars</span>
              <NumberField kind="money" label="Amount to leave" value={plan.legacy.target} min={0} onChange={(n) => update((p) => ({ ...p, legacy: { ...p.legacy, target: n } }))} width="11rem" />
            </label>
          </div>
        )}
        <p className="note as-note">The tax your heirs pay on inherited pre-tax accounts is under "Choices beside the numbers" above.</p>
        <p className="comment as-legacy-comment">
          {plan.legacy.mode === "spend" ? (
            <>
              You're planning to end at zero. Everything is funded in <b>{percent(result.odds.lasts)}</b> of the {count(MAX_RUNS)} market histories, but anything left is incidental.
            </>
          ) : (
            <>
              You'd retire with a nest egg of <b>{money(result.requirement.nestEgg)}</b>, and plan to leave{" "}
              <b>{money(plan.legacy.mode === "target" ? plan.legacy.target : result.requirement.nestEgg)}</b> in today's dollars. In <b>{percent(result.odds.legacy)}</b> of {count(MAX_RUNS)} market
              histories you still have that much at the end.
            </>
          )}{" "}
          An estate attorney makes sure what you leave reaches the people you mean it for, in the least costly way.{" "}
          <button type="button" className="link" onClick={() => go("next")}>
            See next steps
          </button>
        </p>
      </section>

      <details className="sec as-how-wrap">
        <summary>How the plan works</summary>
        <dl className="as-how">
          <div>
            <dt>The steady projection</dt>
            <dd>
              Month by month, your savings grow at the typical (median) return less fees, you add your monthly saving until freedom, and pay for each goal and built-in cost, and the tax on what you withdraw, when it falls due. Everything is in today's dollars,
              so a figure for 2050 means what it would buy today. This path gives the funded percentage, the nest egg needed and the saving needed.
            </dd>
          </div>
          <div>
            <dt>Market histories</dt>
            <dd>
              Real markets don't move in a straight line. "Everything funded" comes from replaying your plan through {count(MAX_RUNS)} made-up market histories: each month's return is drawn at
              random around your average, with the swings you chose. Every plan, and every what-if, is run through the same histories, so a difference between two plans comes from the plans and not from luck.
            </dd>
          </div>
          <div>
            <dt>Built-in costs, needs, wants and wishes</dt>
            <dd>
              The nest egg is built in layers: built-in costs such as health care first, then needs, wants and wishes. "Funded" asks how many layers today's path pays for, and the odds are checked for needs alone ("Needs safe") as
              well as for everything ("Everything funded").
            </dd>
          </div>
          <div>
            <dt>Money out and money in</dt>
            <dd>
              Income such as Social Security is treated as already after tax and reduces what you draw. What you do draw from savings is taxed at the flat rate above. If income exceeds spending in a month, the surplus
              is reinvested untaxed.
            </dd>
          </div>
          <div>
            <dt>What isn't modelled</dt>
            <dd>
              Separate accounts and required withdrawals, tax law changes, tax on Social Security, a surviving partner's reduced benefits, selling or downsizing a home, and years of unusually high or low inflation. A
              fee-only planner can test the ones that matter for you.
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
