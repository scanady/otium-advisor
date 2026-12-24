import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { yearOfMonth, type Result } from "@kumiren/engine";
import { chancePercent, estimate } from "@kumiren/engine/format";
import { isGain, whatYouCanDo } from "../decisions";
import { balanceChartSays, DEFINITIONS, marketPathText, pathRunsOut, planPathText, planRunsOut, planShortYear, warningSentence, worseCuts } from "../narrative";
import { nameOf } from "@kumiren/engine/people";
import { hasPricedGoal, type Plan } from "@kumiren/engine/plan";
import { hrefTo } from "../routes";
import type { AdvisorState } from "../useAdvisor";
import { Define } from "./answer";
import { axisTop, BalanceChart, type ChartMarker, type ChartSeries } from "./BalanceChart";
import { MarketTable } from "./MarketTable";
import "./DifferentPaths.css";

const nonNegative = (xs: number[]) => xs.map((v) => Math.max(0, v));

/** Your plan, a worse market and a better market year by year, and the warning line: Empty of markets until they have run. */
function pathSeries(result: Result): ChartSeries[] {
  const m = result.odds.markets;
  const series: ChartSeries[] = [{ id: "plan", label: "Your plan", values: nonNegative(result.onPlan.path), kind: "line", tone: "blue" }];
  if (!m) return series;
  series.push(
    { id: "worse", label: "A worse market", values: nonNegative(m.worse.path), kind: "line", tone: "red" },
    { id: "better", label: "A better market", values: nonNegative(m.better.path), kind: "line", tone: "green" },
    { id: "warning", label: "Warning line", values: nonNegative(m.warning.line), kind: "dashed", tone: "amber" },
  );
  return series;
}

/** Where a worse market starts cutting, and the year you'd know. */
function pathMarkers(result: Result): ChartMarker[] {
  const cuts = worseCuts(result);
  const callout = result.odds.markets?.warning.callout;
  return [
    ...(cuts ? [{ year: yearOfMonth(cuts.month), label: "Worse market cuts", tone: "red" as const }] : []),
    ...(callout ? [{ year: callout.year, label: "You'd know", tone: "amber" as const }] : []),
  ];
}

/** What the plan assumes and what the two markets are, said once: where the section introduces them. */
const INTRO = "Your plan assumes the same returns every year, and real markets wander. A worse market is one of the worst 10 in 100; a better market beats three in four.";

/** Years kept on the chart after the last path runs out, when the plan itself falls short. */
const RUN_OUT_TAIL = 3;

/**
 * "If things go differently": what a worse and a better market would do, how you'd see it coming, and what you can do
 * now. The nest egg year by year on three paths, with freedom, where a worse market starts cutting and the warning
 * line marked, and the same in words beneath it, naming only what differs from your plan.
 *
 * When the plan already runs short of built-in costs and needs, stress-testing is the wrong story: it says so first,
 * puts what you can do ahead of the chart, and crops the chart to the years that matter.
 *
 * This is the one chart of the nest egg over time: hovering a year gives everyone's age and what happens in it.
 */
export function DifferentPaths({ plan, movePlan, result, advisor, today }: { plan: Plan; movePlan: Plan; result: Result; advisor: AdvisorState | null; today: Date }) {
  const m = result.odds.markets;
  const freedomYear = yearOfMonth(result.timeline.freedom);
  const shortYear = planShortYear(result);
  const short = shortYear !== null;
  const lastYear = result.years.at(-1)?.year ?? freedomYear;
  // When every path runs out, the chart ends a few years after the last of them.
  const outs = m ? [planRunsOut(result), pathRunsOut(result, m.worse.path), pathRunsOut(result, m.better.path)] : [];
  const allOut = short && outs.length === 3 && outs.every((y) => y !== null);
  const endYear = allOut ? Math.min(lastYear, Math.max(...(outs as number[])) + RUN_OUT_TAIL) : lastYear;
  const keep = useMemo(() => result.years.filter((y) => y.year <= endYear).length, [result.years, endYear]);
  const years = useMemo(() => result.years.slice(0, keep).map((y) => y.year), [result.years, keep]);
  const series = useMemo(
    () => pathSeries(result).filter((s) => !short || s.id !== "warning").map((s) => ({ ...s, values: s.values.slice(0, keep) })),
    [result, short, keep],
  );
  const markers = useMemo<ChartMarker[]>(() => {
    const out = planRunsOut(result);
    return [
      { year: freedomYear, label: "Freedom", tone: "ink" as const },
      ...pathMarkers(result).filter((k) => !short || k.tone !== "amber"),
      ...(out !== null ? [{ year: out, label: "Runs out", tone: "red" as const }] : []),
    ].filter((k) => k.year <= endYear);
  }, [result, freedomYear, short, endYear]);
  const ages = useMemo(() => plan.people.map((p, i) => ({ name: nameOf(p, i), ages: result.years.slice(0, keep).map((y) => y.ages[i]) })), [plan.people, result.years, keep]);
  const notes = useMemo(() => {
    const by: Record<number, string[]> = {};
    for (const y of result.onPlan.years) if (y.events.length) by[y.year] = y.events.map((e) => e.label);
    return by;
  }, [result]);
  // The chart is the plan's: its path and a worse market, and a better one up to twice the plan's own peak. What would
  // flatten them against the floor is said in words instead.
  const { scaleTo, target, beyond } = useMemo(() => {
    const peak = (id: string) => Math.max(0, ...((series.find((s) => s.id === id)?.values ?? []) as number[]));
    const planPeak = peak("plan");
    const top = Math.max(1, planPeak, peak("worse"), peak("warning"), Math.min(peak("better"), planPeak > 0 ? 2 * planPeak : Infinity));
    const needed = hasPricedGoal(plan) ? result.requirement.nestEgg : null;
    const fits = needed !== null && needed <= top * 1.6;
    const scaleTo = fits ? Math.max(top, needed) : top;
    const beyond: string[] = [];
    if (peak("better") > axisTop(scaleTo)) beyond.push(`A better market reaches ${estimate(peak("better"))}, above the top of the chart.`);
    if (needed !== null && !fits) beyond.push(`Freedom needs ${estimate(needed)} at the freedom date, above the top of the chart.`);
    return { scaleTo, target: fits ? { year: freedomYear, value: needed, label: `Needed ${estimate(needed)}` } : undefined, beyond };
  }, [plan, result, series, freedomYear]);
  const priced = advisor && !advisor.updating ? advisor.priced : null;
  const moves = useMemo(() => whatYouCanDo(movePlan, priced, today), [movePlan, priced, today]);
  // When the plan itself runs short, a move is good news only if it gains meaningfully: one that shifts a year says nothing worth green.
  const noneClose = short && !moves.some((mv) => isGain(mv.gain));
  const warning = warningSentence(result);
  const says = `${balanceChartSays(result)} ${worseCuts(result)?.line ?? ""}`.trim();

  const none = (
    <p className="note">
      None of these closes much of the gap on its own: <a href={hrefTo("decide")}>weigh them together in Decide</a>.
    </p>
  );
  const movesList =
    moves.length === 0 ? (
      short && advisor ? (
        <p className="note">
          No single move closes that gap: <a href={hrefTo("decide")}>weigh the date, saving and goals together in Decide</a>.
        </p>
      ) : (
        <p className="note">{advisor ? <>None of the changes Kumiren has priced does better in a worse market. Spending less can: <a href={hrefTo("decide", "explore")}>try it in Explore</a>.</> : "Working out what you could change…"}</p>
      )
    ) : (
      <>
        {noneClose && none}
        <ul className={`dp__moves${short ? " dp__moves--fix" : ""}`}>
          {moves.map((mv) => (
            <li key={`${mv.key}:${mv.option}`}>
              <a className="dp__move" href={hrefTo("decide", mv.itemId)}>
                <b>{mv.label}</b>
                <em className={short ? "dp__effect--small" : undefined}>{short && mv.onPlan ? `On your plan, ${mv.onPlan}. In a worse market, ${mv.effect.split(";")[0]}` : `In a worse market, ${mv.effect}`}</em>
                <ChevronRight size={16} aria-hidden className="dp__go" />
              </a>
            </li>
          ))}
        </ul>
      </>
    );
  const chart = (
    <div className="dp__chart" data-markets>
      <BalanceChart
        years={years}
        series={series}
        markers={markers}
        target={target}
        scaleTo={scaleTo}
        reached={{ year: freedomYear, value: result.projectedAtFreedom, label: `${estimate(result.projectedAtFreedom)} at freedom` }}
        ages={ages}
        notes={notes}
        height={short ? 240 : 300}
        ariaLabel={says}
      />
      {beyond.map((line) => (
        <p className="note" key={line}>
          {line}
        </p>
      ))}
      <p className="note">
        {short ? "Year-end nest egg in today's dollars." : "Year-end nest egg in today's dollars. The dashed warning line is the balance a quarter of the market runs fall below that year."}
      </p>
      {m && allOut && (
        <p className="dp__allout">
          <b>All three run out by {Math.max(...(outs as number[]))}.</b>
        </p>
      )}
      {/* The key to the three lines, always: without it a chart of three colours says nothing. */}
      {m && (
        <ul className="dp__paths">
          <Path tone="blue" name="Your plan" text={planPathText(result)} />
          <Path tone="red" name="A worse market" text={marketPathText(m.worse, result)} />
          <Path tone="green" name="A better market" text={marketPathText(m.better, result)} />
        </ul>
      )}
      {!short && <MarketTable result={result} />}
    </div>
  );

  return (
    <section className="sec dp" aria-labelledby="dp-title">
      <h2 className="sec__title" id="dp-title">
        If things go differently
      </h2>
      {!m ? (
        <>
          <p className="dp__intro">{INTRO}</p>
          <p className="note" data-markets>
            Working out how the market runs treat your plan…
          </p>
        </>
      ) : short ? (
        <>
          <p className="dp__intro">
            <b>Your plan already runs short in {shortYear}, before markets come into it.</b>
          </p>
          <h3 className="dp__h">What you can do now</h3>
          {movesList}
          <h3 className="dp__h">Your nest egg, year by year</h3>
          {chart}
        </>
      ) : (
        <>
          <p className="dp__answer" data-markets>
            {worseCuts(result)?.line ?? "In a worse market, nothing is cut."}
          </p>
          <p className="dp__intro">{INTRO}</p>
          {chart}
          <div className="dp__cols" data-markets>
            <div className="dp__side">
              <h3 className="dp__h">
                How you'd see it coming{" "}
                <Define term="Warning line">{DEFINITIONS.warning}</Define>
              </h3>
              <p className="dp__watch">{warning}</p>
            </div>
            <div className="dp__side">
              <h3 className="dp__h">What you can do now</h3>
              {movesList}
            </div>
          </div>
        </>
      )}
      {m && (
        <p className="dp__foot" data-markets>
          Needs last to the end in <b>{chancePercent(m.needsHold)}</b> of market runs; your bar is {chancePercent(plan.objective.needsHold)}.{" "}
          <a className="link" href={hrefTo("decide")}>
            Weigh the options in Decide ›
          </a>
        </p>
      )}
    </section>
  );
}

function Path({ tone, name, text }: { tone: "blue" | "red" | "green"; name: string; text: string }) {
  return (
    <li className="dp__path">
      <i className={`bchart__key bchart__key--${tone}`} aria-hidden />
      <span>
        <b>{name}</b>
        <span>{text}</span>
      </span>
    </li>
  );
}
