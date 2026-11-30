import { useDeferredValue, useMemo, useState } from "react";
import { Sentence, TierBar } from "../components/answer";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../components/BalanceChart";
import { ageAt, project, TIER_LABEL, withContribution, yearOfMonth, type CostLine, type LeverImpact, type Result, type Tier } from "../engine";
import { ageLabel, money, moneyRound, moneyShort, monthLabel, monthLabelLong, percent, points, signed } from "../format";
import { ADVISORS } from "../guidance";
import { oddsWord, tierSentence, type Segment } from "../narrative";
import type { PageProps } from "./types";
import "./OverviewPage.css";

const URGENCY_LABEL = { now: "Now", soon: "Before freedom", later: "Worth doing" } as const;
const MOVES_SHOWN = 4;

/** The status half of the answer: where you stand, nothing about what to do. */
function status(r: Result): Segment[] {
  const when = monthLabelLong(r.timeline.freedom);
  if (r.gap <= 0) {
    return [{ text: "You're on track for freedom in " }, { text: when, tone: "strong" }, { text: ", with " }, { text: moneyShort(-r.gap), tone: "green" }, { text: " to spare." }];
  }
  return [
    { text: "You're " },
    { text: percent(Math.max(0, r.fundedRatio)), tone: "green" },
    { text: " of the way to freedom in " },
    { text: when, tone: "strong" },
    { text: ". " },
    { text: `${moneyShort(r.gap)} short`, tone: "strong" },
    { text: ` of the ${moneyShort(r.requirement.nestEgg)} it takes.` },
  ];
}

function impactWords(i: LeverImpact): string {
  const parts = [`${points(i.dFunded)} funded`];
  if (i.dRequiredMonthly !== null && Math.abs(i.dRequiredMonthly) >= 1) parts.push(`${signed(i.dRequiredMonthly)}/mo`);
  return parts.join(" · ");
}

/** Pick moves, see them together, carry them into What if. */
function ClosePanel({ plan, result, levers, recs, go, openWhatIf }: Pick<PageProps, "plan" | "result" | "levers" | "recs" | "go" | "openWhatIf">) {
  const moves = useMemo(() => levers.slice(0, MOVES_SHOWN), [levers]);
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = useMemo(() => moves.filter((m) => picked.includes(m.lever.id)), [moves, picked]);
  const draft = useMemo(() => chosen.reduce((p, m) => m.lever.apply(p), plan), [chosen, plan]);
  const deferredDraft = useDeferredValue(draft);
  const combined = useMemo(
    () => (deferredDraft !== plan ? project(deferredDraft, { runs: 300, skipEarliest: true }) : null),
    [deferredDraft, plan],
  );
  const onTrack = result.gap <= 0;
  const first = recs[0];
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <section className="ov-act" aria-labelledby="ov-act-title">
      <h2 id="ov-act-title" className="ov-act__title">
        {onTrack ? "Make it sturdier" : `Ways to close the ${moneyShort(result.gap)} gap`}
      </h2>
      {result.requiredMonthly !== null && !onTrack && (
        <p className="ov-act__lede">
          Saving <b>{money(result.requiredMonthly)}</b> a month closes it alone, {money(result.requiredMonthly - plan.savings.monthlyContribution)} more than today. Or combine
          smaller moves:
        </p>
      )}
      {moves.length === 0 ? (
        <p className="ov-act__lede">Working out your options…</p>
      ) : (
        <ul className="ov-moves">
          {moves.map((m) => (
            <li key={m.lever.id}>
              <label className={`ov-move${picked.includes(m.lever.id) ? " is-on" : ""}`}>
                <input type="checkbox" checked={picked.includes(m.lever.id)} onChange={() => toggle(m.lever.id)} />
                <span className="ov-move__label">{m.lever.label}</span>
                <span className={`ov-move__impact${m.dFunded > 0.5 ? " is-good" : ""}`}>{impactWords(m)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <div className="ov-act__result" aria-live="polite">
        {combined ? (
          <>
            <p>
              Together: <b>{percent(Math.max(0, result.fundedRatio))}</b> → <b className="em--green">{percent(Math.max(0, combined.fundedRatio))}</b> funded
              {combined.requiredMonthly !== null && result.requiredMonthly !== null && (
                <>
                  , saving needed <b>{money(combined.requiredMonthly)}</b>/mo
                </>
              )}
              , money lasts in <b>{percent(combined.odds.lasts)}</b> of market histories (now {percent(result.odds.lasts)}).
            </p>
            <button type="button" className="btn btn--green" onClick={() => openWhatIf(draft)}>
              Try these in What if
            </button>
          </>
        ) : (
          <p className="muted">Tick moves to see what they do together. Nothing changes until you choose.</p>
        )}
      </div>
      <p className="ov-act__more">
        <button type="button" className="link" onClick={() => go("whatif")}>
          All {levers.length} moves and every control
        </button>
      </p>
      {first && (
        <div className="ov-act__step">
          <span className={`tag tag--${first.urgency}`}>{URGENCY_LABEL[first.urgency]}</span>
          <p>
            <b>{first.title}</b>
            <span className="muted"> · {ADVISORS[first.advisor].title}</span>
          </p>
          <button type="button" className="link" onClick={() => go("next")}>
            All {recs.length} next steps
          </button>
        </div>
      )}
    </section>
  );
}

const COST_GROUPS: { id: Tier | "tax"; label: string }[] = [
  { id: "base", label: TIER_LABEL.base },
  { id: "need", label: TIER_LABEL.need },
  { id: "want", label: TIER_LABEL.want },
  { id: "wish", label: TIER_LABEL.wish },
  { id: "tax", label: "Tax" },
];

/** What a year of freedom costs, where the money comes from, and the built-in costs made visible. */
function CostOfFreedom({ plan, result, go }: Pick<PageProps, "plan" | "result" | "go">) {
  const costs = result.costs;
  const sumOf = (g: string) => costs.filter((c) => c.group === g).reduce((a, c) => a + c.averageAnnual, 0);
  const total = result.averageAnnualCost;
  const income = -sumOf("income");
  const fromSavings = Math.max(0, total - income);
  const groups = COST_GROUPS.map((g) => ({ ...g, value: sumOf(g.id) })).filter((g) => g.value > 0.5);
  const base = costs.filter((c) => c.group === "base");
  const fees = costs.find((c) => c.id === "fees");
  const tax = costs.find((c) => c.id === "tax");
  const each = plan.people.length > 1 ? " each" : "";
  const describe = (c: CostLine): string => {
    const b = plan.baseline.find((x) => x.id === c.id);
    if (!b || !b.enabled) return "Off";
    if (b.id === "unplanned") return `${percent(b.amount)} on top of recurring goals`;
    if (b.id === "long-term-care") return `${moneyRound(b.amount)} a year${each}, ${b.years ?? 2} years from ${b.startAge ?? 85}`;
    if (b.id === "health-before-medicare") return `${moneyRound(b.amount)} a year${each} until 65`;
    return `${moneyRound(b.amount)} a year${each} from 65, rising faster than inflation`;
  };

  return (
    <section className="sec" aria-labelledby="ov-cost">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-cost">
          What a year of freedom costs
        </h2>
        <span className="sec__aside">Average across freedom, today's dollars</span>
      </div>
      <p className="ov-cost__answer">
        About <b>{moneyRound(total)}</b> a year. {income > 0 ? (
          <>
            Social Security and other income cover <b>{moneyRound(income)}</b>; your savings cover <b>{moneyRound(fromSavings)}</b>.
          </>
        ) : (
          <>Your savings cover all of it.</>
        )}
      </p>

      <div className="ov-cost__bar" role="img" aria-label={groups.map((g) => `${g.label} ${moneyRound(g.value)}`).join(", ")}>
        {groups.map((g) => (
          <span key={g.id} className={`ov-cost__seg ov-cost__seg--${g.id}`} style={{ flexGrow: g.value }} />
        ))}
      </div>
      <div className="ov-cost__keys">
        {groups.map((g) => (
          <span key={g.id} style={{ flexGrow: g.value }}>
            <i className={`ov-cost__key ov-cost__key--${g.id}`} aria-hidden />
            {g.label} <b className="num">{moneyRound(g.value)}</b>
          </span>
        ))}
      </div>
      {income > 0 && (
        <div className="ov-cost__income">
          <span className="ov-cost__income-bar" style={{ width: `${Math.min(100, (income / total) * 100)}%` }} />
          <span className="ov-cost__income-label">
            Paid by income <b className="num">{moneyRound(income)}</b>
          </span>
        </div>
      )}

      <div className="grid ov-cost__detail">
        <div className="ov-cost__base">
          <h3 className="ov-h3">Built in, whether or not you list them</h3>
          <ul className="ov-lines">
            {base.map((c) => (
              <li key={c.id} className={c.averageAnnual <= 0.5 && describe(c) === "Off" ? "is-off" : ""}>
                <span>
                  {c.label}
                  <small>{describe(c)}</small>
                </span>
                <b className="num">{moneyRound(c.averageAnnual)}</b>
              </li>
            ))}
          </ul>
          <button type="button" className="link" onClick={() => go("goals")}>
            See or adjust built-in costs
          </button>
        </div>
        <div className="ov-cost__other">
          <h3 className="ov-h3">Also inside the numbers</h3>
          <ul className="ov-lines">
            {tax && (
              <li>
                <span>
                  {tax.label}
                  <small>On what you draw from savings</small>
                </span>
                <b className="num">{moneyRound(tax.averageAnnual)}</b>
              </li>
            )}
            {fees && (
              <li>
                <span>
                  {fees.label}
                  <small>Taken from returns; adds {moneyRound(fees.nestEggShare)} to the nest egg</small>
                </span>
                <b className="num">{moneyRound(fees.averageAnnual)}</b>
              </li>
            )}
          </ul>
          <button type="button" className="link" onClick={() => go("assumptions")}>
            Change tax and fee assumptions
          </button>
        </div>
      </div>
    </section>
  );
}

export function OverviewPage(props: PageProps) {
  const { plan, result, go } = props;
  const t = result.timeline;
  const o = result.odds;
  const hasOdds = o.runs > 0 && !Number.isNaN(o.lasts);
  const freedomYear = yearOfMonth(t.freedom);
  const lead = plan.people[plan.freedom.person] ?? plan.people[0];

  const required = result.requiredMonthly;
  const showFunded = required !== null && Math.abs(required - plan.savings.monthlyContribution) >= 1;
  const funded = useMemo(
    () => (showFunded && required !== null ? project(withContribution(plan, required), { runs: 0, skipEarliest: true }) : null),
    [plan, required, showFunded],
  );

  const chart = useMemo(() => {
    const years = result.years.map((y) => y.year);
    const series: ChartSeries[] = [
      { id: "steady", label: "Today's saving", values: result.years.map((y) => Math.max(0, y.endBalance)), kind: "line", tone: "ink" },
    ];
    if (funded && required !== null && funded.years.length === years.length) {
      series.push({ id: "funded", label: `Saving ${money(required)}/mo`, values: funded.years.map((y) => Math.max(0, y.endBalance)), kind: "dashed", tone: "green" });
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

  return (
    <div className="stack ov">
      <div className="grid ov-hero">
        <div className="ov-hero__status">
          <Sentence as="h1" segments={status(result)} className="answer ov-hero__answer" />
          <p className="ov-hero__ages">
            {plan.people.map((p) => `${p.name} ${ageLabel(ageAt(p, t.freedom))}`).join(" · ")} at freedom
            {result.earliestFreedom !== null && result.earliestFreedom > t.freedom && (
              <> · today's saving gets there in {monthLabel(result.earliestFreedom)} ({lead.name} {ageLabel(ageAt(lead, result.earliestFreedom))})</>
            )}
          </p>
          <TierBar result={result} compact />
          <p className="comment">{tierSentence(result)}</p>
          {hasOdds && (
            <p className="ov-hero__odds">
              <span>
                Money lasts in <b className={o.lasts < 0.35 ? "em--red" : o.lasts >= 0.75 ? "em--green" : ""}>{percent(o.lasts)}</b> of market histories
                <span className="muted"> ({oddsWord(o.lasts).toLowerCase()})</span>
              </span>
              <span>
                Built-in costs and needs alone: <b className={o.needsLast >= 0.75 ? "em--green" : ""}>{percent(o.needsLast)}</b>
              </span>
            </p>
          )}
        </div>
        <ClosePanel {...props} />
      </div>

      <CostOfFreedom plan={plan} result={result} go={go} />

      <section className="sec" aria-labelledby="ov-chart">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-chart">
            Where the money goes
          </h2>
          <ChartLegend
            items={[
              ...chart.series.map((s) => ({ label: s.label, kind: s.kind, tone: s.tone })),
              ...(chart.band ? [{ label: chart.band.label, kind: "band" as const }] : []),
            ]}
          />
        </div>
        <BalanceChart
          years={chart.years}
          series={chart.series}
          band={chart.band}
          markers={chart.markers}
          target={{ year: freedomYear, value: result.requirement.nestEgg, label: `Needed at freedom ${moneyShort(result.requirement.nestEgg)}` }}
          ages={chart.ages}
          notes={chart.notes}
          height={300}
          ariaLabel={`Year-end balance in today's dollars from ${chart.years[0]} to ${chart.years.at(-1)}.`}
        />
        <p className="note">
          Hover or use the arrow keys for any year.{" "}
          {result.depletion !== null
            ? `On steady returns and today's saving, the money runs out in ${monthLabel(result.depletion)}.`
            : "On steady returns and today's saving, the money lasts through the plan."}{" "}
          <button type="button" className="link" onClick={() => go("years")}>
            Year by year
          </button>
        </p>
      </section>

      <details className="ov-more">
        <summary>What this plan can't see</summary>
        <ul>
          <li>The main line uses steady average returns; the shaded band and the chances come from 1,000 simulated market histories.</li>
          <li>Tax is one flat rate on what you withdraw, not your real brackets, accounts or state.</li>
          <li>Social Security survivor benefits aren't modelled: when one of you dies, the household keeps the larger benefit, not both.</li>
          <li>Built-in costs are national estimates. Your own quotes are better; change them on Goals.</li>
        </ul>
      </details>
    </div>
  );
}
