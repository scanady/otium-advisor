import { useEffect, useMemo, useRef, useState } from "react";
import { AnswerRing, Define, Sentence, TierBar } from "../components/answer";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../components/BalanceChart";
import { AdvisorAvatar } from "../components/Avatar";
import { AssetWarnings } from "../components/AssetsEditor";
import { Slider } from "../components/fields";
import { Donut } from "../components/viz";
import { Futures, PlanFlow } from "../components/PlanFlow";
import { ageAt, firstRetiree, monthAtAge, project, retireMonth, TIER_LABEL, withContribution, yearOfMonth, type Month, type Result, type Tier } from "../engine";
import { ageLabel, duration, estimate, fundedPercent, money, monthLabel, monthLabelLong, outOf100 } from "../format";
import { ADVISORS } from "../guidance";
import { initial, nameOf } from "../people";
import { DEFINITIONS, futuresSegments, steadyPathSegments, tierSentence } from "../narrative";
import { hasPricedGoal, isBlankPlan, type Plan } from "../plan";
import { reviewState } from "../review";
import type { PageProps } from "./types";
import { URGENCY_LABEL } from "../decide/agenda";
import { patchDraft } from "./decide/checkin/draft";
import { decideAt } from "../routes";
import { useProjection } from "../useProjection";
import { useSettled } from "../useSettled";
import "./OverviewPage.css";

/** The destination: where you're heading, how far along you are. Reflects the draft. */
function Destination({ plan, r, dirty }: { plan: Plan; r: Result; dirty: boolean }) {
  const t = r.timeline;
  const away = t.freedom - t.start;
  const first = firstRetiree(plan.people);
  const ages = plan.people.map((p, i) => `${nameOf(p, i)} ${ageLabel(ageAt(p, t.freedom))}`).join(" · ");
  const visions = plan.people.map((p, i) => ({ p, i })).filter(({ p }) => p.vision.trim());
  const priced = hasPricedGoal(plan);
  return (
    <section className="ov-hero" aria-labelledby="ov-hero-title">
      <svg className="ov-hero__ridges" viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden>
        <path d="M0 150 L90 98 L160 130 L250 62 L340 120 L420 84 L520 140 L610 70 L700 112 L800 80 L800 220 L0 220Z" fill="var(--hero-ridge-1)" />
        <path d="M0 178 L70 140 L150 168 L240 118 L330 160 L430 126 L540 172 L640 128 L730 156 L800 136 L800 220 L0 220Z" fill="var(--hero-ridge-2)" />
        <path d="M0 204 L110 176 L210 196 L320 168 L440 198 L560 172 L680 196 L800 178 L800 220 L0 220Z" fill="var(--hero-ridge-3)" />
      </svg>
      <div className="ov-hero__body">
        <div className="ov-hero__text">
          <p className="ov-hero__kind">{dirty ? "Your destination, with your changes" : "Your destination"}</p>
          <h1 id="ov-hero-title" className="ov-hero__title">
            {away > 0 ? `Freedom in ${monthLabelLong(t.freedom)}` : `Freedom since ${monthLabelLong(retireMonth(plan.people[first]))}`}
          </h1>
          <p className="ov-hero__sub">{away > 0 ? `${ages} · ${duration(away)} away` : `${ages} today`}</p>
          {priced ? (
            <>
              <Sentence onHero segments={futuresSegments(r)} className="ov-hero__status">
                {"\u00a0"}
                <Define term="Needs safe" onHero>
                  {DEFINITIONS.needsSafe} {DEFINITIONS.everything}
                </Define>
              </Sentence>
              <Sentence onHero segments={steadyPathSegments(r)} className="ov-hero__steady">
                {"\u00a0"}
                <Define term="Steady path" onHero>{DEFINITIONS.steady}</Define>
              </Sentence>
            </>
          ) : (
            <p className="ov-hero__status">
              Price a goal to see whether needs are safe and what it takes.{" "}
              <a className="ov-hero__link" href="#/goals/goals">
                Add a goal
              </a>
            </p>
          )}
          {visions.length > 0 && (
            <ul className="ov-hero__visions">
              {visions.map(({ p, i }) => (
                <li key={i}>
                  <span className="ov-hero__avatar" aria-hidden>
                    {initial(p.name, i)}
                  </span>
                  <q>{p.vision}</q>
                </li>
              ))}
            </ul>
          )}
        </div>
        <AnswerRing plan={plan} result={r} size={168} stroke={14} className="ov-hero__ring" pctClass="ov-hero__pct" labelClass="ov-hero__pct-label" />
      </div>
    </section>
  );
}

/** Sliders on a draft; nothing changes until "Keep these changes". */
function PlanIt({
  plan,
  base,
  ages,
  setAge,
  saving,
  setSaving,
  draft,
  draftResult,
  dirty,
  onKeep,
  onReset,
  openWhatIf,
  go,
}: {
  plan: Plan;
  base: Result;
  ages: number[];
  setAge: (person: number, age: number) => void;
  saving: number;
  setSaving: (n: number) => void;
  draft: Plan;
  draftResult: Result;
  dirty: boolean;
  onKeep: () => void;
  onReset: () => void;
  openWhatIf: (p: Plan) => void;
  go: PageProps["go"];
}) {
  // A date already passed can't be moved, and with everyone stopped there is no saving to change.
  const now = base.timeline.start;
  const working = plan.people.map((person, i) => ({ person, i })).filter(({ person }) => retireMonth(person) > now);
  if (working.length === 0) {
    return (
      <section className="sec ov-plan" aria-labelledby="ov-plan-title">
        <h2 className="sec__title" id="ov-plan-title">
          Freedom has begun
        </h2>
        <p className="comment">What still moves the answer is how much you spend, when Social Security starts and what you leave.</p>
        <div className="ov-plan__actions">
          <button type="button" className="btn" onClick={() => go("decide")}>
            Decide what changes next
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="sec ov-plan" aria-labelledby="ov-plan-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-plan-title">
          Try a different date or saving
        </h2>
        {dirty && (
          <button type="button" className="link" onClick={onReset}>
            Reset
          </button>
        )}
      </div>

      {working.map(({ person, i }) => (
        <div key={i} className="ov-plan__control">
          <div className="ov-plan__label">
            <span>When {nameOf(person, i)} stops working</span>
            <b>{monthLabel(monthAtAge(person, ages[i]))}</b>
          </div>
          <Slider
            label={`${nameOf(person, i)}'s age when they stop working`}
            value={ages[i]}
            min={Math.min(50, Math.floor(person.retireAge))}
            max={Math.max(75, Math.ceil(person.retireAge))}
            step={0.25}
            mark={person.retireAge}
            onChange={(n) => setAge(i, n)}
            format={(n) => `age ${ageLabel(n)}`}
          />
        </div>
      ))}
      <div className="ov-plan__control">
        <div className="ov-plan__label">
          <span>Saved each month</span>
          {base.requiredMonthly !== null && (
            <span className="muted">{(draftResult.requiredMonthly ?? base.requiredMonthly) > 0 ? `funded in full at ${estimate(draftResult.requiredMonthly ?? base.requiredMonthly)}` : "no saving needed"}</span>
          )}
        </div>
        <Slider label="Monthly saving" value={saving} min={0} max={Math.max(40_000, Math.ceil((base.requiredMonthly ?? 0) / 5000) * 5000)} step={250} mark={plan.savings.monthlyContribution} onChange={setSaving} format={money} />
      </div>

      <div className={`ov-plan__result${dirty ? " is-dirty" : ""}`} aria-live="polite">
        {dirty ? (
          <>
            <p>
              Needs safe in{" "}
              <b data-markets>
                {outOf100(base.odds.needsLast)} → <span className="ov-up">{outOf100(draftResult.odds.needsLast)}</span>
              </b>{" "}
              futures · steady path funded <b>{fundedPercent(base.fundedRatio)}</b> → <b className="ov-up">{fundedPercent(draftResult.fundedRatio)}</b>
            </p>
            <div className="ov-plan__actions">
              <button type="button" className="btn" onClick={onKeep}>
                Keep these changes
              </button>
              <button type="button" className="btn btn--line" onClick={() => openWhatIf(draft)}>
                More options
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Drag either slider. The destination updates as you go; your plan changes only if you keep it.</p>
        )}
      </div>
    </section>
  );
}

/** Milestones from today to the end of the plan, positioned in time. */
function Road({ plan, r }: { plan: Plan; r: Result }) {
  const track = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(1000);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setTrackWidth(Math.max(1, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const t = r.timeline;
  const span = Math.max(1, t.end - t.start);
  const at = (m: Month) => `${Math.min(100, Math.max(0, ((m - t.start) / span) * 100))}%`;
  type Kind = "today" | "freedom" | "retire" | "purchase" | "income" | "health" | "end" | "out";
  type Stop = { month: Month; label: string; detail: string; kind: Kind };
  const agesAt = (m: Month) => `${yearOfMonth(m)} · ${plan.people.map((p) => Math.floor(ageAt(p, m))).join("/")}`;
  const stops: Stop[] = [{ month: t.start, label: "Today", detail: agesAt(t.start), kind: "today" }];
  stops.push({ month: t.freedom, label: "Freedom", detail: agesAt(t.freedom), kind: "freedom" });
  for (const e of r.events) {
    if (e.kind === "purchase") stops.push({ month: e.month, label: e.label, detail: agesAt(e.month), kind: "purchase" });
    else if (e.kind === "retire") stops.push({ month: e.month, label: e.label, detail: agesAt(e.month), kind: "retire" });
    else if (e.kind === "depletion") stops.push({ month: e.month, label: "Money runs out", detail: agesAt(e.month), kind: "out" });
  }
  // People-level milestones collapse into one stop each, so a couple's dates don't stack up.
  const grouped = (kind: Kind, label: string, events: typeof r.events) => {
    if (!events.length) return;
    const parts = [...new Set(events.map((e) => `${e.label.split(/[: ]/)[0]} ${yearOfMonth(e.month)}`))];
    stops.push({ month: events[0].month, label, detail: parts.join(" · "), kind });
  };
  // Streams that start paying (not lump sums or insurance payouts): Social Security apart from the rest.
  const starts = r.events.filter((e) => e.kind === "income" && / begins,/.test(e.label));
  grouped("income", "Social Security", starts.filter((e) => /Social Security/.test(e.label)));
  grouped("income", "Other income", starts.filter((e) => !/Social Security/.test(e.label)));
  grouped("health", "Medicare", r.events.filter((e) => e.kind === "milestone" && /Medicare/.test(e.label)));
  // What actually passes on along the steady path, after heirs' tax: the same figure Decisions compares.
  const legacy = r.toHeirs >= 1 ? `${estimate(r.toHeirs)} to heirs, after tax` : r.toHeirs <= -1 ? `Estate owes ${estimate(-r.toHeirs)}` : "Plan ends";
  stops.push({ month: t.end - 1, label: legacy, detail: agesAt(t.end - 1), kind: "end" });
  stops.sort((a, b) => a.month - b.month);
  // Lanes: just above, just below, higher above, lower below. Each label is two lines at most
  // (CSS truncates), so lanes on one side never meet vertically; a lane is free where no earlier
  // label in it covers the new label's width. Widths are estimated from the text in pixels (capped
  // at the CSS max-width) as a share of the measured track; labels near the right end extend leftwards.
  const pct = (m: Month) => Math.min(100, Math.max(0, ((m - t.start) / span) * 100));
  const maxLabel = matchMedia("(max-width: 860px)").matches ? 92 : 220;
  const widthOf = (s: Stop) => (Math.min(maxLabel, Math.max(s.label.length, s.detail.length) * 6.6) + 18) / trackWidth * 100;
  // Two more lanes (higher above, lower below) when a narrow track can't fit the labels in four.
  const taken: [number, number][][] = [[], [], [], [], [], []];
  const lanes = stops.map((s) => {
    const x = pct(s.month);
    const w = widthOf(s);
    const range: [number, number] = x > 85 ? [x - w, x] : [x, x + w];
    const free = (l: number) => taken[l].every(([a, b]) => range[1] <= a || range[0] >= b);
    let lane = [0, 1, 2, 3, 4, 5].find(free);
    if (lane === undefined) lane = [0, 1, 2, 3, 4, 5].reduce((best, l) => (taken[l].length < taken[best].length ? l : best), 0);
    taken[lane].push(range);
    return lane;
  });
  const deepest = Math.max(...lanes);
  const freedomPct = ((t.freedom - t.start) / span) * 100;

  return (
    <section className="sec ov-road" aria-labelledby="ov-road-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-road-title">
          The road from here
        </h2>
        <span className="sec__aside">
          {yearOfMonth(t.start)} to {yearOfMonth(t.end - 1)}, {plan.people.map((p, i) => `${nameOf(p, i)} ${ageLabel(ageAt(p, t.start))} to ${p.lifeExpectancy}`).join(", ")}
        </span>
      </div>
      <div className="ov-road__track" ref={track} style={deepest > 3 ? { height: 290 } : undefined}>
        <span className="ov-road__line" />
        <span className="ov-road__saving" style={{ width: `${freedomPct}%` }} />
        {r.depletion !== null && <span className="ov-road__short" style={{ left: at(r.depletion), right: 0 }} />}
        <ol className="ov-road__stops">
          {stops.map((s, i) => (
            <li
              key={`${s.month}-${s.label}`}
              className={`ov-stop ov-stop--${s.kind} ov-stop--lane${lanes[i]}${pct(s.month) > 85 ? " is-right" : ""}`}
              style={{ left: at(s.month) }}
            >
              <span className="ov-stop__dot" aria-hidden />
              <span className="ov-stop__text">
                <b>{s.label}</b>
                <small>{s.detail}</small>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <ul className="ov-road__key">
        <li>
          <i className="ov-road__swatch ov-road__swatch--saving" /> Saving years
        </li>
        <li>
          <i className="ov-road__swatch ov-road__swatch--free" /> Freedom
        </li>
        {r.depletion !== null && (
          <li>
            <i className="ov-road__swatch ov-road__swatch--short" /> Money gone on steady returns
          </li>
        )}
      </ul>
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

function YearCost({ r, go }: { r: Result; go: PageProps["go"] }) {
  const sumOf = (g: string) => r.costs.filter((c) => c.group === g).reduce((a, c) => a + c.averageAnnual, 0);
  const total = r.averageAnnualCost;
  const income = -sumOf("income");
  const groups = COST_GROUPS.map((g) => ({ ...g, value: sumOf(g.id) })).filter((g) => g.value > 0.5);
  const base = r.costs.filter((c) => c.group === "base" && c.averageAnnual > 0.5);
  return (
    <section className="sec ov-cost" aria-labelledby="ov-cost-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-cost-title">
          What a year of freedom costs
        </h2>
        <span className="sec__aside">Average, today's dollars</span>
      </div>
      <div className="ov-cost__body">
        <Donut slices={groups.map((g) => ({ id: g.id, value: g.value }))} label={groups.map((g) => `${g.label} ${estimate(g.value)}`).join(", ")}>
          <b>{estimate(total)}</b>
          <span>a year</span>
        </Donut>
        <ul className="ov-cost__legend">
          {groups.map((g) => (
            <li key={g.id}>
              <i className={`ov-key ov-key--${g.id}`} aria-hidden />
              <span>{g.label}</span>
              <b className="num">{estimate(g.value)}</b>
            </li>
          ))}
          {income > 0 && (
            <li className="ov-cost__income">
              <i className="ov-key ov-key--income" aria-hidden />
              <span>Paid by Social Security</span>
              <b className="num">{estimate(-income)}</b>
            </li>
          )}
        </ul>
      </div>
      <p className="ov-cost__base">
        <b>Built in for you:</b> {base.map((c) => `${c.label} ${estimate(c.averageAnnual)}`).join(", ")}.{" "}
        <button type="button" className="link" onClick={() => go("goals", "built-in")}>
          Adjust
        </button>
      </p>
    </section>
  );
}

function Steps({ agenda, ready, go }: Pick<PageProps, "agenda" | "go"> & { ready: boolean }) {
  // What the session would take up first: a due check-in as one row (its steps live on Decide), then Now.
  const steps = agenda.checkin;
  const left = steps.filter((i) => i.state !== "done");
  const rows = [
    ...(left.length > 0 ? [{ id: left[0].id, advisor: left[0].advisor, title: "Your check-in", sub: `${left.length} of ${steps.length} steps left`, tag: "Due", tone: "soon" }] : []),
    ...agenda.now.map((r) => ({ id: r.id, advisor: r.advisor, title: r.title, sub: ADVISORS[r.advisor].title, tag: URGENCY_LABEL[r.urgency], tone: r.urgency })),
  ].slice(0, 4);
  return (
    <section className="sec ov-steps" aria-labelledby="ov-steps-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-steps-title">
          Next up
        </h2>
        <button type="button" className="link" onClick={() => go("decide")}>
          {ready ? `All ${agenda.count}` : "See all"}
        </button>
      </div>
      <ul className="ov-steps__list">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" className="ov-steps__row" onClick={() => go("decide", decideAt.item(r.id))}>
              <AdvisorAvatar who={r.advisor} size={34} />
              <span className="ov-steps__text">
                <b>{r.title}</b>
                <small>{r.sub}</small>
              </span>
              <span className={`tag tag--${r.tone}`}>{r.tag}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The next facilitated session: setup if never done, otherwise the periodic check-in. */
function SessionPrompt({ plan, today }: { plan: Plan; today: Date }) {
  const s = reviewState(plan, today);
  if (s.state === "ok") return null;
  // On the sample plan the banner above every page already offers setup: one call to action per screen.
  if (s.state === "setup" && plan.synthetic) return null;
  const month = (d: Date) => d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const copy =
    s.state === "setup"
      ? { title: "Make this plan yours", body: "A guided session walks the two of you through your picture of freedom, your goals, your money and the costs most people forget. About 20 minutes; you can stop and pick up later.", cta: "Set up your plan", href: "#/setup" }
      : s.state === "due"
        ? { title: s.last ? "Time for your check-in" : "Do your first check-in", body: `${s.last ? `Your last review was ${month(new Date(s.last.date))}. ` : ""}Update your balances, check spending against reality, revisit goals and see what moved. About 15 minutes.`, cta: "Start the check-in", href: "#/decide" }
        : { title: `Check-in coming up in ${month(s.due)}`, body: "Gather your latest balances and a rough total of the last year's spending before you sit down together.", cta: "Check in early", href: "#/decide" };
  return (
    <section className={`ov-session ov-session--${s.state}`} aria-labelledby="ov-session-title">
      <div>
        <h2 id="ov-session-title">{copy.title}</h2>
        <p>{copy.body}</p>
      </div>
      <a
        className="btn"
        href={copy.href}
        // Checking in early is the same as one being due: its steps appear on the agenda.
        onClick={s.state === "soon" ? () => patchDraft(plan, () => ({})) : undefined}
      >
        {copy.cta}
      </a>
    </section>
  );
}

export function OverviewPage(props: PageProps) {
  const { plan, result, update, go, openWhatIf, today } = props;

  // A local draft driven by the sliders.
  const planAges = plan.people.map((p) => p.retireAge);
  const planAgesKey = planAges.join();
  const [ages, setAges] = useState(planAges);
  const [saving, setSaving] = useState(plan.savings.monthlyContribution);
  useEffect(() => setAges(planAges), [planAgesKey]);
  useEffect(() => setSaving(plan.savings.monthlyContribution), [plan.savings.monthlyContribution]);
  const setAge = (person: number, age: number) => setAges((a) => a.map((x, i) => (i === person ? age : x)));
  const dirty = ages.join() !== planAgesKey || saving !== plan.savings.monthlyContribution;
  const draft = useMemo<Plan>(
    () => ({
      ...plan,
      people: plan.people.map((q, i) => ({ ...q, retireAge: ages[i] ?? q.retireAge })),
      savings: { ...plan.savings, monthlyContribution: saving },
    }),
    [plan, ages, saving],
  );
  // The same 1,000 histories as the plan's own result, so the comparison is like for like.
  // The steady path follows the slider at once; the histories catch up a moment later (dimmed meanwhile), starting from the plan's own.
  const drafted = useProjection(dirty ? draft : null, today, result);
  const settling = dirty && drafted.settling;
  const r = (dirty && drafted.result) || result;
  const reset = () => {
    setAges(planAges);
    setSaving(plan.savings.monthlyContribution);
  };
  const keep = () => update(() => draft);

  const t = r.timeline;
  const o = r.odds;
  const freedomYear = yearOfMonth(t.freedom);
  const required = r.requiredMonthly;
  // The "everything funded" path is another projection: it is drawn once the sliders rest, not at every step of a drag.
  const resting = useSettled(draft, 150) === draft;
  const funded = useMemo(
    () => (resting && required !== null && Math.abs(required - draft.savings.monthlyContribution) >= 1 ? project(withContribution(draft, required), { runs: 0, skipEarliest: true, today }) : null),
    [resting, draft, required, today],
  );
  const chart = useMemo(() => {
    const years = r.years.map((y) => y.year);
    const series: ChartSeries[] = [];
    if (dirty) series.push({ id: "plan", label: "Your plan", values: result.years.map((y) => Math.max(0, y.endBalance)), kind: "line", tone: "grey" });
    series.push({ id: "steady", label: dirty ? "With your changes" : "Today's saving", values: r.years.map((y) => Math.max(0, y.endBalance)), kind: "line", tone: "ink" });
    if (funded && required !== null && funded.years.length === years.length) {
      series.push({ id: "funded", label: `Everything funded (${estimate(required)}/mo)`, values: funded.years.map((y) => Math.max(0, y.endBalance)), kind: "dashed", tone: "green" });
    }
    const band = o.p10.length === years.length ? { low: o.p10.map((v) => Math.max(0, v)), high: o.p90, label: "Middle 80% of markets" } : undefined;
    const markers: ChartMarker[] = [{ year: freedomYear, label: "Freedom", tone: "ink" }];
    if (r.depletion !== null) markers.push({ year: yearOfMonth(r.depletion), label: "Runs out", tone: "red" });
    const notes: Record<number, string[]> = {};
    for (const y of r.years) if (y.events.length) notes[y.year] = y.events.map((e) => e.label);
    const ages = plan.people.map((p, i) => ({ name: nameOf(p, i), ages: r.years.map((y) => y.ages[i]) }));
    return { years, series, band, markers, notes, ages };
  }, [r, result, funded, required, o, plan.people, freedomYear, dirty]);

    if (isBlankPlan(plan)) {
    return (
      <div className="stack ov">
        <section className="sec ov-empty" aria-labelledby="ov-empty-title">
          <h1 className="sec__title" id="ov-empty-title">
            Nothing to plan yet
          </h1>
          <p>Start with what you want freedom to hold: a home, trips, time with family. Add what you have saved, and the plan works out the date, the saving it takes and whether needs are safe.</p>
          <div className="ov-empty__actions">
            <button type="button" className="btn" onClick={() => go("setup")}>
              Set up your plan
            </button>
            <button type="button" className="btn btn--line" onClick={() => go("goals")}>
              Add a goal
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="stack ov" data-settling={settling ? "" : undefined}>
      <SessionPrompt plan={plan} today={today} />
      <div className="grid ov-top">
        <Destination plan={plan} r={r} dirty={dirty} />
        <PlanIt
          plan={plan}
          base={result}
          ages={ages}
          setAge={setAge}
          saving={saving}
          setSaving={setSaving}
          draft={draft}
          draftResult={r}
          dirty={dirty}
          onKeep={keep}
          onReset={reset}
          openWhatIf={openWhatIf}
          go={go}
        />
      </div>

      <div className="grid ov-stats">
        {hasPricedGoal(plan) && (
          <section className="sec ov-stat" aria-labelledby="ov-odds">
            <h2 className="sec__title" id="ov-odds">
              Across 100 possible futures
            </h2>
            <Futures lasts={o.lasts} needsLast={o.needsLast} />
            <p className="ov-stat__sub">Each dot is one way markets could go.</p>
          </section>
        )}
        <section className="sec ov-stat" aria-labelledby="ov-egg">
          <h2 className="sec__title" id="ov-egg">
            Nest egg at freedom
          </h2>
          {hasPricedGoal(plan) ? (
            <>
              <p className="ov-stat__big">
                {estimate(r.projectedAtFreedom)}
                <small> of {estimate(r.requirement.nestEgg)}</small>
              </p>
              <TierBar result={r} compact />
              <p className="ov-stat__sub">{tierSentence(r)}</p>
            </>
          ) : (
            <>
              <p className="ov-stat__big">{estimate(r.projectedAtFreedom)}</p>
              <p className="ov-stat__sub">Projected on the steady path.</p>
            </>
          )}
          {r.assets.length > 0 && (
            <p className="ov-stat__sub">
              You also own {money(r.assets.reduce((sum, a) => sum + a.equityToday, 0))} in your home and other assets, after loans.
              {draft.legacy.mode === "target" && draft.legacy.countAssets && r.assetsLeft > 0
                ? ` They leave about ${estimate(r.assetsLeft)}, so savings need to leave ${estimate(r.savingsLegacyTarget)}.`
                : ""}
            </p>
          )}
          <AssetWarnings plan={draft} assets={r.assets} toHeirs={r.toHeirs} />
        </section>
      </div>

      {hasPricedGoal(plan) && (
        <section className="sec" aria-labelledby="ov-flow">
          <div className="sec__head">
            <h2 className="sec__title" id="ov-flow">
              How it all comes together
            </h2>
            <span className="sec__aside">Where the money comes from, and what it pays for</span>
          </div>
          <PlanFlow plan={draft} result={r} />
        </section>
      )}

      <Road plan={plan} r={r} />

      <div className="grid ov-mid">
        <YearCost r={r} go={go} />
        <Steps agenda={props.agenda} ready={props.agendaReady} go={go} />
      </div>

      <section className="sec" aria-labelledby="ov-chart">
        <div className="sec__head">
          <h2 className="sec__title" id="ov-chart">
            Your nest egg over time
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
          target={{ year: freedomYear, value: r.requirement.nestEgg, label: `Needed ${estimate(r.requirement.nestEgg)}` }}
          ages={chart.ages}
          notes={chart.notes}
          height={300}
          ariaLabel={chart.years.length > 0 ? `Year-end balance in today's dollars from ${chart.years[0]} to ${chart.years.at(-1)}.` : "No years to show: the plan ends before today."}
        />
        <p className="note">
          Hover or use the arrow keys for any year.{" "}
          <button type="button" className="link" onClick={() => go("years")}>
            See year by year
          </button>
        </p>
      </section>
    </div>
  );
}
