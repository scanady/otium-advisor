import { Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Result } from "@kumiren/engine";
import { dayDate, isoDay } from "@kumiren/engine/days";
import { chancePercent, dateShort, estimate, percent, plural } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { canFinish, finishGoal, LEAVE, reopenGoal, scoresOf, type Standing } from "@kumiren/engine/scoreboard";
import { Avatar } from "@kumiren/ui/Avatar";
import { AddRow } from "@kumiren/ui/AddRow";
import { FindField, matchesFind } from "@kumiren/ui/FindField";
import { Fold } from "@kumiren/ui/Fold";
import { goalInSentence, goalLabel, listedGoals, withPriority, GOAL_TEMPLATES, PRIORITIES, PRIORITY_LABEL, hasPricedGoal, newId, purchaseOf, type Goal, type GoalTemplate, type Mortgage, type Plan, type Priority, type Vote } from "@kumiren/engine/plan";
import { addFromTemplate, removeGoal as removeGoalAndAsset, setUpkeep } from "@kumiren/engine/assets";
import { Define, DefineFigure, Sentence } from "../components/answer";
import { CutOrderField, cutOrderWords } from "../components/CutOrderField";
import { LegacyGoal } from "../components/LegacyGoal";
import { NextStep } from "@kumiren/ui/NextStep";
import { countWords, StandingTag, StandingWhy } from "../components/Standing";
import { PageTabs } from "../components/PageTabs";
import { buildFlow } from "../components/PlanFlow";
import { GOALS_ID } from "../decisions/moves";
import { ONE_OF_A_KIND } from "../goaltext";
import { changeSegments, DEFINITIONS, named } from "../narrative";
import { decideAt, hrefTo } from "../routes";
import { useDrivers } from "../useDrivers";
import { alignment, TIER_TITLE } from "../votes";
import { BuiltInCosts } from "./goals/BuiltInCosts";
import { ExtraMoney } from "./goals/ExtraMoney";
import { GoalRow } from "./goals/GoalRow";
import type { PageProps } from "./types";
import "./GoalsPage.css";

/** The Goals page's tabs: one kind of goal each. */
export const GOALS_TABS = [
  { id: "goals", label: "Your goals", short: "Goals" },
  { id: "words", label: "In your own words", short: "Words" },
  { id: "built-in", label: "Built-in costs", short: "Built-in" },
  { id: "legacy", label: "What you leave", short: "To leave" },
] as const;

export type GoalsTab = (typeof GOALS_TABS)[number]["id"];

/** What each kind means, in as few words as it takes. */
const TIER_MEANS: Record<Priority, string> = { need: "must happen", want: "can wait", wish: "if things go well" };

/** Kinds not on the list yet; "Something else" is always there. */
function templates(goals: Goal[]): GoalTemplate[] {
  const have = new Set(goals.map((g) => g.name.trim().toLowerCase()));
  const haveKind = new Set(goals.map((g) => g.category));
  return GOAL_TEMPLATES.filter((t) => t.label === "Something else" || !(have.has(t.goal.name.toLowerCase()) || (ONE_OF_A_KIND.has(t.goal.category) && haveKind.has(t.goal.category))));
}

/** Whether the plan pays for each goal, in full. */
function fundedGoals(plan: Plan, result: Result): Set<string> {
  const needs = (result.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 0) >= 0.995;
  const items = new Map(result.onPlan.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
  return new Set(plan.goals.filter((g) => ((purchaseOf(plan, g) ?? g).priority === "need" ? needs : (items.get(g.id) ?? 0) >= 0.995)).map((g) => g.id));
}

/** The page's answer in one breath: which kinds of goal the plan funds, and which it doesn't yet. */
export function fundingSays(kinds: { priority: Priority; funded: number; of: number }[]): string {
  const here = kinds.filter((k) => k.of > 0);
  const name = (k: { priority: Priority }) => TIER_TITLE[k.priority].toLowerCase();
  const all = here.filter((k) => k.funded === k.of);
  const some = here.find((k) => k.funded > 0 && k.funded < k.of);
  if (all.length === here.length) return "Your plan funds everything here.";
  if (all.length === 0 && !some) return `Your plan doesn't fund your ${name(here[0])} yet.`;
  const yes = [...all.map(name), ...(some ? [`some of your ${name(some)}`] : [])];
  const first = `Your plan funds ${all.length ? "your " : ""}${yes.join(" and ")}`;
  const no = here.filter((k) => k.funded === 0).map(name);
  return no.length ? `${first}, but not your ${no.join(" or ")} yet.` : `${first}.`;
}

/** The headline: what the plan funds, and what could take it away, so it never reassures over goals at risk. */
export function headline(kinds: { priority: Priority; funded: number; of: number }[], scores: { needs: Standing | undefined; risks: Standing[] }): string {
  const base = fundingSays(kinds);
  if (scores.needs?.status === "risk") {
    const missing = kinds.filter((k) => k.priority !== "need" && k.of > 0 && k.funded < k.of).map((k) => `${k.funded > 0 ? "some of your " : "your "}${TIER_TITLE[k.priority].toLowerCase()}`);
    return `Your needs are funded, but at risk.${missing.length ? ` ${missing.join(" and ").replace(/^./, (c) => c.toUpperCase())} aren't funded yet.` : ""}`;
  }
  const n = scores.risks.length;
  if (n === 0) return base;
  const most = scores.risks.every((x) => x.why === "saving") ? `${n} ${plural(n, "counts", "count")} on saving you haven't confirmed` : `${n} would be cut in a worse market`;
  return base.endsWith("yet.") ? base : base.replace(/\.$/, `, but ${most}.`);
}

export function GoalsPage({ plan, result, update, go, section, today, agenda, openWhatIf }: PageProps) {
  // What the answers rest on is worked out in the background from the moment the page opens.
  useDrivers(plan, today);
  const tab: GoalsTab = GOALS_TABS.find((t) => t.id === section)?.id ?? "goals";
  const { people } = plan;
  const paired = people.length >= 2;
  const blank = !hasPricedGoal(plan);
  // With nothing priced yet, the first goal is open on its cost: that is the first thing to do.
  const [openId, setOpenId] = useState<string | null>(() => (blank ? (plan.goals[0]?.id ?? null) : null));
  const [focusNew, setFocusNew] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const order = useRef<HTMLDivElement>(null);
  const showOrder = () => {
    const fold = order.current?.querySelector("details");
    if (!fold) return;
    fold.open = true;
    fold.scrollIntoView({ block: "center" });
    fold.querySelector("summary")?.focus({ preventScroll: true });
  };
  /** After a goal moves between groups its control is remounted; put focus back on it (or, if it's gone, on the first of `or` still there). */
  const pendingFocus = useRef<{ id: string; ctl: string }[] | null>(null);
  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    pendingFocus.current = null;
    const scope = p.map(({ id, ctl }) => root.current?.querySelector(`[data-goal="${id}"] [data-ctl="${ctl}"], [data-goal="${id}"][data-ctl="${ctl}"]`)).find(Boolean);
    let target = scope?.querySelector<HTMLElement>('[aria-checked="true"], input:checked') ?? scope?.querySelector<HTMLElement>("button, input, summary");
    // A goal moved to the end of its list can't go further that way: land on the other arrow.
    if (target instanceof HTMLButtonElement && target.disabled) target = scope?.closest(".ge-order")?.querySelector<HTMLElement>("button:not(:disabled)") ?? null;
    target?.focus();
  }, [plan.goals]);

  // The money each goal needs at freedom, the figure the picture on Year by year draws for it.
  const costOf = useMemo(() => new Map((blank ? [] : buildFlow(plan, result).nodes).filter((n) => n.id.startsWith("i-")).map((n) => [n.id.slice(2), n.value])), [plan, result, blank]);

  /* Editing */
  const patchGoal = (id: string, patch: Partial<Goal>) => update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  const setPriority = (g: Goal, priority: Priority) => {
    if (g.priority === priority) return;
    pendingFocus.current = [{ id: g.id, ctl: "priority" }];
    update((p) => withPriority(p, g.id, priority));
  };
  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, votes: Array.from({ length: p.people.length }, (_, i) => (i === person ? vote : (g.votes[i] ?? null))) } : g)) }));
  const setMortgage = (g: Goal, mortgage: Mortgage | undefined) => update((p) => ({ ...p, assets: p.assets.map((a) => (a.purchaseGoal === g.id ? { ...a, mortgage } : a)) }));
  /** Within a kind the order is what is paid for first; a home moves with what is tied to it. */
  const moveGoal = (g: Goal, by: -1 | 1) => {
    pendingFocus.current = [{ id: g.id, ctl: by < 0 ? "up" : "down" }];
    update(
      (p) => {
        const mine = p.goals.filter((x) => x.priority === g.priority && !purchaseOf(p, x));
        const other = mine[mine.findIndex((x) => x.id === g.id) + by];
        if (!other) return p;
        return { ...p, goals: p.goals.map((x) => (x.id === g.id ? other : x.id === other.id ? p.goals.find((y) => y.id === g.id)! : x)) };
      },
      { undo: `Moved ${g.name.trim() || "the goal"} ${by < 0 ? "up" : "down"}` },
    );
  };
  const addGoal = (t: GoalTemplate) => {
    const id = newId();
    update((p) => addFromTemplate(p, t, id));
    setOpenId(id);
    setFocusNew(id);
  };
  const removeGoal = (g: Goal) => {
    const tier = plan.goals.filter((x) => x.priority === g.priority && !purchaseOf(plan, x));
    const at = tier.findIndex((x) => x.id === g.id);
    pendingFocus.current = [...[...tier.slice(at + 1), ...tier.slice(0, at).reverse()].map((x) => ({ id: x.id, ctl: "edit" })), { id: "add", ctl: "add" }];
    update((p) => removeGoalAndAsset(p, g.id), { undo: `Removed ${g.name.trim() || "the goal"}` });
    setOpenId((o) => (o === g.id ? null : o));
  };

  /* What the list says. A home and its upkeep are one goal. */
  const funded = fundedGoals(plan, result);
  const goals = listedGoals(plan);
  const kinds = PRIORITIES.map((priority) => {
    const mine = goals.filter((g) => g.priority === priority);
    const priced = mine.filter((g) => g.amount > 0);
    return { priority, goals: mine, funded: priced.filter((g) => funded.has(g.id)).length, of: priced.length };
  });
  const scores = useMemo(() => (blank ? null : scoresOf(plan, result, today)), [plan, result, today, blank]);
  const standings = scores ? [...scores.values()] : [];
  const atRisk = standings.filter((x) => x.status === "risk").length;
  /** The one state a kind's goals share, or null when they differ. */
  const shared = (mine: Goal[]) => { const all = new Set(mine.flatMap((g) => scores?.get(g.id)?.status ?? [])); return all.size === 1 ? [...all][0] : null; };
  const firstNeed = goals.find((g) => g.priority === "need" && scores?.has(g.id));
  const needsAt = firstNeed && scores?.get(firstNeed.id);
  const finished = plan.finished ?? [];
  const differ = paired ? goals.filter((g) => alignment(g, true) === "differ") : [];
  const searchable = goals.length > 8;
  const searching = searchable && query.trim() !== "";
  const visible = (g: Goal) => !searching || matchesFind(g.name, query) || g.id === openId;

  /* The one thing to do next. Needs that no date can pay for come first; then agreeing, since what a goal is decides what the plan protects; then funding the rest. */
  const short = agenda.byId.get("freedom-date")?.view?.decision.needsShort ?? null;
  const date = hrefTo("decide", decideAt.item("freedom-date"));
  const goalsTalk = hrefTo("decide", decideAt.item(GOALS_ID));
  const next = (() => {
    if (blank) return null;
    if (short !== null) return { title: "Bring the cost of freedom down", says: `Your needs cost about ${estimate(short)} a year more than any date within reach can pay for.`, href: date, cta: "See what could change that" };
    if (standings.some((x) => x.why === "saving")) return { title: "Confirm what you save", says: "Your plan funds these only with the saving you agreed, and it hasn't all been seen going in.", href: hrefTo("todo"), cta: "See To do" };
    if (needsAt?.status === "risk" && result.odds.markets) return { title: "Make your needs last in a worse market", says: `They last to the end in ${chancePercent(result.odds.markets.needsHold)} of market runs, and your bar is ${percent(plan.objective.needsHold)}. Decide weighs saving more, working longer and spending less.`, href: date, cta: "Open it in Decide" };
    if (differ.length > 0) return { title: `You see ${differ.length} ${plural(differ.length, "goal", "goals")} differently`, says: `${named(differ.map((g) => goalInSentence(goalLabel(g, plan))), 4)}. Decide together whether each is a need, a want or a wish.`, href: hrefTo("decide", decideAt.item(GOALS_ID)), cta: "Talk them through" };
    if (kinds.some((k) => k.funded < k.of)) return { title: `See what would fund ${kinds.every((k) => k.funded === 0) ? "them" : "the rest"}`, says: "Decide weighs working longer, saving more and spending less, and suggests one.", href: date, cta: "Open it in Decide" };
    if (atRisk > 0) return { title: "See what a worse market would take", says: "Your plan funds everything here. A worse market wouldn't, and there are things you can do now.", href: hrefTo("years", "markets"), cta: "See what would help" };
    return null;
  })();

  /** Beside the first kind the plan doesn't fund, unless the step above already goes there. */
  const wayOut = next && next.href !== date ? kinds.find((k) => k.funded < k.of)?.priority : undefined;

  // What the changes made on this visit did, beside them: nothing until there is one.
  const before = useRef<{ plan: Plan; result: Result }>({ plan, result });
  if (before.current.plan === plan) before.current = { plan, result };
  const text = (r: Result) => changeSegments(r, r).map((s) => s.text).join("");
  const changed = !blank && before.current.plan !== plan && !!result.odds.markets && !!before.current.result.odds.markets && text(before.current.result) !== text(result);

  return (
    <div className="stack ge" ref={root}>
      <header className="page-head">
        <h1>Goals</h1>
      </header>

      <PageTabs page="goals" label="Goals sections" current={tab} tabs={GOALS_TABS} />

      {tab === "goals" && (
        <>
          <section className="ge-hero" aria-labelledby="ge-hero-title">
            <h2 id="ge-hero-title" className="ge-hero__says">
              {blank ? "What should freedom hold?" : headline(kinds, { needs: needsAt, risks: standings.filter((x) => x.status === "risk") })}
            </h2>
            {scores && (
              <p className="ge-score" data-markets>
                <b>{countWords(scores)}</b>
                {finished.length > 0 && <>, {finished.length} done</>}
                .{"\u00a0"}
                <Define term="On track" onHero>
                  {DEFINITIONS.onTrack}
                </Define>
              </p>
            )}
            {blank && <p>Start with everyday living: what a year costs you now is a good first guess.</p>}
            {next && <NextStep {...next} />}
            {next && next.href !== goalsTalk && differ.length > 0 && (
              <p>
                You see {differ.length} {plural(differ.length, "goal", "goals")} differently.{" "}
                <a className="link" href={goalsTalk}>
                  Talk {plural(differ.length, "it", "them")} through
                </a>
              </p>
            )}
          </section>

          <section className="sec ge-list" aria-label="Your goals">
            {searchable && <FindField label="Find a goal" nouns="goals" value={query} onChange={setQuery} none={searching && !goals.some((g) => matchesFind(g.name, query))} />}
            {kinds.map(({ priority, goals: mine, funded: n, of }) => {
              const shown = mine.filter(visible);
              if (shown.length === 0) return null;
              const same = shared(mine);
              /** Its one reason, under its name, when all of it is at risk or left out. */
              const said = same === "risk" || same === "short" ? scores!.get(mine.find((g) => scores!.has(g.id))!.id)! : null;
              const wantsAt = shared(goals.filter((g) => g.priority === "want"));
              const onTrack = mine.filter((g) => scores?.get(g.id)?.status === "track").length;
              return (
                <section key={priority} className="ge-kind" aria-labelledby={`ge-kind-${priority}`}>
                  <div className="ge-kind__head">
                    <h3 id={`ge-kind-${priority}`}>
                      <span className={`ge-dot ge-dot--${priority}`} aria-hidden />
                      {TIER_TITLE[priority]} <small>{TIER_MEANS[priority]}</small>
                    </h3>
                    {of > 0 && (
                      <span className="ge-kind__state">
                        {scores ? <StandingTag status={same ?? "short"}>{same ? undefined : `${onTrack} of ${of} on track`}</StandingTag> : null}
                        {wayOut === priority && (
                          <a className="link" href={date}>
                            What would fund {n > 0 ? "the rest" : "them"}
                          </a>
                        )}
                      </span>
                    )}
                  </div>
                  {said && <StandingWhy standing={said} goal={mine.find((g) => scores!.has(g.id))!} plan={plan} result={result} group again={priority === "wish" && wantsAt === same} onOrder={showOrder} />}
                  <ul className="items">
                    {shown.map((g) => {
                      const at = mine.indexOf(g);
                      const bought = plan.assets.find((a) => a.purchaseGoal === g.id);
                      return (
                        <GoalRow
                          key={g.id}
                          goal={g}
                          plan={plan}
                          home={bought ? { mortgage: bought.mortgage, upkeep: plan.goals.filter((x) => purchaseOf(plan, x)?.id === g.id) } : null}
                          standing={scores?.get(g.id) ?? null}
                          showStanding={same === null}
                          said={said !== null}
                          onOrder={showOrder}
                          result={result}
                          paidFor={funded.has(g.id)}
                          atFreedom={(costOf.get(g.id) ?? 0) + plan.goals.filter((x) => purchaseOf(plan, x)?.id === g.id).reduce((s, x) => s + (costOf.get(x.id) ?? 0), 0) + (bought ? (costOf.get(`loan-${bought.id}`) ?? 0) : 0)}
                          open={openId === g.id}
                          autoFocus={focusNew === g.id}
                          onToggle={() => {
                            setFocusNew(null);
                            setOpenId((o) => (o === g.id ? null : g.id));
                          }}
                          onPatch={(patch) => patchGoal(g.id, patch)}
                          onPriority={(p) => setPriority(g, p)}
                          onVote={(person, v) => setVote(g.id, person, v)}
                          onMortgage={(x) => setMortgage(g, x)}
                          onUpkeep={(n) => bought && update((p) => setUpkeep(p, bought.id, n))}
                          onMoney={() => go("money", "assets")}
                          onDone={canFinish(plan, g) ? () => update((p) => finishGoal(p, g.id, isoDay(today)), { undo: `Done: ${g.name.trim() || "the goal"}` }) : null}
                          onRemove={() => removeGoal(g)}
                          order={!searching && mine.length > 1 && priority !== "need" ? { up: at > 0, down: at < mine.length - 1 } : null}
                          onMove={(by) => moveGoal(g, by)}
                        />
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {!searching && scores?.has(LEAVE) && (
              <section className="ge-kind" aria-labelledby="ge-kind-leave">
                <div className="ge-kind__head">
                  <h3 id="ge-kind-leave">
                    <span className="ge-dot ge-dot--leave" aria-hidden />
                    What you leave
                  </h3>
                  <span className="ge-kind__state">
                    <StandingTag status={scores.get(LEAVE)!.status}>{scores.get(LEAVE)!.status === "short" && (result.onPlan.leaving?.amount ?? 0) > 0 ? "Partly funded" : undefined}</StandingTag>
                    <a className="link" href={hrefTo("goals", "legacy")}>
                      See what you leave
                    </a>
                  </span>
                </div>
                <StandingWhy standing={scores.get(LEAVE)!} goal={null} plan={plan} result={result} onOrder={showOrder} />
              </section>
            )}
            {!searching && finished.length > 0 && (
              <Fold label="Done" note={String(finished.length)}>
                <ul className="items">
                  {finished.map(({ goal, on }) => (
                    <li key={goal.id} className="ge-done">
                      <span>
                        <b>{goal.name.trim() || "A goal"}</b>
                        <small>{dateShort(dayDate(on))}</small>
                      </span>
                      <button type="button" className="btn btn--quiet btn--sm" onClick={() => update((p) => reopenGoal(p, goal.id), { undo: `Open again: ${goal.name.trim() || "the goal"}` })}>
                        Open it again
                      </button>
                    </li>
                  ))}
                </ul>
              </Fold>
            )}
            <div className="ge-add" data-goal="add" data-ctl="add">
              <Fold
                label={
                  <>
                    <Plus size={16} strokeWidth={2.2} aria-hidden /> Add a goal
                  </>
                }
                open={blank}
              >
                <AddRow
                  label="Kinds of goal"
                  options={templates(plan.goals).map((t) => ({ key: t.label, label: t.label, name: `Add ${t.label}, as a ${PRIORITY_LABEL[t.goal.priority].toLowerCase()}`, onAdd: () => addGoal(t) }))}
                />
              </Fold>
            </div>
            {!blank && goals.length > 1 && (
              <div className="ge-cut" ref={order}>
                <Fold label="What goes first if money is short" note={cutOrderWords(plan)}>
                  <CutOrderField plan={plan} result={result} update={update} />
                </Fold>
              </div>
            )}
            {!blank && (
              <p className="note">
                All of it costs about <b className="num">{estimate(result.averageAnnualCost)}</b> a year on average, with{" "}
                <a className="link" href={hrefTo("goals", "built-in")}>
                  built-in costs
                </a>{" "}
                and tax.{"\u00a0"}
                <DefineFigure term="What a year costs" plan={plan} metric="annualCost" today={today}>
                  {DEFINITIONS.annualCost}
                </DefineFigure>
              </p>
            )}
          </section>

          {!blank && <ExtraMoney plan={plan} today={today} quiet={next !== null} atRisk={atRisk} update={update} openWhatIf={openWhatIf} />}

          {changed && (
            <p className="ge-change" role="status">
              <b>Your changes: </b>
              <Sentence segments={changeSegments(before.current.result, result)} />
            </p>
          )}
        </>
      )}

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
                    className="own-words"
                    rows={5}
                    aria-label={`${name}: what freedom looks like`}
                    placeholder="What does an ordinary good day look like? What would you want to have done by the end?"
                    value={person.vision}
                    onChange={(e) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, vision: e.target.value } : q)) }))}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === "built-in" && <BuiltInCosts plan={plan} result={result} update={update} costOf={costOf} blank={blank} />}
      {tab === "legacy" && <LegacyGoal plan={plan} result={result} update={update} />}
    </div>
  );
}
