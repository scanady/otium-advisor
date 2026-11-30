import { useMemo } from "react";
import { Delta, Sentence, TierBar } from "../components/answer";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../components/BalanceChart";
import { ageAt, project, withContribution, yearOfMonth, type LeverImpact, type Result } from "../engine";
import { ageLabel, money, moneyShort, monthLabel, monthLabelLong, percent, points, signed } from "../format";
import { ADVISORS } from "../guidance";
import { headline, oddsWord, tierSentence } from "../narrative";
import type { Plan } from "../plan";
import type { PageProps } from "./types";
import "./OverviewPage.css";

/** 2.5% stays 2.5%, 4% stays 4%. */
const pct1 = (n: number) => `${(n * 100).toFixed(1).replace(/\.0$/, "")}%`;

const URGENCY_LABEL = { now: "Now", soon: "Soon", later: "Later" } as const;

function legacyWords(plan: Plan, r: Result): string {
  switch (plan.legacy.mode) {
    case "spend":
      return "Spend it all down";
    case "target":
      return `Leave about ${moneyShort(plan.legacy.target)}`;
    case "preserve":
      return `Keep the nest egg whole, about ${moneyShort(r.requirement.nestEgg)}`;
  }
}

/** Green when likely, red when the money probably runs out, ink between. */
function oddsTone(p: number, prefix: "em" | "stmt__value"): string {
  return p >= 0.75 ? `${prefix}--green` : p < 0.35 ? `${prefix}--red` : "";
}

export function OverviewPage({ plan, result, levers, recs, go }: PageProps) {
  const t = result.timeline;
  const lead = plan.people[plan.freedom.person] ?? plan.people[0];
  const o = result.odds;
  const hasOdds = o.runs > 0 && !Number.isNaN(o.lasts);
  const freedomYear = yearOfMonth(t.freedom);

  // The same plan, saving exactly what it takes to be fully funded.
  const required = result.requiredMonthly;
  const showFunded = required !== null && Math.abs(required - plan.savings.monthlyContribution) >= 1;
  const funded = useMemo(
    () => (showFunded && required !== null ? project(withContribution(plan, required), { runs: 0, skipEarliest: true }) : null),
    [plan, required, showFunded],
  );

  const chart = useMemo(() => {
    const years = result.years.map((y) => y.year);
    const series: ChartSeries[] = [
      { id: "steady", label: "Today's saving, steady returns", values: result.years.map((y) => Math.max(0, y.endBalance)), kind: "line", tone: "ink" },
    ];
    if (funded && required !== null && funded.years.length === years.length) {
      series.push({
        id: "funded",
        label: `Saving ${money(required)} a month`,
        values: funded.years.map((y) => Math.max(0, y.endBalance)),
        kind: "dashed",
        tone: "green",
      });
    }
    const band =
      o.p10.length === years.length && o.p90.length === years.length
        ? { low: o.p10.map((v) => Math.max(0, v)), high: o.p90, label: "Middle 80% of market histories" }
        : undefined;
    const markers: ChartMarker[] = [{ year: freedomYear, label: "Freedom", tone: "ink" }];
    if (result.depletion !== null) markers.push({ year: yearOfMonth(result.depletion), label: "Runs out", tone: "red" });
    const notes: Record<number, string[]> = {};
    for (const y of result.years) if (y.events.length) notes[y.year] = y.events.map((e) => e.label);
    const ages = plan.people.map((p, i) => ({ name: p.name, ages: result.years.map((y) => y.ages[i]) }));
    return { years, series, band, markers, notes, ages };
  }, [result, funded, required, o, plan.people, freedomYear]);

  const inflationFactor = Math.pow(1 + plan.assumptions.inflation, (t.freedom - t.start) / 12);
  const nestEggFuture = result.requirement.nestEgg * inflationFactor;
  const lastYear = yearOfMonth(t.end - 1);
  const moves = levers.slice(0, 3);
  const steps = recs.slice(0, 3);
  const onTrack = result.gap <= 0;
  const needsSafer = hasOdds && o.needsLast - o.lasts > 0.03;

  return (
    <div className="stack">
      <div className="grid ov-top">
        <Sentence as="h1" segments={headline(plan, result)} className="answer ov-top__answer" />
        <dl className="stmt ov-facts" aria-label="Freedom at a glance">
          <div className="stmt__row">
            <dt className="stmt__label">Freedom begins</dt>
            <dd className="stmt__value stmt__value--sm">{monthLabelLong(t.freedom)}</dd>
          </div>
          {plan.people.map((p) => (
            <div className="stmt__row" key={p.name + p.birthYear}>
              <dt className="stmt__label">{p.name} will be</dt>
              <dd className="stmt__value stmt__value--sm">{ageLabel(ageAt(p, t.freedom))}</dd>
            </div>
          ))}
          <div className="stmt__row">
            <dt className="stmt__label">What you'd leave behind</dt>
            <dd className="stmt__value stmt__value--sm">{legacyWords(plan, result)}</dd>
          </div>
        </dl>
      </div>

      <section className="sec" aria-labelledby="ov-tiers">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-tiers">
            What today's path pays for
          </h2>
          <span className="sec__aside">Needs first, then wants, then wishes</span>
        </div>
        <TierBar result={result} />
        <p className="comment ov-tiers__comment">
          {tierSentence(result)}{" "}
          {onTrack
            ? "Everything you've listed is covered by what you're saving now."
            : result.tiers[0].covered >= 0.995
              ? "The essentials are safe; the rest depends on saving more, going a little later, or trimming."
              : "Even the essentials aren't covered yet, so that's the first thing to close."}
        </p>
      </section>

      <section className="sec" aria-labelledby="ov-odds">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-odds">
            Your chances
          </h2>
          <span className="sec__aside">
            {hasOdds ? `${o.runs.toLocaleString("en-US")} simulated market histories` : "Not simulated"}
          </span>
        </div>
        {hasOdds ? (
          <div className="grid ov-odds">
            <div className="ov-odds__lead">
              <p className="ov-odds__big">
                Money lasts in <span className={`ov-odds__n ${oddsTone(o.lasts, "em")}`}>{percent(o.lasts)}</span> of market histories
              </p>
              <p className="ov-odds__word">
                <b>{oddsWord(o.lasts)}</b> that the whole plan, wants and wishes included, is paid for to {lastYear}.
              </p>
              <p className="comment">
                {needsSafer ? (
                  <>
                    Needs are safer than the whole plan: they last in <b>{percent(o.needsLast)}</b> of histories. In a bad run you'd cut wishes and then wants first, so
                    that gap is your cushion. The wider it is, the more room you have to adjust without touching the essentials.
                  </>
                ) : o.lasts >= 0.95 ? (
                  <>Needs and the whole plan both last in nearly every history, so markets would have to be unusually bad to threaten either.</>
                ) : (
                  <>
                    Needs alone last in <b>{percent(o.needsLast)}</b> of histories, about the same as the whole plan. There's little left to trim in a bad run, so the
                    essentials rest on the same markets as everything else.
                  </>
                )}{" "}
                Each history replays your plan against random yearly returns, centred on {pct1(plan.assumptions.returnAfter)} a year after inflation and swinging by about{" "}
                {pct1(plan.assumptions.volatilityAfter)} in freedom.
              </p>
            </div>
            <dl className="stmt ov-odds__rows">
              <div className="stmt__row">
                <dt className="stmt__label">
                  Needs alone last in
                  <small>{oddsWord(o.needsLast)}. Wants and wishes set aside.</small>
                </dt>
                <dd className={`stmt__value ${oddsTone(o.needsLast, "stmt__value")}`}>{percent(o.needsLast)}</dd>
              </div>
              {plan.legacy.mode !== "spend" && (
                <div className="stmt__row">
                  <dt className="stmt__label">
                    Legacy left intact in
                    <small>
                      {oddsWord(o.legacy)}. {legacyWords(plan, result)}.
                    </small>
                  </dt>
                  <dd className={`stmt__value ${oddsTone(o.legacy, "stmt__value")}`}>{percent(o.legacy)}</dd>
                </div>
              )}
            </dl>
          </div>
        ) : (
          <p className="comment">The market simulation hasn't run for this plan yet.</p>
        )}
      </section>

      <div className="grid ov-money">
        <section className="sec ov-money__chart" aria-labelledby="ov-chart">
          <div className="sec__head">
            <h2 className="sec__title" id="ov-chart">
              Where the money goes
            </h2>
            <span className="sec__aside">Year-end balance, today's dollars</span>
          </div>
          <BalanceChart
            years={chart.years}
            series={chart.series}
            band={chart.band}
            markers={chart.markers}
            target={{ year: freedomYear, value: result.requirement.nestEgg, label: `Needed at freedom ${moneyShort(result.requirement.nestEgg)}` }}
            ages={chart.ages}
            notes={chart.notes}
            height={340}
            ariaLabel={`Balance by year from ${chart.years[0]} to ${chart.years.at(-1)}. Needed at freedom: ${moneyShort(result.requirement.nestEgg)}. Projected: ${moneyShort(result.projectedAtFreedom)}.`}
          />
          <div className="ov-money__legend">
            <ChartLegend
              items={[
                { label: "Today's saving, steady returns", kind: "line", tone: "ink" },
                ...(chart.series.length > 1 ? [{ label: chart.series[1].label, kind: "dashed" as const, tone: "green" as const }] : []),
                ...(chart.band ? [{ label: chart.band.label, kind: "band" as const }] : []),
              ]}
            />
          </div>
          <p className="note">
            The line assumes steady average returns. The shaded band shows where the balance lands in the middle 80% of simulated markets; one history in ten does worse
            than its lower edge.
          </p>
        </section>

        <section className="sec ov-money__figures" aria-labelledby="ov-figures">
          <div className="sec__head">
            <h2 className="sec__title" id="ov-figures">
              The figures
            </h2>
          </div>
          <dl className="stmt">
            <div className="stmt__row">
              <dt className="stmt__label">
                Needed at freedom
                <small>
                  About {moneyShort(nestEggFuture)} in {freedomYear} dollars, at {pct1(plan.assumptions.inflation)} inflation a year.
                </small>
              </dt>
              <dd className="stmt__value">{money(result.requirement.nestEgg)}</dd>
            </div>
            <div className="stmt__row">
              <dt className="stmt__label">
                Projected at freedom
                <small>
                  Saving {money(plan.savings.monthlyContribution)} a month, growing {pct1(plan.assumptions.returnBefore)} a year after inflation.
                </small>
              </dt>
              <dd className={`stmt__value ${onTrack ? "stmt__value--green" : ""}`}>{money(result.projectedAtFreedom)}</dd>
            </div>
            <div className="stmt__row">
              <dt className="stmt__label">
                Saving needed a month
                <small>
                  {required === null
                    ? "Freedom has already begun, so more saving can't change it."
                    : `You save ${money(plan.savings.monthlyContribution)} today, ${money(Math.abs(required - plan.savings.monthlyContribution))} ${required > plan.savings.monthlyContribution ? "short" : "more than needed"}.`}
                </small>
              </dt>
              <dd className="stmt__value">{required === null ? "—" : money(required)}</dd>
            </div>
            <div className="stmt__row">
              <dt className="stmt__label">
                Earliest freedom
                <small>
                  {result.earliestFreedom === null
                    ? `Today's saving doesn't fund it before ${lead.name} is 80.`
                    : `${lead.name} would be ${ageLabel(ageAt(lead, result.earliestFreedom))}, on today's saving.`}
                </small>
              </dt>
              <dd className="stmt__value">{result.earliestFreedom === null ? "Not before 80" : monthLabel(result.earliestFreedom)}</dd>
            </div>
            <div className="stmt__row">
              <dt className="stmt__label">
                Money runs out
                <small>
                  {result.depletion === null
                    ? "On steady returns; the chances above allow for bad markets."
                    : plan.people.map((p) => `${p.name} ${Math.floor(ageAt(p, result.depletion!))}`).join(", ") + ", on steady returns."}
                </small>
              </dt>
              <dd className={`stmt__value ${result.depletion === null ? "stmt__value--green" : "stmt__value--red"}`}>
                {result.depletion === null ? `Not by ${lastYear}` : monthLabel(result.depletion)}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section className="sec" aria-labelledby="ov-moves">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-moves">
            Your biggest moves
          </h2>
          <button type="button" className="link" onClick={() => go("whatif")}>
            See all in What if
          </button>
        </div>
        {moves.length ? (
          <ul className="ov-moves">
            {moves.map((m) => (
              <MoveRow key={m.lever.id} impact={m} onTry={() => go("whatif")} />
            ))}
          </ul>
        ) : (
          <p className="comment">No open decisions to weigh yet. Add goals and income and they'll appear here.</p>
        )}
      </section>

      <section className="sec" aria-labelledby="ov-next">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-next">
            Next steps
          </h2>
          <button type="button" className="link" onClick={() => go("next")}>
            See all next steps
          </button>
        </div>
        {steps.length ? (
          <ul className="ov-steps">
            {steps.map((s) => (
              <li key={s.id} className="ov-steps__row">
                <span className={`tag tag--${s.urgency}`}>{URGENCY_LABEL[s.urgency]}</span>
                <button type="button" className="link ov-steps__title" onClick={() => go("next")}>
                  {s.title}
                </button>
                <span className="ov-steps__who">{ADVISORS[s.advisor].title}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="comment">Nothing needs attention right now.</p>
        )}
      </section>

      <section className="sec" aria-labelledby="ov-blind">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-blind">
            What this can't see
          </h2>
        </div>
        <ul className="ov-blind note">
          <li>The main path uses steady average returns; real markets swing, which is what the chances above simulate.</li>
          <li>Tax is one flat rate on everything you withdraw, not your actual brackets, accounts or state.</li>
          <li>Health costs usually rise faster than inflation. Here they grow with everything else unless you model them as a goal.</li>
          <li>Social Security survivor benefits aren't modelled: when one of you dies, the household keeps the larger benefit, not both.</li>
        </ul>
      </section>
    </div>
  );
}

function MoveRow({ impact: m, onTry }: { impact: LeverImpact; onTry: () => void }) {
  const none = <span className="ov-impact__none">no change</span>;
  return (
    <li className="ov-move">
      <div className="ov-move__what">
        <b>{m.lever.label}</b>
        <span className="note">{m.lever.detail}</span>
      </div>
      <dl className="ov-move__impact">
        <div>
          <dt>Funded</dt>
          <dd>{Math.abs(m.dFunded) < 0.5 ? none : <Delta value={m.dFunded} format={points} better="up" />}</dd>
        </div>
        <div>
          <dt>Saving needed</dt>
          <dd>
            {m.dRequiredMonthly === null || Math.abs(m.dRequiredMonthly) < 0.5 ? (
              none
            ) : (
              <Delta value={m.dRequiredMonthly} format={(n) => `${signed(n)} a mo`} better="down" />
            )}
          </dd>
        </div>
        <div>
          <dt>Money lasts</dt>
          <dd>{Math.abs(m.dLasts) < 0.5 ? none : <Delta value={m.dLasts} format={points} better="up" />}</dd>
        </div>
      </dl>
      <button type="button" className="btn btn--line btn--sm ov-move__try" onClick={onTry} aria-label={`Try “${m.lever.label}” in What if`}>
        Try in What if
      </button>
    </li>
  );
}
