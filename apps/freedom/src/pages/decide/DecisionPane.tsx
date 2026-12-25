import { ChevronRight, ExternalLink, RotateCcw } from "lucide-react";
import { inSentence } from "../../decide/inSentence";
import { Fragment, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { firstSentence, type AgendaItem } from "../../decide/agenda";
import { asksOf, describeChanges, othersStop } from "../../changes";
import { blindSpots, confidenceOf, coreFunded, isUndoable, listNames, meetsBars, metricsOf, needsCell, recordDecision, setActionDone, undoDecision, type Cell, type Option, type Recorded } from "../../decisions";
import { leaveClause } from "../../decisions/answer";
import { isoDay } from "../../figures";
import { ADVISORS } from "../../guidance";
import { VERDICT_LABEL } from "../../decide/review";
import { chancePercent, duration, estimate, fundedPercent, money, monthLabel, percent, plural, savingNeeded } from "@kumiren/engine/format";
import { nameOf, youAll } from "@kumiren/engine/people";
import { availableLevers, freedomMonth, project, yearOfMonth, type Result } from "@kumiren/engine";
import { barsSet, confirmedSaving, type DecisionMetrics, type Objective, type Plan } from "@kumiren/engine/plan";
import { withMonthlySaving } from "../../decisions/helpers";
import { Define } from "../../components/answer";
import { NumberField } from "@kumiren/ui/fields";
import { DEFINITIONS } from "../../narrative";
import { useProjection } from "../../useProjection";
import type { UpdatePlan } from "../types";
import { betweenFor, type Dial } from "./between";
import { PhoneFold } from "../../components/PhoneFold";
import { Dock } from "./Dock";
import { useItemDraft } from "./itemDraft";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { AdvisorChip, dateText } from "./shared";
import { Behind, BehindPart, Suggestion } from "./ItemParts";
import { defaultPick, layoutOptions, SHOWN_OPTIONS } from "./optionRows";


/** What an option leaves heirs, in words. */
const heirsText = (m: DecisionMetrics) =>
  m.needsOnPlan >= 0.995 ? `About ${estimate(m.legacy)} after tax.` : m.legacy > 0 ? `No savings. Property and insurance of about ${estimate(m.legacy)}, only if never sold or used.` : "Nothing left.";

/** What a worse market does to it, in a few words under how often needs last: a tick alone would read as safe. */
function worseShort(w: DecisionMetrics["worse"]): string {
  if (!w.needs) return w.needsFrom === null ? "Worse market: needs fall short" : `Worse market: runs out in ${yearOfMonth(w.needsFrom)}`;
  const cuts = w.cuts.filter((x) => x.id !== "@leave");
  if (cuts.length) return `Worse market: cuts ${listNames(cuts, 1)}`;
  return leaveClause(w) ? "Worse market: leaves less" : "Worse market: nothing cut";
}

/** What a worse market cuts from it. */
function worseText(w: DecisionMetrics["worse"]): string {
  if (!w.needs) return "Needs fall short.";
  const cuts = w.cuts.filter((x) => x.id !== "@leave");
  const leave = leaveClause(w);
  const said = [cuts.length ? `cuts ${listNames(cuts, 4)}` : null, leave ? `you'd ${leave}` : null].filter(Boolean).join("; ");
  return said ? `Needs last, but it ${said}.`.replace("it you'd", "you'd") : "Nothing is cut.";
}

/** A label inside a sentence: its first letter small, unless it starts with one of your names. */

const BETWEEN = "between";
/** The option made of what was tried in Explore or on Overview: the stop-working ages and the monthly saving, nothing else of the what-if. */
const DRAFT = "draft";

/** The plan with the what-if's ages and saving; null when they are the plan's own. */
function withDraftDates(plan: Plan, draft: Plan): Plan | null {
  const people = plan.people.map((p, i) => ({ ...p, retireAge: draft.people[i]?.retireAge ?? p.retireAge }));
  const saving = draft.savings.monthlyContribution;
  if (people.every((p, i) => p.retireAge === plan.people[i].retireAge) && saving === plan.savings.monthlyContribution) return null;
  return withMonthlySaving({ ...plan, people }, saving);
}
/** How many of what an option changes are listed under it; the rest are counted. */
const SHOWN_CHANGES = 6;
/** The columns options are compared in. The last is the date, or what heirs get where every option has the same date. */
const COLUMNS = ["Core funded", "Needs last to the end", "Freedom date"] as const;
const HEIRS = "Left for heirs";
/** The freedom date's own columns: what tells its options apart, first. */
const DATE_COLUMNS = ["Freedom date", "Saving a month", "Core funded", "Needs last to the end"] as const;

/** One cell: what the option does there, in goals, with what it changes against the option being weighed. */
function PriceCell({ label, cell, markets, children }: { label: string; cell: Cell; markets?: boolean; children?: ReactNode }) {
  return (
    <span className={`gd-opt__fig gd-opt__fig--${cell.tone}`} data-label={label} data-markets={markets ? "" : undefined}>
      <b>{cell.text}</b>
      {cell.sub && <small>{cell.sub}</small>}
      {children}
    </span>
  );
}

/**
 * The most you could save a month, asked under the option that needs it. Typed into a draft and kept with a button: the
 * field saves as you type everywhere else, but here the first digit would set the limit and rule the option out mid-word.
 * It starts at what you save now, the one figure known to be possible. Outside the option's label, so it isn't part of its name.
 */
function CapField({ start, now, onSet, ask }: { /** What is saved today. */ now: number; /** What is being asked, when it isn't the usual. */ ask?: string; start: number; onSet: (n: number) => void }) {
  const [value, setValue] = useState(start);
  return (
    <div className="gd-opt__cap">
      <p className="note gd-opt__out">{ask ?? "This is more than you save now, and nobody has said how much you could. Say the most you could save a month, and the advisor can weigh it."}</p>
      <span className="gd-opt__capfield">
        {!ask && <span>The most we could save a month</span>}
        <NumberField kind="money" label="The most we could save a month" value={value} min={0} width="9rem" onChange={setValue} />
      </span>
      <button type="button" className="btn btn--line btn--sm" onClick={() => onSet(value)}>
        {ask ? "Yes, up to this" : "Use this limit"}
      </button>
      <button type="button" className="link" onClick={() => onSet(now)}>
        No more than we save now
      </button>
    </div>
  );
}

/** The three figures options are compared on: the plan as it stands is a row of its own to read them against. What lies behind them opens with the row. */
function Figures({ m, objective, others, heirs, date }: { m: DecisionMetrics; objective: Objective; /** The freedom date is what is being decided: its options differ in date and saving, so those come first. */ date?: { plan: Plan; option: Plan }; /** When the rest of you stop, if later than the first. */ others?: string | null; /** Every option has the same date: show what tells them apart. */ heirs?: boolean }) {
  const w = m.worse;
  if (date) {
    const months = m.freedom - freedomMonth(date.plan);
    const saves = date.option.savings.monthlyContribution;
    const more = saves - date.plan.savings.monthlyContribution;
    return (
      <span className="gd-opt__figs gd-opt__figs--date">
        <PriceCell label={DATE_COLUMNS[0]} cell={{ text: monthLabel(m.freedom), tone: "plain" }}>
          {months !== 0 && <small>{duration(Math.abs(months))} {months > 0 ? "later" : "sooner"}</small>}
          {others && <small>{others.replace(/ (?=[A-Z][a-z]{2} \d{4})/g, " stops ")}</small>}
        </PriceCell>
        <PriceCell label={DATE_COLUMNS[1]} cell={{ text: estimate(saves), tone: "plain" }}>
          {Math.abs(more) >= 1 && <small>{estimate(Math.abs(more))} {more > 0 ? "more" : "less"}</small>}
        </PriceCell>
        <PriceCell label={DATE_COLUMNS[2]} cell={{ text: coreFunded(m) ? "✓ in full" : `✗ ${fundedPercent(m.coreOnPlan)}`, tone: coreFunded(m) ? "good" : "plain" }} />
        <PriceCell label={DATE_COLUMNS[3]} cell={needsCell(m, objective)} markets>
          {!w.needs && <small>{worseShort(w)}</small>}
        </PriceCell>
      </span>
    );
  }
  return (
    <span className="gd-opt__figs">
      <PriceCell label={COLUMNS[0]} cell={{ text: coreFunded(m) ? "✓ in full" : `✗ ${fundedPercent(m.coreOnPlan)}`, tone: coreFunded(m) ? "good" : "plain" }}>
      </PriceCell>
      <PriceCell label={COLUMNS[1]} cell={needsCell(m, objective)} markets>
        <small>{worseShort(w)}</small>
      </PriceCell>
      {heirs ? (
        <PriceCell label={HEIRS} cell={{ text: m.needsOnPlan >= 0.995 ? estimate(m.legacy) : "No savings", tone: "plain" }} />
      ) : (
        <PriceCell label={COLUMNS[2]} cell={{ text: monthLabel(m.freedom), tone: "plain" }}>
          {others && <small>{others}</small>}
        </PriceCell>
      )}
    </span>
  );
}

/** One line of what an option holds: what it is about, then what it says. */
const Line = ({ about, markets, children }: { about: string; markets?: boolean; children: ReactNode }) => (
  <div data-markets={markets ? "" : undefined}>
    <dt>{about}</dt>
    <dd>{children}</dd>
  </div>
);

/** What the chosen option holds, opened under its row across the full width: what changes, then what it does that the three figures don't say. */
function Opened({ option: o, m, changes, tax, children }: { option: Option; /** The decision is about tax, so its share is said. */ tax?: boolean; m: DecisionMetrics | null; changes: string[]; children?: ReactNode }) {
  const cuts = m?.planCuts.filter((x) => x.id !== "@leave") ?? [];
  const warnings = [o.confirm, o.caveat && !changes.length ? o.caveat : null].filter(Boolean);
  if (!m && !changes.length && !warnings.length && !children) return null;
  return (
    <div className="gd-opt__open">
      {/* On a phone the choices are compared first: what one holds is a tap away, so two fit on the screen. */}
      <PhoneFold label="See the details">
      <dl>
        {changes.length > 0 && (
          <Line about="What changes">
            <ul>
              {changes.slice(0, SHOWN_CHANGES).map((c) => (
                <li key={c}>{c}</li>
              ))}
              {changes.length > SHOWN_CHANGES && <li>And {changes.length - SHOWN_CHANGES} more.</li>}
            </ul>
          </Line>
        )}
        {cuts.length > 0 && <Line about="On your plan">Can't fully pay for {listNames(cuts, 4)}.</Line>}
        {/* The row already says the year the money runs out. */}
        {m && (m.worse.needs || m.worse.needsFrom === null) && <Line about="In a worse market" markets>{worseText(m.worse)}</Line>}
        {m && m.better.core && m.better.adds.length > 0 && <Line about="In a better market" markets>Also pays for {listNames(m.better.adds, 4)}.</Line>}
        {m && <Line about="For your heirs">{heirsText(m)}</Line>}
        {tax && m?.taxRate !== undefined && <Line about="Tax">{percent(m.taxRate)} of what you take out of savings.</Line>}
        {m?.cutShare !== undefined && m.cutShare > 0.005 && <Line about="Trims">In {percent(m.cutShare)} of years.</Line>}
      </dl>
      </PhoneFold>
      {warnings.map((w) => (
        <p key={w} className="note gd-opt__out">
          {w}
        </p>
      ))}
      {children}
    </div>
  );
}

/** A decision's standing in the words of its table row. */
const standing = (m: DecisionMetrics) => ({ core: coreFunded(m) ? "✓ funded" : `${fundedPercent(m.coreOnPlan)} funded`, needs: `${chancePercent(m.needsHold)} of market runs` });

/**
 * Where the plan stood when a decision was recorded with nothing meeting the bars: the advisor's reason said it in two
 * sentences, and nothing else keeps it.
 */
function stoodThen(reason: string): { core: string; needs: string } | null {
  const at = reason.match(/The plan as it stands\. On your plan, (freedom is funded|the core is (.+?) funded)\. Needs last to the end in (.+?) of market runs\./);
  return at ? { core: at[2] ? `${at[2]} funded` : "✓ funded", needs: `${at[3]} of market runs` } : null;
}

/** Where the options will be, while their figures are worked out: the three figure columns in place, so nothing moves when they land. */
function OptionsWait({ count, columns }: { count: number; columns: readonly string[] }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="gd-opt gd-opt--wait" aria-hidden>
          <span />
          <span className="gd-opt__main">
            <span className="gd-wait gd-wait--title" />
            <span className="gd-wait" />
          </span>
          <span className={`gd-opt__figs${columns.length > 3 ? " gd-opt__figs--date" : ""}`}>
            {columns.map((c) => (
              <span key={c} className="gd-opt__fig" data-label={c}>
                <span className="gd-wait" />
              </span>
            ))}
          </span>
        </div>
      ))}
    </>
  );
}

interface Props {
  item: AgendaItem;
  plan: Plan;
  result: Result;
  update: UpdatePlan;
  today: Date;
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
  /** The decision was recorded: the option it recorded, by name. */
  onDecided: (label: string) => void;
  /** Taking the decision back: it no longer counts as done this session. */
  onUndone: () => void;
  /** The undo was itself undone: it counts as done again. */
  onRedone: () => void;
  /** Open the sandbox with this change made. */
  onExplore: (change: (plan: Plan) => Plan) => void;
  /** Open What matters to us, where the bars are set. */
  onMatters: () => void;
  /** The what-if being tried (Explore, or the sliders on Overview), if any. */
  scenario: Plan | null;
  /** The what-if's date and saving were decided: it is finished with. */
  onDraftUsed: () => void;
  /** Links to the item a decision rests on. */
  hrefOf: (id: string) => string;
  /** Something to show under the options, for decisions with their own figures. */
  extra?: ReactNode;
  /** Not now, Ask a pro, Skip to: they sit with the agreement at the foot. */
  actions: ReactNode;
}

/**
 * One decision, in place: the options priced side by side, what the one you select does to the plan
 * on its own row, a dial for what lies between them where the decision has one, and the advisor's
 * view. Nothing is recorded until both of you agree.
 */
export function DecisionPane({ item, plan, result, update, today, checked, onToggle, onDecided, onUndone, onRedone, onExplore, onMatters, scenario, onDraftUsed, hrefOf, extra, actions }: Props) {
  const view = item.view!;
  const { decision: d, evaluated, advice, status } = view;
  const record = status.record;
  const couple = plan.people.length > 1;
  const [editing, setEditing] = useState(!record);
  const open = editing || status.revisit.length > 0;
  const current = d.options.find((o) => o.current);
  // What the two of you had got to on this item survives a reload, until it is recorded.
  const [saved, keepDraft, dropDraft] = useItemDraft(d.key);
  // Recorded and not open to deciding again: nothing is half-agreed. The remount that follows recording can read the ticks back before they are cleared; they go.
  useEffect(() => {
    if (record && !open) dropDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [dialled, setDialled] = useState(false);
  // The date and saving tried in Explore or on Overview, when they differ from the plan: offered first, priced like every option, and the only thing of the draft that deciding takes.
  const draftPlan = useMemo(() => (d.key === "freedom-date" && scenario ? withDraftDates(plan, scenario) : null), [d.key, plan, scenario]);
  const draftProjection = useProjection(useDeferredValue(draftPlan), today, result);
  const draftMetrics = draftPlan && draftProjection.result?.odds.markets ? metricsOf(draftProjection.result) : null;
  const draftPending = !!draftPlan && (!draftMetrics || draftProjection.settling);
  const draftOption: Option | null = draftPlan
    ? { id: DRAFT, label: draftMetrics ? `Your changes: freedom in ${monthLabel(draftMetrics.freedom)}, saving ${money(draftPlan.savings.monthlyContribution)} a month` : "Your changes", detail: "", apply: (p) => (scenario ? (withDraftDates(p, scenario) ?? p) : p) }
    : null;
  const shortfall = advice.shortfall;
  const pending = d.priced && (evaluated.some((e) => !e.metrics) || draftPending);
  // Every option within reach leaves needs unpaid on the plan itself: there is no compromise to offer, only other decisions.
  const hopeless = !!shortfall && !pending && evaluated.every((e) => e.option.ruledOut || (e.metrics !== null && e.metrics.needsOnPlan < 0.995));
  // What moving to a smaller home alone would do for needs, so the way out has a size.
  const smaller = useMemo(() => {
    if (!hopeless) return null;
    const lever = availableLevers(plan, today).find((l) => l.id === "downsize");
    if (!lever) return null;
    const needs = (r: Result) => r.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 1;
    return { label: lever.label, from: needs(result), to: needs(project(lever.apply(plan), { today, runs: 0, skipEarliest: true })) };
  }, [hopeless, plan, result, today]);
  const sameDate = evaluated.length > 1 && evaluated.every((e) => e.metrics && e.metrics.freedom === evaluated[0].metrics?.freedom);
  const known = (id: string | null) => id !== null && (d.options.some((o) => o.id === id) || (id === DRAFT && !!draftPlan));
  // Nothing is picked until the figures are in: what is selected never changes under you. Then what you tried in Explore or on Overview; else the advisor's pick; failing that the best compromise; else what the
  // plan does now, but only where options are priced: a question of fact only you can answer (are the wills done?) starts with nothing picked.
  const choice = dialled ? BETWEEN : known(saved.choice) ? saved.choice : null;
  const picked = choice ?? (pending ? null : draftPlan ? DRAFT : defaultPick(advice, current, d.priced, hopeless));
  const setChoice = (id: string | null) => {
    setDialled(id === BETWEEN);
    keepDraft({ choice: id === BETWEEN ? null : id });
  };
  const note = saved.note;
  const setNote = (text: string) => keepDraft({ note: text });
  // The most you could save a month, said where the option that needs it is: derive.ts turns off the pay-based guess once it is typed.
  const setMaxSaving = (n: number) => update((p) => ({ ...p, objective: { ...p.objective, maxMonthlySaving: n } }));
  const [showAll, setShowAll] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const spec = useMemo(() => betweenFor(d.key, plan, result, today), [d.key, plan, result, today]);
  const [dial, setDial] = useState<Dial>(() => spec?.initial ?? {});
  const onBetween = picked === BETWEEN && !!spec;
  // The plan with the dial where it is, projected live: the steady path at once, the market histories a moment later.
  const draft = useMemo(() => (onBetween && spec ? spec.apply(plan, dial) : null), [onBetween, spec, plan, dial]);
  const projection = useProjection(useDeferredValue(draft), today, result);
  const betweenMetrics = projection.result?.odds.markets ? metricsOf(projection.result) : null;

  const base = evaluated.find((e) => e.option.current)?.metrics ?? null;
  const betweenOption: Option | null = onBetween && spec ? { id: BETWEEN, label: spec.label(dial), detail: "", apply: (p) => spec.apply(p, dial), actions: spec.actions(dial) } : null;
  const pickedOption = onBetween ? betweenOption : picked === DRAFT ? draftOption : (d.options.find((o) => o.id === picked) ?? null);
  const pickedMetrics = onBetween ? betweenMetrics : picked === DRAFT ? draftMetrics : (evaluated.find((e) => e.option.id === picked)?.metrics ?? null);
  const settling = onBetween && (projection.settling || !betweenMetrics);
  // Ticks were given to one option by name: if what is on the table reads differently now, they are not carried over.
  // While the prices are still coming in nothing is picked to compare with: the ticks kept for it stay shown (and fixed) rather than flashing off on every reload.
  const sameOption = pickedOption ? saved.agreedTo === pickedOption.label : pending && saved.agreedTo !== null;
  const agreed = sameOption && saved.agreed.length === plan.people.length ? saved.agreed : plan.people.map(() => false);
  const allAgree = agreed.every(Boolean);
  // What recording it will change in the plan, in words: shown beside the button that records it.
  const applied = useMemo(() => {
    if (onBetween) return draft;
    if (picked === DRAFT) return draftPlan;
    const o = d.options.find((x) => x.id === picked);
    return o?.apply && !o.current ? o.apply(plan) : null;
  }, [onBetween, draft, draftPlan, picked, d, plan]);
  const changes = useMemo(() => (applied ? describeChanges(plan, applied) : []), [plan, applied]);

  // Options that come out exactly alike on every figure are one choice: fold them into the first, unless
  // you're on one, it's recommended, it's the best compromise or it's picked.
  const mustShow = (e: (typeof evaluated)[number]) => !e.metrics || e.option.current || advice.recommended === e.option.id || shortfall?.compromise === e.option.id || picked === e.option.id;
  const shown = evaluated.filter(mustShow);
  const foldedInto = new Map<string, string[]>();
  const visible = evaluated.filter((e) => {
    if (mustShow(e)) return true;
    const twin = shown.find((s) => JSON.stringify(s.metrics) === JSON.stringify(e.metrics));
    if (twin) {
      foldedInto.set(twin.option.id, [...(foldedInto.get(twin.option.id) ?? []), e.option.label]);
      return false;
    }
    shown.push(e);
    return true;
  });

  const forget = () => {
    setEditing(false);
    setDialled(false);
    dropDraft();
  };
  const decide = () => {
    if (!pickedOption) return;
    update((p) => recordDecision(p, d, pickedOption, { agreed, note, advice, metrics: pickedMetrics }, today), { undo: `Decided: ${pickedOption.label}` });
    forget();
    if (pickedOption.id === DRAFT) onDraftUsed();
    onDecided(pickedOption.label);
  };
  const keep = () => {
    if (!current) return;
    update((p) => recordDecision(p, d, { ...current, apply: undefined }, { agreed, note, advice, metrics: base }, today), { undo: `Decided: ${current.label}` });
    forget();
    onDecided(current.label);
  };

  const confidence = confidenceOf(evaluated, advice, plan.objective, d.priced, plan.people);
  // The suggestion is not the soonest date that meets both bars: the trade is said, so the date is weighed and not only the ranking.
  const suggested = evaluated.find((e) => e.option.id === advice.recommended);
  const sooner =
    d.key === "freedom-date" && suggested?.metrics && meetsBars(suggested.metrics, plan.objective)
      ? evaluated.filter((e) => e.metrics && !e.option.ruledOut && !e.option.needsCap && meetsBars(e.metrics, plan.objective) && e.metrics.freedom < suggested.metrics!.freedom).sort((a, b) => a.metrics!.freedom - b.metrics!.freedom)[0]
      : undefined;
  // A suggestion that meets both bars, against a named rival: one sentence says that and how sure it is, so the reason isn't said twice.
  const sure =
    confidence && (confidence.kind === "close" || confidence.kind === "clear") && suggested?.metrics && meetsBars(suggested.metrics, plan.objective)
      ? { ...confidence, label: d.key === "freedom-date" ? `It's a ${confidence.kind} call` : `It meets both your bars, ${confidence.kind === "close" ? "but it's a close call" : "and it's a clear call"}`, text: confidence.text.replace(/^Equal on both bars\. /, "") }
      : confidence;
  const beside = [confidence?.runner, sooner?.option.id].filter((id): id is string => !!id);
  // The saving a suggestion rests on is the plan's own guess from your pay until one of you says it.
  const asked = evaluated.find((e) => e.option.id === (advice.recommended ?? shortfall?.compromise))?.option;
  const asksSaving = asked?.confirm && asked.apply && plan.objective.maxMonthlySavingAuto ? asked.apply(plan).savings.monthlyContribution : null;
  // The first question about the date is whether the one they have can stay: its price is said on its own row.
  const keepsCost = result.requiredMonthly !== null && result.requiredMonthly > plan.savings.monthlyContribution + 50 ? `Funding everything by then would take ${savingNeeded(result.requiredMonthly)} a month` : null;
  // What the suggestion costs and what it buys, before how it compares.
  const trade = (() => {
    if (d.key !== "freedom-date" || !suggested?.metrics || !suggested.option.apply || suggested.option.current) return null;
    const asks = asksOf(plan, suggested.option.apply(plan));
    const m = suggested.metrics;
    const was = base && Math.round(base.needsHold * 100) !== Math.round(m.needsHold * 100) ? `, ${m.needsHold > base.needsHold ? "up" : "down"} from ${chancePercent(base.needsHold)}` : "";
    const later = othersStop(suggested.option.apply(plan));
    const w = m.worse;
    const cuts = w.cuts.filter((x) => x.id !== "@leave");
    const leave = leaveClause(w);
    return [
      asks && `${asks}${later ? `. ${later.replace(/ (?=[A-Z][a-z]{2} \d{4})/g, " stops in ")}` : ""}.`,
      `${coreFunded(m) ? "Everything in your core is funded" : `${fundedPercent(m.coreOnPlan)} of your core is funded`}, and needs last in ${chancePercent(m.needsHold)} of market runs${was}.`,
      w.needs ? (cuts.length || leave ? `In a worse market needs still last, but ${[cuts.length ? `${listNames([...cuts].reverse(), 2)} are cut` : null, leave ? `you'd ${leave}` : null].filter(Boolean).join(" and ")}.` : "In a worse market nothing is cut.") : "In a worse market needs fall short.",
    ].filter((x): x is string => !!x);
  })();
  const savingAsk = (n: number) => <CapField ask={`Could you save ${estimate(n)} a month? It's worked out from your pay, and is ${estimate(n - confirmedSaving(plan))} more than you've confirmed saving.`} start={n} now={Math.round(plan.savings.monthlyContribution)} onSet={setMaxSaving} />;
  // What the sooner date asks beyond the years, which its own sentence gives; then what the later one is for.
  const soonerCosts = (() => {
    const to = sooner?.option.apply?.(plan);
    return to ? (asksOf({ ...plan, people: to.people }, to)?.replace(/^./, (c) => c.toLowerCase()) ?? null) : null;
  })();
  const laterFor = sooner && suggested!.metrics!.worse.funds - sooner.metrics!.worse.funds >= 0.01 ? " We suggest the later date because it pays for more in a worse market." : "";
  // Agreeing waits for the one answer the choice rests on: whether that much can be saved.
  const unanswered = asksSaving !== null && !!pickedOption && pickedOption.id === asked?.id ? `First say if you can save ${estimate(asksSaving)} a month.` : null;
  const { groups, hidden } = layoutOptions({ pool: showAll ? evaluated : evaluated.filter((e) => visible.includes(e)), advice, objective: plan.objective, picked, expanded: showMore, beside });

  const todos = record ? record.actions : [];
  const didApply = record ? (record as Recorded).applied : undefined;
  const undoRecord = () => {
    if (!record) return;
    const { kept } = undoDecision(plan, record.id);
    update((p) => undoDecision(p, record.id).plan, { undo: `Undid: ${record.choiceLabel}${kept ? ` (${kept} later ${plural(kept, "edit", "edits")} kept)` : ""}`, onUndo: onRedone });
    onUndone();
    dropDraft();
  };
  const barsKnown = barsSet(plan.objective);
  const stood = record ? stoodThen(record.reason) : null;
  const spots = blindSpots(d);
  const forPro = d.advisor !== "you" || !!item.asked;
  const dated = d.key === "freedom-date";
  const columns: readonly string[] = dated ? DATE_COLUMNS : COLUMNS;
  const dateOf = (option: Plan) => (dated ? { plan, option } : undefined);
  const unasked = forPro ? item.questions.filter((_, i) => !checked[`${item.id}:${i}`]).length : 0;
  const pro = ADVISORS[item.asked ?? d.advisor].title.toLowerCase();
  const day = isoDay(today);
  const waiting = status.waitingOn.length + status.checks.length > 0;
  const tryable = pickedOption?.apply && !pickedOption.current ? pickedOption.apply : null;
  const who = d.advisor === "you" ? `For ${youAll(plan.people)}` : `${ADVISORS[d.advisor].title}'s view`;
  const recommendedLabel = advice.recommended ? d.options.find((o) => o.id === advice.recommended)?.label ?? null : null;
  // The suggestion says its first sentence; the comparisons that follow it are in "Behind this suggestion".
  const reasonLead = firstSentence(advice.reason);
  const reasonRest = advice.reason.slice(reasonLead.length).trim();
  const hasDetails = !!((pickedOption?.actions && pickedOption.actions.length) || item.questions.length || d.advisor !== "you");

  return (
    <article className="gd-decision" aria-labelledby={`gd-q-${d.key}`}>
      <header className="gd-head">
        <AdvisorChip who={d.advisor} />
        <div>
          <h2 id={`gd-q-${d.key}`}>{d.question}</h2>
          <p className="gd-head__tags">
            <span>{who}</span>
            {d.provisional && (
              <span className="tag" title={d.provisional}>
                Provisional
              </span>
            )}
            {item.state === "revisit" ? <span className="tag tag--soon">Worth another look</span> : item.state === "open" && <span className={`tag tag--${item.urgency}`}>{VERDICT_LABEL[item.urgency]}</span>}
            {item.state === "asked" && item.asked && <span className="tag">With your {ADVISORS[item.asked].title.toLowerCase()}</span>}
          </p>
        </div>
      </header>

      <p className="gd-finding">{hopeless ? "No date you could reach pays for your needs." : d.why}</p>

      {waiting && item.bestAfter.length > 0 && (
        <p className="gd-after note">
          {d.key === "freedom-date" ? "What each goal is shapes this answer:" : "You may want to settle this first:"}{" "}
          {item.bestAfter.map((b, i) => (
            <span key={b.id}>
              <a className="link" href={hrefOf(b.id)}>
                {b.title}
              </a>
              {i < item.bestAfter.length - 1 ? ", " : ""}
            </span>
          ))}
          .
        </p>
      )}

      {record && (
        <section className="gd-record" aria-label="What you decided">
          <p>
            <b>Decided: {record.choiceLabel}</b>
            {record.metrics && !meetsBars(record.metrics, plan.objective) && <span className="tag gd-tag--short">Best compromise</span>}
            {record.recommended !== null && <span className="note">{record.choice === record.recommended ? " — as recommended" : " — the advisor recommended something else"}</span>}
          </p>
          <p className="note">
            {dateText(record.date)}
            {couple ? ` · agreed by ${plan.people.flatMap((p, i) => (record.agreed[i] ? [nameOf(p, i)] : [])).join(" and ")}` : ""}
          </p>
          {record.metrics && (
            <table className="gd-record__compare">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Which</span>
                  </th>
                  <th scope="col">{COLUMNS[0]}</th>
                  <th scope="col">{COLUMNS[1]}</th>
                </tr>
              </thead>
              <tbody>
                {[...(stood ? [{ label: "The plan as it stood", ...stood }] : []), { label: "What you chose", ...standing(record.metrics) }].map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    <td>{r.core}</td>
                    <td data-markets>{r.needs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!stood && (!record.metrics || record.choice === record.recommended) && <p className="note">{firstSentence(record.reason)}</p>}
          {record.note && <p className="note">“{record.note}”</p>}
          {item.revisitOn && <p className="note">Worth another look around {dateText(item.revisitOn)}.</p>}
          {didApply && didApply.changes.length > 0 && (
            <div className="gd-applied">
              <b>What it changed in the plan</b>
              <ul>
                {didApply.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {status.revisit.length > 0 && (
            <ul className="gd-revisit">
              {status.revisit.map((r, i) => (
                <li key={i}>
                  <RotateCcw size={14} aria-hidden /> {r}
                </li>
              ))}
            </ul>
          )}
          {todos.length > 0 && (
            <ul className="dc-todos">
              {todos.map((a) => (
                <li key={a.id} className={a.done ? "is-done" : a.due && a.due < day ? "is-late" : undefined}>
                  <input type="checkbox" checked={!!a.done} aria-label={a.text} onChange={(e) => update((p) => setActionDone(p, a.id, e.target.checked, today))} />
                  <AdvisorChip who={a.who} />
                  <span className="dc-todos__text">
                    <b>{a.text}</b>
                    <small>{a.done ? `Done ${dateText(a.done)}` : a.due ? `By ${dateText(a.due)}` : "No deadline"}</small>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!open && (
            <>
              <span className="gd-record__acts">
                <button type="button" className="btn btn--line btn--sm" onClick={() => setEditing(true)}>
                  Decide again
                </button>
                {isUndoable(record) && (
                  <button type="button" className="btn btn--line btn--sm" onClick={undoRecord}>
                    <RotateCcw size={13} aria-hidden /> Undo this decision
                  </button>
                )}
              </span>
              <p className="note gd-again">The plan already has what you chose. Deciding again prices the options from there; it does not take the plan back to how it was.</p>
            </>
          )}
        </section>
      )}

      {open && (
        <>
          {shortfall && (
            <section className="gd-short" aria-label="Where this stands">
              {hopeless ? (
                <>
                  <p>{d.why}</p>
                  <p>
                    <b>What could change that</b>
                  </p>
                  <ul className="gd-ways">
                    <li>
                      <a href="#/goals">
                        <b>What your needs cost</b>
                        <small>{d.needsShort ? `They would have to come to about ${estimate(d.needsShort)} a year less. ` : ""}Needs are never cut, so what counts as one matters most.</small>
                        <ChevronRight size={16} aria-hidden />
                      </a>
                    </li>
                    <li>
                      <a href="#/money/income">
                        <b>What else could come in</b>
                        <small>{d.needsShort ? `About ${estimate(d.needsShort)} a year more would do it: ` : ""}a pension, part-time work or rent not entered yet.</small>
                        <ChevronRight size={16} aria-hidden />
                      </a>
                    </li>
                    {plan.assets.some((x) => x.kind === "home") && (
                      <li>
                        <a href={hrefOf("home")}>
                          <b>Stay or downsize</b>
                          <small>{smaller && smaller.to - smaller.from < 0.01 ? "On its own, a smaller home barely changes what is funded." : smaller ? `${smaller.label}: needs go from ${fundedPercent(smaller.from)} to ${fundedPercent(smaller.to)} funded, on today's date.` : "A less costly home lowers what you need and frees money."}</small>
                          <ChevronRight size={16} aria-hidden />
                        </a>
                      </li>
                    )}
                  </ul>
                </>
              ) : (
                <p>
                  <b>Nothing meets both bars without a bigger change.</b> {barsKnown ? "You asked for" : "Kumiren starts from"} the core funded on your plan, and needs lasting to the end in at least {chancePercent(shortfall.bar)} of market runs.
                </p>
              )}
              {!hopeless && (shortfall.compromise || !barsKnown) && (
                <p className="note">
                  {shortfall.compromise ? "The best compromise below improves things, but doesn't meet both. " : ""}
                  {!barsKnown && (
                    <>
                      Those bars are a starting point.{" "}
                      <button type="button" className="link" onClick={onMatters}>
                        Set your own
                      </button>
                    </>
                  )}
                </p>
              )}
            </section>
          )}
          {!shortfall && (
            pending ? (
              <section className="gd-suggest gd-suggest--wait" aria-label="Our suggestion" data-settling="">
                <p className="gd-suggest__what note" role="status">
                  Working out the figures…
                </p>
              </section>
            ) : (
              <Suggestion sure={sooner ? null : sure} action={<>{sooner && (
                <p className="gd-suggest__sure">
                  {confidence?.kind === "close" && "It's a close call. "}You could stop {duration(suggested!.metrics!.freedom - sooner.metrics!.freedom)} sooner, in {monthLabel(sooner.metrics!.freedom)}, with "{sooner.option.lead ?? sooner.option.label}"{soonerCosts ? `: ${soonerCosts}` : ""}.{laterFor}
                </p>
              )}
              {asksSaving !== null && savingAsk(asksSaving)}</>} rests={<RestsOn checks={status.checks} plan={plan} update={update} today={today} hrefOf={hrefOf} />}>
                <b>{!recommendedLabel ? "Our view" : dated && asksSaving !== null ? `If you can save ${estimate(asksSaving)} a month, we suggest ${inSentence(recommendedLabel.replace(/save \$[\d,.]+ a month, /i, ""), plan)}` : `We suggest: ${inSentence(recommendedLabel, plan)}`}</b>
                {trade ? trade.map((x) => <span key={x}>{x}</span>) : sure === confidence && <span>{reasonLead}</span>}
              </Suggestion>
            )
          )}
          <fieldset className={`gd-options${d.priced ? "" : " gd-options--plain"}`}>
            <legend className="gd-h">{!d.priced ? "Your choices" : hopeless ? "What we tried, none of it enough" : record ? "Your choices, priced from the plan as it is now" : "Your choices, priced on your plan"}</legend>
            {d.priced && (
              <div className="gd-options__cols">
                <i />
                <i />
                <span className={`gd-opt__figs${dated ? " gd-opt__figs--date" : ""}`}>
                  {columns.map((c) => (
                    <span key={c}>
                      {!dated && c === COLUMNS[2] && sameDate ? HEIRS : c}
                      {dated && c === DATE_COLUMNS[3] && ` (bar: ${chancePercent(plan.objective.needsHold)})`}
                      {c === COLUMNS[1] && <Define term="Needs last to the end">{DEFINITIONS.holds} {DEFINITIONS.worse}</Define>}
                      {!dated && c === COLUMNS[2] && !sameDate && <Define term="Better market">{DEFINITIONS.better}</Define>}
                    </span>
                  ))}
                </span>
              </div>
            )}
            {pending && <OptionsWait count={Math.min(d.options.length, SHOWN_OPTIONS) + (draftPlan ? 1 : 0)} columns={columns} />}
            {!pending && draftOption && draftMetrics && (
              <div className={`gd-opt${picked === DRAFT ? " is-picked" : ""}`}>
                <label className="gd-opt__row">
                  <input type="radio" name={`gd-${d.key}`} value={DRAFT} checked={picked === DRAFT} onChange={() => setChoice(DRAFT)} />
                  <span className="gd-opt__main">
                    <span className="gd-opt__label">
                      <b>The date and saving you tried</b>
                      <span className="tag">From your what-if</span>
                    </span>
                    <span className="gd-opt__asks">{asksOf(plan, draftPlan!) ?? draftOption.label}</span>
                  </span>
                  <Figures m={draftMetrics} objective={plan.objective} others={othersStop(draftPlan!)} date={dateOf(draftPlan!)} />
                </label>
                {picked === DRAFT && <Opened option={draftOption} m={draftMetrics} changes={changes} />}
              </div>
            )}
            {!pending &&
              groups.map((g) => (
              <Fragment key={g.title ?? "options"}>
                {g.title && !(hopeless && g === groups[0]) && <p className="gd-opts__sub">{g.title}</p>}
                {g.rows.map(({ option: o, metrics }) => {
                  // One line under the title: what it asks of you, or, for the plan as it stands, what that is.
                  const asks = dated ? (o.current ? keepsCost : o.apply ? asksOf(plan, o.apply(plan), true) : null) : o.lead ? (o.apply && !o.current ? (asksOf(plan, o.apply(plan)) ?? o.label) : o.label) : o.detail;
                  const on = picked === o.id;
                  return (
                    <div key={o.id} className={`gd-opt${on ? " is-picked" : ""}${o.ruledOut ? " is-out" : ""}`}>
                      <label className="gd-opt__row">
                        <input type="radio" name={`gd-${d.key}`} value={o.id} checked={on} onChange={() => setChoice(o.id)} />
                        <span className="gd-opt__main">
                          <span className="gd-opt__label">
                            <b>{o.lead ?? o.label}</b>
                            {o.current && <span className="tag">Now</span>}
                            {advice.recommended === o.id && <span className="tag gd-tag--rec">Suggested</span>}
                            {shortfall?.compromise === o.id && !hopeless && <span className="tag">Best compromise</span>}
                          </span>
                          {asks && <span className="gd-opt__asks">{asks}</span>}
                          {!showAll && foldedInto.has(o.id) && <span className="note">Comes out the same on every figure: {foldedInto.get(o.id)!.join(", ")}.</span>}
                          {o.ruledOut && <span className="note gd-opt__out">{o.ruledOut}</span>}
                        </span>
                        {d.priced && metrics && <Figures m={metrics} objective={plan.objective} heirs={sameDate} others={othersStop(o.apply?.(plan) ?? plan)} date={dateOf(o.apply?.(plan) ?? plan)} />}
                      </label>
                      {on && (
                        <Opened option={asksSaving !== null && asked?.id === o.id ? { ...o, confirm: undefined } : o} m={d.priced ? metrics : null} changes={changes} tax={d.advisor === "tax"}>
                          {asksSaving !== null && shortfall && asked?.id === o.id && savingAsk(asksSaving)}
                          {o.needsCap && <CapField start={Math.round(plan.savings.monthlyContribution)} now={Math.round(plan.savings.monthlyContribution)} onSet={setMaxSaving} />}
                        </Opened>
                      )}
                    </div>
                  );
                })}
              </Fragment>
            ))}
            {!pending && hidden > 0 && (
              <button type="button" className="link gd-opts__more" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore}>
                {showMore ? "Show fewer" : `Show ${hidden} more`}
              </button>
            )}
            {spec && !hopeless && (
              <div className={`gd-opt gd-opt--between${onBetween ? " is-picked" : ""}`} data-settling={settling ? "" : undefined}>
                <label className="gd-opt__pick">
                  <input type="radio" name={`gd-${d.key}`} value={BETWEEN} checked={onBetween} onChange={() => setChoice(BETWEEN)} />
                  <span className="gd-opt__main">
                    <span className="gd-opt__label">
                      <b>Something between</b>
                    </span>
                    <span className="gd-opt__asks">{onBetween ? spec.label(dial) : "Stop anywhere between the options above, and see what the plan does."}</span>
                  </span>
                </label>
                {onBetween && betweenMetrics && <Figures m={betweenMetrics} objective={plan.objective} heirs={sameDate} others={draft ? othersStop(draft) : null} date={draft ? dateOf(draft) : undefined} />}
                {onBetween && <div className="gd-dials">{spec.controls(dial, (patch) => setDial((v) => ({ ...v, ...patch })))}</div>}
              </div>
            )}
          </fieldset>
          {foldedInto.size > 0 && (
            <button type="button" className="link gd-fold" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
              {showAll ? "Fold the options that come out the same" : "Show the options that come out the same"}
            </button>
          )}
          {onBetween && settling && <p className="note">Working out the market runs for this point…</p>}

          {(reasonRest || pickedOption?.basis || confidence?.flip || spots.length > 0 || unasked > 0 || hasDetails || tryable) && (
            <Behind title={advice.recommended ? undefined : "Behind these figures"} open={item.state === "asked"}>
              {pickedOption?.basis && (
                <BehindPart title="Where your choice's figures come from">
                  <p className="note">{pickedOption.basis}</p>
                </BehindPart>
              )}
              {(reasonRest || (sooner && sure)) && (
                <BehindPart title="Why this one">
                  {sooner && sure && <p className="note">{sure.text}</p>}
                  {reasonRest && <p className="note">{reasonRest}</p>}
                </BehindPart>
              )}
              {confidence?.flip && (
                <BehindPart title="What would change it">
                  <p className="note">{confidence.flip}</p>
                </BehindPart>
              )}
              {(spots.length > 0 || unasked > 0) && (
                <BehindPart title="What this can't see">
                  {spots.map((t) => (
                    <p key={t} className="note">
                      {t}
                    </p>
                  ))}
                  {unasked > 0 && (
                    <p className="note">
                      {unasked} {plural(unasked, "question", "questions")} for your {pro} still open.
                    </p>
                  )}
                </BehindPart>
              )}
              {pickedOption?.actions && pickedOption.actions.length > 0 && (
                <BehindPart title="What follows if you choose it">
                  <ul className="gd-follow">
                    {pickedOption.actions.map((a, i) => (
                      <li key={i}>
                        <AdvisorChip who={a.who} size={24} /> {a.text}
                      </li>
                    ))}
                  </ul>
                </BehindPart>
              )}
              <Questions item={item} checked={checked} onToggle={onToggle} people={plan.people} />
              {tryable && (
                <button type="button" className="link gd-try" onClick={() => onExplore(tryable)}>
                  <ExternalLink size={13} aria-hidden /> Try your choice in Explore, with everything else
                </button>
              )}
            </Behind>
          )}
        </>
      )}

      {!open && item.questions.length > 0 && (
        <Behind title="Who can help" open={item.state === "asked"}>
          <Questions item={item} checked={checked} onToggle={onToggle} people={plan.people} />
        </Behind>
      )}
      {extra}

      <Dock
        plan={plan}
        signing={open}
        agreed={agreed}
        agreeDisabled={pending || !!unanswered}
        ticking={pending || !!pickedOption}
        onAgree={(a) => keepDraft({ agreed: a, agreedTo: pickedOption?.label ?? null })}
        note={note}
        onNote={setNote}
        choosing={pickedOption?.label ?? null}
        decideLabel={pickedOption ? `Decide: ${inSentence(pickedOption.label, plan)}` : "Decide"}
        canDecide={!unanswered && !pending && !settling && allAgree && !!pickedOption}
        hint={pending ? "Working out the figures. You can decide once they're in." : !pickedOption ? (hopeless ? "Start with what could change it." : "Pick an option to record.") : unanswered ? unanswered : allAgree ? null : couple ? "Each of you ticks to agree before it's recorded." : "Tick to record it."}
        onDecide={decide}
        more={
          record && status.revisit.length > 0 && current ? (
            <button type="button" className="btn btn--line" disabled={pending || !allAgree} onClick={keep} title="Record that you've looked again and are keeping what the plan does now">
              Decide: keep what we have
            </button>
          ) : undefined
        }
        actions={actions}
      />
    </article>
  );
}
