import { useDeferredValue, useMemo, type ReactNode } from "react";
import { Delta, OutcomeBar, Sentence, TierBar } from "../components/answer";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../components/BalanceChart";
import { Segmented, Slider } from "../components/fields";
import { ageAt, monthAtAge, project, socialSecurityFactor, yearOfMonth, type LeverImpact, type Result } from "../engine";
import { ADVISORS } from "../guidance";
import { ageLabel, duration, money, moneyShort, monthLabel, percent, points, signed } from "../format";
import { headline } from "../narrative";
import {
  ASSUMPTION_PRESETS,
  BASELINE_INFO,
  PRIORITIES,
  PRIORITY_LABEL,
  type Assumptions,
  type BaselineCost,
  type BaselineId,
  type Goal,
  type IncomeStream,
  type LegacyMode,
  type Plan,
  type Priority,
  type Until,
  type When,
} from "../plan";
import type { WhatIfProps } from "./types";
import { Ring } from "../components/viz";
import "./WhatIfPage.css";

/* ------------------------------------------------------------ helpers */

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
/** Fees need two decimals: 0.25%. */
const pct2 = (n: number) => `${Math.round(n * 10000) / 100}%`;

const HEALTH: BaselineId[] = ["health-before-medicare", "health-medicare"];
const FEE_CHOICES = [0.0025, 0.005, 0.01, 0.015];

function baselineAmount(b: BaselineCost): string {
  return BASELINE_INFO[b.id].unit === "share" ? `${pct(b.amount)} of spending` : `${moneyShort(b.amount)} a person`;
}
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const leadOf = (p: Plan) => p.people[p.freedom.person] ?? p.people[0];

const ADVISOR_INITIALS: Record<LeverImpact["lever"]["advisor"], string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
const isSocialSecurity = (i: IncomeStream): i is SocialSecurity => i.kind === "social-security";

const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;

function matchingPreset(a: Assumptions) {
  return ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => same(p.values[k], a[k])));
}

const LEGACY_OPTIONS: { value: LegacyMode; label: string; hint: string }[] = [
  { value: "preserve", label: "Live off returns", hint: "Spend what the money earns and keep the nest egg you retire with intact, in today's dollars." },
  { value: "target", label: "Leave an amount", hint: "End with the amount below, in today's dollars. Everything above it is yours to spend." },
  { value: "spend", label: "Spend it all", hint: "Plan to end at zero at the last age in the plan. The smallest nest egg, and no cushion." },
];

const FIELD_LABEL: Record<(typeof PRESET_KEYS)[number], string> = {
  returnBefore: "Return while saving",
  returnAfter: "Return in freedom",
  volatilityBefore: "Swings while saving",
  volatilityAfter: "Swings in freedom",
  inflation: "Inflation",
};

function whenText(w: When | Until, p: Plan): string {
  switch (w.type) {
    case "end":
      return "for life";
    case "freedom":
      return "at freedom";
    case "year":
      return `in ${w.year}`;
    case "age":
      return `at ${p.people[w.person]?.name ?? "their"}'s ${ageLabel(w.age)}`;
  }
}

function legacyText(l: Plan["legacy"]): string {
  return l.mode === "preserve" ? "living off the returns" : l.mode === "target" ? `leaving ${moneyShort(l.target)}` : "spending it all";
}

function goalAmount(g: Goal): string {
  const total = moneyShort(g.amount * g.count);
  if (g.frequency === "once") return `${total} once`;
  return `${total} ${g.everyYears > 1 ? `every ${g.everyYears} years` : "a year"}`;
}

/** Plain sentences for everything that differs between the plan and the draft. */
function describeChanges(plan: Plan, s: Plan): string[] {
  const out: string[] = [];

  if (s.freedom.age !== plan.freedom.age || s.freedom.person !== plan.freedom.person) {
    const lead = leadOf(s);
    out.push(`Freedom at ${ageLabel(s.freedom.age)} instead of ${ageLabel(plan.freedom.age)} (${monthLabel(monthAtAge(lead, s.freedom.age))}, ${lead.name}'s age).`);
  }
  if (s.savings.monthlyContribution !== plan.savings.monthlyContribution) {
    out.push(`Saving ${money(s.savings.monthlyContribution)} a month instead of ${money(plan.savings.monthlyContribution)}.`);
  }

  for (const inc of s.income) {
    const was = plan.income.find((i) => i.id === inc.id);
    if (!was) {
      out.push(`${inc.name} added.`);
    } else if (isSocialSecurity(inc) && isSocialSecurity(was)) {
      if (inc.claimAge !== was.claimAge) {
        const who = s.people[inc.person]?.name ?? "Someone";
        out.push(
          `${who} claims Social Security at ${inc.claimAge} instead of ${was.claimAge}: ${money(inc.amount * socialSecurityFactor(inc.claimAge))} a year instead of ${money(was.amount * socialSecurityFactor(was.claimAge))}.`,
        );
      }
    } else if (differs(inc, was)) {
      out.push(`${inc.name} changes.`);
    }
  }
  for (const inc of plan.income) if (!s.income.some((i) => i.id === inc.id)) out.push(`${inc.name} left out.`);

  const legacyChanged = s.legacy.mode !== plan.legacy.mode || (s.legacy.mode === "target" && s.legacy.target !== plan.legacy.target);
  if (legacyChanged) out.push(`Legacy: ${legacyText(s.legacy)} instead of ${legacyText(plan.legacy)}.`);

  const amountOnly: Record<Priority, { goal: Goal; was: Goal }[]> = { need: [], want: [], wish: [] };
  for (const was of plan.goals) {
    const g = s.goals.find((x) => x.id === was.id);
    if (!g) {
      out.push(`${was.name} left out.`);
      continue;
    }
    if (!differs(g, was)) continue;
    const { amount: a, ...rest } = g;
    const { amount: b, ...restWas } = was;
    if (a !== b && !differs(rest, restWas)) {
      amountOnly[g.priority].push({ goal: g, was });
      continue;
    }
    if (a !== b) out.push(`${g.name}: ${money(a)} instead of ${money(b)}.`);
    if (differs(g.start, was.start)) out.push(`${g.name} starts ${whenText(g.start, s)} instead of ${whenText(was.start, plan)}.`);
    if (differs(g.end, was.end)) out.push(`${g.name} runs ${whenText(g.end, s)} instead of ${whenText(was.end, plan)}.`);
    if (g.priority !== was.priority) out.push(`${g.name} becomes a ${g.priority} instead of a ${was.priority}.`);
    if (g.count !== was.count) out.push(`${g.name}: ${g.count} instead of ${was.count}.`);
  }
  for (const g of s.goals) if (!plan.goals.some((x) => x.id === g.id)) out.push(`${g.name} added.`);
  for (const p of PRIORITIES) {
    const list = amountOnly[p];
    const ratios = list.map(({ goal, was }) => goal.amount / (was.amount || 1));
    if (list.length >= 2 && ratios.every((r) => Math.abs(r - ratios[0]) < 1e-6)) {
      out.push(`${PRIORITY_LABEL[p]}s cost ${Math.round(ratios[0] * 100)}% of what you planned.`);
    } else {
      for (const { goal, was } of list) out.push(`${goal.name}: ${money(goal.amount)} instead of ${money(was.amount)}.`);
    }
  }

  const marketKeys = PRESET_KEYS.filter((k) => !same(s.assumptions[k], plan.assumptions[k]));
  if (marketKeys.length) {
    const now = matchingPreset(s.assumptions);
    const was = matchingPreset(plan.assumptions);
    if (now && was) out.push(`${now.label} market assumptions instead of ${was.label}.`);
    else for (const k of marketKeys) out.push(`${FIELD_LABEL[k]} ${pct(s.assumptions[k])} instead of ${pct(plan.assumptions[k])}.`);
  }
  if (!same(s.assumptions.withdrawalTax, plan.assumptions.withdrawalTax)) {
    out.push(`Tax on withdrawals ${pct(s.assumptions.withdrawalTax)} instead of ${pct(plan.assumptions.withdrawalTax)}.`);
  }
  if (!same(s.assumptions.fees, plan.assumptions.fees)) {
    out.push(`Fees ${pct2(s.assumptions.fees)} a year instead of ${pct2(plan.assumptions.fees)}.`);
  }

  const health: { now: BaselineCost; was: BaselineCost }[] = [];
  for (const was of plan.baseline) {
    const now = s.baseline.find((b) => b.id === was.id);
    if (!now || !differs(now, was)) continue;
    const label = BASELINE_INFO[was.id].label;
    if (now.enabled !== was.enabled) out.push(`${label} ${now.enabled ? "switched back on" : "switched off"}.`);
    if (now.amount !== was.amount) {
      if (HEALTH.includes(was.id)) health.push({ now, was });
      else out.push(`${label}: ${baselineAmount(now)} instead of ${baselineAmount(was)}.`);
    } else if (now.enabled === was.enabled) out.push(`${label} changes.`);
  }
  const healthRatios = health.map(({ now, was }) => now.amount / (was.amount || 1));
  if (health.length >= 2 && healthRatios.every((r) => Math.abs(r - healthRatios[0]) < 0.01)) {
    out.push(`Health costs at ${Math.round(healthRatios[0] * 100)}% of what you planned.`);
  } else {
    for (const { now, was } of health) out.push(`${BASELINE_INFO[now.id].label}: ${baselineAmount(now)} instead of ${baselineAmount(was)}.`);
  }
  if (s.savings.balance !== plan.savings.balance) out.push(`Savings today ${money(s.savings.balance)} instead of ${money(plan.savings.balance)}.`);

  return out;
}

/* ------------------------------------------------------------ what moved the most */

interface Driver {
  label: string;
  /** Change in funded share, in points, if only this decision had been made. */
  funded: number;
}

const DIMENSIONS: { label: string; take: (from: Plan, to: Plan) => Plan; piece: (p: Plan) => unknown }[] = [
  { label: "the freedom date", take: (p, s) => ({ ...p, freedom: s.freedom }), piece: (p) => p.freedom },
  { label: "the monthly saving", take: (p, s) => ({ ...p, savings: { ...p.savings, monthlyContribution: s.savings.monthlyContribution } }), piece: (p) => p.savings.monthlyContribution },
  { label: "when you claim Social Security", take: (p, s) => ({ ...p, income: s.income }), piece: (p) => p.income },
  { label: "what you leave behind", take: (p, s) => ({ ...p, legacy: s.legacy }), piece: (p) => p.legacy },
  { label: "the lifestyle you've kept in", take: (p, s) => ({ ...p, goals: s.goals }), piece: (p) => p.goals },
  { label: "the market assumptions", take: (p, s) => ({ ...p, assumptions: { ...s.assumptions, fees: p.assumptions.fees } }), piece: (p) => ({ ...p.assumptions, fees: 0 }) },
  { label: "the investment fees", take: (p, s) => ({ ...p, assumptions: { ...p.assumptions, fees: s.assumptions.fees } }), piece: (p) => p.assumptions.fees },
  { label: "the built-in costs", take: (p, s) => ({ ...p, baseline: s.baseline }), piece: (p) => p.baseline },
];

/** Applies each changed decision alone to the plan to see which one does the work. Steady path only, so it's quick. */
function drivers(plan: Plan, scenario: Plan, base: Result): Driver[] {
  const out: Driver[] = [];
  for (const d of DIMENSIONS) {
    if (!differs(d.piece(plan), d.piece(scenario))) continue;
    const r = project(d.take(plan, scenario), { runs: 0, skipEarliest: true });
    out.push({ label: d.label, funded: (r.fundedRatio - base.fundedRatio) * 100 });
  }
  return out.sort((a, b) => Math.abs(b.funded) - Math.abs(a.funded));
}

function Commentary({ active, base, now, list }: { active: boolean; base: Result; now: Result; list: Driver[] }) {
  if (!active) {
    return (
      <p className="comment">
        Nothing has changed yet. Move a control, or try one of the ranked moves below, and this page follows. Your plan itself doesn't change until you choose <b>Make this the plan</b>.
      </p>
    );
  }
  const dFunded = (now.fundedRatio - base.fundedRatio) * 100;
  const dLasts = (now.odds.lasts - base.odds.lasts) * 100;
  const total = list.reduce((n, d) => n + Math.abs(d.funded), 0);
  const [top, second] = list;
  const needs = (
    <>
      Your needs alone last in <b>{percent(now.odds.needsLast)}</b> of market histories{Math.abs(now.odds.needsLast - base.odds.needsLast) >= 0.005 ? ` (${percent(base.odds.needsLast)} in your plan)` : ""}.
    </>
  );
  if (Math.abs(dFunded) < 0.5 && Math.abs(dLasts) < 0.5) {
    return (
      <p className="comment">
        These changes barely move the outcome. {needs}
      </p>
    );
  }
  return (
    <p className="comment">
      Funding goes from <b>{percent(Math.max(0, base.fundedRatio))}</b> to <b>{percent(Math.max(0, now.fundedRatio))}</b>, and the chance the money lasts from <b>{percent(base.odds.lasts)}</b> to{" "}
      <b>{percent(now.odds.lasts)}</b>.{" "}
      {list.length === 0 ? null : list.length === 1 ? (
        <>That is all {top.label}.</>
      ) : (
        <>
          {Math.abs(top.funded) >= total / 2 ? "Most of it" : "The biggest single piece"} comes from {top.label}, which on its own moves funding {points(top.funded)}
          {Math.abs(second.funded) >= 0.5 ? `; ${second.label} moves it ${points(second.funded)}` : ""}.
        </>
      )}{" "}
      {needs}
    </p>
  );
}

/* ------------------------------------------------------------ small pieces */

function Control({ label, hint, tone, children }: { label: string; hint?: ReactNode; tone?: Priority; children: ReactNode }) {
  return (
    <div className="wi-control">
      <p className="wi-control__label">
        {tone && <i className={`wi-dot wi-dot--${tone}`} aria-hidden />}
        {label}
      </p>
      {children}
      {hint && <p className="note">{hint}</p>}
    </div>
  );
}

/** A collapsible widget of controls; the summary pill carries the current value so the list scans fast. */
function Group({ id, title, summary, note, open, children }: { id: string; title: string; summary: string; note?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="sec wi-group" open={open}>
      <summary>
        <h2 className="sec__title" id={id}>
          {title}
        </h2>
        <span className="wi-group__now">{summary}</span>
      </summary>
      <div className="wi-section">
        {note && <p className="note">{note}</p>}
        {children}
      </div>
    </details>
  );
}

function Effect({ value, format, better }: { value: number | null; format: (n: number) => string; better: "up" | "down" }) {
  if (value === null || Math.abs(value) < 0.5) return <span className="wi-nochange">no change</span>;
  return <Delta value={value} format={format} better={better} />;
}

function Move({ impact, onTry }: { impact: LeverImpact; onTry: () => void }) {
  const { lever } = impact;
  const advisor = lever.advisor === "you" ? "Just the two of you" : `Worth asking: ${ADVISORS[lever.advisor].title}`;
  return (
    <li className="wi-move">
      <span className={`wi-avatar wi-avatar--${lever.advisor}`} aria-hidden>
        {ADVISOR_INITIALS[lever.advisor]}
      </span>
      <div className="wi-move__main">
        <b>{lever.label}</b>
        <p className="note">{lever.detail}</p>
        <p className="wi-move__who">{advisor}</p>
      </div>
      <button type="button" className="btn btn--sm" onClick={onTry} aria-label={`Try it: ${lever.label}`}>
        Try it
      </button>
      <dl className="wi-move__fx">
        <div>
          <dt>Funded</dt>
          <dd>
            <Effect value={impact.dFunded} format={points} better="up" />
          </dd>
        </div>
        <div>
          <dt>Saving needed</dt>
          <dd>
            <Effect value={impact.dRequiredMonthly} format={(n) => `${signed(n)}/mo`} better="down" />
          </dd>
        </div>
        <div>
          <dt>Money lasts</dt>
          <dd>
            <Effect value={impact.dLasts} format={points} better="up" />
          </dd>
        </div>
        <div>
          <dt>Earliest freedom</dt>
          <dd>
            <Effect value={impact.dEarliest} format={(n) => `${n > 0 ? "+" : "−"}${duration(n)}`} better="down" />
          </dd>
        </div>
      </dl>
    </li>
  );
}

/* ------------------------------------------------------------ page */

export function WhatIfPage({ plan, result, update, levers, go, scenario, setScenario }: WhatIfProps) {
  const draft = scenario ?? plan;
  const active = scenario !== null;
  const edit = (fn: (p: Plan) => Plan) => setScenario(fn(draft));

  // The scenario is projected on a deferred copy so dragging a slider stays smooth.
  const deferredDraft = useDeferredValue(draft);
  const projected = useMemo(() => (active ? project(deferredDraft) : null), [active, deferredDraft]);
  const out = projected ?? result;
  const outPlan = active ? deferredDraft : plan;
  const list = useMemo(() => (active ? drivers(plan, deferredDraft, result) : []), [active, plan, deferredDraft, result]);
  const changes = useMemo(() => (active ? describeChanges(plan, draft) : []), [active, plan, draft]);

  const lead = leadOf(draft);
  const freedomMonth = monthAtAge(lead, draft.freedom.age);
  const ssStreams = draft.income.filter(isSocialSecurity);
  const preset = matchingPreset(draft.assumptions);
  const legacyHint = LEGACY_OPTIONS.find((o) => o.value === draft.legacy.mode)?.hint;

  /* Lifestyle: scale a group of goals, or leave a goal out. */
  const planGoal = (id: string) => plan.goals.find((g) => g.id === id);
  const groupScale = (p: Priority) => {
    let now = 0;
    let was = 0;
    for (const g of draft.goals) {
      const base = planGoal(g.id);
      if (g.priority !== p || !base) continue;
      now += g.amount;
      was += base.amount;
    }
    return was > 0 ? now / was : 1;
  };
  const setScale = (p: Priority, scale: number) =>
    edit((d) => ({ ...d, goals: d.goals.map((g) => (g.priority === p && planGoal(g.id) ? { ...g, amount: Math.round(planGoal(g.id)!.amount * scale) } : g)) }));
  const toggleGoal = (g: Goal, on: boolean) =>
    edit((d) => ({
      ...d,
      goals: on
        ? plan.goals
            .filter((x) => x.id === g.id || d.goals.some((y) => y.id === x.id))
            .map((x) => (x.id === g.id ? { ...x, amount: Math.round(x.amount * groupScale(x.priority)) } : d.goals.find((y) => y.id === x.id)!))
        : d.goals.filter((x) => x.id !== g.id),
    }));
  const annualOf = (r: Result, p: Priority) => r.goals.filter((g) => g.priority === p).reduce((n, g) => n + g.annualAtFreedom, 0);
  const onceOf = (p: Plan, pr: Priority) => p.goals.filter((g) => g.priority === pr && g.frequency === "once").reduce((n, g) => n + g.amount * g.count, 0);

  /* Built-in costs and fees. */
  const fee = draft.assumptions.fees;
  const feeChoices = FEE_CHOICES.some((f) => same(f, fee)) ? FEE_CHOICES.map((f) => (same(f, fee) ? fee : f)) : [...FEE_CHOICES, fee].sort((a, b) => a - b);
  const costOf = (ids: string[]) => out.costs.filter((c) => ids.includes(c.id)).reduce((n, c) => n + c.averageAnnual, 0);
  const feeCost = costOf(["fees"]);
  const healthCost = costOf(HEALTH);
  const healthAt = plan.baseline.find((b) => HEALTH.includes(b.id) && b.amount > 0) ?? null;
  const healthNow = healthAt && draft.baseline.find((b) => b.id === healthAt.id);
  const healthScale = healthAt && healthNow ? Math.round((healthNow.amount / healthAt.amount) * 100) : 100;
  const setHealth = (scale: number) =>
    edit((d) => ({
      ...d,
      baseline: d.baseline.map((b) => {
        const was = plan.baseline.find((x) => x.id === b.id);
        return HEALTH.includes(b.id) && was ? { ...b, amount: Math.round(was.amount * scale) } : b;
      }),
    }));
  const toggleBaseline = (id: BaselineId, enabled: boolean) => edit((d) => ({ ...d, baseline: d.baseline.map((b) => (b.id === id ? { ...b, enabled } : b)) }));
  const baselineOff = draft.baseline.filter((b) => !b.enabled).length;
  const costsSummary = [`Fees ${pct2(fee)}`, healthAt && healthScale !== 100 ? `health ${healthScale}%` : null, baselineOff > 0 ? `${baselineOff} switched off` : "all costs on"].filter(Boolean).join(", ");

  const lifestyleParts = (["want", "wish"] as const).flatMap((p) => {
    if (!plan.goals.some((g) => g.priority === p)) return [];
    return [draft.goals.some((g) => g.priority === p && planGoal(g.id)) ? `${PRIORITY_LABEL[p]}s ${Math.round(groupScale(p) * 100)}%` : `no ${p}s`];
  });
  const leftOut = plan.goals.filter((g) => !draft.goals.some((x) => x.id === g.id)).length;
  if (leftOut > 0) lifestyleParts.push(`${leftOut} left out`);
  const lifestyleSummary = lifestyleParts.length > 0 ? lifestyleParts.join(", ") : "Needs only";
  const legacySummary = legacyText(draft.legacy).replace(/^./, (c) => c.toUpperCase());

  /* Chart: your plan against this scenario. */
  const years = out.years.map((y) => y.year);
  const series = useMemo<ChartSeries[]>(() => {
    const scenarioLine: ChartSeries = { id: "scenario", label: active ? "This scenario" : "Your plan", values: out.years.map((y) => y.endBalance), kind: "line", tone: "ink" };
    if (!active) return [scenarioLine];
    const was = new Map(result.years.map((y) => [y.year, y.endBalance]));
    return [{ id: "plan", label: "Your plan", values: out.years.map((y) => was.get(y.year) ?? null), kind: "line", tone: "grey" }, scenarioLine];
  }, [active, out, result]);
  const markers = useMemo<ChartMarker[]>(() => {
    const planYear = yearOfMonth(result.timeline.freedom);
    const nowYear = yearOfMonth(out.timeline.freedom);
    const m: ChartMarker[] = active && planYear !== nowYear ? [{ year: planYear, label: "Plan", tone: "grey" }, { year: nowYear, label: "This", tone: "green" }] : [{ year: nowYear, label: "Freedom", tone: "green" }];
    if (out.depletion !== null) m.push({ year: yearOfMonth(out.depletion), label: "Runs out", tone: "red" });
    return m;
  }, [active, result, out]);
  const band = out.odds.p10.length === years.length ? { low: out.odds.p10, high: out.odds.p90, label: "Range of markets" } : undefined;
  const ages = outPlan.people.map((p, i) => ({ name: p.name, ages: out.years.map((y) => y.ages[i]) }));

  const adopt = () => {
    if (!scenario) return;
    update(() => ({ ...scenario, synthetic: plan.synthetic }));
    setScenario(null);
  };

  const dLasts = (out.odds.lasts - result.odds.lasts) * 100;
  const dFunded = (out.fundedRatio - result.fundedRatio) * 100;

  return (
    <div className="stack wi">
      <header className="page-head">
        <h1>What if we decided differently?</h1>
        <p>
          Change anything on the left and watch what it does on the right. Nothing here touches your plan until you choose to make it the plan, so you can try bold things.
        </p>
      </header>

      <div className="grid wi-grid">
        <aside className="wi-side" aria-label="Outcome of this scenario">
          <div className="wi-side__inner">
            <section className="wi-hero" aria-label="Headline for this scenario">
              <div className="wi-hero__bar">
                <p className="wi-hero__status" aria-live="polite">
                  {changes.length > 0 ? `${changes.length} ${changes.length === 1 ? "change" : "changes"} from your plan` : "Same as your plan"}
                </p>
                <div className="wi-hero__actions">
                  <button type="button" className="btn btn--line btn--sm" disabled={!active} onClick={() => setScenario(null)}>
                    Reset
                  </button>
                  <button type="button" className="btn btn--sm" disabled={!active} onClick={adopt}>
                    Make this the plan
                  </button>
                </div>
              </div>
              <div className="wi-hero__body">
                <Sentence as="h2" className="answer wi-answer" segments={headline(outPlan, out)} />
                <div className="wi-hero__ringcol">
                  <Ring value={out.fundedRatio} size={124} stroke={11} className="wi-ring">
                    <span className="wi-ring__pct">{percent(Math.max(0, out.fundedRatio))}</span>
                    <span className="wi-ring__label">funded</span>
                  </Ring>
                  {active && <Delta value={dFunded} format={points} better="up" />}
                </div>
              </div>
              <Commentary active={changes.length > 0} base={result} now={out} list={list} />
            </section>

            <OutcomeBar plan={outPlan} result={out} baseline={active ? result : undefined} label="Outcome of this scenario" />

            <section className="sec wi-chartw" aria-labelledby="wi-chart-title">
              <div className="sec__head">
                <h2 className="sec__title" id="wi-chart-title">
                  What it pays for <small>and how the savings move</small>
                </h2>
              </div>
              <div className="wi-tiers">
                <TierBar result={out} compact />
              </div>
              <figure className="wi-chart">
                <BalanceChart
                  years={years}
                  series={series}
                  band={band}
                  markers={markers}
                  ages={ages}
                  height={270}
                  ariaLabel={`Projected savings by year in today's dollars${active ? ", your plan compared with this scenario" : ""}.`}
                />
                <ChartLegend
                  items={[
                    ...(active ? [{ label: "Your plan", kind: "line" as const, tone: "grey" as const }] : []),
                    { label: active ? "This scenario" : "Your plan", kind: "line", tone: "ink" },
                    ...(band ? [{ label: "Middle 80% of market histories, this scenario", kind: "band" as const }] : []),
                  ]}
                />
                {active && markers.length > 1 && <figcaption className="note">Vertical lines mark when freedom starts: grey for your plan, green for this scenario.</figcaption>}
              </figure>
            </section>

            {changes.length > 0 && (
              <section className="sec wi-changes" aria-labelledby="wi-changes">
                <h3 id="wi-changes" className="sec__title">
                  Changes from your plan <small>{changes.length}</small>
                </h3>
                <ul>
                  {changes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </aside>

        <div className="wi-controls">
          <Group
            id="wi-when"
            title="When and how much you save"
            summary={`Freedom at ${ageLabel(draft.freedom.age)}, saving ${money(draft.savings.monthlyContribution)} a month`}
            note="The amber mark on a slider is your plan."
            open
          >
            <Control
              label={`When ${lead.name} stops working`}
              hint={`Freedom starts ${monthLabel(freedomMonth)}, when ${draft.people.map((p) => `${p.name} is ${ageLabel(ageAt(p, freedomMonth))}`).join(" and ")}.`}
            >
              <Slider
                label={`${lead.name}'s age at freedom`}
                value={draft.freedom.age}
                min={Math.min(50, Math.floor(plan.freedom.age), Math.floor(draft.freedom.age))}
                max={Math.max(70, Math.ceil(plan.freedom.age), Math.ceil(draft.freedom.age))}
                step={0.25}
                mark={plan.freedom.age}
                format={ageLabel}
                onChange={(age) => edit((d) => ({ ...d, freedom: { ...d.freedom, age } }))}
              />
            </Control>
            <Control label="Saving each month" hint="Until freedom, in today's dollars. A later date means more months of saving and fewer years to pay for.">
              <Slider
                label="Monthly saving"
                value={draft.savings.monthlyContribution}
                min={0}
                max={Math.max(40_000, Math.ceil(Math.max(plan.savings.monthlyContribution, draft.savings.monthlyContribution) / 250) * 250)}
                step={250}
                mark={plan.savings.monthlyContribution}
                format={money}
                onChange={(monthlyContribution) => edit((d) => ({ ...d, savings: { ...d.savings, monthlyContribution } }))}
              />
            </Control>
          </Group>

          <Group id="wi-life" title="Lifestyle" summary={lifestyleSummary} note="Needs are protected first, so test wants and wishes." open>
            {(["want", "wish"] as const).map((p) => {
              const inPlan = plan.goals.filter((g) => g.priority === p);
              if (inPlan.length === 0) return null;
              const included = draft.goals.some((g) => g.priority === p && planGoal(g.id));
              const scale = Math.round(groupScale(p) * 100);
              const annual = annualOf(out, p);
              const once = onceOf(outPlan, p);
              const label = `${PRIORITY_LABEL[p]}s`;
              return (
                <Control
                  key={p}
                  tone={p}
                  label={label}
                  hint={
                    included
                      ? `${label} come to ${money(annual)} a year at freedom${once > 0 ? `, plus ${moneyShort(once)} of one-time purchases` : ""}.`
                      : `Every ${p} is left out below.`
                  }
                >
                  {included && (
                    <Slider
                      label={`${label}, share of planned amounts`}
                      value={scale}
                      min={0}
                      max={150}
                      step={5}
                      mark={100}
                      format={(n) => `${n}%`}
                      onChange={(n) => setScale(p, n / 100)}
                    />
                  )}
                </Control>
              );
            })}
            <fieldset className="wi-goals">
              <legend className="wi-control__label">Leave a goal out</legend>
              {PRIORITIES.map((p) => {
                const inPlan = plan.goals.filter((g) => g.priority === p);
                if (inPlan.length === 0) return null;
                return (
                  <div className={`wi-goals__group wi-goals__group--${p}`} key={p}>
                    <span className={`tag tag--${p}`}>{PRIORITY_LABEL[p]}s</span>
                    <ul>
                      {inPlan.map((g) => {
                        const now = draft.goals.find((x) => x.id === g.id);
                        return (
                          <li key={g.id}>
                            <label className="wi-check">
                              <input type="checkbox" checked={!!now} onChange={(e) => toggleGoal(g, e.target.checked)} />
                              <span className="wi-switch" aria-hidden />
                              <span className="wi-check__name">{g.name}</span>
                              <span className="num wi-check__amount">{goalAmount(now ?? g)}</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
              <p className="note">Leaving a goal out only affects this what-if. It is removed from your plan only if you make this the plan.</p>
            </fieldset>
          </Group>

          {ssStreams.length > 0 && (
            <Group
              id="wi-ss"
              title="Social Security"
              summary={ssStreams.map((s) => `${draft.people[s.person]?.name ?? s.name} claims at ${s.claimAge}`).join(", ")}
              note="Each year of waiting past 67 adds about 8%."
            >
              {ssStreams.map((s) => {
                const was = plan.income.find((i): i is SocialSecurity => i.id === s.id && isSocialSecurity(i));
                const factor = socialSecurityFactor(s.claimAge);
                const who = draft.people[s.person]?.name ?? s.name;
                return (
                  <Control
                    key={s.id}
                    label={`${who} claims at`}
                    hint={`${money(s.amount * factor)} a year (${money((s.amount * factor) / 12)} a month), ${percent(factor)} of the ${money(s.amount)} paid at 67, for life, in today's dollars.`}
                  >
                    <Slider
                      label={`${who}'s Social Security claim age`}
                      value={s.claimAge}
                      min={62}
                      max={70}
                      step={1}
                      mark={was?.claimAge}
                      format={(n) => `age ${n}`}
                      onChange={(claimAge) => edit((d) => ({ ...d, income: d.income.map((i) => (i.id === s.id && isSocialSecurity(i) ? { ...i, claimAge } : i)) }))}
                    />
                  </Control>
                );
              })}
            </Group>
          )}

          <Group id="wi-costs" title="Built-in costs and fees" summary={costsSummary} note="Costs nearly everyone has in freedom beyond their goals, and what investing costs.">
            <Control
              label="Investment and advice fees"
              hint={`${feeCost > 0 ? `About ${money(feeCost)} a year on average in freedom. ` : ""}Returns are before fees; the plan subtracts them. A 1% advisor is common; index funds alone can be under 0.1%.`}
            >
              <Segmented
                label="Investment and advice fees"
                size="sm"
                value={String(fee)}
                options={feeChoices.map((f) => ({ value: String(f), label: pct2(f) }))}
                onChange={(v) => edit((d) => ({ ...d, assumptions: { ...d.assumptions, fees: Number(v) } }))}
              />
            </Control>
            {healthAt !== null && (
              <Control label="Health costs" hint={`Health insurance and care come to ${money(healthCost)} a year on average in freedom. Your plan's figures are the 100% mark.`}>
                <Slider
                  label="Health costs, share of planned amounts"
                  value={healthScale}
                  min={50}
                  max={150}
                  step={5}
                  mark={100}
                  format={(n) => `${n}%`}
                  onChange={(n) => setHealth(n / 100)}
                />
              </Control>
            )}
            <fieldset className="wi-goals">
              <legend className="wi-control__label">Switch a built-in cost off to see what it weighs</legend>
              <div className="wi-goals__group wi-goals__group--base">
                <ul>
                  {plan.baseline.map((b) => {
                    const now = draft.baseline.find((x) => x.id === b.id) ?? b;
                    return (
                      <li key={b.id}>
                        <label className="wi-check">
                          <input type="checkbox" checked={now.enabled} onChange={(e) => toggleBaseline(b.id, e.target.checked)} />
                          <span className="wi-switch" aria-hidden />
                          <span className="wi-check__name">{BASELINE_INFO[b.id].label}</span>
                          <span className="num wi-check__amount">{baselineAmount(now)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <p className="note">Switching one off only affects this what-if. Most households have every one of these, so treat it as a test, not a plan.</p>
            </fieldset>
          </Group>

          <Group id="wi-legacy" title="What you leave" summary={legacySummary}>
            <Control label="At the end of the plan" hint={legacyHint}>
              <Segmented label="What to leave behind" size="sm" value={draft.legacy.mode} options={LEGACY_OPTIONS} onChange={(mode) => edit((d) => ({ ...d, legacy: { ...d.legacy, mode } }))} />
            </Control>
            {draft.legacy.mode === "target" && (
              <Control label="Amount to leave" hint="In today's dollars; your heirs would receive more in future dollars.">
                <Slider
                  label="Amount to leave"
                  value={draft.legacy.target}
                  min={0}
                  max={Math.max(5_000_000, Math.ceil(Math.max(plan.legacy.target, draft.legacy.target) / 50_000) * 50_000)}
                  step={50_000}
                  mark={plan.legacy.mode === "target" ? plan.legacy.target : undefined}
                  format={moneyShort}
                  onChange={(target) => edit((d) => ({ ...d, legacy: { ...d.legacy, target } }))}
                />
              </Control>
            )}
          </Group>

          <Group id="wi-markets" title="Markets" summary={preset ? `${preset.label} returns` : "Your own numbers"}>
            <Control
              label="If returns turn out"
              hint={
                preset
                  ? `${preset.summary} ${pct(preset.values.returnBefore)} while saving, ${pct(preset.values.returnAfter)} in freedom, after inflation.`
                  : "You're using your own numbers. Choosing a preset replaces them; fees and tax on withdrawals stay as they are."
              }
            >
              <Segmented
                label="Market assumptions"
                size="sm"
                value={preset?.id ?? null}
                options={ASSUMPTION_PRESETS.map((pr) => ({ value: pr.id, label: pr.label }))}
                onChange={(id) => {
                  const pr = ASSUMPTION_PRESETS.find((x) => x.id === id)!;
                  edit((d) => ({ ...d, assumptions: { ...d.assumptions, ...pr.values } }));
                }}
              />
            </Control>
          </Group>

          <section className="sec wi-movesw" aria-labelledby="wi-moves">
            <div className="sec__head">
              <h2 className="sec__title" id="wi-moves">
                Ranked moves <small>by how much they close the gap</small>
              </h2>
            </div>
            {levers.length === 0 ? (
              <p className="comment">No open decisions to suggest right now.</p>
            ) : (
              <>
                <p className="note wi-moves__note">
                  Each move is measured against your plan. Try it adds it to the scenario on top of whatever you've already changed.{" "}
                  <button type="button" className="link" onClick={() => go("next")}>
                    Who to involve
                  </button>
                </p>
                <ul className="wi-moves">
                  {levers.map((l) => (
                    <Move key={l.lever.id} impact={l} onTry={() => setScenario(l.lever.apply(draft))} />
                  ))}
                </ul>
              </>
            )}
          </section>

          <div className="wi-mini" aria-hidden>
            <span>
              Money lasts <b>{percent(out.odds.lasts)}</b> {active && <Delta value={dLasts} format={points} better="up" />}
            </span>
            <span>
              Funded <b>{percent(Math.max(0, out.fundedRatio))}</b> {active && <Delta value={dFunded} format={points} better="up" />}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
