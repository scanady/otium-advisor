import { useDeferredValue, useMemo, type ReactElement, type ReactNode } from "react";
import { describeChanges } from "../../../changes";
import { project } from "@kumiren/engine";
import { dateLong, estimate, plural } from "@kumiren/engine/format";
import { matchingPreset } from "../../../presets";
import { checkinChanges, completeReview, snapshotOf } from "../../../review";
import { lastReview, reviewState } from "@kumiren/engine/reviews";
import { useProjection } from "../../../useProjection";
import { alignment } from "../../../votes";
import { listedGoals, type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../../types";
import { clearDraft, markDone, patchDraft, readDraft, useDraft, ensureDraft, loadDraft, type Draft, type LifeState } from "./draft";
import { AssumptionsStep } from "./AssumptionsStep";
import { GoalsStep } from "./GoalsStep";
import { LIFE, LifeStep, saidLine } from "./LifeStep";
import { SavingsStep } from "./SavingsStep";
import { SinceStep } from "./SinceStep";
import { SpendingStep } from "./SpendingStep";
import { WrapStep } from "./WrapStep";
import { type Ctx, ago, assumptionChanges, goalChanges, health, spendingAdjusted } from "./shared";
import "./checkin.css";

export interface CheckinPaneProps {
  plan: Plan;
  update: UpdatePlan;
  today: Date;
  onDone: () => void;
  /** The step Done moves on to, named on the button so finishing and moving on read as one action. */
  nextTitle?: string;
}

export interface CheckinItem {
  id: string;
  title: string;
  /** One line from the numbers: why this is worth a look now. */
  why: string;
  done: boolean;
  Pane: (p: CheckinPaneProps) => ReactElement;
}

export const CHECKIN_FINISH = "checkin-finish";

/** What a check-in involves and how long it takes, said once: the session opens with it, and every other page that mentions the check-in uses it. */
export const CHECKIN_SUMMARY = "Seven short steps, about 15 minutes: last time, balances, what changed, spending, goals and assumptions, then record it.";

/** The panes' shared inputs: the check-in's draft (where it began, what's noted) and the plan as it stands, projected. */
function usePane({ plan, update: rawUpdate, today }: CheckinPaneProps) {
  // The first edit pins where this check-in began, before it is applied.
  const update: UpdatePlan = (fn) => {
    ensureDraft(plan);
    rawUpdate(fn);
  };
  const draft = useDraft(plan);
  const deferred = useDeferredValue(plan);
  const steady = useMemo(() => project(deferred, { today, runs: 0, skipEarliest: true }), [deferred, today]);
  const { result } = useProjection(deferred, today);
  const ctx: Ctx = { plan, before: draft.before, result: result ?? steady, update, last: lastReview(plan), today };
  return { draft, ctx };
}

function Frame({ title, lead, children, onDone, label = "Done" }: { title: string; lead: string; children: ReactNode; onDone: () => void; label?: string }) {
  return (
    <div className="ci ci-pane">
      <header className="ci-pane__head">
        <h2 className="ci-pane__title">{title}</h2>
        <p className="ci-pane__lead">{lead}</p>
      </header>
      {children}
      <div className="ci-pane__foot">
        <button type="button" className="btn btn--primary" onClick={onDone}>
          {label}
        </button>
      </div>
    </div>
  );
}

/** Marks the item done in the draft, then tells the host (which moves on). */
const finishing = (plan: Plan, id: string, onDone: () => void) => () => {
  markDone(plan, id);
  onDone();
};

/** Done, and where it goes next: one button that finishes the step and moves on, saying both. */
const doneLabel = (p: CheckinPaneProps) => (p.nextTitle ? `Done · next: ${p.nextTitle}` : "Done");

function SincePane(p: CheckinPaneProps) {
  const { ctx } = usePane(p);
  return (
    <Frame title="Since last time" lead="A moment to look back before looking forward: what you decided, and how the figures have moved." label={doneLabel(p)} onDone={finishing(p.plan, "checkin-since", p.onDone)}>
      <SinceStep {...ctx} />
    </Frame>
  );
}

function BalancesPane(p: CheckinPaneProps) {
  const { draft, ctx } = usePane(p);
  return (
    <Frame title="Update your balances" lead="Check your invested total and what you save a month, then see how they compare with what the plan expected." label={doneLabel(p)} onDone={finishing(p.plan, "checkin-balances", p.onDone)}>
      <SavingsStep {...ctx} sameOk={draft.sameOk} setSameOk={(sameOk) => patchDraft(p.plan, () => ({ sameOk }))} />
    </Frame>
  );
}

function LifePane(p: CheckinPaneProps) {
  const { draft, ctx } = usePane(p);
  const setLife = (fn: (l: LifeState) => LifeState) => patchDraft(p.plan, (d) => ({ life: fn(d.life) }));
  return (
    <Frame title="Anything changed in your lives?" lead="Plans go out of date when life moves. Run through these together; say yes to anything that's true." label={doneLabel(p)} onDone={finishing(p.plan, "checkin-life", p.onDone)}>
      <LifeStep ctx={ctx} life={draft.life} setLife={setLife} />
    </Frame>
  );
}

function SpendingPane(p: CheckinPaneProps) {
  const { ctx } = usePane(p);
  return (
    <Frame title="Spending check" lead="Costs drift. Check each recurring amount against what you actually spend, and nudge what's off." label={doneLabel(p)} onDone={finishing(p.plan, "checkin-spending", p.onDone)}>
      <SpendingStep {...ctx} />
    </Frame>
  );
}

function GoalsPane(p: CheckinPaneProps) {
  const { ctx } = usePane(p);
  const lead =
    p.plan.people.length > 1
      ? "Each of you, say whether every goal is still a need, a want or a wish. Differences are worth a conversation."
      : "Is every goal still a need, a want or a wish? Add what's new and remove what's gone.";
  return (
    <Frame title="Goals and priorities" lead={lead} label={doneLabel(p)} onDone={finishing(p.plan, "checkin-goals", p.onDone)}>
      <GoalsStep {...ctx} />
    </Frame>
  );
}

function AssumptionsPane(p: CheckinPaneProps) {
  const { ctx } = usePane(p);
  return (
    <Frame title="Assumptions and costs" lead="Fees, tax and the built-in costs are worth a look every time. Returns only if the outlook has changed." label={doneLabel(p)} onDone={finishing(p.plan, "checkin-assumptions", p.onDone)}>
      <AssumptionsStep {...ctx} />
    </Frame>
  );
}

/** The plan with this check-in recorded: what changed since it began, what you told each other, and your notes. */
export function recordCheckin(plan: Plan, draft: Pick<Draft, "before" | "life" | "notes">, today: Date): Plan {
  const said = LIFE.filter((l) => draft.life[l.id]?.on).map((l) => saidLine(l, draft.life[l.id]?.note));
  const result = project(plan, { today });
  const changes = checkinChanges({ planChanges: describeChanges(draft.before, plan), said, now: snapshotOf(plan, result), then: lastReview(plan) });
  // The notes are the household's own words; what they said yes to is a line of changes.
  return completeReview(plan, result, { kind: "check-in", changes, notes: draft.notes.trim() }, today);
}

function FinishPane(p: CheckinPaneProps) {
  const { draft, ctx } = usePane(p);
  const { before } = draft;
  const start = useMemo(() => project(before, { skipEarliest: true, today: p.today }), [before, p.today]);
  const finish = () => {
    p.update((plan) => recordCheckin(plan, draft, p.today));
    clearDraft();
    p.onDone();
  };
  return (
    <Frame title="Finish this check-in" lead="Look over what changed, then pick when to do this again. Recording it keeps today's figures as the next starting point." onDone={finish} label="Record this check-in">
      <WrapStep ctx={ctx} start={start} life={draft.life} notes={draft.notes} setNotes={(notes) => patchDraft(p.plan, () => ({ notes }))} />
    </Frame>
  );
}

/**
 * The items of a check-in, to be done in any order: empty unless one is due (or first), or one is in progress.
 * Their done state lives in the draft until the last item records the review.
 */
export function checkinItems(plan: Plan, today: Date): CheckinItem[] {
  const { state } = reviewState(plan, today);
  if (state === "setup") return [];
  if (state !== "due" && !readDraft(plan)) return [];
  const { before, done, life, sameOk } = loadDraft(plan);
  const last = lastReview(plan);
  const h = health(plan, last, today);
  const lifeCount = LIFE.filter((l) => life[l.id]?.on).length;
  const spend = spendingAdjusted(before, plan);
  const goalsN = goalChanges(before, plan);
  const assumpN = assumptionChanges(before, plan);
  const differ = plan.people.length > 1 ? listedGoals(plan).filter((g) => alignment(g, true) === "differ").length : 0;
  const changes = (n: number) => `${n} ${plural(n, "change", "changes")} so far`;

  const balances = !h
    ? "Enter today's balances from your latest statements."
    : h.months >= 1 && h.untouched && !sameOk
      ? `Not updated in ${Math.round(h.months)} ${plural(Math.round(h.months), "month", "months")}.`
      : h.state === "on"
        ? "On track with what the plan expected."
        : `${estimate(Math.abs(h.diff))} ${h.state === "ahead" ? "ahead of" : "behind"} what the plan expected.`;

  const item = (id: string, title: string, why: string, Pane: CheckinItem["Pane"]): CheckinItem => ({ id, title, why, done: done.includes(id), Pane });
  return [
    item("checkin-since", "Since last time", last ? `Last check-in ${dateLong(new Date(last.date))}, ${ago(new Date(last.date), today)}.` : "Your first check-in: today's figures become the starting point.", SincePane),
    item("checkin-balances", "Update your balances", balances, BalancesPane),
    item("checkin-life", "Anything changed in your lives", lifeCount > 0 ? `${lifeCount} ${plural(lifeCount, "change", "changes")} noted.` : "Work, health, family or home: say yes to anything new.", LifePane),
    item("checkin-spending", "Spending check", spend > 0 ? `${spend} ${plural(spend, "amount", "amounts")} adjusted so far.` : "Check each recurring amount against what you actually spend.", SpendingPane),
    item("checkin-goals", "Goals and priorities", goalsN > 0 ? changes(goalsN) : differ > 0 ? `${differ} ${plural(differ, "goal", "goals")} to talk through.` : `${plan.goals.length} ${plural(plan.goals.length, "goal", "goals")} to confirm.`, GoalsPane),
    item("checkin-assumptions", "Assumptions and costs", assumpN > 0 ? changes(assumpN) : `${matchingPreset(plan.assumptions)?.label ?? "Custom"} outlook, no change so far.`, AssumptionsPane),
    { id: CHECKIN_FINISH, title: "Finish this check-in", why: `${done.length} of 6 items done; record what changed and pick the next check-in.`, done: false, Pane: FinishPane },
  ];
}
