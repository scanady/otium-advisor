import { taxPlan } from "@kumiren/engine/taxplan";
import { useMemo, type ReactNode } from "react";
import { Delta } from "../components/answer";
import { DEFINITIONS } from "../narrative";
import { DecidedNote } from "../components/DecidedNote";
import { NumberField, Segmented } from "@kumiren/ui/fields";
import { PageTabs } from "../components/PageTabs";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { MAX_RUNS } from "@kumiren/engine";
import { count, estimate, chanceChange, money, percent, points, rate, signed } from "@kumiren/engine/format";
import { reach } from "../drivers";
import { ASSUMPTION_PRESETS, CATEGORY_LABEL, DEFAULT_COST_GROWTH, DEFAULT_FEES, DEFAULT_GAINS_TAX, DEFAULT_INVESTING, isBlankPlan, type Assumptions, type GoalCategory } from "@kumiren/engine/plan";
import type { PageProps } from "./types";
import { decideAt, hrefTo } from "../routes";
import { setSavings, switchDetail } from "@kumiren/engine/accounts";
import { HomeStateField, LastReturnFields } from "../components/TaxBasics";
import { LawNote } from "../components/LawNote";
import "../components/choice-cards.css";
import { suggestedMaxSaving } from "../derive";
import { BASE_STOCKS, freedomMarkets } from "@kumiren/engine/investing";
import { matchingPreset, sameNumber } from "../presets";
import { ASSUMPTION_LABEL, WORSE, type AssumptionKey, type Sensitivity } from "../sensitivities";
import { useSensitivities } from "../useSensitivities";
import { PhoneFold, usePhone } from "../components/PhoneFold";
import "./AssumptionsPage.css";

type Key = AssumptionKey;

const COST_CATEGORIES = Object.keys(CATEGORY_LABEL) as GoalCategory[];

interface FieldSpec {
  key: Key;
  label: string;
  /** The change the sensitivity tests, in fraction points (see WORSE). */
  worse: number;
  min: number;
  max: number;
}

const FIELDS: FieldSpec[] = (
  [
    { key: "returnBefore", label: ASSUMPTION_LABEL.returnBefore, min: -0.05, max: 0.15 },
    { key: "returnAfter", label: ASSUMPTION_LABEL.returnAfter, min: -0.05, max: 0.15 },
    { key: "volatilityBefore", label: ASSUMPTION_LABEL.volatilityBefore, min: 0, max: 0.5 },
    { key: "volatilityAfter", label: ASSUMPTION_LABEL.volatilityAfter, min: 0, max: 0.5 },
    { key: "inflation", label: ASSUMPTION_LABEL.inflation, min: 0, max: 0.15 },
    { key: "withdrawalTax", label: ASSUMPTION_LABEL.withdrawalTax, min: 0, max: 0.6 },
    { key: "gainsTax", label: ASSUMPTION_LABEL.gainsTax, min: 0, max: 0.5 },
    { key: "fees", label: ASSUMPTION_LABEL.fees, min: 0, max: 0.05 },
  ] satisfies Omit<FieldSpec, "worse">[]
).map((f) => ({ ...f, worse: WORSE[f.key] }));

function explanation(key: Key, a: Assumptions): string {
  switch (key) {
    case "returnBefore":
      return `Typical yearly growth of your investments before freedom, after inflation: the median year over a long run, so half of markets do better and half worse. ${rate(a.returnBefore)} here is about ${rate((1 + a.returnBefore) * (1 + a.inflation) - 1)} before inflation.`;
    case "returnAfter":
      return `Typical (median) yearly growth once you're drawing the money down. It is usually lower than while saving because most people hold safer investments by then. About ${rate((1 + a.returnAfter) * (1 + a.inflation) - 1)} before inflation.`;
    case "volatilityBefore":
      return `How far a typical year strays from the average. At ${rate(a.volatilityBefore)}, about two years in three land within ${rate(a.volatilityBefore)} of it. This doesn't move the steady path; it widens the range of outcomes.`;
    case "volatilityAfter":
      return `The same, once you're withdrawing. Bad years early in freedom hurt most, because you're selling while prices are down. This is what turns your plan into a chance across 1,000 market runs.`;
    case "inflation":
      return "Every figure in the plan is in today's dollars, so most of it doesn't depend on inflation. What does: income that doesn't rise with prices (most pensions and annuities), and loan payments, which are fixed in dollars and get easier as prices rise.";
    case "withdrawalTax":
      return "The share of everything you take out of savings that goes to tax, including money you must withdraw but don't spend. Worked out year by year from your accounts, income and strategy: federal brackets, tax on Social Security, required withdrawals, Medicare's income-related premiums, any early-withdrawal penalty and your state's rate. Type your own to override it.";
    case "gainsTax":
      return "Tax on the gain when you sell a property, business or other asset, after selling costs. 15% is the federal long-term rate for most households; add your state's rate. Up to $250,000 of gain each ($500,000 for a couple) on the home you live in is tax-free.";
    case "fees":
      return `Fund expense ratios plus any planner fee charged as a percentage of your assets. A 1% planner fee is common; low-cost index funds can be under 0.1%. The returns above are before fees, and the plan subtracts ${rate(a.fees)} a year from your balance.`;
  }
}

/** What a worse number does, in one line for a phone's row: the first result it moves, in the order every page tells them. */
function sensWords(field: FieldSpec, s: Sensitivity | undefined): string {
  const size = Math.round(Math.abs(field.worse) * 10000) / 100;
  const unit = `${size} ${size === 1 ? "point" : "points"} ${field.worse > 0 ? "higher" : "lower"}`;
  if (!s) return `${unit}: working it out…`;
  if (Math.abs(s.coreCoverage) >= 0.5) return `${unit}: core funded ${s.coreCoverage < 0 ? "drops" : "rises"} ${points(Math.abs(s.coreCoverage)).replace(/^\+/, "")}`;
  if (Math.abs(s.needsHold) >= 0.5 && !(s.needsHold > 0 && s.needsHold < 2)) return `${unit}: chance needs last ${s.needsHold < 0 ? "drops" : "rises"} ${points(Math.abs(s.needsHold)).replace(/^\+/, "")}`;
  if (s.monthly !== null && Math.abs(s.monthly) >= 0.5) return `${unit}: ${estimate(Math.abs(s.monthly))} ${s.monthly > 0 ? "more" : "less"} to save a month`;
  return `${unit}: too small to matter`;
}

function Sens({ field, s, stale, scale }: { field: FieldSpec; s: Sensitivity | undefined; stale: boolean; scale: number }) {
  const dir = field.worse > 0 ? "higher" : "lower";
  const size = Math.round(Math.abs(field.worse) * 10000) / 100;
  const unit = `${size} ${size === 1 ? "point" : "points"} ${dir}`;
  const eg = field.key === "fees" ? " (e.g. a planner charging 1%)" : "";
  if (!s) return <p className="note">Working out what a {unit} number would change…</p>;
  // On your plan first, then the markets, in the order every page tells it.
  const pills: ReactNode[] = [];
  if (Math.abs(s.coreCoverage) >= 0.5) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.coreCoverage} format={points} better="up" />
        <small>core funded on your plan</small>
      </span>,
    );
  }
  // Every change here is to a worse number, so a point or so better is the market runs' own noise, not a finding.
  if (Math.abs(s.needsHold) >= 0.5 && !(s.needsHold > 0 && s.needsHold < 2)) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.needsHold} format={chanceChange} better="up" />
        <small>chance needs last</small>
      </span>,
    );
  }
  if (s.monthly !== null && Math.abs(s.monthly) >= 0.5) {
    pills.push(
      <span className="as-pill">
        <Delta value={s.monthly} format={(n) => `${signed(n, estimate)} a month`} better="down" />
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
        <p className="as-sens__none">Too small to move these results</p>
      ) : (
        <div className="as-sens__pills">
          {pills.map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
      )}
      {reach(s) >= 0.5 && (
        <span className="as-meter" aria-hidden>
          <i style={{ width: `${Math.min(100, (reach(s) / scale) * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

/** The Assumptions page's two views: the numbers that carry a sensitivity, and the choices and costs assumed beside them. */
export const ASSUMPTION_TABS = [
  { id: "numbers", label: "The numbers", href: "#/assumptions" },
  { id: "also", label: "Also assumed" },
] as const;

export function AssumptionsPage({ plan, result, update, go, today, section }: PageProps) {
  const tab: (typeof ASSUMPTION_TABS)[number]["id"] = section === "also" ? "also" : "numbers";
  const phone = usePhone();
  const a = plan.assumptions;
  const taxEstimate = useMemo(() => taxPlan(plan, today).taxShare, [plan, today]);
  const preset = matchingPreset(a);
  const middle = ASSUMPTION_PRESETS[1].values;
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const mix = freedomMarkets(plan);
  const suggestedMax = useMemo(() => suggestedMaxSaving(plan, today), [plan, today]);

  // About ten full projections, so they run in a worker: the page opens at once and the figures fill in.
  const { sens, stale } = useSensitivities(plan, today);

  // The biggest swing in funding, so each row's meter reads against the others.
  const scale = Math.max(1, ...Object.values(sens).map(reach));

  // A sensitivity is what a change does to results worked out from the plan: with nothing entered there are none, and a
  // number that only matters while saving matters to nobody once freedom has begun.
  const blank = isBlankPlan(plan);
  const begun = result.timeline.freedom <= result.timeline.start;
  const unavailable = (key: Key) => (blank ? "Needs savings and goals" : begun && (key === "returnBefore" || key === "volatilityBefore") ? "Not used: freedom has already begun" : null);

  const setAssumption = (key: Key, value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));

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
        <h1>Assumptions</h1>
        <p>The few numbers everything rests on. Nobody knows what markets or prices will do, so change a number and see how much it matters to your plan.</p>
      </header>

      <PageTabs page="assumptions" label="Assumptions sections" current={tab} tabs={ASSUMPTION_TABS} />

      {tab === "numbers" && (
        <>

      <section className="sec" aria-labelledby="as-presets">
        <div className="sec__head">
          <h2 className="sec__title" id="as-presets">
            Start from a preset
          </h2>
          {!preset && <span className="sec__aside">Your plan is on custom numbers</span>}
        </div>
        <RadioGroup className="as-cards" label="Assumption preset">
          {ASSUMPTION_PRESETS.map((pr) => (
            <RadioCard
              key={pr.id}
              className="as-card"
              checked={preset?.id === pr.id}
              onSelect={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }))}
            >
              <span className="as-card__top">
                <b className="as-card__title">{pr.label}</b>
                {pr.id === "middle" && <span className="tag tag--need">Default</span>}
                <span className="choice__dot" aria-hidden />
              </span>
              <span className="as-card__text">{pr.summary}</span>
              {rowOf(pr.values)}
            </RadioCard>
          ))}
          {!preset && (
            <RadioCard className="as-card as-card--custom" checked disabled>
              <span className="as-card__top">
                <b className="as-card__title">Custom</b>
                <span className="choice__dot" aria-hidden />
              </span>
              <span className="as-card__text">Your own numbers, set below. Choosing a preset replaces them (fees and tax on withdrawals stay as they are).</span>
              {rowOf(a)}
            </RadioCard>
          )}
        </RadioGroup>
        <p className="note as-note">Swings are shown as while saving / in freedom. Returns are after inflation and before fees; fees and tax on withdrawals are set separately below.</p>
      </section>

      <section className="sec" aria-labelledby="as-fields">
        <div className="sec__head">
          <h2 className="sec__title" id="as-fields">
            The {["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][FIELDS.length] ?? FIELDS.length} numbers <small>and what each one is worth</small>
          </h2>
          <span className="sec__aside">Each sensitivity is measured on your plan as it stands, in the same markets as the headline</span>
        </div>
        <div className="as-rows">
          {FIELDS.map((f) => {
            const dflt = f.key === "withdrawalTax" ? null : f.key === "fees" ? DEFAULT_FEES : f.key === "gainsTax" ? DEFAULT_GAINS_TAX : middle[f.key as keyof typeof middle];
            const about = (
              <>
                  <p className="comment">{explanation(f.key, a)}</p>
                  {f.key === "withdrawalTax" && <LawNote plan={plan} today={today} />}
                  {f.key === "withdrawalTax" && (
                    <a className="link" href={hrefTo("decide", decideAt.item("drawdown"))}>
                      Choose how you draw and convert
                    </a>
                  )}
              </>
            );
            const effect = (
                <div className="as-row__sens">
                  {unavailable(f.key) ? (
                    <p className="as-sens__none">{unavailable(f.key)}</p>
                  ) : (
                    <>
                      <Sens field={f} s={sens[f.key]} stale={stale} scale={scale} />
                      {f.key === "fees" && feeCost !== undefined && (
                        <p className="as-fees-cost">
                          At {rate(a.fees)}, fees on your own savings come to about <b className="num">{estimate(Math.abs(feeCost))}</b> a year on average in freedom.
                        </p>
                      )}
                    </>
                  )}
                </div>
            );
            return (
              <div className="as-row" key={f.key}>
                <div className="as-row__what">
                  <h3>{f.label}</h3>
                  {phone ? <p className="as-row__worth">{unavailable(f.key) ?? sensWords(f, sens[f.key])}</p> : about}
                </div>
                <div className="as-row__input">
                  <NumberField kind="percent" label={`${f.label}, percent`} value={f.key === "withdrawalTax" && a.withdrawalTaxAuto ? Math.round(taxEstimate * 1000) / 1000 : a[f.key]} min={f.min} max={f.max} onChange={(n) => setAssumption(f.key, n)} width="8rem" />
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
                {phone ? (
                  <PhoneFold label="What this does">
                    {about}
                    {effect}
                  </PhoneFold>
                ) : (
                  effect
                )}
              </div>
            );
          })}
        </div>
      </section>

        </>
      )}

      {tab === "also" && (
        <>
      <section className="sec" aria-labelledby="as-growth">
        <div className="sec__head">
          <h2 className="sec__title" id="as-growth">
            Costs that rise faster than prices
          </h2>
          <span className="sec__aside">Each goal uses the rate for its kind unless you set its own on Goals</span>
        </div>
        <p className="comment">
          Growth a year on top of inflation, by kind of goal. 0% keeps pace with prices in general. Health care has outpaced inflation for decades, so it starts at {rate(DEFAULT_COST_GROWTH.health)}, the same rate as the built-in health
          costs.
        </p>
        <div className="as-growth">
          {COST_CATEGORIES.map((c) => {
            const value = a.costGrowth[c];
            const dflt = DEFAULT_COST_GROWTH[c];
            return (
              <div className="as-growth__row" key={c}>
                <span className="as-growth__label">{CATEGORY_LABEL[c]}</span>
                <NumberField
                  kind="percent"
                  label={`${CATEGORY_LABEL[c]}: growth above inflation, percent`}
                  value={value}
                  min={-0.05}
                  max={0.1}
                  width="6.5rem"
                  onChange={(n) => update((p) => ({ ...p, assumptions: { ...p.assumptions, costGrowth: { ...p.assumptions.costGrowth, [c]: n } } }))}
                />
                {sameNumber(value, dflt) ? (
                  <span className="as-same">Default</span>
                ) : (
                  <button
                    type="button"
                    className="link as-row__reset"
                    onClick={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, costGrowth: { ...p.assumptions.costGrowth, [c]: dflt } } }))}
                  >
                    Use the default {rate(dflt)}
                  </button>
                )}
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
              <DecidedNote plan={plan} decision="mix" />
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
              <h3>Last year's tax return</h3>
              <p className="comment">Two figures from last year's federal return let the plan check its tax against what you really paid. They change nothing in the plan.</p>
            </div>
            <div className="as-row__input">
              <LastReturnFields plan={plan} update={update} />
            </div>
          </div>

          <div className="as-row as-row--setting">
            <div className="as-row__what">
              <h3>Spending after a bad run</h3>
              <p className="comment">A guardrail: in a year that starts with savings well behind where the plan expected, wants and wishes are trimmed until they recover. Needs are never touched.</p>
            </div>
            <div className="as-row__input">
              <DecidedNote plan={plan} decision="guardrail" />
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

        </>
      )}

      <details className="sec as-how-wrap">
        <summary>How the plan works</summary>
        <dl className="as-how">
          <div>
            <dt>The answer to "are we OK?"</dt>
            <dd>
              {DEFINITIONS.onYourPlan} {DEFINITIONS.holds} The first is the headline: is freedom funded. The second says how the plan fares if things go differently: what a worse market and a better market would do, how you'd see it coming, and what you can do now.
            </dd>
          </div>
          <div>
            <dt>The steady path</dt>
            <dd>
              Month by month, your savings grow at the typical (median) return less fees, you add your saving a month until freedom, and pay for each goal and built-in cost, and the tax on what you withdraw, when it falls due. Everything is in today's dollars,
              so a figure for 2050 means what it would buy today. This path gives the share of the core funded, the nest egg needed and the saving needed.
            </dd>
          </div>
          <div>
            <dt>Markets</dt>
            <dd>
              Real markets don't move in a straight line. "Needs last to the end in N% of market runs" comes from replaying your plan through {count(MAX_RUNS)} made-up market histories, called market runs: each month's return is drawn at
              random around your average, with the swings you chose. Every plan, and every what-if, is replayed through the same market runs, so a difference between two plans comes from the plans and not from luck.
            </dd>
          </div>
          <div>
            <dt>Core, wishes and the cut order</dt>
            <dd>
              Built-in costs and needs come first and are never cut. The core adds wants and what you leave; wishes are the stretch. When money runs short the plan cuts in your cut order, by default wishes, then wants, then what you leave, and
              within a layer the goal listed last is cut first. A worse market shows only what it cuts; a better one only what it adds.
            </dd>
          </div>
          <div>
            <dt>Money out and money in</dt>
            <dd>
              What you draw from savings is taxed year by year: federal brackets, tax on Social Security, required withdrawals, Medicare's income-related premiums, early-withdrawal penalties and your state's tax, account by
              account when you give accounts. If income exceeds spending in a month, the surplus is reinvested.
            </dd>
          </div>
          <div>
            <dt>What isn't modelled</dt>
            <dd>
              Tax law changes after the published figures, marketplace premium help, the rule of 55, dividends taxed as they're paid, and years of unusually high or low inflation. A fee-only planner can test the ones that
              matter for you.
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}
