import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ageAt, project, yearOfMonth, type Result } from "../engine";
import { ageLabel, money, moneyShort, monthLabel, percent } from "../format";
import type { Plan } from "../plan";

interface Props {
  plan: Plan;
  result: Result;
}

const LEGACY_COPY: Record<Plan["legacy"]["mode"], string> = {
  spend: "Spend down to zero by the end of the plan",
  target: "Leave a set amount",
  preserve: "Live off returns; keep the principal for the next generation",
};

export function PlanPage({ plan, result }: Props) {
  const { timeline, requirement } = result;
  const person = plan.people[plan.freedom.person] ?? plan.people[0];
  const freedomYear = yearOfMonth(timeline.freedom);
  const yearsToFreedom = (timeline.freedom - timeline.start) / 12;
  const nominalFactor = Math.pow(1 + plan.assumptions.inflation, yearsToFreedom);
  const onTrack = result.gap <= 0;

  const funded = useMemo(() => {
    if (result.requiredMonthly === null) return null;
    return project({ ...plan, savings: { ...plan.savings, monthlyContribution: result.requiredMonthly } });
  }, [plan, result.requiredMonthly]);

  const chartData = result.years.map((y, i) => ({
    year: y.year,
    current: Math.max(0, Math.round(y.endBalance)),
    funded: funded ? Math.max(0, Math.round(funded.years[i]?.endBalance ?? 0)) : undefined,
  }));

  const contributionChange = result.requiredMonthly === null ? null : result.requiredMonthly - plan.savings.monthlyContribution;

  return (
    <div className="page">
      <header className="page__head">
        <h1>Your freedom plan</h1>
        <p className="page__lede">All amounts in today's dollars unless marked otherwise.</p>
      </header>

      <section className="kpis" aria-label="Targets">
        <article className="kpi">
          <h2 className="kpi__label">Freedom date</h2>
          <p className="kpi__value">{monthLabel(timeline.freedom)}</p>
          <p className="kpi__sub">
            {plan.people.map((p) => `${p.name} ${ageLabel(ageAt(p, timeline.freedom))}`).join(" · ")}
          </p>
          <p className={`chip ${onTrack ? "chip--good" : "chip--warn"}`}>
            {onTrack ? "On track" : `Short ${moneyShort(result.gap)}`}
          </p>
        </article>

        <article className="kpi">
          <h2 className="kpi__label">Nest egg needed at freedom</h2>
          <p className="kpi__value">{moneyShort(requirement.nestEgg)}</p>
          <p className="kpi__sub">
            About {moneyShort(requirement.nestEgg * nominalFactor)} in {freedomYear} dollars
          </p>
        </article>

        <article className="kpi">
          <h2 className="kpi__label">Projected at freedom</h2>
          <p className="kpi__value">{moneyShort(result.projectedAtFreedom)}</p>
          <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(result.fundedRatio, 1) * 100)} aria-label="Share funded">
            <span style={{ width: `${Math.min(result.fundedRatio, 1) * 100}%` }} />
          </div>
          <p className="kpi__sub">{percent(result.fundedRatio)} of the target</p>
        </article>

        <article className="kpi">
          <h2 className="kpi__label">Monthly saving needed</h2>
          <p className="kpi__value">{result.requiredMonthly === null ? "—" : money(result.requiredMonthly)}</p>
          <p className="kpi__sub">
            {contributionChange === null
              ? "Freedom has already started."
              : contributionChange > 0
                ? `You save ${money(plan.savings.monthlyContribution)} now: ${money(contributionChange)} more a month closes the gap.`
                : `You save ${money(plan.savings.monthlyContribution)} now: ${money(-contributionChange)} a month more than needed.`}
          </p>
        </article>
      </section>

      <section className="card">
        <div className="card__head">
          <h2>Projected investments</h2>
          <ul className="legend" aria-hidden>
            <li><span className="swatch swatch--current" /> Current saving</li>
            {funded && <li><span className="swatch swatch--funded" /> Saving {money(result.requiredMonthly!)}/mo</li>}
          </ul>
        </div>
        <div className="chart">
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={chartData} margin={{ top: 16, right: 16, bottom: 0, left: 8 }}>
              <defs>
                <linearGradient id="fill-current" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--blue)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--blue)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: "var(--line)" }} tick={{ fill: "var(--muted)", fontSize: 12 }} minTickGap={24} />
              <YAxis tickFormatter={(v: number) => moneyShort(v)} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 12 }} width={72} />
              <Tooltip
                formatter={(v, name) => [money(Number(v)), name === "current" ? "Current saving" : "Fully funded"]}
                labelFormatter={(y) => `End of ${y}`}
                contentStyle={{ borderRadius: 8, border: "1px solid var(--line)", boxShadow: "0 4px 16px rgb(15 23 42 / 0.08)" }}
              />
              <ReferenceLine x={freedomYear} stroke="var(--ink)" strokeDasharray="3 3" label={{ value: "Freedom", position: "insideTopLeft", fill: "var(--ink)", fontSize: 12 }} />
              <Area type="monotone" dataKey="current" stroke="var(--blue)" strokeWidth={2} fill="url(#fill-current)" isAnimationActive={false} />
              {funded && <Line type="monotone" dataKey="funded" stroke="var(--green)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />}
              <ReferenceDot x={freedomYear} y={Math.round(requirement.nestEgg)} r={5} fill="var(--green)" stroke="white" strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="card__note">
          {result.depletion === null
            ? `On the current path the money lasts through the end of the plan (${person.name} ${person.lifeExpectancy}).`
            : `On the current path the money runs out in ${monthLabel(result.depletion)}, when ${person.name} is ${ageLabel(ageAt(person, result.depletion))}.`}
        </p>
      </section>

      <div className="split">
        <section className="card">
          <div className="card__head">
            <h2>What the nest egg pays for</h2>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Goal</th>
                <th scope="col" className="num">Per year at freedom</th>
                <th scope="col" className="num">Share of nest egg</th>
              </tr>
            </thead>
            <tbody>
              {result.goals.map((g) => {
                const goal = plan.goals.find((x) => x.id === g.id)!;
                return (
                  <tr key={g.id}>
                    <th scope="row">
                      {g.name}
                      {g.beforeFreedom > 0 && <span className="cell-note">{money(g.beforeFreedom)} paid before freedom</span>}
                    </th>
                    <td className="num">{goal.frequency === "once" ? <span className="muted">one time</span> : money(g.annualAtFreedom)}</td>
                    <td className="num">{money(g.nestEggShare)}</td>
                  </tr>
                );
              })}
              {result.incomePV > 0 && (
                <tr>
                  <th scope="row">Income: Social Security and others</th>
                  <td className="num">{result.incomeAtFreedom > 0 ? `−${money(result.incomeAtFreedom)}` : <span className="muted">starts later</span>}</td>
                  <td className="num">−{money(result.incomePV * (plan.legacy.mode === "preserve" && requirement.spendingPV > 0 ? requirement.nestEgg / requirement.spendingPV : 1))}</td>
                </tr>
              )}
              {plan.legacy.mode === "target" && (
                <tr>
                  <th scope="row">Legacy: {money(plan.legacy.target)} left at the end</th>
                  <td className="num" />
                  <td className="num">{money(requirement.legacyPV)}</td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className="num">{money(result.spendingAtFreedom - result.incomeAtFreedom)}</td>
                <td className="num">{money(requirement.nestEgg)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="card__note">
            {LEGACY_COPY[plan.legacy.mode]}. Shares are present values at the freedom date, grossed up for a{" "}
            {percent(plan.assumptions.withdrawalTax)} withdrawal tax; they add up exactly unless income exceeds spending in some years.
          </p>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>What this plan assumes</h2>
          </div>
          <dl className="facts">
            <div><dt>Return while saving</dt><dd>{percent(plan.assumptions.returnBefore)} a year after inflation</dd></div>
            <div><dt>Return in freedom</dt><dd>{percent(plan.assumptions.returnAfter)} a year after inflation</dd></div>
            <div><dt>Inflation</dt><dd>{percent(plan.assumptions.inflation)} a year (used only for future-dollar figures)</dd></div>
            <div><dt>Tax on withdrawals</dt><dd>{percent(plan.assumptions.withdrawalTax)} flat</dd></div>
            <div><dt>Plan ends</dt><dd>{plan.people.map((p) => `${p.name} at ${p.lifeExpectancy}`).join(", ")}</dd></div>
          </dl>
          <h3 className="subhead">What it can't see</h3>
          <ul className="caveats">
            <li>Bad market years early in freedom. Returns here are steady averages; real ones are not.</li>
            <li>Which account money comes from. Taxes are one flat rate.</li>
            <li>Health costs rising faster than general inflation.</li>
          </ul>
        </section>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Year by year</h2>
          <p className="muted">Current saving path</p>
        </div>
        <div className="table-scroll" tabIndex={0} aria-label="Year by year projection">
          <table className="table table--dense">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Ages</th>
                <th scope="col" className="num">Saved</th>
                <th scope="col" className="num">Goal spending</th>
                <th scope="col" className="num">Income</th>
                <th scope="col" className="num">Withdrawn</th>
                <th scope="col" className="num">Balance</th>
                <th scope="col" className="num">In that year's $</th>
                <th scope="col">Events</th>
              </tr>
            </thead>
            <tbody>
              {result.years.map((y) => (
                <tr key={y.year} className={`${y.phase === "transition" ? "is-freedom" : ""}${y.endBalance < 0 ? " is-short" : ""}`}>
                  <th scope="row">{y.year}</th>
                  <td>{y.ages.join(" / ")}</td>
                  <td className="num">{y.contributions ? money(y.contributions) : ""}</td>
                  <td className="num">{y.goalSpending ? money(y.goalSpending) : ""}</td>
                  <td className="num">{y.income ? money(y.income) : ""}</td>
                  <td className="num">{y.withdrawals ? money(y.withdrawals) : ""}</td>
                  <td className="num">{money(y.endBalance)}</td>
                  <td className="num muted">{money(y.endBalanceNominal)}</td>
                  <td className="events">{y.events.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
