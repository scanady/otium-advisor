import { type ReactNode, useState } from "react";
import { Wizard, type WizardStep } from "../components/Wizard";
import { freedomMonth, project, socialSecurityFactor } from "../engine";
import { ageLabel, money, monthLabel, plural, rate } from "../format";
import { nameOf } from "../people";
import { placeholderBirthYear } from "../plan";
import { matchingPreset } from "../presets";
import { completeReview } from "../review";
import type { PageProps } from "./types";
import { clearDraft } from "./decide/checkin/draft";
import { AboutStep } from "./setup/AboutStep";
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
import "./SetupPage.css";

const STEP_COUNT = 9;
const STEP_KEY = "otium-setup-step";

const savedStep = (max: number): number => {
  try {
    const n = Number(localStorage.getItem(STEP_KEY));
    return Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
  } catch {
    return 0;
  }
};

/* ---------------------------------------------------------------- the page */

export function SetupPage({ plan, result, update, levers, recs, go, advisor, today }: PageProps) {
  const [start] = useState(() => ({ plan: structuredClone(plan), rerun: plan.setupDone && !plan.synthetic }));
  const [step, setStep] = useState(() => (plan.synthetic ? 0 : savedStep(STEP_COUNT - 1)));
  const [reached, setReached] = useState(() => (plan.setupDone ? STEP_COUNT - 1 : step));
  const [who, setWho] = useState<"one" | "two">(plan.people.length === 1 ? "one" : "two");
  const [yearText, setYearText] = useState<string[]>(() =>
    plan.people.map((p) => (plan.setupDone || p.birthYear !== placeholderBirthYear(today) || step > 1 ? String(p.birthYear) : "")),
  );
  const [notes, setNotes] = useState("");

  const people = plan.people;
  const couple = people.length > 1;

  const yearOk = (i: number) => birthYearOk(yearText[i] ?? "", today);
  const missing: string[] = [];
  people.forEach((p, i) => {
    if (!p.name.trim()) missing.push(`name ${i}`);
    if (!yearOk(i)) missing.push(`year ${i}`);
  });

  const commitWelcome = () => {
    const n = who === "one" ? 1 : 2;
    if (plan.synthetic) {
      update(() => blankFor(n, today));
      // A check-in half done on the sample compares against the sample, not the plan that replaces it.
      clearDraft();
      setYearText(Array.from({ length: n }, () => ""));
    } else if (people.length !== n) {
      update(n === 1 ? withoutPartner : withPartner);
    }
  };

  const goStep = (i: number) => {
    const next = Math.max(0, Math.min(STEP_COUNT - 1, i));
    // The step list can jump ahead too; About holds the facts the timeline needs, so it can't be left without them.
    if (step === 1 && next > 1 && missing.length > 0) return;
    if (step === 0 && next > 0) commitWelcome();
    setStep(next);
    setReached((r) => Math.max(r, next));
    try {
      localStorage.setItem(STEP_KEY, String(next));
    } catch {
      /* progress is a convenience; the plan itself is saved by update */
    }
  };

  const finish = () => {
    update((p) => completeReview(p, project(p, { today }), { kind: "setup", changes: summaryLines(p, start), notes: notes.trim() }, today));
    try {
      localStorage.removeItem(STEP_KEY);
    } catch {
      /* ignore */
    }
    go("overview");
  };

  const income = plan.income.reduce((sum, s) => sum + (isSocialSecurity(s) ? s.amount * socialSecurityFactor(s.claimAge) : s.payout === "once" ? 0 : s.amount), 0);
  const lumpSums = plan.income.reduce((sum, s) => sum + (isOther(s) && s.payout === "once" ? s.amount : 0), 0);
  const costsOn = plan.baseline.filter((b) => b.enabled).length;
  const preset = matchingPreset(plan.assumptions);

  const steps: WizardStep[] = [
    { id: "welcome", title: "Welcome", summary: couple ? "The two of you" : "Just you" },
    { id: "about", title: "About you", summary: people.map((p, i) => nameOf(p, i)).join(" & ") },
    { id: "freedom", title: "Your freedom", summary: `${people.map((p) => ageLabel(p.retireAge)).join(" & ")} · ${monthLabel(freedomMonth(plan))}` },
    { id: "goals", title: "What freedom holds", summary: `${plan.goals.length} ${plural(plan.goals.length, "goal", "goals")}` },
    { id: "money", title: "Assets", summary: `${money(plan.savings.balance)} + ${money(plan.savings.monthlyContribution)}/mo` },
    {
      id: "income",
      title: "Income",
      summary:
        income > 0 || lumpSums > 0
          ? [income > 0 && `${money(income)} a year`, lumpSums > 0 && `${money(lumpSums)} lump sum`].filter(Boolean).join(" + ")
          : "None counted yet",
    },
    { id: "costs", title: "Costs you might not list", summary: `${costsOn} of ${plan.baseline.length} included` },
    { id: "caution", title: "How cautious to be", summary: `${preset?.label ?? "Custom"} · ${rate(plan.assumptions.withdrawalTax)} tax` },
    { id: "plan", title: "Your plan" },
  ];


  const body: { heading: string; lead: ReactNode; content: ReactNode; next: string; disabled?: boolean } = (() => {
    switch (step) {
      case 0:
        return {
          heading: "Let's set up your plan",
          lead: "A good first meeting with a planner covers who you are, what you want, and what you have. This is that conversation, at your own pace.",
          content: <WelcomeStep plan={plan} who={who} setWho={setWho} />,
          next: plan.synthetic ? "Start" : "Continue",
        };
      case 1:
        return {
          heading: couple ? "Tell us about each of you" : "Tell us about you",
          lead: "Names and birthdays set the timeline: when freedom can start, when Medicare begins at 65, when Social Security can begin.",
          content: <AboutStep plan={plan} update={update} today={today} yearText={yearText} setYearText={setYearText} yearOk={yearOk} missing={missing} />,
          next: "Next",
          disabled: missing.length > 0,
        };
      case 2:
        return {
          heading: "What does freedom look like?",
          lead: couple ? "Before any numbers, each of you in your own words. Then agree on when it starts." : "Before any numbers, in your own words. Then choose when it starts.",
          content: <FreedomStep plan={plan} update={update} />,
          next: "Next",
        };
      case 3:
        return {
          heading: "What should freedom hold?",
          lead: "Pick what belongs in your freedom and give each a rough cost in today's dollars; you can refine any of it later.",
          content: <GoalsStep plan={plan} update={update} />,
          next: "Next",
        };
      case 4:
        return {
          heading: "Assets",
          lead: "Round numbers from your most recent statements are enough.",
          content: <MoneyStep plan={plan} update={update} />,
          next: "Next",
        };
      case 5:
        return {
          heading: "Income",
          lead: "Money that arrives in freedom without touching your savings: Social Security first, then anything else.",
          content: <IncomeStep plan={plan} update={update} />,
          next: "Next",
        };
      case 6:
        return {
          heading: "Costs you might not list",
          lead: "Nearly every household faces these in freedom, listed or not. They are already in your plan so the numbers aren't too rosy. Keep them as they are unless you know better.",
          content: <CostsStep plan={plan} result={result} update={update} />,
          next: "Next",
        };
      case 7:
        return {
          heading: "How cautious should the plan be?",
          lead: "Nobody knows what markets will do. These choices decide how much cushion the plan assumes.",
          content: <CautionStep plan={plan} result={result} update={update} />,
          next: "Next",
        };
      default:
        return {
          heading: "Here's your plan",
          lead: couple ? "This is where the two of you stand today. Look it over together before you finish." : "This is where you stand today. Look it over before you finish.",
          content: <PlanStep plan={plan} result={result} levers={levers} recs={recs} update={update} go={go} advisor={advisor} today={today} notes={notes} setNotes={setNotes} />,
          next: "Finish setup",
        };
    }
  })();

  return (
    <Wizard
      title="Set up your plan"
      intro="About 20 minutes, best done together at one screen. Everything saves as you go, so you can stop and pick it up later."
      steps={steps}
      current={step}
      reached={reached}
      onStep={goStep}
      onExit={() => go("overview")}
      exitLabel="Finish later"
      heading={body.heading}
      lead={body.lead}
      next={{ label: body.next, onClick: () => (step === STEP_COUNT - 1 ? finish() : goStep(step + 1)), disabled: body.disabled }}
    >
      {body.content}
    </Wizard>
  );
}
