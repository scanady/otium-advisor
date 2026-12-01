import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Wizard, type WizardStep } from "../components/Wizard";
import { describeChanges } from "../changes";
import { project } from "../engine";
import { money, plural } from "../format";
import { matchingPreset } from "../presets";
import { completeReview, lastReview } from "../review";
import { alignment } from "../votes";
import type { PageProps } from "./types";
import { DRAFT_KEY, type Draft, LAST_STEP, type LifeState, STEP_KEY, clearDraft, loadDraft } from "./checkin/draft";
import { type Ctx, assumptionChanges, dateShort, goalChanges, health, spendingAdjusted } from "./checkin/shared";
import { SinceStep } from "./checkin/SinceStep";
import { SavingsStep } from "./checkin/SavingsStep";
import { LIFE, LifeStep } from "./checkin/LifeStep";
import { SpendingStep } from "./checkin/SpendingStep";
import { GoalsStep } from "./checkin/GoalsStep";
import { AssumptionsStep } from "./checkin/AssumptionsStep";
import { WrapStep } from "./checkin/WrapStep";
import { History } from "./checkin/History";
import "./CheckInPage.css";

/* ------------------------------------------------------------------ page */

export function CheckInPage(props: PageProps) {
  const { plan, result, update, recs, go, advisor } = props;
  const [draft] = useState(() => loadDraft(plan));
  const before = draft.before;
  const { today } = props;
  const [step, setStep] = useState(draft.step);
  const [reached, setReached] = useState(draft.step);
  const [life, setLifeState] = useState<LifeState>(draft.life);
  const [notes, setNotes] = useState(draft.notes);
  const [sameOk, setSameOk] = useState(draft.sameOk);
  const finished = useRef(false);
  const last = lastReview(plan);

  // Keep this check-in where it is, on this machine, so leaving and coming back resumes.
  useEffect(() => {
    if (finished.current) return;
    try {
      localStorage.setItem(STEP_KEY, String(step));
      const d: Draft = { at: Date.now(), historyLength: plan.reviews.history.length, step, before, life, notes, sameOk };
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* storage unavailable: the check-in still works, it just won't resume */
    }
  }, [step, before, life, notes, sameOk, plan.reviews.history.length]);

  const goStep = (i: number) => {
    const n = Math.max(0, Math.min(LAST_STEP, i));
    setStep(n);
    setReached((r) => Math.max(r, n));
  };

  const reachedWrap = reached >= LAST_STEP;
  // Where this check-in began, worked out once, on the same market histories as `result` so the odds compare fairly.
  const start = useMemo(() => (reachedWrap ? project(before, { skipEarliest: true, today }) : null), [before, reachedWrap, today]);

  const ctx: Ctx = { plan, before, result, update, go, goStep, last, today, advisor };

  const finish = () => {
    finished.current = true;
    const lifeLines = LIFE.filter((l) => life[l.id]?.on).map((l) => `${l.short}: ${life[l.id]?.note.trim() || "yes"}`);
    const text = [...lifeLines, notes.trim()].filter(Boolean).join("\n");
    update((p) => completeReview(p, project(p, { today }), { kind: "check-in", changes: describeChanges(before, p), notes: text }, today));
    clearDraft();
    go("overview");
  };

  const h = health(plan, last, today);
  const lifeCount = LIFE.filter((l) => life[l.id]?.on).length;
  const spend = spendingAdjusted(before, plan);
  const goalsN = goalChanges(before, plan);
  const assumpN = assumptionChanges(before, plan);
  const preset = matchingPreset(plan.assumptions);
  const differ = plan.people.length > 1 ? plan.goals.filter((g) => alignment(g, true) === "differ").length : 0;

  const savingsSummary = !h
    ? money(plan.savings.balance)
    : h.months >= 1 && h.untouched && !sameOk
      ? `${money(plan.savings.balance)}, not updated`
      : h.state === "on"
        ? `${money(plan.savings.balance)}, as planned`
        : `${money(plan.savings.balance)}, ${h.state === "ahead" ? "ahead" : "behind"} ${money(Math.abs(h.diff))}`;

  const steps: (WizardStep & { heading: string; lead: ReactNode })[] = [
    {
      id: "since",
      title: "Since last time",
      summary: last ? `Last: ${dateShort(new Date(last.date))}` : "First check-in",
      heading: last ? "What has moved since last time" : "Your first check-in",
      lead: "A moment to look back before looking forward: what you decided, and how the figures have moved.",
    },
    {
      id: "savings",
      title: "Your savings now",
      summary: savingsSummary,
      heading: "Where your savings stand today",
      lead: "Update the total from your latest statements, then see how it compares with what the plan expected.",
    },
    {
      id: "life",
      title: "Life changes",
      summary: lifeCount > 0 ? `${lifeCount} ${plural(lifeCount, "change", "changes")}` : "Nothing new",
      heading: "What has changed in your lives?",
      lead: "Plans go out of date when life moves. Run through these together; say yes to anything that's true.",
    },
    {
      id: "spending",
      title: "Spending check",
      summary: spend > 0 ? `${spend} adjusted` : "About right",
      heading: "Is the spending still about right?",
      lead: "Costs drift. Check each recurring amount against what you actually spend, and nudge what's off.",
    },
    {
      id: "goals",
      title: "Goals and priorities",
      summary: goalsN > 0 ? `${goalsN} ${plural(goalsN, "change", "changes")}` : differ > 0 ? `${differ} to talk through` : `${plan.goals.length} ${plural(plan.goals.length, "goal", "goals")}`,
      heading: "Are your priorities still the same?",
      lead: plan.people.length > 1 ? "Each of you, say whether every goal is still a need, a want or a wish. Differences are worth a conversation." : "Is every goal still a need, a want or a wish? Add what's new and remove what's gone.",
    },
    {
      id: "assumptions",
      title: "Assumptions and costs",
      summary: assumpN > 0 ? `${assumpN} ${plural(assumpN, "change", "changes")}` : `${preset?.label ?? "Custom"}, no change`,
      heading: "Do the assumptions and costs still look fair?",
      lead: "Fees, tax and the built-in costs are worth a look every time. Returns only if the outlook has changed.",
    },
    {
      id: "wrap",
      title: "Wrap-up",
      heading: "Here's what this check-in did",
      lead: "Look over what changed, take away your to-do list, and pick when to do this again.",
    },
  ];

  const s = steps[step];
  const nextTitle = steps[step + 1]?.title;

  let body: ReactNode;
  switch (step) {
    case 0:
      body = <SinceStep {...ctx} />;
      break;
    case 1:
      body = <SavingsStep {...ctx} sameOk={sameOk} setSameOk={setSameOk} />;
      break;
    case 2:
      body = <LifeStep ctx={ctx} life={life} setLife={setLifeState} />;
      break;
    case 3:
      body = <SpendingStep {...ctx} />;
      break;
    case 4:
      body = <GoalsStep {...ctx} />;
      break;
    case 5:
      body = <AssumptionsStep {...ctx} />;
      break;
    default:
      body = <WrapStep ctx={ctx} start={start} life={life} recs={recs} notes={notes} setNotes={setNotes} />;
  }

  return (
    <div className="ci">
      <Wizard
        title="Check-in"
        intro="A regular review, like the one a good advisor would run with you: update the numbers, notice what changed, decide what to do next. About 10 to 15 minutes, together at one screen. Everything you change is saved as you go."
        steps={steps}
        current={step}
        reached={reached}
        onStep={goStep}
        onExit={() => go("overview")}
        exitLabel="Finish later"
        heading={s.heading}
        lead={s.lead}
        next={step === LAST_STEP ? { label: "Complete check-in", onClick: finish } : { label: `Next: ${nextTitle}`, onClick: () => goStep(step + 1) }}
      >
        {body}
      </Wizard>
      <History history={plan.reviews.history} />
    </div>
  );
}
