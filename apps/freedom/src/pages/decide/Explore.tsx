import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useProjection } from "../../useProjection";
import { useSettled } from "../../useSettled";
import { AnswerRing, Delta, OutcomeBar, Sentence, TierBar } from "../../components/answer";
import { BalanceChart, ChartLegend, type ChartMarker, type ChartSeries } from "../../components/BalanceChart";
import { NumberField, Segmented } from "@kumiren/ui/fields";
import { Slider } from "../../components/fields";
import { matchingPreset, sameNumber } from "../../presets";
import { ageAt, earlyDeathCheck, firstRetiree, freedomMonth, monthAtAge, monthOf, project, retireMonth, socialSecurityFactor, SURVIVOR_SPENDING, TIER_LABEL, yearOfMonth, type LeverImpact, type Result } from "@kumiren/engine";
import { ageLabel, chanceChange, chancePercent, duration, estimate, fundedPercent, money, monthLabel, monthLabelLong, percent, points, rate } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { named, onPlanSegments, planRunsOut } from "../../narrative";
import { cancelSale, downsize, downsizeOf, removeAsset, upkeepOf, type Downsize } from "@kumiren/engine/assets";
import {
  ASSUMPTION_PRESETS,
  BASELINE_INFO,
  PRIORITIES,
  type BaselineCost,
  type BaselineId,
  newPolicy,
  type PersonIndex,
  type Goal,
  type IncomeStream,
  type LegacyMode,
  type Plan,
  type Priority,
  hasPricedGoal,
} from "@kumiren/engine/plan";
import type { ExploreProps } from "../types";
import { retireAgeMax } from "../../components/PlanThroughField";
import { exploreMoves } from "../../decisions";
import { hrefTo } from "../../routes";
import { withMonthlySaving } from "../../decisions/helpers";
import { PhoneFold } from "../../components/PhoneFold";
import { Fold } from "@kumiren/ui/Fold";
import "./Explore.css";
import { describeChanges } from "../../changes";
import { MarketTable } from "../../components/MarketTable";

/* ------------------------------------------------------------ helpers */

const HEALTH: BaselineId[] = ["health-before-medicare", "health-medicare"];
const FEE_CHOICES = [0.0025, 0.005, 0.01, 0.015];

function baselineAmount(b: BaselineCost): string {
  return BASELINE_INFO[b.id].unit === "share" ? `${rate(b.amount)} of spending` : `${money(b.amount)} a person`;
}
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
const isSocialSecurity = (i: IncomeStream): i is SocialSecurity => i.kind === "social-security";

const LEGACY_OPTIONS: { value: LegacyMode; label: string; hint: string }[] = [
  { value: "preserve", label: "Live off returns", hint: "Spend what the money earns and keep the nest egg you start freedom with intact, in today's dollars." },
  { value: "target", label: "Leave an amount", hint: "End with the amount below, in today's dollars. Everything above it is yours to spend." },
  { value: "spend", label: "Spend it all", hint: "Plan to end at zero at the last age in the plan. The smallest nest egg, and no cushion." },
];



function legacyText(l: Plan["legacy"]): string {
  return l.mode === "preserve" ? "living off the returns" : l.mode === "target" ? `leaving ${money(l.target)}` : "spending it all";
}

function goalAmount(g: Goal): string {
  const total = money(g.amount * g.count);
  if (g.frequency === "once") return `${total} once`;
  return `${total} ${g.everyYears > 1 ? `every ${g.everyYears} years` : "a year"}`;
}


/* ------------------------------------------------------------ what moved the most */

interface Driver {
  label: string;
  /** Change in funded share, in points, if only this decision had been made. */
  funded: number;
}

/** Goals on the plan now that neither the draft nor where it began had: added since, and not the draft's to drop. */
const addedSince = (p: Plan, s: Plan, base: Plan) => p.goals.filter((g) => !s.goals.some((x) => x.id === g.id) && !base.goals.some((x) => x.id === g.id));

const DIMENSIONS: { label: string; take: (from: Plan, to: Plan, base: Plan) => Plan; piece: (p: Plan) => unknown }[] = [
  {
    label: "when you stop working",
    take: (p, s) => ({ ...p, people: p.people.map((q, i) => ({ ...q, retireAge: s.people[i]?.retireAge ?? q.retireAge, workIncome: s.people[i]?.workIncome ?? q.workIncome })) }),
    piece: (p) => p.people.map((q) => [q.retireAge, q.workIncome]),
  },
  { label: "the saving a month", take: (p, s) => withMonthlySaving(p, s.savings.monthlyContribution), piece: (p) => p.savings.monthlyContribution },
  {
    label: "when you claim Social Security",
    // Only the claim ages are the draft's; other income added or changed on the plan since stays.
    take: (p, s) => ({ ...p, income: p.income.map((i) => (isSocialSecurity(i) ? { ...i, claimAge: s.income.find((x): x is SocialSecurity => x.id === i.id && isSocialSecurity(x))?.claimAge ?? i.claimAge } : i)) }),
    piece: (p) => p.income.filter(isSocialSecurity).map((i) => [i.id, i.claimAge]),
  },
  { label: "what you leave behind", take: (p, s) => ({ ...p, legacy: s.legacy }), piece: (p) => p.legacy },
  {
    label: "your home and other assets",
    // What if decides sales, downsizing and borrowing; values and loans stay as they are on the plan now.
    take: (p, s, base) => ({
      ...p,
      assets: [
        ...s.assets.map((a) => {
          const now = p.assets.find((x) => x.id === a.id);
          return now ? { ...now, sale: a.sale, borrow: a.borrow } : a;
        }),
        ...p.assets.filter((a) => !s.assets.some((x) => x.id === a.id) && !base.assets.some((x) => x.id === a.id)),
      ],
      goals: [...p.goals.filter((g) => !g.asset), ...s.goals.filter((g) => g.asset), ...addedSince(p, s, base).filter((g) => g.asset)],
    }),
    piece: (p) => [p.assets.map((a) => [a.id, a.sale, a.borrow]), p.goals.filter((g) => g.asset)],
  },
  {
    label: "changes to your goals",
    take: (p, s, base) => ({ ...p, goals: [...p.goals.filter((g) => g.asset), ...s.goals.filter((g) => !g.asset), ...addedSince(p, s, base).filter((g) => !g.asset)] }),
    piece: (p) => p.goals.filter((g) => !g.asset),
  },
  {
    label: "the market assumptions",
    // The withdrawal tax is worked out (or set) on the plan itself; a draft's copy of it may be stale.
    take: (p, s) => ({ ...p, assumptions: { ...s.assumptions, fees: p.assumptions.fees, withdrawalTax: p.assumptions.withdrawalTax, withdrawalTaxAuto: p.assumptions.withdrawalTaxAuto } }),
    piece: (p) => ({ ...p.assumptions, fees: 0, withdrawalTax: 0, withdrawalTaxAuto: false }),
  },
  { label: "the investment fees", take: (p, s) => ({ ...p, assumptions: { ...p.assumptions, fees: s.assumptions.fees } }), piece: (p) => p.assumptions.fees },
  {
    label: "the life insurance",
    // Cover added on the plan since the draft began stays.
    take: (p, s, base) => ({ ...p, policies: [...s.policies, ...p.policies.filter((x) => !s.policies.some((y) => y.id === x.id) && !base.policies.some((y) => y.id === x.id))] }),
    piece: (p) => p.policies,
  },
  { label: "the built-in costs", take: (p, s) => ({ ...p, baseline: s.baseline }), piece: (p) => p.baseline },
];

/** Goals tied to an asset sit with the home and assets, so a cut to wants moves both of these: they are read as one change. */
const TIED = ["your home and other assets", "changes to your goals"];
/** Whether a home or another asset is itself sold, downsized, borrowed on or left out, not just a goal that goes with it. */
const assetsMoved = (plan: Plan, s: Plan) => differs(plan.assets.map((a) => [a.id, a.sale, a.borrow]), s.assets.map((a) => [a.id, a.sale, a.borrow]));

/** What differs between two plans, by what it is about: each is credited, listed and undone as one. */
function changesBetween(plan: Plan, s: Plan): { label: string; ds: typeof DIMENSIONS }[] {
  const moved = DIMENSIONS.filter((d) => differs(d.piece(plan), d.piece(s)));
  const tied = moved.filter((d) => TIED.includes(d.label));
  const rest = moved.filter((d) => !tied.includes(d)).map((d) => ({ label: d.label, ds: [d] }));
  return tied.length ? [...rest, { label: assetsMoved(plan, s) ? (tied.length > 1 ? "your home and your goals" : TIED[0]) : TIED[1], ds: tied }] : rest;
}

/** Applies each changed decision alone to the plan to see which one does the work. Steady path only, so it's quick. */
function drivers(plan: Plan, scenario: Plan, base: Result, today: Date): Driver[] {
  const out: Driver[] = [];
  for (const { label, ds } of changesBetween(plan, scenario)) {
    const r = project(ds.reduce((p, d) => d.take(p, scenario, plan), plan), { runs: 0, skipEarliest: true, today });
    out.push({ label, funded: (r.fundedRatio - base.fundedRatio) * 100 });
  }
  return out.sort((a, b) => Math.abs(b.funded) - Math.abs(a.funded));
}

/**
 * The plan with the draft's What-if choices applied, and nothing else from the draft: only the
 * choices the draft changed from where it began (`base`), so edits made elsewhere since then stay.
 */
/** How many of the changes to one thing are spelled out before the rest are counted. */
const SHOWN_CHANGES = 4;

export function adoptScenario(plan: Plan, scenario: Plan, base: Plan): Plan {
  const adopted = DIMENSIONS.reduce((p, d) => (differs(d.piece(base), d.piece(scenario)) ? d.take(p, scenario, base) : p), plan);
  // A purchase left out of the draft takes the asset it buys with it, as removing the goal does.
  return adopted.assets.reduce((p, a) => (a.purchaseGoal !== null && !p.goals.some((g) => g.id === a.purchaseGoal) ? removeAsset(p, a.id) : p), adopted);
}

function Commentary({ active, base, now, list }: { active: boolean; base: Result; now: Result; list: Driver[] }) {
  if (!active) return null;
  const dCore = (now.onPlan.coreCoverage - base.onPlan.coreCoverage) * 100;
  const total = list.reduce((n, d) => n + Math.abs(d.funded), 0);
  const [top] = list;
  if (Math.abs(dCore) < 0.5) return <p className="comment">The core funded barely moves.</p>;
  const [from, to] = [fundedPercent(base.onPlan.coreCoverage), fundedPercent(now.onPlan.coreCoverage)];
  return (
    <p className="comment">
      The core goes from <b>{from}</b> to <b>{to}</b> funded.
      {list.length === 1 && <> All of it comes from {top.label}.</>}
      {list.length > 1 && Math.abs(top.funded) >= total / 2 && <> Most of it comes from {top.label}.</>}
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

/** A row of controls that opens in place: what it is, where it stands in grey, and a mark once this what-if has changed it. */
function Group({ id, title, summary, changed, note, open, solo, children }: { id: string; title: string; summary: string; changed?: boolean; note?: string; open?: boolean; /** A widget of its own rather than a row among others. */ solo?: boolean; children: ReactNode }) {
  return (
    <details className={solo ? "sec wi-group" : "wi-group"} open={open}>
      <summary>
        <h2 className="sec__title" id={id}>
          {title}
        </h2>
        <span className="wi-group__now">
          {summary}
          {changed && <span className="tag wi-group__changed">Changed</span>}
        </span>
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

/** What every move is read by, in the same order: when freedom starts, what is funded, how often needs last. */
function Facts({ parts }: { parts: (string | null)[] }) {
  return <p className="wi-move__facts" data-markets>{parts.filter(Boolean).join(" · ")}</p>;
}

function Move({ impact, adding, added, onTry }: { impact: LeverImpact; /** Already in this what-if. */ added: boolean; /** Something has changed already: this goes on top. */ adding: boolean; onTry: () => void }) {
  const { lever } = impact;
  return (
    <li className="wi-move">
      <div className="wi-move__main">
        <b>{lever.label}</b>
        <p className="note">{lever.detail}</p>
        <Facts parts={[`needs last ${chancePercent(impact.metrics.needsLast)}`]} />
      </div>
      <span className="wi-move__fx">
        <Effect value={impact.dFunded} format={(n) => `${points(n)} funded`} better="up" />
      </span>
      <button type="button" className="btn btn--line btn--sm" disabled={added} onClick={onTry} aria-label={`${added ? "Added" : adding ? "Add it" : "Try it"}: ${lever.label}`}>
        {added ? "Added" : adding ? "Add it" : "Try it"}
      </button>
    </li>
  );
}

const MOVES_SHOWN = 5;
/** In sight before the rest fold. */
const MOVES_FIRST = 3;

/* ------------------------------------------------------------ page */

function ExploreBody({ plan, result, update, levers, advisor, today, scenario, scenarioBase, setScenario }: ExploreProps) {
  // Compact: the whole ranked list, with what each does, lives on Next up.
  const { picks, more } = useMemo(() => exploreMoves(plan, advisor && !advisor.updating ? advisor.priced : null, today, levers, MOVES_SHOWN), [plan, advisor, today, levers]);
  const draft = scenario ?? plan;
  const active = scenario !== null;
  const edit = (fn: (p: Plan) => Plan) => setScenario(fn(draft));

  // Dragging a slider stays smooth: the steady path follows every step, the market histories a moment later (dimmed meanwhile).
  const projection = useProjection(active ? draft : null, today, result);
  const out = projection.result ?? result;
  const outPlan = active ? draft : plan;
  const changes = useMemo(() => (active ? describeChanges(plan, draft) : []), [active, plan, draft]);
  // The same changes by what they are about, so one can be dropped and the rest kept.
  const parts = useMemo(
    () =>
      active
        ? changesBetween(plan, draft)
            .map(({ label, ds }) => {
              const says = describeChanges(plan, ds.reduce((p, d) => d.take(p, draft, plan), plan));
              // Which account the saving goes into is not what is being tried: only the total is.
              return { label, ds, says: label === "the saving a month" ? says.slice(0, 1) : says };
            })
            .filter((x) => x.says.length > 0)
        : [],
    [active, plan, draft],
  );
  const drop = (ds: typeof DIMENSIONS) => {
    // The draft is its own base: nothing in it counts as added elsewhere since, so what it added goes too.
    setAdded([]);
    const next = ds.reduce((p, d) => d.take(p, plan, draft), draft);
    setScenario(DIMENSIONS.some((x) => differs(x.piece(plan), x.piece(next))) ? next : null);
  };
  // When you stop working and what you save are agreed by both of you in Decide, never made the plan from here.
  const against = scenarioBase ?? plan;
  const datesChanged = !!scenario && (scenario.people.some((p, i) => p.retireAge !== against.people[i]?.retireAge) || scenario.savings.monthlyContribution !== against.savings.monthlyContribution);


  /* Early-death check: a stress test of the draft, not a decision. */
  const couple = draft.people.length > 1;
  const [deathState, setDeathState] = useState<{ person: PersonIndex; age: number | null; spending: number }>({ person: 0, age: null, spending: SURVIVOR_SPENDING });
  const deathPerson: PersonIndex = couple && deathState.person < draft.people.length ? deathState.person : 0;
  const death = useMemo(() => {
    if (!couple) return null;
    const p = draft.people[deathPerson];
    const nowAge = ageAt(p, monthOf(today.getFullYear(), today.getMonth() + 1));
    const min = Math.floor(nowAge) + 1;
    const max = Math.max(90, min);
    const fallback = p.retireAge > nowAge ? Math.round((nowAge + p.retireAge) / 2) : 70;
    const age = Math.min(max, Math.max(min, deathState.age ?? fallback));
    return { person: deathPerson, age, spending: deathState.spending, min, max };
  }, [couple, draft.people, deathPerson, deathState.age, deathState.spending, today]);
  const deathRange = { min: death?.min ?? 0, max: death?.max ?? 0 };
  // Pricing each changed decision alone and the early-death check are ~10 projections: they run when the hand pauses, not at every step of a drag.
  const heavy = useSettled(useMemo(() => ({ draft, death }), [draft, death]), 150);
  const lagging = heavy.draft !== draft || heavy.death !== death;
  const settling = (active && projection.settling) || lagging;
  const list = useMemo(() => (active ? drivers(plan, heavy.draft, result, today) : []), [active, plan, heavy.draft, result, today]);
  const check = useMemo(
    () => (heavy.death ? earlyDeathCheck(heavy.draft, { person: heavy.death.person, age: heavy.death.age, spending: heavy.death.spending, pay: heavy.draft.people[heavy.death.person].workIncome }, today) : null),
    [heavy, today],
  );
  const deadName = nameOf(draft.people[deathPerson], deathPerson);
  const survivorIndex = deathPerson === 0 ? 1 : 0;
  const survivorName = draft.people[survivorIndex] ? nameOf(draft.people[survivorIndex], survivorIndex) : "";
  const freedomDiffers = check ? check.survivor.timeline.freedom !== check.base.timeline.freedom : false;
  const insurancePaid = check && heavy.death
    ? check.survivor.policies.reduce((n, p) => (p.pays !== null && Math.abs(p.pays - monthAtAge(heavy.draft.people[heavy.death!.person], heavy.death!.age)) <= 12 ? n + p.benefit : n), 0)
    : 0;
  const tryCover = () => {
    if (!check || !death) return;
    const person = death.person;
    const age = Math.max(65, draft.people[person].retireAge);
    edit((d) => ({ ...d, policies: [...(d.policies ?? []), { ...newPolicy(person), kind: "term", benefit: check.coverNeeded, premium: 0, ends: { type: "age", person, age } }] }));
  };
  const freedomAt = freedomMonth(draft);
  /** Whether the what-if has moved any of these choices from the plan: marked on the closed row. */
  const moved = (...labels: string[]) => active && DIMENSIONS.some((d) => labels.includes(d.label) && differs(d.piece(plan), d.piece(draft)));
  const setRetireAge = (i: number, retireAge: number) => edit((d) => ({ ...d, people: d.people.map((q, k) => (k === i ? { ...q, retireAge } : q)) }));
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
  const feeChoices = FEE_CHOICES.some((f) => sameNumber(f, fee)) ? FEE_CHOICES.map((f) => (sameNumber(f, fee) ? fee : f)) : [...FEE_CHOICES, fee].sort((a, b) => a - b);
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
  const costsSummary = [`Fees ${rate(fee)}`, healthAt && healthScale !== 100 ? `health ${healthScale}%` : null, baselineOff > 0 ? `${baselineOff} switched off` : "all costs on"].filter(Boolean).join(", ");

  const lifestyleParts = (["want", "wish"] as const).flatMap((p) => {
    if (!plan.goals.some((g) => g.priority === p)) return [];
    return [draft.goals.some((g) => g.priority === p && planGoal(g.id)) ? `${TIER_LABEL[p]} ${percent(groupScale(p))}` : `no ${TIER_LABEL[p].toLowerCase()}`];
  });
  const needsOut = plan.goals.filter((g) => g.priority === "need" && !draft.goals.some((x) => x.id === g.id)).map((g) => g.name.trim() || "An unnamed goal");
  const leftOut = plan.goals.filter((g) => !draft.goals.some((x) => x.id === g.id)).length;
  if (leftOut > 0) lifestyleParts.push(`${leftOut} left out`);
  const lifestyleSummary = lifestyleParts.length > 0 ? lifestyleParts.join(", ") : "Needs only";
  const legacySummary = legacyText(draft.legacy).replace(/^./, (c) => c.toUpperCase());

  /* Home: keep it, or sell and buy a smaller one. */
  const home = draft.assets.find((a) => a.kind === "home" && a.purchaseGoal === null);
  const lead = firstRetiree(draft.people);
  const leadPerson = draft.people[lead];
  const homeSale = home?.sale ?? null;
  const homeNext = home ? downsizeOf(draft, home.id) : null;
  const planNext = home ? downsizeOf(plan, home.id) : null;
  const homeUpkeepNow = home ? upkeepOf(draft, home.id) : undefined;
  const homeUpkeepYearly = homeUpkeepNow ? homeUpkeepNow.amount * homeUpkeepNow.count : 0;
  const homePriceMax = home ? Math.max(100_000, Math.ceil((Math.max(home.value, homeNext?.price ?? 0) * 1.5) / 50_000) * 50_000) : 0;
  const homeUpkeepMax = Math.max(10_000, Math.ceil(Math.max(homeUpkeepYearly * 2, homeNext?.upkeep ?? 0) / 5_000) * 5_000);
  const homeAge = homeNext && homeNext.when.type === "age" ? homeNext.when.age : homeNext && homeNext.when.type === "year" ? homeNext.when.year - leadPerson.birthYear : 75;
  const homeSummary = !home ? "" : homeNext ? `Downsize at ${homeAge} to ${money(homeNext.price)}` : homeSale ? "Selling" : "Keep it";
  const setHomePlan = (on: boolean) => {
    if (!home) return;
    edit((d) =>
      on
        ? downsize(d, home.id, { when: { type: "age", person: lead, age: 75 }, price: Math.round((home.value * 0.6) / 10_000) * 10_000, upkeep: Math.round((homeUpkeepYearly * 0.6) / 100) * 100 })
        : cancelSale(d, home.id),
    );
  };
  const setHomeMove = (patch: Partial<Downsize>) => {
    if (!home || !homeNext) return;
    edit((d) => downsize(d, home.id, { ...homeNext, ...patch }));
  };

  /* Chart: your plan against this scenario. */
  const years = out.years.map((y) => y.year);
  const series = useMemo<ChartSeries[]>(() => {
    // The planned path with its cuts applied, the one the hero's sentence and Overview describe: it ends at what you'd leave, and reaches zero only where needs fall short.
    const scenarioLine: ChartSeries = { id: "scenario", label: active ? "This what-if" : "Your plan", values: out.onPlan.path.map((v) => Math.max(0, v)), kind: "line", tone: active ? "ink" : "blue" };
    if (!active) return [scenarioLine];
    const was = new Map(result.years.map((y, i) => [y.year, Math.max(0, result.onPlan.path[i])]));
    return [{ id: "plan", label: "Your plan", values: out.years.map((y) => was.get(y.year) ?? null), kind: "line", tone: "blue" }, scenarioLine];
  }, [active, out, result]);
  const markers = useMemo<ChartMarker[]>(() => {
    const planYear = yearOfMonth(result.timeline.freedom);
    const nowYear = yearOfMonth(out.timeline.freedom);
    const m: ChartMarker[] = active && planYear !== nowYear ? [{ year: planYear, label: "Plan", tone: "grey" }, { year: nowYear, label: "This", tone: "green" }] : [{ year: nowYear, label: "Freedom", tone: "green" }];
    const runsOut = planRunsOut(out);
    if (runsOut !== null) m.push({ year: runsOut, label: "Runs out", tone: "red" });
    return m;
  }, [active, result, out]);
  // Between a worse and a better market, on the same basis as the paths on Overview and Year by year.
  const markets = out.odds.markets;
  const band = markets && markets.worse.path.length === years.length ? { low: markets.worse.path.map((v) => Math.max(0, v)), high: markets.better.path.map((v) => Math.max(0, v)), label: "Between a worse and a better market" } : undefined;
  const ages = outPlan.people.map((p, i) => ({ name: nameOf(p, i), ages: out.years.map((y) => y.ages[i]) }));

  /**
   * Only what What if changes is copied onto the plan as it is now, so anything done elsewhere since
   * the draft began (decisions, check-ins, figure sources, tax settings, balances) stays.
   */
  const adopt = () => {
    if (!scenario) return;
    update((p) => adoptScenario(p, scenario, scenarioBase ?? p), { undo: `Made this the plan: ${changes.length} ${changes.length === 1 ? "change" : "changes"}` });
    setScenario(null);
  };

  /** Moves already in this what-if, so none is added twice by mistake; undoing anything offers them all again. */
  const [added, setAdded] = useState<string[]>([]);
  useEffect(() => {
    if (!active) setAdded([]);
  }, [active]);
  const add = (id: string, next: Plan) => {
    setAdded((all) => [...all, id]);
    setScenario(next);
  };
  const tryRow = (m: (typeof picks)[number]) => (
    <li key={`${m.key}:${m.option}`} className="wi-move">
      <div className="wi-move__main">
        <b>{m.label}</b>
        <Facts
          parts={[
            m.facts.freedom === result.timeline.freedom ? "Keeps your date" : `${duration(Math.abs(m.facts.freedom - result.timeline.freedom))} ${m.facts.freedom > result.timeline.freedom ? "later" : "sooner"}`,
            m.facts.core >= 0.9995 ? "core in full" : `core ${fundedPercent(m.facts.core)}`,
            `needs last ${chancePercent(m.facts.needsHold)}`,
          ]}
        />
      </div>
      <button type="button" className="btn btn--line btn--sm" disabled={added.includes(m.label)} onClick={() => add(m.label, m.apply(draft))} aria-label={`${added.includes(m.label) ? "Added" : active ? "Add it" : "Try it"}: ${m.label}`}>
        {added.includes(m.label) ? "Added" : active ? "Add it" : "Try it"}
      </button>
    </li>
  );
  const dCore = (out.onPlan.coreCoverage - result.onPlan.coreCoverage) * 100;
  const dHolds = out.odds.markets && result.odds.markets ? (out.odds.markets.needsHold - result.odds.markets.needsHold) * 100 : 0;
  const begun = out.timeline.freedom <= out.timeline.start;

  return (
    <div className="stack wi" data-settling={settling ? "" : undefined}>

      <div className="grid wi-grid">
        <aside className="wi-side" aria-label="Outcome of this what-if">
          <div className="wi-side__inner">
            {/* Only this row stays in view while the controls are used; the rest of the headline scrolls. */}
            <div className="wi-hero__bar" data-active={active}>
              <p className="wi-hero__status" aria-live="polite">
                {changes.length > 0 ? `${changes.length} ${changes.length === 1 ? "change" : "changes"} from your plan` : "Your plan as it stands"}
              </p>
              {active && (
                <p className="wi-hero__now" data-markets>
                  <b>{begun ? "In freedom" : monthLabel(out.timeline.freedom)}</b>
                  <span>
                    Core <b>{fundedPercent(out.onPlan.coreCoverage)}</b> {needsOut.length > 0 ? "with a need left out" : <Delta value={dCore} format={points} better="up" />}
                  </span>
                  <span>
                    Needs last <b>{out.odds.markets ? chancePercent(out.odds.markets.needsHold) : "—"}</b> {needsOut.length === 0 && <Delta value={dHolds} format={points} better="up" />}
                  </span>
                </p>
              )}
              {active && (
              <div className="wi-hero__actions">
                <button type="button" className="btn btn--line btn--sm" onClick={() => setScenario(null)}>
                  {parts.length > 1 ? "Undo all" : "Undo"}
                </button>
                {datesChanged ? (
                  <a className="btn btn--sm" href={hrefTo("decide", "freedom-date")}>
                    Decide this{plan.people.length > 1 ? " together" : ""}
                  </a>
                ) : (
                  <button type="button" className="btn btn--sm" onClick={adopt}>
                    Make this the plan
                  </button>
                )}
              </div>
              )}
            </div>
            <section className="wi-hero" aria-label="Headline for this what-if">
              {changes.length > 0 && (
                <div className="wi-hero__changes">
                  <ul aria-label="What making this the plan changes">
                    {parts.map(({ label, ds, says }) => (
                      <li key={label}>
                        <span>
                          {says.slice(0, SHOWN_CHANGES).join(" ")}
                          {says.length > SHOWN_CHANGES && ` And ${says.length - SHOWN_CHANGES} more.`}
                        </span>
                        <button type="button" className="wi-hero__drop" onClick={() => drop(ds)} aria-label={`Undo ${label}`}>
                          Undo
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {needsOut.length > 0 && (
                <p className="comment wi-hero__missing" role="status">
                  <b>{named(needsOut, 3)}</b> {needsOut.length === 1 ? "is a need, and this what-if leaves it out" : "are needs, and this what-if leaves them out"}. It looks better only because it no longer pays for {needsOut.length === 1 ? "it" : "them"}.
                </p>
              )}
              <div className="wi-hero__body">
                <div className="wi-answer">
                  <h2 className="answer wi-answer__title">{begun ? `Freedom since ${monthLabelLong(retireMonth(outPlan.people[firstRetiree(outPlan.people)]))}` : `Freedom in ${monthLabelLong(out.timeline.freedom)}`}</h2>
                  {needsOut.length > 0 ? (
                    <p className="wi-answer__line">What is left is {fundedPercent(out.onPlan.coreCoverage)} funded, without {named(needsOut, 3)}.</p>
                  ) : (
                    <Sentence className="wi-answer__line" segments={onPlanSegments(outPlan, out)} />
                  )}
                </div>
                <div className="wi-hero__ringcol">
                  <AnswerRing core plan={outPlan} result={out} size={124} stroke={11} className="wi-ring" pctClass="wi-ring__pct" labelClass="wi-ring__label" />
                  {active && needsOut.length === 0 && <Delta value={dCore} format={points} better="up" />}
                </div>
              </div>
              <Commentary active={changes.length > 0 && needsOut.length === 0} base={result} now={out} list={list} />
            </section>

            <OutcomeBar plan={outPlan} result={out} baseline={active ? result : undefined} label="Outcome of this what-if" live withoutCore />

            <section className="sec wi-chartw" aria-labelledby="wi-chart-title">
              <div className="sec__head">
                <h2 className="sec__title" id="wi-chart-title">
                  Where it goes <small>and how the savings move</small>
                </h2>
              </div>
              <PhoneFold label="See the picture">
              <div className="wi-tiers">
                <TierBar result={out} compact />
              </div>
              <MarketTable result={out} />
              <figure className="wi-chart">
                <BalanceChart
                  years={years}
                  series={series}
                  band={band}
                  bandRoom={2.6}
                  markers={markers}
                  ages={ages}
                  height={270}
                  ariaLabel={`Projected savings by year in today's dollars${active ? ", your plan compared with this what-if" : ""}.`}
                />
                <ChartLegend
                  items={[
                    ...(active ? [{ label: "Your plan", kind: "line" as const, tone: "blue" as const }] : []),
                    { label: active ? "This what-if" : "Your plan", kind: "line", tone: active ? "ink" : "blue" },
                    ...(band ? [{ label: active ? "Between a worse and a better market, this what-if" : "Between a worse and a better market", kind: "band" as const }] : []),
                  ]}
                />
                {active && markers.length > 1 && <figcaption className="note">Vertical lines mark when freedom starts: grey for your plan, green for this what-if.</figcaption>}
              </figure>
              </PhoneFold>
            </section>

          </div>
        </aside>

        <div className="wi-controls">
          <section className="sec wi-movesw" aria-labelledby="wi-moves">
            <div className="sec__head">
              <h2 className="sec__title" id="wi-moves">
                Moves to try
              </h2>
              <a className="link" href="#/decide">
                Everything worth acting on
              </a>
            </div>
            {picks.length === 0 && more.length === 0 ? (
              <p className="comment">No open decisions to suggest right now.</p>
            ) : (
              <>
                <p className="note wi-moves__note">{active ? "Each figure is for the move on its own, on your plan. Adding one puts it on top of what you've changed." : "What each would do to your plan. Nothing is kept until you say so."}</p>
                {picks.length === 0 && (!advisor || advisor.updating) && <p className="note" role="status">Working out the best moves…</p>}
                {picks.length > 0 && (
                  <ul className="wi-moves">
                    <li className="wi-move">
                      <div className="wi-move__main">
                        <b>Your plan now</b>
                        <Facts parts={[monthLabel(result.timeline.freedom), `core ${fundedPercent(result.onPlan.coreCoverage)}`, result.odds.markets && `needs last ${chancePercent(result.odds.markets.needsHold)}`]} />
                      </div>
                    </li>
                    {picks.slice(0, MOVES_FIRST).map(tryRow)}
                  </ul>
                )}
                {(more.length > 0 || picks.length > MOVES_FIRST) && (
                  <>
                    <Fold small label="More moves" note={`${more.length + Math.max(0, picks.length - MOVES_FIRST)}`}>
                    <ul className="wi-moves">
                      {picks.slice(MOVES_FIRST).map(tryRow)}
                      {more.map((l) => (
                        <Move key={l.lever.id} impact={l} adding={active} added={added.includes(l.lever.id)} onTry={() => add(l.lever.id, l.lever.apply(draft))} />
                      ))}
                    </ul>
                    </Fold>
                  </>
                )}
              </>
            )}
          </section>


          <Group
            id="wi-when"
            title="When and how much you save"
            summary={`Freedom from ${monthLabel(freedomAt)}, saving ${estimate(draft.savings.monthlyContribution)} a month`}
            note="The amber mark on a slider is your plan."
            changed={moved("when you stop working", "the saving a month")}
            solo
            open
          >
            {draft.people.map((person, i) => {
              const was = plan.people[i]?.retireAge ?? person.retireAge;
              // Someone who has already stopped working has no date left to move.
              if (retireMonth(person) <= out.timeline.start)
                return (
                  <Control key={i} label={`${nameOf(person, i)} has stopped working`} hint={`Since ${monthLabelLong(retireMonth(person))}.`}>
                    {null}
                  </Control>
                );
              return (
                <Control
                  key={i}
                  label={`When ${nameOf(person, i)} stops working`}
                  hint={
                    retireMonth(person) === freedomAt
                      ? `${monthLabel(retireMonth(person))}. Freedom starts then${draft.people.length > 1 ? `, when ${draft.people.map((p, k) => `${nameOf(p, k)} is ${ageLabel(ageAt(p, freedomAt))}`).join(" and ")}` : ""}.`
                      : `${monthLabel(retireMonth(person))}, ${duration(retireMonth(person) - freedomAt)} after freedom starts. Until then their pay and saving carry on.`
                  }
                >
                  <Slider
                    label={`${nameOf(person, i)}'s age when they stop working`}
                    value={person.retireAge}
                    min={Math.min(50, Math.floor(was), Math.floor(person.retireAge))}
                    max={retireAgeMax(person, 0.25, was, person.retireAge)}
                    step={0.25}
                    mark={was}
                    format={ageLabel}
                    onChange={(age) => setRetireAge(i, age)}
                  />
                </Control>
              );
            })}
            <Control label="Saving a month" hint={savingHint(outPlan, out) ?? (draft.people.length > 1 ? "Until each of you stops working: each keeps saving their own share." : "Until freedom.")}>
              <Slider
                label="Saving a month"
                value={draft.savings.monthlyContribution}
                min={0}
                max={Math.max(40_000, Math.ceil(Math.max(plan.savings.monthlyContribution, draft.savings.monthlyContribution) / 250) * 250)}
                step={250}
                mark={plan.savings.monthlyContribution}
                format={money}
                onChange={(monthlyContribution) => edit((d) => withMonthlySaving(d, monthlyContribution))}
              />
            </Control>
          </Group>

          <section className="sec wi-more" aria-labelledby="wi-more-title">
          <h2 className="sec__title" id="wi-more-title">
            Change something else
          </h2>
          <Group id="wi-life" title="Lifestyle" summary={lifestyleSummary} note="Needs are protected first, so test wants and wishes." changed={active && differs(plan.goals, draft.goals)}>
            {(["want", "wish"] as const).map((p) => {
              const inPlan = plan.goals.filter((g) => g.priority === p);
              if (inPlan.length === 0) return null;
              const included = draft.goals.some((g) => g.priority === p && planGoal(g.id));
              const scale = Math.round(groupScale(p) * 100);
              const annual = annualOf(out, p);
              const once = onceOf(outPlan, p);
              const label = TIER_LABEL[p];
              return (
                <Control
                  key={p}
                  tone={p}
                  label={label}
                  hint={
                    included
                      ? `${label} come to ${estimate(annual)} a year at freedom${once > 0 ? `, plus ${estimate(once)} of one-time purchases` : ""}.`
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
              <legend className="wi-control__label">Goals in this what-if</legend>
              {[...PRIORITIES].reverse().map((p) => {
                const inPlan = plan.goals.filter((g) => g.priority === p);
                if (inPlan.length === 0) return null;
                return (
                  <div className={`wi-goals__group wi-goals__group--${p}`} key={p}>
                    <span className={`tag tag--${p}`}>{TIER_LABEL[p]}</span>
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
              summary={ssStreams.map((s) => `${draft.people[s.person] ? nameOf(draft.people[s.person], s.person) : s.name} claims at ${s.claimAge}`).join(", ")}
              note="Each year of waiting past 67 adds about 8%."
              changed={moved("when you claim Social Security")}
            >
              {ssStreams.map((s) => {
                const was = plan.income.find((i): i is SocialSecurity => i.id === s.id && isSocialSecurity(i));
                const factor = socialSecurityFactor(s.claimAge);
                const who = draft.people[s.person] ? nameOf(draft.people[s.person], s.person) : s.name;
                return (
                  <Control
                    key={s.id}
                    label={`${who} claims at`}
                    hint={`${estimate(s.amount * factor)} a year (${estimate((s.amount * factor) / 12)} a month), ${percent(factor)} of the ${money(s.amount)} paid at 67, for life, in today's dollars.`}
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

          <Group id="wi-costs" title="Built-in costs and fees" summary={costsSummary} changed={moved("the investment fees", "the built-in costs")} note="Costs nearly everyone has in freedom beyond their goals, and what investing costs.">
            <Control
              label="Investment and advice fees"
              hint={`${feeCost > 0 ? `About ${estimate(feeCost)} a year on average in freedom. ` : ""}Returns are before fees; the plan subtracts them. A 1% advisor is common; index funds alone can be under 0.1%.`}
            >
              <Segmented
                label="Investment and advice fees"
                size="sm"
                value={String(fee)}
                options={feeChoices.map((f) => ({ value: String(f), label: rate(f) }))}
                onChange={(v) => edit((d) => ({ ...d, assumptions: { ...d.assumptions, fees: Number(v) } }))}
              />
            </Control>
            {healthAt !== null && (
              <Control label="Health costs" hint={`Health insurance and care come to ${estimate(healthCost)} a year on average in freedom. Your plan's figures are the 100% mark.`}>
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

          {home && (
            <Group id="wi-home" title="Home" summary={homeSummary} changed={active && assetsMoved(plan, draft)} note="Selling a bigger home for a smaller one frees up money for savings. Sale costs, the loan and tax on any gain are taken out.">
              <Control label="Your home" hint={homeSale && !homeNext ? "This home is set to sell without a replacement; change that under Money." : undefined}>
                {homeSale && !homeNext ? null : (
                  <Segmented
                    label="Keep or downsize"
                    size="sm"
                    value={homeNext ? "downsize" : "keep"}
                    options={[
                      { value: "keep", label: "Keep it" },
                      { value: "downsize", label: "Downsize" },
                    ]}
                    onChange={(v) => setHomePlan(v === "downsize")}
                  />
                )}
              </Control>
              {homeNext && (
                <>
                  <Control label={`When ${nameOf(leadPerson, lead)} is`} hint="The sale and the next purchase happen together.">
                    <Slider
                      label={`Age of ${nameOf(leadPerson, lead)} at the move`}
                      value={homeAge}
                      min={60}
                      max={90}
                      step={1}
                      format={(n) => `age ${n}`}
                      onChange={(age) => setHomeMove({ when: { type: "age", person: lead, age } })}
                    />
                  </Control>
                  <Control label="Next home's price" hint="In today's dollars.">
                    <Slider
                      label="Next home's price"
                      value={homeNext.price}
                      min={0}
                      max={homePriceMax}
                      step={10_000}
                      mark={planNext?.price}
                      format={money}
                      onChange={(price) => setHomeMove({ price })}
                    />
                  </Control>
                  <Control label="Next home's upkeep" hint="Tax, insurance and repairs, per year.">
                    <Slider
                      label="Next home's yearly upkeep"
                      value={homeNext.upkeep}
                      min={0}
                      max={homeUpkeepMax}
                      step={500}
                      mark={planNext?.upkeep}
                      format={money}
                      onChange={(upkeep) => setHomeMove({ upkeep })}
                    />
                  </Control>
                </>
              )}
            </Group>
          )}

          <Group id="wi-legacy" title="What you leave" summary={legacySummary} changed={moved("what you leave behind")}>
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
                  format={money}
                  onChange={(target) => edit((d) => ({ ...d, legacy: { ...d.legacy, target } }))}
                />
              </Control>
            )}
            {draft.legacy.mode === "target" && draft.assets.length > 0 && (
              <Control label="Count your home and other assets" hint="What they'd leave at the end, after selling costs and loans, counts toward the amount, so savings need to leave less.">
                <Segmented
                  label="Count assets toward what you leave"
                  size="sm"
                  value={draft.legacy.countAssets ? "yes" : "no"}
                  options={[
                    { value: "yes", label: "Count them" },
                    { value: "no", label: "Savings only" },
                  ]}
                  onChange={(v) => edit((d) => ({ ...d, legacy: { ...d.legacy, countAssets: v === "yes" } }))}
                />
              </Control>
            )}
          </Group>

          <Group id="wi-markets" title="Markets" summary={preset ? `${preset.label} returns` : "Your own numbers"} changed={moved("the market assumptions")}>
            <Control
              label="If returns turn out"
              hint={
                preset
                  ? `${preset.summary} ${rate(preset.values.returnBefore)} while saving, ${rate(preset.values.returnAfter)} in freedom, after inflation.`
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

          {couple && death && check && (
            <Group
              id="wi-early"
              title="If one of you dies early"
              summary="A stress test, not part of the plan"
              note="A stress test of the plan above, not a decision. Nothing here changes your plan unless you add the cover."
            >
              <Control label="Who">
                <Segmented
                  label="Who dies"
                  size="sm"
                  value={String(death.person)}
                  options={draft.people.map((p, i) => ({ value: String(i), label: nameOf(p, i) }))}
                  onChange={(v) => setDeathState({ person: Number(v) as PersonIndex, age: null, spending: deathState.spending })}
                />
              </Control>
              <Control label="At age">
                <Slider label={`${deadName}'s age at death`} value={death.age} min={deathRange.min} max={deathRange.max} step={1} format={ageLabel} onChange={(age) => setDeathState({ ...deathState, person: death.person, age })} />
              </Control>
              <Control label={`${survivorName}'s living costs after`} hint="Share of living and travel costs that carries on.">
                <Slider label="Survivor's living costs" value={Math.round(death.spending * 100)} min={50} max={100} step={5} mark={Math.round(SURVIVOR_SPENDING * 100)} format={(n) => `${n}%`} onChange={(n) => setDeathState({ ...deathState, person: death.person, spending: n / 100 })} />
              </Control>
              <Control label={`${deadName}'s take-home pay a year`} hint="Lost if they die before they'd have stopped working. Saved on their profile.">
                <NumberField label={`${deadName}'s take-home pay a year`} kind="money" min={0} value={draft.people[death.person].workIncome} onChange={(workIncome) => edit((d) => ({ ...d, people: d.people.map((q, k) => (k === death.person ? { ...q, workIncome } : q)) }))} />
              </Control>
              <p className="wi-death__result" data-markets aria-live="polite">
                If {deadName} died at {death.age}, {survivorName}'s plan would be <b>{fundedPercent(check.survivor.onPlan.coreCoverage)}</b> funded for the core, against {fundedPercent(check.base.onPlan.coreCoverage)} as it stands.
                {freedomDiffers && <> {survivorName}'s freedom would start {monthLabel(check.survivor.timeline.freedom)} instead of {monthLabel(check.base.timeline.freedom)}.</>}
                {insurancePaid > 0 && <> Life insurance would pay out {estimate(insurancePaid)}.</>}
              </p>
              {check.coverNeeded > 0 ? (
                <p className="wi-death__result" data-markets>
                  About <b>{estimate(check.coverNeeded)}</b> more life insurance on {deadName} would keep {survivorName} as funded as the plan is now.{" "}
                  <button type="button" className="btn btn--line btn--sm" onClick={tryCover}>
                    Try {estimate(check.coverNeeded)} of term life insurance
                  </button>
                  <span className="note"> It's added with no premium; add the premium once you have a quote.</span>
                </p>
              ) : (
                <p className="wi-death__result" data-markets>The plan holds up for {survivorName}.</p>
              )}
              <p className="note">
                Assumes their pay and saving stop, {survivorName} gets the larger Social Security benefit (reduced if it starts before their full age), living and travel costs drop to the share chosen, and their built-in health costs end.
              </p>
            </Group>
          )}

          </section>

          <div className="wi-mini" aria-hidden>
            <span>
              <b>{begun ? "In freedom" : monthLabel(out.timeline.freedom)}</b>
            </span>
            <span>
              Core <b>{fundedPercent(out.onPlan.coreCoverage)}</b> {active && <Delta value={dCore} format={points} better="up" />}
            </span>
            <span>
              Needs last <b data-markets>{out.odds.markets ? chancePercent(out.odds.markets.needsHold) : "—"}</b> {active && <Delta value={dHolds} format={chanceChange} better="up" />}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Under the saving: what funding everything by saving alone would take, and whether pay allows it. Null when it is funded. */
function savingHint(plan: Plan, r: Result): string | null {
  if (r.gap <= 0 || r.requiredMonthly === null) return null;
  const need = r.requiredMonthly;
  const more = need - plan.savings.monthlyContribution;
  const limit = plan.objective.maxMonthlySaving;
  // Pay entered so far (take-home, for those still working): saving more than it brings in is not a plan.
  const pay = plan.people.reduce((n, p) => n + (p.retireAge > ageAt(p, r.timeline.start) ? p.workIncome : 0), 0) / 12;
  const beyond =
    limit !== null && need > limit
      ? `, beyond the ${estimate(limit)} ${plan.objective.maxMonthlySavingAuto ? "your pay suggests you could save" : "you set as what you could save"}`
      : pay > 0 && more > pay
        ? `, more than the ${estimate(pay)} a month of pay entered`
        : `, ${estimate(more)} more than now`;
  return `Funding everything by saving alone would take ${estimate(need)} a month${beyond}.`;
}

/** Explore tries changes against a plan, so it needs a priced goal to try them on. */
export function Explore(props: ExploreProps) {
  if (!hasPricedGoal(props.plan))
    return (
      <section className="sec sec--start" aria-labelledby="wi-empty-title">
        <h2 className="sec__title" id="wi-empty-title">
          Nothing to explore yet
        </h2>
        <p>Explore tries changes against your plan, so it needs savings and at least one goal with a price first.</p>
        <a className="btn" href="#/setup">
          Set up your plan
        </a>
      </section>
    );
  return <ExploreBody {...props} />;
}
