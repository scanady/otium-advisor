import { Fragment, useMemo, useState } from "react";
import { Segmented } from "../components/fields";
import { ageAt, project, yearOfMonth, type Month, type PlanEvent, type YearRow } from "../engine";
import { money, monthLabel, monthLabelLong } from "../format";
import { yearCommentary } from "../narrative";
import type { PageProps } from "./types";
import "./YearsPage.css";

type Filter = "all" | "events";

const FILTER_OPTIONS: { value: Filter; label: string }[] = [
  { value: "all", label: "Every year" },
  { value: "events", label: "Event years" },
];

/** Dot colours match the road on Overview. */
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

/** Negative amounts keep their sign, set with a true minus. Withdrawn goes negative when income beats spending. */
const balance = (n: number) => (n < 0 ? `−${money(-n)}` : money(n));

/** 2.5% stays 2.5%, 4% stays 4%. */
const pct1 = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`;

const dash = (n: number, format: (n: number) => string = money) => (Math.round(n) === 0 ? "—" : format(n));

type Group = "saving" | "freedom";
const groupOf = (row: YearRow): Group => (row.phase === "saving" ? "saving" : "freedom");

export function YearsPage({ plan, result }: PageProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const t = result.timeline;
  const hasP10 = result.odds.p10.length === result.years.length;
  const lastYear = yearOfMonth(t.end - 1);
  const columns = 11 + plan.people.length;

  /** Built-in costs by year: the full plan's spending minus the same plan with every built-in cost switched off. Baseline flows are additive, so this is exact. */
  const builtInByYear = useMemo(() => {
    const bare = project({ ...plan, baseline: plan.baseline.map((b) => ({ ...b, enabled: false })) }, { runs: 0, skipEarliest: true });
    const without = new Map(bare.years.map((r) => [r.year, r.goalSpending]));
    return new Map(result.years.map((r) => [r.year, Math.max(0, r.goalSpending - (without.get(r.year) ?? r.goalSpending))]));
  }, [plan, result.years]);

  const upcoming = useMemo(() => result.events.filter((e) => e.month >= t.start).slice(0, 5), [result.events, t.start]);

  const rows = useMemo(
    () =>
      result.years
        .map((row, i) => ({ row, i, prev: result.years[i - 1] }))
        .filter(({ row }) => filter === "all" || row.events.length > 0),
    [result.years, filter],
  );

  const agesAt = (month: Month) => plan.people.map((p) => `${p.name} ${Math.floor(ageAt(p, month))}`).join(", ");
  const yearsToFreedom = Math.max(0, yearOfMonth(t.freedom) - yearOfMonth(t.start));
  const yearsFree = Math.max(0, lastYear - yearOfMonth(t.freedom) + 1);

  return (
    <div className="stack">
      <header className="page-head">
        <h1>Year by year</h1>
        <p>One row per year with the reason for each figure beside it. Amounts are in today's dollars unless a column says otherwise.</p>
      </header>

      <section className="yr-hero" aria-label="Freedom and how long the money lasts">
        <div className="yr-hero__main">
          <span className="yr-hero__label">Freedom begins</span>
          <b className="yr-hero__big">{monthLabelLong(t.freedom)}</b>
          <span className="yr-hero__sub num">{agesAt(t.freedom)}</span>
        </div>
        <div className="yr-hero__stats">
          <div className="yr-hero__stat">
            <span className="yr-hero__label">{yearsToFreedom === 1 ? "Year" : "Years"} of saving left</span>
            <b className="yr-hero__num">{yearsToFreedom}</b>
          </div>
          <div className="yr-hero__stat">
            <span className="yr-hero__label">Years in freedom</span>
            <b className="yr-hero__num">{yearsFree}</b>
          </div>
        </div>
        <div className={`yr-hero__verdict${result.depletion === null ? "" : " is-out"}`}>
          {result.depletion === null ? (
            <>
              On steady returns the money <b>lasts through {lastYear}</b>.
            </>
          ) : (
            <>
              On steady returns the money <b>runs out in {monthLabelLong(result.depletion)}</b>.
            </>
          )}
        </div>
      </section>

      <section className="sec yr-up" aria-labelledby="yr-up">
        <div className="sec__head">
          <h2 className="sec__title" id="yr-up">
            Coming up
          </h2>
          {upcoming.length > 0 && <span className="sec__aside">The next {upcoming.length} milestones</span>}
        </div>
        {upcoming.length ? (
          <ol className="yr-up__list">
            {upcoming.map((e) => (
              <li key={`${e.month}-${e.label}`} className={`yr-up__card yr-kind--${kindOf(e)}`}>
                <span className="yr-up__date num">
                  <span className="yr-dot" aria-hidden />
                  {monthLabel(e.month)}
                </span>
                <span className="yr-up__label">{e.label}</span>
                <span className="yr-up__ages num">{agesAt(e.month)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="comment">Nothing is scheduled in the years ahead.</p>
        )}
      </section>

      <section className="sec yr-table-wrap" aria-labelledby="yr-table-title">
        <div className="sec__head">
          <h2 className="sec__title" id="yr-table-title">
            Every year of the plan
          </h2>
          <Segmented label="Which years to show" value={filter} options={FILTER_OPTIONS} onChange={setFilter} size="sm" />
        </div>
        <ul className="yr-legend" aria-label="What the dots mean">
          {(["freedom", "purchase", "sale", "income", "health", "out"] as Kind[]).map((k) => (
            <li key={k} className={`yr-kind--${k}`}>
              <span className="yr-dot" aria-hidden /> {KIND_LABEL[k]}
            </li>
          ))}
        </ul>
        <div className="yr-scroll" role="region" aria-label="Every year of the plan" tabIndex={0}>
          <table className="table yr-table">
            <thead>
              <tr>
                <th scope="col" className="yr-year">
                  Year
                </th>
                {plan.people.map((p) => (
                  <th scope="col" className="num yr-age" key={p.name + p.birthYear}>
                    {p.name}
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
                <th scope="col" className="num" title="Health, long-term care and the cushion for the unplanned">
                  Built-in costs
                  <span className="yr-sub">health, care, unplanned</span>
                </th>
                <th scope="col" className="num">
                  Income
                  <span className="yr-sub">Social Security etc.</span>
                </th>
                <th scope="col" className="num">
                  Withdrawn
                  <span className="yr-sub">incl. tax on it</span>
                </th>
                <th scope="col" className="num">
                  Balance
                  <span className="yr-sub">steady, today's $</span>
                </th>
                <th scope="col" className="num" title="What your home and other assets are worth, less what you owe on them">
                  Home and assets
                  <span className="yr-sub">value less loans</span>
                </th>
                <th scope="col" className="num" title="The balance that nine in ten simulated market histories beat">
                  Bad markets
                  <span className="yr-sub">1 in 10 do worse</span>
                </th>
                <th scope="col" className="num">
                  Balance
                  <span className="yr-sub">that year's $</span>
                </th>
                <th scope="col" className="yr-why">
                  What's happening
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ row, i, prev }, k) => {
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
                          <span className="yr-band__text">{group === "saving" ? "Saving years" : `Freedom from ${monthLabelLong(t.freedom)}`}</span>
                        </th>
                      </tr>
                    )}
                    <tr className={`yr-row${row.events.length ? " is-event" : ""}${isFreedom ? " is-freedom" : ""}${red ? " is-out" : ""}`}>
                      <th scope="row" className="yr-year num">
                        {row.year}
                        <span className="yr-dots" aria-hidden>
                          {kindsOf(row.events).map((k) => (
                            <span key={k} className={`yr-dot yr-kind--${k}`} />
                          ))}
                        </span>
                        {row.events.length > 0 && <span className="sr-only">, a year when something happens</span>}
                      </th>
                      {plan.people.map((p, pi) => (
                        <td className="num yr-age" key={p.name + p.birthYear}>
                          {row.ages[pi]}
                        </td>
                      ))}
                      <td className="num">{dash(row.contributions)}</td>
                      <td className="num">{dash(row.goalSpending - (builtInByYear.get(row.year) ?? 0))}</td>
                      <td className="num">{dash(builtInByYear.get(row.year) ?? 0)}</td>
                      <td className="num">{dash(row.income)}</td>
                      <td className="num">{dash(row.withdrawals, balance)}</td>
                      <td className={`num yr-bal${row.endBalance <= 0 ? " is-red" : ""}`}>{balance(row.endBalance)}</td>
                      <td className="num">{dash(row.assets, balance)}</td>
                      <td className={`num${p10 !== null && p10 <= 0 ? " is-red" : ""}`}>{p10 === null ? "—" : balance(Math.max(0, p10))}</td>
                      <td className={`num${row.endBalanceNominal <= 0 ? " is-red" : ""}`}>{balance(row.endBalanceNominal)}</td>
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
        <p className="note yr-foot">
          Home and assets is what you own, less what you owe on it, kept apart from the balance until you sell. A sale's proceeds join savings in the month of the sale.
        </p>
        <p className="note yr-foot">
          Steady balance uses {pct1(plan.assumptions.returnBefore)} a year after inflation while saving and {pct1(plan.assumptions.returnAfter)} in freedom. In that
          year's dollars grows it by {pct1(plan.assumptions.inflation)} inflation a year. Built-in costs are health, long-term care and the cushion for the unplanned; they are counted on top of your goals. Withdrawn is what leaves savings to pay for both after income, including the{" "}
          {pct1(plan.assumptions.withdrawalTax)} tax on it.
        </p>
      </section>
    </div>
  );
}
