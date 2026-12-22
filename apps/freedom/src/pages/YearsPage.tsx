import { Fragment, useMemo, useState } from "react";
import { DefineFigure } from "../components/answer";
import { AssetWarnings } from "../components/AssetsEditor";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../components/BalanceChart";
import { pathMarkers, pathSeries } from "../components/DifferentPaths";
import { Segmented } from "../components/fields";
import { PageTabs } from "../components/PageTabs";
import { PlanFlow } from "../components/PlanFlow";
import { ageAt, firstRetiree, project, retireMonth, withContribution, yearOfMonth, type Month, type PlanEvent, type Result, type YearRow } from "@kumiren/engine";
import { estimate, monthLabel, monthLabelLong, rate } from "@kumiren/engine/format";
import { balanceChartSays, DEFINITIONS, planRunsOut, worseCuts, yearCommentary } from "../narrative";
import { nameOf } from "@kumiren/engine/people";
import { hasPricedGoal, isBlankPlan, type Plan } from "@kumiren/engine/plan";
import { useDrivers } from "../useDrivers";
import type { PageProps } from "./types";
import "./YearsPage.css";

type Filter = "all" | "events";
type Column = "builtIn" | "assets" | "bad" | "nominal";

// Sticky headings need visible overflow, but only when all selected columns fit.
function watchTableWidth(table: HTMLTableElement | null) {
  if (!table) return;
  const region = table.parentElement!;
  const observer = new ResizeObserver(() => {
    region.classList.toggle("yr-scroll--fits", table.offsetWidth <= region.clientWidth);
  });
  observer.observe(region);
  observer.observe(table);
  return () => observer.disconnect();
}

/** Columns that can be shown or hidden. The rest are always there. */
const COLUMN_OPTIONS: { id: Column; label: string }[] = [
  { id: "builtIn", label: "Built-in costs" },
  { id: "assets", label: "Home and assets" },
  { id: "bad", label: "Low markets" },
  { id: "nominal", label: "That year's dollars" },
];

const FILTER_OPTIONS: { value: Filter; label: string }[] = [
  { value: "all", label: "Every year" },
  { value: "events", label: "Event years" },
];

/** The Years page's two views of the same years: the table, and the picture of it. */
export const YEARS_TABS = [
  { id: "table", label: "Table", href: "#/years" },
  { id: "picture", label: "Picture" },
] as const;

/** Dot colours name the same kinds of milestone in the legend and the rows. */
type Kind = "freedom" | "purchase" | "sale" | "income" | "health" | "out" | "goal" | "other";
const KIND_LABEL: Record<Kind, string> = { freedom: "Freedom", purchase: "Purchase", sale: "Sale", income: "Income starts", health: "Health", out: "Money runs out", goal: "Goal starts or ends", other: "Other milestone" };
const KIND_ORDER: Kind[] = ["out", "freedom", "purchase", "sale", "income", "health", "goal", "other"];

const kindOf = (e: PlanEvent): Kind => {
  switch (e.kind) {
    case "depletion":
      return "out";
    case "freedom":
      return "freedom";
    case "purchase":
      return "purchase";
    case "sale":
      return "sale";
    case "income":
      return "income";
    case "goal-start":
    case "goal-end":
      return "goal";
    default:
      return /Medicare/.test(e.label) ? "health" : "other";
  }
};

/** The distinct kinds in a year, most important first. */
const kindsOf = (events: PlanEvent[]): Kind[] => {
  const seen = new Set(events.map(kindOf));
  return KIND_ORDER.filter((k) => seen.has(k));
};

const dash = (n: number, format: (n: number) => string = estimate) => (Math.round(n) === 0 ? "—" : format(n));

/**
 * What a year could not pay. The engine keeps counting below zero once the money has run out, so a later year's
 * balance is the shortfall added up; the year itself falls short by what it needed to draw, and the year the money
 * runs out by the part the last of the balance could not cover. Never more than the balance owed.
 */
const shortBy = (row: YearRow) => (row.endBalance < -0.5 ? (row.withdrawals > 0 ? Math.min(row.withdrawals, -row.endBalance) : -row.endBalance) : 0);

/** The year as it reads: a balance is money you have, so zero once it has run out and never the shortfall below it, and "withdrawn" is only what savings really paid. */
const asHeld = (row: YearRow): YearRow => {
  const short = shortBy(row);
  return short === 0 && row.endBalance >= 0 ? row : { ...row, endBalance: Math.max(0, row.endBalance), endBalanceNominal: Math.max(0, row.endBalanceNominal), withdrawals: row.withdrawals - short };
};

type Group = "saving" | "freedom";
const groupOf = (row: YearRow): Group => (row.phase === "saving" ? "saving" : "freedom");

/** The band over the freedom years: from the plan's freedom date, or since the first stop when that is already behind. */
const freedomBandText = (plan: PageProps["plan"], t: PageProps["result"]["timeline"]) =>
  t.freedom <= t.start ? `Freedom, since ${monthLabelLong(retireMonth(plan.people[firstRetiree(plan.people)]))}` : `Freedom from ${monthLabelLong(t.freedom)}`;

/** The balance year by year, and where the money comes from and what it pays for: the table's years drawn. */
function Picture({ plan, result, today }: { plan: Plan; result: Result; today: Date }) {
  const required = result.requiredMonthly;
  const freedomYear = yearOfMonth(result.timeline.freedom);
  // The path with every goal funded is another projection, drawn once the picture is open.
  const priced = hasPricedGoal(plan);
  const funded = useMemo(
    () => (priced && required !== null && required - plan.savings.monthlyContribution >= 1 ? project(withContribution(plan, required), { runs: 0, skipEarliest: true, today }) : null),
    [plan, priced, required, today],
  );
  const chart = useMemo(() => {
    const years = result.years.map((y) => y.year);
    const series: ChartSeries[] = pathSeries(result);
    const peakOf = (values: readonly number[] | undefined) => Math.max(0, ...(values ?? []));
    const peak = (id: string) => peakOf(series.find((s) => s.id === id)?.values as number[] | undefined);
    // The picture is the plan's: its path, a worse market and a better one up to twice the plan's own peak. What would
    // flatten them against the floor (the nest egg needed, the path with every goal funded) is drawn only when it fits.
    const planPeak = peak("plan");
    let scaleTo = Math.max(1, planPeak, peak("worse"), peak("warning"), Math.min(peak("better"), planPeak > 0 ? 2 * planPeak : Infinity));
    const fits = (v: number) => v <= scaleTo * 1.6;
    const beyond: string[] = [];
    if (peak("better") > scaleTo * 1.001) beyond.push(`A better market reaches ${estimate(peak("better"))}, above the top of the chart.`);
    const needed = priced ? result.requirement.nestEgg : null;
    const target = needed !== null && fits(needed) ? { year: freedomYear, value: needed, label: `Needed ${estimate(needed)}` } : undefined;
    if (target) scaleTo = Math.max(scaleTo, target.value);
    else if (needed !== null) beyond.push(`Freedom needs ${estimate(needed)} at the freedom date, above the top of the chart.`);
    if (funded && required !== null && funded.years.length === years.length) {
      const values = funded.years.map((y) => Math.max(0, y.endBalance));
      const reach = peakOf(values);
      if (fits(reach)) {
        series.push({ id: "funded", label: `Every goal funded (${estimate(required)} a month)`, values, kind: "dashed", tone: "grey" });
        scaleTo = Math.max(scaleTo, reach);
      } else beyond.push(`Saving ${estimate(required)} a month to fund every goal would reach ${estimate(reach)}, above the top of the chart.`);
    }
    const markers: ChartMarker[] = [{ year: freedomYear, label: "Freedom", tone: "ink" }, ...pathMarkers(result)];
    const out = planRunsOut(result);
    if (out !== null) markers.push({ year: out, label: "Runs out", tone: "red" });
    const notes: Record<number, string[]> = {};
    for (const y of result.years) if (y.events.length) notes[y.year] = y.events.map((e) => e.label);
    const ages = plan.people.map((p, i) => ({ name: nameOf(p, i), ages: result.years.map((y) => y.ages[i]) }));
    return { years, series, markers, notes, ages, scaleTo, target, beyond };
  }, [result, funded, required, priced, plan.people, freedomYear]);
  const says = `${balanceChartSays(result)} ${worseCuts(result)?.line ?? ""}`.trim();

  return (
    <>
      <section className="sec" aria-labelledby="yr-chart">
        <div className="sec__head">
          <h2 className="sec__title" id="yr-chart">
            Your nest egg over time
          </h2>
          <ChartLegend items={chart.series.map((s) => ({ label: s.label, kind: s.kind, tone: s.tone }))} />
        </div>
        <p className="yr-says">{says}</p>
        <BalanceChart
          years={chart.years}
          series={chart.series}
          markers={chart.markers}
          target={chart.target}
          scaleTo={chart.scaleTo}
          reached={{ year: freedomYear, value: result.projectedAtFreedom, label: `${estimate(result.projectedAtFreedom)} at freedom` }}
          ages={chart.ages}
          notes={chart.notes}
          height={300}
          ariaLabel={says}
        />
        {chart.beyond.map((line) => (
          <p className="note" key={line}>
            {line}
          </p>
        ))}
        <p className="note">Hover or use the arrow keys to read any year; the table has the same years, with the reason for each figure.</p>
      </section>

      {hasPricedGoal(plan) && (
        <section className="sec" aria-labelledby="yr-flow">
          <div className="sec__head">
            <h2 className="sec__title" id="yr-flow">
              How it all comes together
            </h2>
            <span className="sec__aside">The whole cost of freedom, before income pays its share</span>
          </div>
          <PlanFlow plan={plan} result={result} />
        </section>
      )}
    </>
  );
}

export function YearsPage({ plan, result, today, section }: PageProps) {
  const tab: (typeof YEARS_TABS)[number]["id"] = section === "picture" ? "picture" : "table";
  // What the money running out rests on is worked out in the background from the moment the page opens.
  useDrivers(plan, today);
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState<Set<Column>>(() => new Set());
  const toggle = (c: Column, on: boolean) =>
    setShown((s) => {
      const next = new Set(s);
      if (on) next.add(c);
      else next.delete(c);
      return next;
    });
  const t = result.timeline;
  const hasP10 = result.odds.p10.length === result.years.length;
  const cuts = worseCuts(result);
  const cutYear = cuts ? yearOfMonth(cuts.month) : null;
  const lastYear = yearOfMonth(t.end - 1);
  const showBad = shown.has("bad") && hasP10;
  const columns = 7 + plan.people.length + (shown.has("builtIn") ? 1 : 0) + (shown.has("assets") ? 1 : 0) + (showBad ? 1 : 0) + (shown.has("nominal") ? 1 : 0);

  /** Built-in costs by year: the full plan's spending minus the same plan with every built-in cost switched off. Baseline flows are additive, so this is exact. */
  const builtInByYear = useMemo(() => {
    const bare = project({ ...plan, baseline: plan.baseline.map((b) => ({ ...b, enabled: false })) }, { today, runs: 0, skipEarliest: true });
    const without = new Map(bare.years.map((r) => [r.year, r.goalSpending]));
    return new Map(result.years.map((r) => [r.year, Math.max(0, r.goalSpending - (without.get(r.year) ?? r.goalSpending))]));
  }, [plan, result.years, today]);

  // After the money runs out every quiet year reads the same: they fold behind one control, the years with something happening stay.
  const [afterOut, setAfterOut] = useState(false);
  const outAt = result.years.findIndex((row) => row.events.some((e) => e.kind === "depletion"));
  const { rows, folded } = useMemo(() => {
    const listed = result.years
      .map((raw, i) => ({ row: asHeld(raw), short: shortBy(raw), i, prev: result.years[i - 1] && asHeld(result.years[i - 1]) }))
      .filter(({ row }) => filter === "all" || row.events.length > 0 || row.year === cutYear);
    if (afterOut || outAt < 0) return { rows: listed, folded: 0 };
    const kept = listed.filter(({ row, i }) => i <= outAt || row.events.length > 0 || row.year === cutYear);
    return { rows: kept, folded: listed.length - kept.length };
  }, [result.years, filter, cutYear, afterOut, outAt]);

  const agesAt = (month: Month) => plan.people.map((p, i) => `${nameOf(p, i)} ${Math.floor(ageAt(p, month))}`).join(", ");
  const begun = t.freedom <= t.start;
  const freedomBand = freedomBandText(plan, t);
  const yearsFree = Math.max(0, lastYear - yearOfMonth(t.freedom) + 1);

  if (isBlankPlan(plan)) {
    return (
      <div className="stack">
        <header className="page-head">
          <h1>Year by year</h1>
        </header>
        <section className="sec yr-empty" aria-labelledby="yr-empty-title">
          <h2 className="sec__title" id="yr-empty-title">
            No years to show yet
          </h2>
          <p>Each year's saving, spending and balance appear once the plan has savings and goals. Use "Set up your plan" at the top to start.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="stack">
      <header className="page-head">
        <h1>Year by year</h1>
        <p>What happens in each year of the plan, and why. Amounts are in today's dollars unless a column says otherwise.</p>
      </header>

      <section className="yr-hero" aria-label="Freedom and how long the money lasts">
        <div className="yr-hero__main">
          <span className="yr-hero__label">{begun ? "Freedom since" : "Freedom begins"}</span>
          <b className="yr-hero__big">{monthLabelLong(begun ? retireMonth(plan.people[firstRetiree(plan.people)]) : t.freedom)}</b>
          <span className="yr-hero__sub yr-names">{agesAt(t.freedom)}</span>
        </div>
        <div className="yr-hero__stats">
          <div className="yr-hero__stat">
            <span className="yr-hero__label">Years in freedom</span>
            <b className="yr-hero__num">{yearsFree}</b>
          </div>
        </div>
        <div className={`yr-hero__verdict${planRunsOut(result) === null ? "" : " is-out"}`}>
          {!hasPricedGoal(plan) ? (
            <>Add a priced goal to see how long the money lasts.</>
          ) : (
            <>
              {planRunsOut(result) !== null ? (
                <>
                  On your plan the money <b>runs out in {planRunsOut(result)}</b>.
                </>
              ) : result.depletion !== null ? (
                <>
                  On your plan the money lasts <b>through {lastYear}</b>, with what it cuts.
                </>
              ) : (
                <>
                  On your plan everything stays funded <b>through {lastYear}</b>.
                </>
              )}{" "}
              <DefineFigure term="Money runs out" plan={plan} metric="runsOut" today={today}>
                {DEFINITIONS.runsOut}
              </DefineFigure>
            </>
          )}
        </div>
        {hasPricedGoal(plan) && result.odds.markets && (
          <div className="yr-hero__verdict yr-hero__verdict--worse" data-markets>
            {cuts ? cuts.line : "In a worse market, nothing is cut."}
          </div>
        )}
      </section>

      <PageTabs page="years" label="Year by year views" current={tab} tabs={YEARS_TABS} />

      {tab === "picture" && <Picture plan={plan} result={result} today={today} />}

      {tab === "table" && (
        <>
      <section className="sec yr-table-wrap" aria-labelledby="yr-table-title">
        <div className="sec__head">
          <h2 className="sec__title" id="yr-table-title">
            Every year of the plan
          </h2>
          <Segmented label="Which years to show" value={filter} options={FILTER_OPTIONS} onChange={setFilter} size="sm" />
        </div>
        <fieldset className="yr-cols">
          <legend>More columns</legend>
          {COLUMN_OPTIONS.filter((c) => c.id !== "bad" || hasP10).map((c) => (
            <label key={c.id} className="yr-cols__item">
              <input type="checkbox" checked={shown.has(c.id)} onChange={(e) => toggle(c.id, e.target.checked)} /> {c.label}
            </label>
          ))}
        </fieldset>
        <ul className="yr-legend" aria-label="What the dots mean">
          {(["freedom", "purchase", "sale", "income", "health", "out"] as Kind[]).map((k) => (
            <li key={k} className={`yr-kind--${k}`}>
              <span className="yr-dot" aria-hidden /> {KIND_LABEL[k]}
            </li>
          ))}
        </ul>
        <div className="yr-scroll" role="region" aria-label="Every year of the plan" tabIndex={0}>
          <table ref={watchTableWidth} className="table yr-table">
            <thead>
              <tr>
                <th scope="col" className="yr-year">
                  Year
                </th>
                {plan.people.map((p, i) => (
                  <th scope="col" className="num yr-age" key={i} title={nameOf(p, i)}>
                    <span className="yr-age__name">{nameOf(p, i)}</span>
                    <span className="yr-sub">age</span>
                  </th>
                ))}
                <th scope="col" className="num">
                  Saved
                  <span className="yr-sub">into savings</span>
                </th>
                <th scope="col" className="num">
                  Goals
                  <span className="yr-sub">your goals</span>
                </th>
                {shown.has("builtIn") && (
                  <th scope="col" className="num" title="Health, long-term care and the cushion for the unplanned">
                    Built-in costs
                    <span className="yr-sub">health, care, unplanned</span>
                  </th>
                )}
                <th scope="col" className="num">
                  Income
                  <span className="yr-sub">Social Security and more</span>
                </th>
                <th scope="col" className="num">
                  Withdrawn
                  <span className="yr-sub">incl. tax on it</span>
                </th>
                <th scope="col" className="num">
                  Balance
                  <span className="yr-sub">steady, today's $</span>
                </th>
                {shown.has("assets") && (
                  <th scope="col" className="num" title="What your home and other assets are worth, less what you owe on them">
                    Home and assets
                    <span className="yr-sub">value less loans</span>
                  </th>
                )}
                {showBad && (
                  <th scope="col" className="num" title="The balance that nine in ten markets beat">
                    Low markets
                    <span className="yr-sub">9 in 10 beat it</span>
                  </th>
                )}
                {shown.has("nominal") && (
                  <th scope="col" className="num">
                    Balance
                    <span className="yr-sub">that year's $</span>
                  </th>
                )}
                <th scope="col" className="yr-why">
                  What's happening
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, short, i, prev }, k) => {
                const group = groupOf(row);
                const newGroup = k === 0 || groupOf(rows[k - 1].row) !== group;
                const red = row.events.some((e) => e.kind === "depletion");
                const isFreedom = row.events.some((e) => e.kind === "freedom");
                const p10 = hasP10 ? result.odds.p10[i] : null;
                const commentary = yearCommentary(row, prev, result);
                return (
                  <Fragment key={row.year}>
                    {newGroup && (
                      <tr className={`yr-band yr-band--${group}`}>
                        <th scope="colgroup" colSpan={columns}>
                          <span className="yr-band__text">{group === "saving" ? "Saving years" : freedomBand}</span>
                        </th>
                      </tr>
                    )}
                    <tr className={`yr-row${row.events.length ? " is-event" : ""}${isFreedom ? " is-freedom" : ""}${red ? " is-out" : ""}${row.year === cutYear ? " is-worse" : ""}`}>
                      <th scope="row" className="yr-year num">
                        {row.year}
                        <span className="yr-dots" aria-hidden>
                          {kindsOf(row.events).map((k) => (
                            <span key={k} className={`yr-dot yr-kind--${k}`} />
                          ))}
                        </span>
                        {row.events.length > 0 && <span className="sr-only">, a year when something happens</span>}
                      </th>
                      {plan.people.map((_, pi) => (
                        <td className="num yr-age" key={pi}>
                          {row.ages[pi]}
                        </td>
                      ))}
                      <td className="num">{dash(row.contributions)}</td>
                      <td className="num">{dash(row.goalSpending - (builtInByYear.get(row.year) ?? 0))}</td>
                      {shown.has("builtIn") && <td className="num">{dash(builtInByYear.get(row.year) ?? 0)}</td>}
                      <td className="num">{dash(row.income)}</td>
                      <td className="num">{dash(row.withdrawals)}</td>
                      <td className={`num yr-bal${row.endBalance <= 0 ? " is-red" : ""}`}>{estimate(row.endBalance)}</td>
                      {shown.has("assets") && <td className="num">{dash(row.assets)}</td>}
                      {showBad && <td data-markets className={`num${p10 !== null && p10 <= 0 ? " is-red" : ""}`}>{p10 === null ? "—" : estimate(Math.max(0, p10))}</td>}
                      {shown.has("nominal") && <td className={`num${row.endBalanceNominal <= 0 ? " is-red" : ""}`}>{estimate(row.endBalanceNominal)}</td>}
                      <td className="yr-why">
                        {row.events.length > 0 && (
                          <ul className="yr-events">
                            {row.events.map((e) => (
                              <li key={`${e.month}-${e.label}`} className={e.kind === "depletion" ? "is-red" : undefined}>
                                <b>{e.label}</b> <span className="yr-events__when">{monthLabel(e.month)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {row.year === cutYear && cuts && <span className="yr-worse" data-markets>{cuts.line}</span>}
                        {short > 0 && <span className="yr-short">Short by {estimate(short)} this year.</span>}
                        <span className="yr-comment">{commentary}</span>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={columns}>Nothing happens in this plan beyond the years themselves.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <YearCards rows={rows} plan={plan} result={result} shown={shown} showBad={showBad} builtInByYear={builtInByYear} />
        {(folded > 0 || (afterOut && outAt >= 0)) && (
          <button type="button" className="btn btn--line btn--sm yr-fold" aria-expanded={afterOut} onClick={() => setAfterOut((v) => !v)}>
            {afterOut ? "Fold the years after the money runs out" : `Show ${folded} more ${folded === 1 ? "year" : "years"} after the money runs out`}
          </button>
        )}
        <AssetWarnings plan={plan} assets={result.assets} toHeirs={result.toHeirs} />
        <details className="yr-foot">
          <summary>How the columns are worked out</summary>
          <p className="note">
            Home and assets is what you own, less what you owe on it, kept apart from the balance until you sell. A sale's proceeds join savings in the month of the sale.
          </p>
          <p className="note">
            The steady balance uses {rate(plan.assumptions.returnBefore)} a year after inflation while saving and {rate(plan.assumptions.returnAfter)} in freedom; in
            that year's dollars it grows by {rate(plan.assumptions.inflation)} inflation a year. Built-in costs are health, long-term care and the cushion for the
            unplanned, counted on top of your goals. Withdrawn is what leaves savings to pay for both after income, including the {rate(result.taxRate)} of it that
            goes to tax.
          </p>
        </details>
      </section>
        </>
      )}
    </div>
  );
}

interface CardsProps {
  rows: { row: YearRow; short: number; i: number; prev: YearRow | undefined }[];
  plan: PageProps["plan"];
  result: PageProps["result"];
  shown: Set<Column>;
  showBad: boolean;
  builtInByYear: Map<number, number>;
}

/** The table's rows as one card per year, for phones: the year and balance first, the flows beneath, the reason last. Same figures; the table is hidden at that width. */
function YearCards({ rows, plan, result, shown, showBad, builtInByYear }: CardsProps) {
  const t = result.timeline;
  const freedomBand = freedomBandText(plan, t);
  const cuts = worseCuts(result);
  const cutYear = cuts ? yearOfMonth(cuts.month) : null;
  return (
    <ol className="yr-cards" aria-label="Every year of the plan, one card each">
      {rows.map(({ row, short, i, prev }, k) => {
        const group = groupOf(row);
        const newGroup = k === 0 || groupOf(rows[k - 1].row) !== group;
        const red = row.events.some((e) => e.kind === "depletion");
        const isFreedom = row.events.some((e) => e.kind === "freedom");
        const p10 = showBad ? result.odds.p10[i] : null;
        const figs: { label: string; value: string; red?: boolean; markets?: boolean }[] = [
          { label: "Saved", value: dash(row.contributions) },
          { label: "Goals", value: dash(row.goalSpending - (builtInByYear.get(row.year) ?? 0)) },
          ...(shown.has("builtIn") ? [{ label: "Built-in costs", value: dash(builtInByYear.get(row.year) ?? 0) }] : []),
          { label: "Income", value: dash(row.income) },
          { label: "Withdrawn", value: dash(row.withdrawals) },
          ...(shown.has("assets") ? [{ label: "Home and assets", value: dash(row.assets) }] : []),
          ...(p10 !== null ? [{ label: "Low markets", value: estimate(Math.max(0, p10)), red: p10 <= 0, markets: true }] : []),
          ...(shown.has("nominal") ? [{ label: "Balance, that year's $", value: estimate(row.endBalanceNominal), red: row.endBalanceNominal <= 0 }] : []),
        ];
        return (
          <Fragment key={row.year}>
            {newGroup && (
              <li className={`yr-card-band yr-band--${group}`}>
                <span className="yr-band__text">{group === "saving" ? "Saving years" : freedomBand}</span>
              </li>
            )}
            <li className={`yr-card${row.events.length ? " is-event" : ""}${isFreedom ? " is-freedom" : ""}${red ? " is-out" : ""}${row.year === cutYear ? " is-worse" : ""}`}>
              <div className="yr-card__head">
                <b className="yr-card__year num">
                  {row.year}
                  <span className="yr-dots" aria-hidden>
                    {kindsOf(row.events).map((kind) => (
                      <span key={kind} className={`yr-dot yr-kind--${kind}`} />
                    ))}
                  </span>
                  {row.events.length > 0 && <span className="sr-only">, a year when something happens</span>}
                </b>
                <span className={`yr-card__balance num${row.endBalance <= 0 ? " is-red" : ""}`}>
                  {estimate(row.endBalance)} <small>balance</small>
                </span>
                <span className="yr-card__ages yr-names">{plan.people.map((p, pi) => `${nameOf(p, pi)} ${row.ages[pi]}`).join(" · ")}</span>
              </div>
              <dl className="yr-card__figs">
                {figs.map((f) => (
                  <div key={f.label} data-markets={f.markets ? "" : undefined}>
                    <dt>{f.label}</dt>
                    <dd className={`num${f.red ? " is-red" : ""}`}>{f.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="yr-card__why">
                {row.events.length > 0 && (
                  <ul className="yr-events">
                    {row.events.map((e) => (
                      <li key={`${e.month}-${e.label}`} className={e.kind === "depletion" ? "is-red" : undefined}>
                        <b>{e.label}</b> <span className="yr-events__when">{monthLabel(e.month)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {row.year === cutYear && cuts && <span className="yr-worse" data-markets>{cuts.line}</span>}
                {short > 0 && <span className="yr-short">Short by {estimate(short)} this year.</span>}
                <span className="yr-comment">{yearCommentary(row, prev, result)}</span>
              </div>
            </li>
          </Fragment>
        );
      })}
      {rows.length === 0 && <li className="yr-card yr-card--empty">Nothing happens in this plan beyond the years themselves.</li>}
    </ol>
  );
}
