import { ArrowDown, ArrowUp, ChevronDown, HandHeart, HeartPulse, Stethoscope, Trash2, Umbrella, type LucideIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { CostLine, GoalImpact, Result } from "@kumiren/engine";
import { estimate, money, percent, plural, rate } from "@kumiren/engine/format";
import { nameOf, youAll } from "@kumiren/engine/people";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { AnnualAmount, WhenPicker } from "../components/fields";
import { Avatar } from "../components/Avatar";
import { Switch } from "@kumiren/ui/Switch";
import { Define, DefineFigure, TierBar } from "../components/answer";
import { CutOrderField } from "../components/CutOrderField";
import { DEFINITIONS } from "../narrative";
import { hasPricedGoal } from "@kumiren/engine/plan";
import { buildFlow } from "../components/PlanFlow";
import { FindField, matchesFind } from "@kumiren/ui/FindField";
import { PRIORITY_OPTIONS, VOTE_OPTIONS, TIER_TITLE, votesOf, alignment, votePrompt } from "../votes";
import { costWords } from "../goaltext";
import { LegacyGoal } from "../components/LegacyGoal";
import { PageTabs } from "../components/PageTabs";
import { AddRow } from "@kumiren/ui/AddRow";
import { useDrivers } from "../useDrivers";
import {
  BASELINE_INFO,
  BASELINE_ORDER,
  CATEGORY_LABEL,
  GOAL_TEMPLATES,
  PRIORITIES,
  PRIORITY_HINT,
  PRIORITY_LABEL,
  assetLabel,
  newId,
  type BaselineCost,
  type BaselineId,
  type Goal,
  type GoalCategory,
  type GoalTemplate,
  type Person,
  type Plan,
  type Priority,
  type Vote,
} from "@kumiren/engine/plan";
import { addFromTemplate, removeGoal as removeGoalAndAsset } from "@kumiren/engine/assets";
import { hrefTo } from "../routes";
import type { PageProps, UpdatePlan } from "./types";
import { PhoneFold } from "../components/PhoneFold";
import "./GoalsPage.css";

type Mode = "together" | "each";
const CATEGORIES = Object.keys(CATEGORY_LABEL) as GoalCategory[];

/** "Buys NC mountain retreat" / "While you own Tampa residence": the asset a goal is tied to. */
function tieNote(plan: Plan, g: Goal): string | null {
  const a = plan.assets.find((x) => x.id === g.asset);
  if (!a) return null;
  const name = assetLabel(a, plan);
  return a.purchaseGoal === g.id ? `Buys ${name}` : `While you own ${name}`;
}

/** A built-in cost in one line of plain words, e.g. "$14,000 a year each, from freedom until 65, rising 1.5% a year faster than inflation". */
function baselineWords(b: BaselineCost, people: number): string {
  if (b.id === "unplanned") return `${rate(b.amount)} on top of your recurring goals`;
  const each = `${money(b.amount)} a year${people > 1 ? " each" : ""}`;
  const rise = b.growth > 0 ? `, rising ${rate(b.growth)} a year faster than inflation` : "";
  if (b.id === "health-before-medicare") return `${each}, from freedom until 65${rise}`;
  if (b.id === "health-medicare") return `${each}, from 65${rise}`;
  const years = b.years ?? 2;
  return `${each} for ${years} ${plural(years, "year", "years")} from ${b.startAge ?? 85}${rise}`;
}

/** The Goals page's tabs: one kind of goal each. */
export const GOALS_TABS = [
  { id: "words", label: "In your own words", short: "Words" },
  { id: "built-in", label: "Built-in costs", short: "Built-in" },
  { id: "goals", label: "Needs, wants and wishes", short: "Goals" },
  { id: "legacy", label: "What you leave", short: "Leave" },
] as const;

export type GoalsTab = (typeof GOALS_TABS)[number]["id"];

/** What each tier offers to add: the templates that belong there and aren't in the plan already, then "Something else" set to that tier. */
function tierTemplates(priority: Priority, goals: Goal[]): GoalTemplate[] {
  const other = GOAL_TEMPLATES.find((t) => t.label === "Something else")!;
  const have = new Set(goals.map((g) => g.name.trim().toLowerCase()));
  return [
    ...GOAL_TEMPLATES.filter((t) => t !== other && t.goal.priority === priority && !have.has(t.goal.name.toLowerCase())),
    { ...other, goal: { ...other.goal, priority } },
  ];
}

export function GoalsPage({ plan, result, update, go, section, today }: PageProps) {
  // What the answers rest on is worked out in the background from the moment the page opens.
  useDrivers(plan, today);
  const tab: GoalsTab = GOALS_TABS.find((t) => t.id === section)?.id ?? "goals";
  const people = plan.people;
  const paired = people.length >= 2;
  const [mode, setMode] = useState<Mode>("together");
  const [onlyDiffer, setOnlyDiffer] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusNew, setFocusNew] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  /** After a goal moves between groups its control is remounted; put focus back on it (or, if it's gone, on the first of `or` still there). */
  const pendingFocus = useRef<{ id: string; ctl: string; or?: { id: string; ctl: string }[] } | null>(null);

  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    pendingFocus.current = null;
    const find = ({ id, ctl }: { id: string; ctl: string }) => root.current?.querySelector(`[data-goal="${id}"] [data-ctl="${ctl}"], [data-goal="${id}"][data-ctl="${ctl}"]`);
    const scope = [p, ...(p.or ?? [])].map(find).find(Boolean);
    let target = scope?.querySelector<HTMLElement>('[aria-checked="true"], input:checked') ?? scope?.querySelector<HTMLElement>("button, input");
    // A goal moved to the end of its list can't go further that way: land on the other arrow.
    if (target instanceof HTMLButtonElement && target.disabled) target = scope?.closest(".ge-goal__actions")?.querySelector<HTMLElement>("button:not(:disabled)") ?? null;
    target?.focus();
  }, [plan.goals]);

  const impacts = new Map<string, GoalImpact>(result.goals.map((g) => [g.id, g]));
  // What each goal costs over freedom is the figure the picture on Year by year draws for it (`buildFlow`): its cost from
  // freedom onward, in today's dollars at the freedom date, with its share of the tax paid to withdraw it. One basis on both pages.
  const costOf = useMemo(() => {
    const nodes = hasPricedGoal(plan) ? buildFlow(plan, result).nodes : [];
    return new Map(nodes.filter((n) => n.id.startsWith("i-")).map((n) => [n.id.slice(2), n.value]));
  }, [plan, result]);
  const totalShare = plan.goals.reduce((s, g) => s + (costOf.get(g.id) ?? 0), 0);

  /** What the plan funds of each goal, and of each layer, in cut order. */
  const fundedGoal = new Map(result.onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
  const fundedLayer = (p: Priority) => result.onPlan.layers.find((l) => l.layer === (p === "need" ? "needs" : p))?.funded ?? 0;

  /** Funding order within a layer is the list order, so moving a goal swaps it with its neighbour of the same priority. */
  const moveGoal = (g: Goal, by: -1 | 1) => {
    pendingFocus.current = { id: g.id, ctl: by < 0 ? "up" : "down" };
    update(
      (p) => {
        const at = p.goals.findIndex((x) => x.id === g.id);
        let to = at + by;
        while (to >= 0 && to < p.goals.length && p.goals[to].priority !== g.priority) to += by;
        if (at < 0 || to < 0 || to >= p.goals.length) return p;
        const goals = [...p.goals];
        [goals[at], goals[to]] = [goals[to], goals[at]];
        return { ...p, goals };
      },
      { undo: `Moved ${g.name.trim() || "the goal"} ${by < 0 ? "up" : "down"}` },
    );
  };

  const patchGoal = (id: string, patch: Partial<Goal>) =>
    update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

  const setPriority = (g: Goal, priority: Priority) => {
    if (g.priority === priority) return;
    pendingFocus.current = { id: g.id, ctl: "priority" };
    patchGoal(g.id, { priority });
  };

  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({
      ...p,
      goals: p.goals.map((g) =>
        g.id === id ? { ...g, votes: Array.from({ length: p.people.length }, (_, i) => (i === person ? vote : (g.votes[i] ?? null))) } : g,
      ),
    }));

  /** Settle a goal on one priority: the plan uses it and both of you have said it. */
  const agree = (g: Goal, priority: Priority) => {
    pendingFocus.current = { id: g.id, ctl: mode === "together" ? "priority" : "vote-0" };
    update((p) => ({
      ...p,
      goals: p.goals.map((x) => (x.id === g.id ? { ...x, priority, votes: p.people.map(() => priority) } : x)),
    }));
  };

  const addGoal = (t: GoalTemplate) => {
    const id = newId();
    update((p) => addFromTemplate(p, t, id));
    setOnlyDiffer(false);
    setOpenId(id);
    setFocusNew(id);
  };

  const removeGoal = (id: string) => {
    const gone = plan.goals.find((g) => g.id === id);
    // Focus moves on to the next goal in the same tier still there (removing a home takes its upkeep with it), else back up the tier, else its add row.
    const tier = plan.goals.filter((g) => g.priority === gone?.priority);
    const at = tier.findIndex((g) => g.id === id);
    const then = [...tier.slice(at + 1), ...tier.slice(0, at).reverse()].map((g) => ({ id: g.id, ctl: "edit" }));
    if (gone) {
      const [first, ...rest] = [...then, { id: `add-${gone.priority}`, ctl: "add" }];
      pendingFocus.current = { ...first, or: rest };
    }
    update((p) => removeGoalAndAsset(p, id), { undo: `Removed ${gone?.name.trim() || "the goal"}` });
    setOpenId((o) => (o === id ? null : o));
  };

  const setVision = (i: number, vision: string) =>
    update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, vision } : q)) }));

  // Alignment summary.
  const counts = { agree: 0, differ: 0, open: 0 };
  for (const g of plan.goals) counts[alignment(g, paired)]++;
  const total = plan.goals.length;
  const filtering = paired && onlyDiffer && counts.differ > 0;
  // A long list is searched by name; a short one is read whole.
  const searchable = total > 8;
  const searching = searchable && query.trim() !== "";
  const narrowed = filtering || searching;
  const noMatch = searching && !plan.goals.some((g) => matchesFind(g.name, query));
  const showEach = paired && mode === "each";
  const names: [string, string] = [people[0] ? nameOf(people[0], 0) : "One of you", people[1] ? nameOf(people[1], 1) : "the other"];

  const visible = (g: Goal) => (!filtering || alignment(g, paired) === "differ" || g.id === openId) && (!searching || matchesFind(g.name, query) || g.id === openId);

  const summary = (): ReactNode => {
    if (total === 0) return null;
    if (counts.open === total) {
      return (
        <>
          Neither of you has said how you see these yet.{" "}
          {mode === "together" && (
            <button type="button" className="link" onClick={() => setMode("each")}>
              Take turns answering
            </button>
          )}
        </>
      );
    }
    if (counts.differ === 0 && counts.open === 0) return <>You agree on all {total} {plural(total, "goal", "goals")}.</>;
    return (
      <>
        You agree on <b>{counts.agree}</b> of {total} {plural(total, "goal", "goals")}.
        {counts.differ > 0 && <> You see {counts.differ} differently.</>}
        {counts.open > 0 && <> {counts.open} still {plural(counts.open, "needs", "need")} an answer from one or both of you.</>}
        {counts.differ > 0 && (
          <>
            {" "}
            <button type="button" className="link" aria-pressed={filtering} onClick={() => setOnlyDiffer((v) => !v)}>
              {filtering ? "Show all goals" : `Show only the ${counts.differ}`}
            </button>
          </>
        )}
      </>
    );
  };
  const pricedGoals = plan.goals.filter((g) => g.amount > 0).length;
  const blank = !hasPricedGoal(plan);

  return (
    <div className="stack ge" ref={root}>
      <header className="page-head">
        <h1>Goals</h1>
        <p>What freedom should hold: in your own words, as needs, wants and wishes with their costs, the costs every household has, and what you leave.</p>
      </header>

      {/* The cost of freedom belongs with the goals and the built-in costs that make it up, not above the words or what you leave. */}
      {(tab === "goals" || tab === "built-in") &&
        (blank ? (
          <section className="sec ge-empty" aria-labelledby="ge-empty-title">
            <h2 className="sec__title" id="ge-empty-title">
              Nothing priced yet
            </h2>
            <p>
              What freedom costs shows here once a goal has an amount.{" "}
              {tab === "goals" ? (
                "Pick a goal below and set its cost."
              ) : (
                <a className="link" href={hrefTo("goals", "goals")}>
                  Set a goal's cost first
                </a>
              )}
            </p>
          </section>
        ) : (
          <section className="ge-hero" aria-labelledby="ge-hero-title">
            <div className="ge-hero__main">
              <div className="ge-hero__figures">
                <h2 id="ge-hero-title" className="ge-hero__title">
                  <span className="ge-hero__lead">Freedom costs about</span>
                  <span className="ge-hero__figure num">
                    {estimate(result.averageAnnualCost)}
                    <small> a year</small>
                  </span>
                </h2>
                <div className="ge-hero__title ge-hero__title--second">
                  <span className="ge-hero__lead">
                    Nest egg needed{"\u00a0"}
                    <DefineFigure term="Nest egg needed" plan={plan} metric="needed" today={today} onHero>
                      {DEFINITIONS.nestEggNeeded}
                    </DefineFigure>
                  </span>
                  <span className="ge-hero__figure ge-hero__figure--second num">{estimate(result.requirement.nestEgg)}</span>
                </div>
              </div>
              <p className="ge-hero__sub">
                Your goals, the built-in costs and tax, averaged over freedom in today's dollars, before any income.{"\u00a0"}
                <DefineFigure term="What a year costs" plan={plan} metric="annualCost" today={today} onHero>
                  {DEFINITIONS.annualCost}
                </DefineFigure>
              </p>
            </div>
            <div className="ge-hero__tiers">
              <p className="ge-hero__lead">What your plan funds</p>
              <TierBar result={result} compact />
            </div>
          </section>
        ))}

      <PageTabs
        page="goals"
        label="Goals sections"
        current={tab}
        tabs={GOALS_TABS.map((t) => (t.id === "goals" ? { ...t, count: pricedGoals || undefined } : t.id === "built-in" ? { ...t, count: plan.baseline.filter((b) => b.enabled).length } : t))}
      />

      {tab === "words" && (
        <section className="sec" aria-labelledby="ge-words">
          <div className="sec__head">
            <h2 className="sec__title" id="ge-words">
              In your own words
            </h2>
            <span className="sec__aside">{paired ? "Write these separately, then read each other's." : "A few lines, before the numbers."}</span>
          </div>
          <div className={`ge-visions${paired ? "" : " ge-visions--one"}`}>
            {people.map((person, i) => {
              const name = nameOf(person, i);
              return (
                <div key={i} className="ge-vision">
                  <div className="ge-vision__who">
                    <Avatar index={i} name={name} size={36} />
                    <span className="ge-vision__name">{name}</span>
                  </div>
                  <textarea
                    rows={5}
                    aria-label={`${name}: what freedom looks like`}
                    placeholder="What does an ordinary good day look like? What would you want to have done by the end?"
                    value={person.vision}
                    onChange={(e) => setVision(i, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
          {paired && (
            <p className="note ge-visions__note">
              Differences here usually show up as differences in your goals. That is useful to know before the figures get involved.
            </p>
          )}
        </section>
      )}

      {tab === "goals" && (
        <>
          {paired && (
            <div className="sec ge-align" role="group" aria-label="How you set priorities">
              <Segmented
                label="How you set priorities"
                size="md"
                value={mode}
                options={[
                  { value: "together", label: "Decide together", title: "Set one agreed priority for each goal" },
                  { value: "each", label: "Each of you", title: "Each of you says how you see every goal" },
                ]}
                onChange={setMode}
              />
              <p className="comment ge-align__summary" aria-live="polite">
                {summary()}
              </p>
              {showEach && (
                <p className="note ge-align__help">
                  Take turns: {names[0]} answers every goal, then {names[1]}. Where you differ, talk it through and agree on one. The plan uses the agreed priority.
                </p>
              )}
            </div>
          )}

          {searchable && <FindField label="Find a goal" nouns="goals" value={query} onChange={setQuery} none={noMatch} />}
          <div className="ge-tiers">
            {PRIORITIES.map((priority) => {
              const all = plan.goals.filter((g) => g.priority === priority);
              const shown = all.filter(visible);
              if (filtering && shown.length === 0) return null;
              const yearly = all.reduce((s, g) => s + (impacts.get(g.id)?.annualAtFreedom ?? 0), 0);
              const share = all.reduce((s, g) => s + (costOf.get(g.id) ?? 0), 0);
              const covered = fundedLayer(priority);
              const ordered = priority !== "need" && all.length > 1;
              return (
                <section className={`sec ge-tier ge-tier--${priority}`} key={priority} aria-labelledby={`ge-tier-${priority}`}>
                  <div className="ge-tierhead">
                    <div className="ge-tierhead__title">
                      <span className="ge-dot" aria-hidden />
                      <h2 className="sec__title" id={`ge-tier-${priority}`}>
                        {TIER_TITLE[priority]}
                      </h2>
                      <p className="ge-tierhead__hint">{PRIORITY_HINT[priority]}</p>
                    </div>
                    {yearly > 0 || share > 0 ? (
                      <div className="ge-tierhead__sum">
                        <span className="ge-stat">
                          <b className="num">{estimate(yearly)}</b>
                          <small>a year</small>
                        </span>
                        <span className="ge-stat">
                          <b className="num">{estimate(share)}</b>
                          <small>over freedom, tax included</small>
                        </span>
                      </div>
                    ) : (
                      all.length === 0 && <span className="sec__aside">No goals</span>
                    )}
                  </div>
                  {share > 0 && (
                    <>
                      <div className="ge-tierhead__cover">
                        <span className="ge-cover" role="img" aria-label={`${TIER_TITLE[priority]}: ${percent(covered)} funded on your plan`}>
                          <i style={{ width: `${covered * 100}%` }} />
                        </span>
                        <span className="ge-tierhead__state">{coverWords(covered)} on your plan</span>
                      </div>
                      {covered < 0.995 && (
                        <p className="ge-tierhead__why">
                          {priority === "need" ? "The money runs out before every need is met." : `When money runs short the plan cuts ${covered <= 0.005 ? "these" : "the rest of these"}, starting with the last one listed.`}{" "}
                          <a className="link" href="#/decide">
                            See what would fund {covered <= 0.005 ? "them" : "the rest"}
                          </a>
                        </p>
                      )}
                    </>
                  )}

                  {shown.length === 0 ? (
                    <p className="note ge-empty">
                      {all.length === 0
                        ? `Nothing here yet. Add one below, or set another goal's priority to ${PRIORITY_LABEL[priority]}.`
                        : "No goals here match."}
                    </p>
                  ) : (
                    <ul className="ge-list">
                      {shown.map((g, at) => (
                        <GoalRow
                          key={g.id}
                          goal={g}
                          people={people}
                          costGrowth={plan.assumptions.costGrowth}
                          impact={impacts.get(g.id)}
                          funded={g.amount > 0 && coverWords(fundedGoal.get(g.id) ?? 0) !== coverWords(covered) ? fundedGoal.get(g.id) : undefined}
                          cost={costOf.get(g.id) ?? 0}
                          totalShare={totalShare}
                          paired={paired}
                          showEach={showEach}
                          names={names}
                          open={openId === g.id}
                          autoFocus={focusNew === g.id}
                          tie={tieNote(plan, g)}
                          onMoney={() => go("money", "assets")}
                          onToggle={() => {
                            setFocusNew(null);
                            setOpenId((o) => (o === g.id ? null : g.id));
                          }}
                          onPatch={(patch) => patchGoal(g.id, patch)}
                          onPriority={(p) => setPriority(g, p)}
                          onVote={(person, v) => setVote(g.id, person, v)}
                          onAgree={(p) => agree(g, p)}
                          onDelete={() => removeGoal(g.id)}
                          order={ordered && !narrowed ? { up: at > 0, down: at < shown.length - 1 } : null}
                          onMove={(by) => moveGoal(g, by)}
                        />
                      ))}
                    </ul>
                  )}
                  {!filtering && (
                    <div className="ge-tier__add" data-goal={`add-${priority}`} data-ctl="add">
                      <AddRow
                        label={`Add a ${PRIORITY_LABEL[priority].toLowerCase()}`}
                        options={tierTemplates(priority, plan.goals).map((t) => ({
                          key: t.label,
                          label: t.label,
                          name: `Add ${t.label} to ${TIER_TITLE[priority]}`,
                          onAdd: () => addGoal(t),
                        }))}
                      />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          {!blank && (
            <PhoneFold label="How these figures add up">
            <p className="note ge-reconcile">
              Each tier's "a year" is what its goals cost in the first year of freedom. "Over freedom" is each goal's cost from freedom onward, in today's dollars at the
              freedom date, with its share of the tax paid to draw it from savings. Tax is only paid on what savings cover after income, so a goal's total moves a
              little when you add or remove another. The same figures are drawn on Year by year. The {estimate(result.averageAnnualCost)} at the top also counts the
              built-in costs and tax, averaged over every year of freedom.{" "}
              <a className="link" href="#/goals/built-in">
                See the built-in costs
              </a>
            </p>
            </PhoneFold>
          )}

          <section className="sec ge-cut" aria-labelledby="ge-cut">
            <div className="sec__head">
              <h2 className="sec__title" id="ge-cut">
                What goes first when money runs short{" "}
                <Define term="Cut order">{DEFINITIONS.cutOrder}</Define>
              </h2>
            </div>
            <p className="note ge-cut__lead">
              Needs and wants are the life you described, and what you leave is part of it. If markets or years fall short, the plan cuts in this order. Within wants
              and wishes, the goal listed last is cut first.
            </p>
            <CutOrderField plan={plan} update={update} />
          </section>
        </>
      )}

      {tab === "built-in" && <BuiltInCosts plan={plan} result={result} update={update} costOf={costOf} blank={blank} />}
      {tab === "legacy" && <LegacyGoal plan={plan} result={result} update={update} />}
    </div>
  );
}

function coverWords(covered: number): string {
  if (covered >= 0.995) return "Funded";
  if (covered <= 0.005) return "Not funded";
  return `${percent(covered)} funded`;
}

interface RowProps {
  goal: Goal;
  people: Person[];
  /** Growth above inflation for each kind of goal, from Assumptions. */
  costGrowth: Record<GoalCategory, number>;
  impact: GoalImpact | undefined;
  /** What your plan funds of this goal, 0–1; undefined while it has no price. */
  funded: number | undefined;
  /** What the goal costs over freedom, with its share of the tax: the figure Year by year draws for it. */
  cost: number;
  totalShare: number;
  paired: boolean;
  showEach: boolean;
  names: [string, string];
  open: boolean;
  autoFocus: boolean;
  /** Plain-words note when this goal is tied to an asset. */
  tie: string | null;
  onMoney: () => void;
  onToggle: () => void;
  onPatch: (patch: Partial<Goal>) => void;
  onPriority: (p: Priority) => void;
  onVote: (person: number, v: Vote) => void;
  onAgree: (p: Priority) => void;
  onDelete: () => void;
  /** Which way the goal can move within its priority; null where order doesn't matter (needs) or while filtered. */
  order: { up: boolean; down: boolean } | null;
  onMove: (by: -1 | 1) => void;
}

function GoalRow({ goal: g, people, costGrowth, impact, funded, cost, totalShare, paired, showEach, names, open, autoFocus, tie, onMoney, onToggle, onPatch, onPriority, onVote, onAgree, onDelete, order, onMove }: RowProps) {
  const editorId = useId();
  const label = g.name.trim() || "this goal";
  const votes = votesOf(g, people.length);
  const state = alignment(g, paired);
  const a = votes[0];
  const b = votes[1];
  const bothSame = paired && a !== null && a === b && a !== "skip" && a !== g.priority ? (a as Priority) : null;
  const [talk, setTalk] = useState(false);
  const talkId = useId();
  const settle = (p: Priority) => {
    setTalk(false);
    onAgree(p);
  };

  return (
    <li className={`ge-goal${open ? " is-open" : ""}`} id={g.id} data-goal={g.id}>
      <div
        className="ge-goal__main"
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("input,button,select,textarea,[role=radio],a")) return;
          onToggle();
        }}
      >
        <div className="ge-goal__name">
          {/* The name is a field, so it can't wrap: the text under it is what is read, cut to two lines with the whole name in its title, and the field sits over it. */}
          <div className="ge-name-box">
            <span className="ge-name__text" aria-hidden>
              {g.name.trim() || "\u00a0"}
            </span>
            <input
              className="ge-name"
              aria-label="Goal name"
              title={g.name.trim() || undefined}
              placeholder="Name this goal"
              value={g.name}
              onChange={(e) => onPatch({ name: e.target.value })}
            />
          </div>
          {g.amount > 0 ? (
            <p className="ge-goal__cost">{costWords(g, people)}</p>
          ) : (
            <p className="ge-goal__cost is-empty">
              <span className="ge-goal__enter" title="The plan isn't counting this goal until it has a cost.">
                Not priced yet
              </span>{" "}
              <button type="button" className="link" onClick={onToggle}>
                {open ? "Close the editor" : "Set the cost"}
              </button>
            </p>
          )}
          {g.note.trim() && <p className="ge-goal__note">{g.note}</p>}
          {tie && (
            <p className="ge-goal__tie">
              {tie}.{" "}
              <button type="button" className="link" onClick={onMoney}>
                See it on Money
              </button>
            </p>
          )}
          {state === "differ" && a !== null && b !== null && (
            <p className="ge-goal__flag">
              {/* In "Each of you" the two views are the controls beside it; here they'd only say it twice. */}
              {!showEach && (
                <span className="ge-goal__views">
                  {[a, b].map((v, i) => (
                    <span className="ge-view" key={i}>
                      <Avatar index={i} name={names[i]} size={24} />
                      <span className="sr-only">{names[i]}: </span>
                      <b>{PRIORITY_LABEL[v]}</b>
                    </span>
                  ))}
                </span>
              )}
              <span className="ge-goal__flagacts">
                <button
                  type="button"
                  className="link"
                  aria-expanded={talk}
                  aria-controls={talkId}
                  aria-label={talk ? `Hide the talk about ${label}` : `Talk it through for ${label}`}
                  onClick={() => setTalk((t) => !t)}
                >
                  {talk ? "Hide" : showEach ? "You differ: talk it through" : "Talk it through"}
                </button>
                {!open && !showEach && (
                  <button type="button" className="link" aria-label={`Change each view of ${label}`} onClick={onToggle}>
                    Change a view
                  </button>
                )}
              </span>
            </p>
          )}
          {state !== "differ" && bothSame && (
            <p className="ge-goal__flag">
              <span>
                You both said <b>{PRIORITY_LABEL[bothSame]}</b>; the plan has <b>{PRIORITY_LABEL[g.priority]}</b>.
              </span>
              <button type="button" className="link" aria-label={`Use ${PRIORITY_LABEL[bothSame]} for ${label}`} onClick={() => onAgree(bothSame)}>
                Use {PRIORITY_LABEL[bothSame]}
              </button>
            </p>
          )}
        </div>

        <div className="ge-goal__share">
          {g.amount > 0 && impact ? (
            <span title="What this goal costs from freedom onward, in today's dollars at the freedom date, with its share of the tax paid to draw it from savings. The picture on Year by year shows the same figure.">
              {cost > 0 ? (
                <>
                  <b className="num">{estimate(cost)}</b>
                  <small className="ge-goal__what">with tax</small>
                  {totalShare > 0 && <small>{percent(cost / totalShare)} of all goals</small>}
                </>
              ) : (
                <>
                  <b className="num">—</b>
                  <small>{impact.beforeFreedom > 0 ? "paid before freedom" : "nothing from freedom on"}</small>
                </>
              )}
              {funded !== undefined && <small className="ge-goal__funded" data-state={funded >= 0.995 ? "funded" : "short"}>{coverWords(funded)}</small>}
            </span>
          ) : g.amount > 0 ? (
            <span className="grey">Working it out</span>
          ) : null}
        </div>

        <div className="ge-goal__ctl">
          {showEach ? (
            <div className="ge-votes">
              {people.slice(0, 2).map((person, i) => (
                <div className="ge-vote" key={i}>
                  <span className="ge-vote__who">{nameOf(person, i)}</span>
                  <span data-ctl={`vote-${i}`}>
                    <Segmented size="sm" label={`${nameOf(person, i)}'s view of ${label}`} value={votes[i]} options={VOTE_OPTIONS} onChange={(v) => onVote(i, v)} />
                  </span>
                </div>
              ))}
              <span className="ge-vote__plan">
                The plan uses <span className={`tag tag--${g.priority}`}>{PRIORITY_LABEL[g.priority]}</span>
              </span>
            </div>
          ) : (
            <span data-ctl="priority">
              <Segmented size="sm" label={`Agreed priority for ${label}`} value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
            </span>
          )}
        </div>

        <div className="ge-goal__actions">
          {order && (
            <>
              <span data-ctl="up">
                <button type="button" className="btn btn--line btn--sm ge-goal__move" disabled={!order.up} aria-label={`Move ${label} up: funded sooner, cut later`} title="Fund sooner, cut later" onClick={() => onMove(-1)}>
                  <ArrowUp size={14} strokeWidth={2} aria-hidden />
                </button>
              </span>
              <span data-ctl="down">
                <button type="button" className="btn btn--line btn--sm ge-goal__move" disabled={!order.down} aria-label={`Move ${label} down: funded later, cut sooner`} title="Fund later, cut sooner" onClick={() => onMove(1)}>
                  <ArrowDown size={14} strokeWidth={2} aria-hidden />
                </button>
              </span>
            </>
          )}
          <span data-ctl="edit">
            <button
              type="button"
              className="btn btn--line btn--sm ge-goal__edit"
              aria-expanded={open}
              aria-controls={editorId}
              aria-label={`${open ? "Close" : "Edit"} ${label}`}
              onClick={onToggle}
            >
              {open ? "Done" : "Edit"}
              <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="ge-goal__chev" />
            </button>
          </span>
        </div>
      </div>

      {talk && state === "differ" && a !== null && b !== null && (
        <div className="ge-split" id={talkId} role="group" aria-label={`Talking through ${label}`}>
          <p className="comment">{votePrompt(a, b, names)}</p>
          <p className="ge-split__stake">
            {impact && g.amount > 0 ? (
              <>
                <b className="num">{estimate(cost)}</b> over freedom, with tax, is at stake.
              </>
            ) : (
              "Enter an amount to see what is at stake."
            )}
          </p>
          <div className="ge-split__actions">
            <span>Agree on</span>
            {PRIORITIES.filter((p) => p === a || p === b).map((p) => (
              <button key={p} type="button" className="btn btn--line btn--sm" aria-label={`Agree on ${PRIORITY_LABEL[p]} for ${label}`} onClick={() => settle(p)}>
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      )}

      {open && <GoalEditor id={editorId} goal={g} people={people} kindGrowth={costGrowth[g.category] ?? 0} paired={paired} onPriority={onPriority} onVote={onVote} autoFocus={autoFocus} onPatch={onPatch} onDelete={onDelete} onClose={onToggle} />}
    </li>
  );
}

interface EditorProps {
  id: string;
  goal: Goal;
  people: Person[];
  /** Growth above inflation for this goal's kind, used unless the goal sets its own. */
  kindGrowth: number;
  paired: boolean;
  onPriority: (p: Priority) => void;
  onVote: (person: number, v: Vote) => void;
  autoFocus: boolean;
  onPatch: (patch: Partial<Goal>) => void;
  onDelete: () => void;
  onClose: () => void;
}

function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field__label" role="group" aria-label={label}>
        <span>{label}</span>
        <span className="field__control">{children}</span>
      </div>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

function GoalEditor({ id, goal: g, people, kindGrowth, paired, autoFocus, onPriority, onVote, onPatch, onDelete, onClose }: EditorProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const target = g.name.trim() ? "[data-amount] input" : ".ge-editor__name";
    ref.current?.querySelector<HTMLElement>(target)?.focus();
    // Only on first open of a freshly added goal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recurring = g.frequency === "recurring";
  return (
    <div className="ge-editor" id={id} ref={ref} role="group" aria-label={`Edit ${g.name.trim() || "goal"}`}>
      <div className="ge-editor__grid">
        <Field label="Name">
          <input className="text-input ge-editor__name" aria-label="Name" value={g.name} placeholder="Name this goal" onChange={(e) => onPatch({ name: e.target.value })} />
        </Field>
        <Field label="Kind of goal">
          <select className="ge-select" aria-label="Category" value={g.category} onChange={(e) => onPatch({ category: e.target.value as GoalCategory })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>

        <Group label="Cost" hint={recurring ? "Each time it happens, in today's dollars." : "The whole cost, in today's dollars."}>
          <span data-amount>
            {(g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1) ? (
              <AnnualAmount label="Amount" value={g.amount} onChange={(amount) => onPatch({ amount })} />
            ) : (
              <NumberField label="Amount" kind="money" min={0} value={g.amount} onChange={(amount) => onPatch({ amount })} />
            )}
          </span>
        </Group>
        <Group label="How many" hint={recurring ? "For example 2 trips each time." : "For example 2 cars."}>
          <NumberField label="Count" min={1} max={999} width="5rem" value={g.count} onChange={(count) => onPatch({ count })} />
        </Group>

        <Group label="How often">
          <Segmented
            label="How often"
            size="sm"
            value={g.frequency}
            options={[
              { value: "recurring", label: "Repeats" },
              { value: "once", label: "Once" },
            ]}
            onChange={(frequency) => onPatch({ frequency })}
          />
          {recurring && (
            <span className="ge-every">
              every
              <NumberField label="Repeat every N years" min={1} max={60} width="4.5rem" value={g.everyYears} onChange={(everyYears) => onPatch({ everyYears })} />
              {g.everyYears === 1 ? "year" : "years"}
            </span>
          )}
        </Group>

        <Group
          label="Rises above inflation"
          hint={
            g.growth === undefined
              ? `The rate for ${CATEGORY_LABEL[g.category].toLowerCase()}, set on Assumptions. 0% keeps pace with prices; type your own for this goal.`
              : "Your own rate for this goal, a year on top of inflation."
          }
        >
          <NumberField label="Growth above inflation, percent" kind="percent" min={-0.05} max={0.1} width="6rem" value={g.growth ?? kindGrowth} onChange={(growth) => onPatch({ growth })} />
          {g.growth !== undefined && (
            <button type="button" className="link" onClick={() => onPatch({ growth: undefined })}>
              Use the rate for its kind, {rate(kindGrowth)}
            </button>
          )}
        </Group>

        <div className="ge-editor__priority">
          {paired &&
            people.slice(0, 2).map((person, i) => (
              <Group key={i} label={`${nameOf(person, i)} says`}>
                <Segmented size="sm" label={`${nameOf(person, i)}'s view of ${g.name.trim() || "this goal"}`} value={votesOf(g, people.length)[i]} options={VOTE_OPTIONS} onChange={(v) => onVote(i, v)} />
              </Group>
            ))}
          <Group label={paired ? "The plan uses" : "Priority"} hint={paired ? "Change either view if it was entered wrong; the plan's priority is yours to set too." : undefined}>
            <Segmented size="sm" label={`Plan priority for ${g.name.trim() || "this goal"}`} value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
          </Group>
        </div>

        <Group label={recurring ? "Starts" : "When"}>
          <WhenPicker label={recurring ? "Starts" : "When"} value={g.start} people={people} onChange={(start) => onPatch({ start })} />
        </Group>
        {recurring && (
          <Group label="Ends" hint="The end date itself is not counted.">
            <WhenPicker label="Ends" value={g.end} people={people} allowEnd onChange={(end) => onPatch({ end })} />
          </Group>
        )}

        <Field label={`Note for ${youAll(people)}`}>
          <textarea
            rows={2}
            aria-label="Note"
            placeholder="Why it matters, or what you would change."
            value={g.note}
            onChange={(e) => onPatch({ note: e.target.value })}
          />
        </Field>
      </div>
      <div className="ge-editor__foot">
        <button type="button" className="btn btn--line btn--sm ge-delete" onClick={onDelete}>
          <Trash2 size={14} strokeWidth={1.75} aria-hidden />
          Remove goal
        </button>
        <button type="button" className="btn btn--sm" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

interface BuiltInProps {
  plan: Plan;
  result: Result;
  update: UpdatePlan;
  /** What each built-in cost comes to over freedom, with its share of the tax: the same figures as the picture on Year by year. */
  costOf: Map<string, number>;
  /** No goal has a cost yet: the figures would be worked out on a plan nobody has entered. */
  blank: boolean;
}

const BASELINE_ICON: Record<BaselineId, LucideIcon> = {
  "health-before-medicare": Stethoscope,
  "health-medicare": HeartPulse,
  "long-term-care": HandHeart,
  unplanned: Umbrella,
};

/** Costs beyond the goals that nearly every household has; shown with what they add to the nest egg. */
function BuiltInCosts({ plan, result, update, costOf, blank }: BuiltInProps) {
  const [openId, setOpenId] = useState<BaselineId | null>(null);
  const editorId = useId();
  const n = plan.people.length;
  const lines = new Map(result.costs.map((c) => [c.id, c]));
  const base = result.costs.filter((c) => c.group === "base");
  const yearly = base.reduce((s, c) => s + c.averageAnnual, 0);
  const share = base.reduce((s, c) => s + (costOf.get(c.id) ?? 0), 0);
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  const anyOn = items.some((b) => b.enabled);
  const open = items.find((b) => b.id === openId);

  const patch = (id: BaselineId, change: Partial<BaselineCost>) =>
    update((p) => ({ ...p, baseline: p.baseline.map((b) => (b.id === id ? { ...b, ...change } : b)) }));

  return (
    <section className="sec ge-tier ge-tier--base ge-base" id="built-in" aria-labelledby="ge-base">
      <div className="ge-tierhead">
        <div className="ge-tierhead__title">
          <span className="ge-dot" aria-hidden />
          <h2 className="sec__title" id="ge-base">
            Built-in costs
          </h2>
          <p className="ge-tierhead__hint">Beyond your goals, in today's dollars.</p>
        </div>
        <div className="ge-tierhead__sum" aria-live="polite">
          {blank ? (
            <span className="ge-tierhead__state">Nothing yet</span>
          ) : anyOn ? (
            <>
              <span className="ge-stat">
                <b className="num">{estimate(yearly)}</b>
                <small>a year on average</small>
              </span>
              <span className="ge-stat">
                <b className="num">{estimate(share)}</b>
                <small>over freedom, tax included</small>
              </span>
            </>
          ) : (
            <span className="ge-tierhead__state">All switched off, so the plan counts none of them.</span>
          )}
        </div>
      </div>
      <p className="comment ge-base__intro">
        Costs nearly every household has in freedom, included so the numbers aren't optimistic: adjust any of them, or switch one off.
      </p>
      <ul className="ge-base__grid">
        {items.map((b) => (
          <BaselineCard
            key={b.id}
            cost={b}
            people={n}
            line={lines.get(b.id)}
            total={costOf.get(b.id) ?? 0}
            blank={blank}
            open={openId === b.id}
            editorId={editorId}
            onToggle={() => setOpenId((o) => (o === b.id ? null : b.id))}
            onPatch={(change) => patch(b.id, change)}
          />
        ))}
      </ul>
      {open && <BaselineEditor id={editorId} cost={open} people={n} onPatch={(change) => patch(open.id, change)} />}
    </section>
  );
}

interface BaselineCardProps {
  cost: BaselineCost;
  people: number;
  line: CostLine | undefined;
  /** Over freedom with its share of the tax, as Year by year draws it. */
  total: number;
  blank: boolean;
  open: boolean;
  editorId: string;
  onToggle: () => void;
  onPatch: (change: Partial<BaselineCost>) => void;
}

function BaselineCard({ cost: b, people, line, total, blank, open, editorId, onToggle, onPatch }: BaselineCardProps) {
  const info = BASELINE_INFO[b.id];
  const Icon = BASELINE_ICON[b.id];
  const applies = (line?.averageAnnual ?? 0) > 0;
  return (
    <li className={`ge-bl${b.enabled ? "" : " is-off"}${open ? " is-open" : ""}`}>
      <div className="ge-bl__top">
        <span className="ge-bl__icon" aria-hidden>
          <Icon size={20} strokeWidth={1.75} />
        </span>
        <Switch checked={b.enabled} onChange={(enabled) => onPatch({ enabled })} label={info.label} />
      </div>
      <h3 className="ge-bl__label">{info.label}</h3>
      <div className="ge-bl__fig">
        {!b.enabled ? (
          <span className="ge-bl__off">Off: not counted</span>
        ) : blank ? null : applies && line ? (
          <>
            <b className="num">{estimate(line.averageAnnual)}</b>
            <small>a year on average</small>
            <span className="ge-bl__pill">{estimate(total)} over freedom, with tax</span>
          </>
        ) : (
          <span className="ge-bl__off">Doesn't fall in your plan years</span>
        )}
      </div>
      <p className="ge-bl__words">{baselineWords(b, people)}</p>
      <button
        type="button"
        className="btn btn--line btn--sm ge-bl__adjust"
        aria-expanded={open}
        aria-controls={editorId}
        aria-label={`${open ? "Done adjusting" : "Adjust"} ${info.label}`}
        onClick={onToggle}
      >
        {open ? "Done" : "Adjust"}
        <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="ge-goal__chev" />
      </button>
    </li>
  );
}

interface BaselineEditorProps {
  id: string;
  cost: BaselineCost;
  people: number;
  onPatch: (change: Partial<BaselineCost>) => void;
}

function BaselineEditor({ id, cost: b, people, onPatch }: BaselineEditorProps) {
  const info = BASELINE_INFO[b.id];
  return (
    <div className="ge-bl__editor" id={id} role="group" aria-label={`Adjust ${info.label}`}>
      <div className="ge-bl__fields">
        {info.unit === "share" ? (
          <Field label="Share of recurring goals" hint="Added on top of what your recurring goals cost each year.">
            <NumberField label="Share of recurring goals" kind="percent" min={0} max={1} width="6rem" value={b.amount} onChange={(amount) => onPatch({ amount })} />
          </Field>
        ) : (
          <Field label={people > 1 ? "Amount per person" : "Amount"} hint="In today's dollars.">
            <AnnualAmount label={people > 1 ? "Amount per person" : "Amount"} value={b.amount} onChange={(amount) => onPatch({ amount })} />
          </Field>
        )}
        {info.unit === "per-person" && (
          <Field label="Growth above inflation, per year" hint="Health care has risen faster than prices in general. 0% keeps pace with inflation.">
            <NumberField label="Growth above inflation" kind="percent" min={0} max={0.2} width="6rem" value={b.growth} onChange={(growth) => onPatch({ growth })} />
          </Field>
        )}
        {b.id === "long-term-care" && (
          <>
            <Field label="Care starts at age" hint={people > 1 ? "Each of you, at your own age." : undefined}>
              <NumberField label="Care starts at age" min={50} max={110} width="5rem" value={b.startAge ?? 85} onChange={(startAge) => onPatch({ startAge })} />
            </Field>
            <Field label="Years of care">
              <NumberField label="Years of care" min={0} max={20} width="5rem" value={b.years ?? 2} onChange={(years) => onPatch({ years })} />
            </Field>
          </>
        )}
      </div>
      <div className="ge-bl__why">
        <h3>Why this amount</h3>
        <p>{info.explain}</p>
        <p className="note">{info.basis}</p>
      </div>
    </div>
  );
}
