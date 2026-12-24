import { type ReactNode, useEffect, useState } from "react";
import { Wizard, type WizardStep } from "@kumiren/ui/Wizard";
import { freedomMonth, project, socialSecurityFactor } from "@kumiren/engine";
import { ageLabel, money, monthLabel, percent, plural } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { hasPricedGoal, isBlankPlan, placeholderBirthYear, type Plan } from "@kumiren/engine/plan";
import { matchingPreset } from "../presets";
import { completeReview } from "../review";
import { decideAt } from "../routes";
import type { PageProps } from "./types";
import { clearDraft } from "./decide/checkin/draft";
import { useDraft } from "../drafts";
import { AboutStep, missingWords } from "./setup/AboutStep";
import { CautionStep } from "./setup/CautionStep";
import { CostsStep } from "./setup/CostsStep";
import { FreedomStep } from "./setup/FreedomStep";
import { GoalsStep } from "./setup/GoalsStep";
import { IncomeStep } from "./setup/IncomeStep";
import { MoneyStep } from "./setup/MoneyStep";
import { PlanStep } from "./setup/PlanStep";
import { WelcomeStep } from "./setup/WelcomeStep";
import { blankFor, summaryLines, withPartner, withoutPartner } from "./setup/plan-edits";
import { birthYearOk, isOther, isSocialSecurity } from "./setup/shared";
import { SETUP_STEPS, rememberStep, setupStepIndex } from "./setup/steps";
import "./SetupPage.css";

const STEP_COUNT = SETUP_STEPS.length;

/* ---------------------------------------------------------------- the page */

/** Assets owned today, not ones a goal buys later. */
const ownedNow = (plan: Plan) => plan.assets.filter((a) => a.purchaseGoal === null).length;

export function SetupPage({ plan, result, update, agenda, agendaReady, go, advisor, today, section, openWhatIf }: PageProps) {
  const [start] = useState(() => ({ plan: structuredClone(plan), rerun: plan.setupDone && !plan.synthetic }));
  // The step is in the address (`#/setup/about`), so Back and Forward move between steps. It opens where the address says, else where it was left.
  const requested = Math.max(0, setupStepIndex(section));
  const [opened] = useState(() => (plan.synthetic ? 0 : requested));
  const [reached, setReached] = useState(() => (plan.setupDone ? STEP_COUNT - 1 : opened));
  const [who, setWho] = useState<"one" | "two">(plan.people.length === 1 ? "one" : "two");
  const [yearText, setYearText] = useState<string[]>(() =>
    plan.people.map((p) => (plan.setupDone || p.birthYear !== placeholderBirthYear(today) || opened > 1 ? String(p.birthYear) : "")),
  );
  // The note for the session record is typed before it is saved with "Finish setup": kept in this browser until then.
  const noteDraft = useDraft("setup-notes", "", { place: "your setup notes", at: "setup", same: (text) => text === "" });
  const notes = noteDraft.value;

  const people = plan.people;
  const couple = people.length > 1;

  const yearOk = (i: number) => birthYearOk(yearText[i] ?? "", today);
  const missing: string[] = [];
  people.forEach((p, i) => {
    if (!p.name.trim()) missing.push(`name ${i}`);
    if (!yearOk(i)) missing.push(`year ${i}`);
  });

  // The sample household starts at the welcome; About holds the facts the timeline needs, so later steps wait for them.
  const step = plan.synthetic ? 0 : requested > 1 && missing.length > 0 ? 1 : requested;
  useEffect(() => {
    setReached((r) => Math.max(r, step));
    rememberStep(step);
    // An address that asked for a step it can't open yet is corrected in place.
    const want = `#/setup/${SETUP_STEPS[step].id}`;
    if (location.hash !== want) history.replaceState(history.state, "", want);
  }, [step]);

  const commitWelcome = () => {
    const n = who === "one" ? 1 : 2;
    if (plan.synthetic) {
      update(() => blankFor(n, today));
      // A check-in half done on the sample compares against the sample, not the plan that replaces it.
      clearDraft();
      setYearText(Array.from({ length: n }, () => ""));
    } else if (people.length !== n) {
      update(n === 1 ? withoutPartner : withPartner, n === 1 ? { undo: `Removed ${nameOf(people[1], 1)} from the plan` } : undefined);
    }
  };

  const goStep = (i: number) => {
    const next = Math.max(0, Math.min(STEP_COUNT - 1, i));
    if (next === step) return;
    // The step list can jump ahead too; About holds the facts the timeline needs, so it can't be left without them.
    if (step === 1 && next > 1 && missing.length > 0) return;
    if (step === 3 && next > 3 && !hasPricedGoal(plan)) return;
    if (step === 0 && next > 0) commitWelcome();
    go("setup", SETUP_STEPS[next].id);
  };

  const finish = () => {
    update((p) => completeReview(p, project(p, { today }), { kind: "setup", changes: summaryLines(p, start), notes: notes.trim() }, today), { undo: "Your plan is saved" });
    noteDraft.commit();
    rememberStep(null);
    // Land on the one thing to look at first, the same one the reveal pointed to; Overview when there is none yet.
    const first = agendaReady ? agenda.first : null;
    if (first) go("decide", decideAt.item(first.id));
    else go("overview");
    // The page we were on is gone: focus the new page's first heading once it is there.
    let tries = 0;
    const focusHeading = () => {
      const h = document.querySelector<HTMLElement>("#main h1");
      if (h && !location.hash.startsWith("#/setup")) h.focus({ preventScroll: true });
      else if (tries++ < 40) setTimeout(focusHeading, 50);
    };
    setTimeout(focusHeading, 0);
  };

  const income = plan.income.reduce((sum, s) => sum + (isSocialSecurity(s) ? s.amount * socialSecurityFactor(s.claimAge) : s.payout === "once" ? 0 : s.amount), 0);
  const lumpSums = plan.income.reduce((sum, s) => sum + (isOther(s) && s.payout === "once" ? s.amount : 0), 0);
  const costsOn = plan.baseline.filter((b) => b.enabled).length;
  const preset = matchingPreset(plan.assumptions);

  const summaries: (string | undefined)[] = [
    couple ? "The two of you" : "Just you",
    people.map((p, i) => nameOf(p, i)).join(" & "),
    `${monthLabel(freedomMonth(plan))}. ${couple ? people.map((p, i) => `${nameOf(p, i)} stops at ${ageLabel(p.retireAge)}`).join(", ") : `You stop at ${ageLabel(people[0].retireAge)}`}`,
    `${plan.goals.length} ${plural(plan.goals.length, "goal", "goals")}`,
    `${money(plan.savings.balance)} invested + ${money(plan.savings.monthlyContribution)}/mo${ownedNow(plan) > 0 ? ` · ${ownedNow(plan)} ${plural(ownedNow(plan), "asset", "assets")} owned` : ""}`,
    income > 0 || lumpSums > 0 ? [income > 0 && `${money(income)} a year once it all starts`, lumpSums > 0 && `${money(lumpSums)} lump sum`].filter(Boolean).join(" + ") : "No freedom income yet",
    `${costsOn} of ${plan.baseline.length} included`,
    `${preset?.label ?? "Custom"} · ${percent(plan.assumptions.withdrawalTax)} tax`,
    undefined,
  ];
  const steps: WizardStep[] = SETUP_STEPS.map((s, i) => ({ id: s.id, title: s.title, summary: summaries[i] }));

  const nextLabel = step < STEP_COUNT - 1 ? `Next: ${SETUP_STEPS[step + 1].title}` : "Finish setup";
  const body: { heading: string; lead: ReactNode; content: ReactNode; next: string; disabled?: boolean; reason?: string } = (() => {
    switch (step) {
      case 0:
        return {
          heading: "Let's set up your plan",
          lead: "A good first meeting with a planner covers who you are, what you want, and what you have. This is that conversation, at your own pace.",
          content: <WelcomeStep plan={plan} who={who} setWho={setWho} />,
          next: plan.synthetic || isBlankPlan(plan) ? "Start setting up" : "Continue setting up",
        };
      case 1:
        return {
          heading: couple ? "Who are the two of you?" : "Who are you?",
          lead: "Names and birthdays set the timeline: when freedom can start, when Medicare begins at 65, when Social Security can begin.",
          content: <AboutStep plan={plan} update={update} today={today} yearText={yearText} setYearText={setYearText} yearOk={yearOk} />,
          next: nextLabel,
          disabled: missing.length > 0,
          reason: missing.length > 0 ? `To continue, ${missingWords(people, missing)}.` : undefined,
        };
      case 2:
        return {
          heading: "What does freedom look like?",
          lead: couple ? "Before any numbers, each of you in your own words. Then agree on when it starts." : "Before any numbers, in your own words. Then choose when it starts.",
          content: <FreedomStep plan={plan} update={update} />,
          next: nextLabel,
        };
      case 3:
        return {
          heading: "What should freedom hold?",
          lead: "Pick what belongs in your freedom and give each a rough cost in today's dollars; you can refine any of it later.",
          content: <GoalsStep plan={plan} update={update} />,
          next: nextLabel,
          disabled: !hasPricedGoal(plan),
          reason: "To continue, give at least one goal a cost: the plan can't tell what freedom costs without one.",
        };
      case 4:
        return {
          heading: "What do you have?",
          lead: "Round numbers from your most recent statements are enough.",
          content: <MoneyStep plan={plan} update={update} />,
          next: nextLabel,
        };
      case 5:
        return {
          heading: "What money will come in?",
          lead: "Money that arrives in freedom without touching your savings: Social Security first, then anything else.",
          content: <IncomeStep plan={plan} update={update} />,
          next: nextLabel,
        };
      case 6:
        return {
          heading: "What might you forget to count?",
          lead: "Costs nearly every household has in freedom, listed or not. They are already in your plan so the numbers aren't too rosy. Keep them as they are unless you know better.",
          content: <CostsStep plan={plan} result={result} update={update} />,
          next: nextLabel,
        };
      case 7:
        return {
          heading: "How cautious should the plan be?",
          lead: "Nobody knows what markets will do. These choices decide how much cushion the plan assumes.",
          content: <CautionStep plan={plan} result={result} update={update} />,
          next: nextLabel,
        };
      default:
        return {
          heading: "Here's your plan",
          lead: couple ? "This is where the two of you stand today. Look it over together before you finish." : "This is where you stand today. Look it over before you finish.",
          content: <PlanStep plan={plan} result={result} agenda={agenda} agendaReady={agendaReady} update={update} advisor={advisor} today={today} openWhatIf={openWhatIf} notes={notes} setNotes={noteDraft.set} />,
          next: "Finish setup",
        };
    }
  })();

  return (
    <Wizard
      title="Set up"
      intro={step === 0 ? "About 20 minutes, best done together at one screen. Everything saves as you go, so you can stop and pick it up later." : undefined}
      steps={steps}
      current={step}
      reached={reached}
      onStep={goStep}
      onExit={() => go("overview")}
      exitLabel="Finish later"
      heading={body.heading}
      lead={body.lead}
      next={{ label: body.next, onClick: () => (step === STEP_COUNT - 1 ? finish() : goStep(step + 1)), disabled: body.disabled, reason: body.reason }}
    >
      {body.content}
    </Wizard>
  );
}
