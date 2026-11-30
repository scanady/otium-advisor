import {
  Building2,
  Car,
  Clock,
  GraduationCap,
  Gift,
  HandHeart,
  HeartPulse,
  Home,
  ListChecks,
  Lock,
  MessageCircle,
  Plane,
  Plus,
  ShoppingBasket,
  Sparkles,
  Stethoscope,
  Tent,
  Trash2,
  Umbrella,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Gauge, Ring } from "../components/viz";
import { AnnualAmount, Field, NumberField, Segmented, Slider, WhenPicker } from "../components/fields";
import { Wizard, type WizardStep } from "../components/Wizard";
import { describeChanges } from "../changes";
import { ageAt, monthAtAge, monthOf, project, socialSecurityFactor, type Result } from "../engine";
import { ageLabel, duration, money, moneyShort, monthLabel, monthLabelLong, percent, points } from "../format";
import { oddsSentence } from "../narrative";
import {
  ASSUMPTION_PRESETS,
  BASELINE_INFO,
  BASELINE_ORDER,
  DEFAULT_FEES,
  GOAL_TEMPLATES,
  PRIORITIES,
  PRIORITY_HINT,
  PRIORITY_LABEL,
  blankPlan,
  defaultBaseline,
  newId,
  type Assumptions,
  type BaselineCost,
  type BaselineId,
  type Goal,
  type GoalTemplate,
  type IncomeStream,
  type LegacyMode,
  type Person,
  type PersonIndex,
  type Plan,
  type Priority,
  type Until,
  type Vote,
  type When,
} from "../plan";
import { completeReview } from "../review";
import type { PageProps, UpdatePlan } from "./types";
import "./SetupPage.css";

const STEP_COUNT = 9;
const STEP_KEY = "haus-setup-step";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const THIS_YEAR = new Date().getFullYear();
/** The year `blankPlan()` puts everyone in; a birth year is only "given" once someone types it. */
const PLACEHOLDER_YEAR = THIS_YEAR - 45;
const MIN_BIRTH_YEAR = 1920;
const MAX_BIRTH_YEAR = THIS_YEAR - 18;
const FUND_FEES = 0.0015;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();
const nameOf = (p: Person, i: number) => p.name.trim() || `Person ${i + 1}`;
const leadOf = (p: Plan) => p.people[p.freedom.person] ?? p.people[0];
/** "1.5%", "0.25%": up to two decimals. */
const pct2 = (n: number) => `${Math.round(n * 10000) / 100}%`;

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
type OtherIncome = Extract<IncomeStream, { kind: "other" }>;
const isSocialSecurity = (s: IncomeStream): s is SocialSecurity => s.kind === "social-security";
const isOther = (s: IncomeStream): s is OtherIncome => s.kind === "other";

/* ---------------------------------------------------------------- plan edits */

/** A blank plan for one or two people, with no names yet. */
function blankFor(n: 1 | 2): Plan {
  const b = blankPlan();
  const people = b.people.slice(0, n).map((p) => ({ ...p, name: "", birthYear: PLACEHOLDER_YEAR }));
  return {
    ...b,
    people,
    goals: b.goals.map((g) => ({ ...g, votes: people.map(() => null) })),
    freedom: { person: 0, age: 59.5 },
    legacy: { mode: "target", target: 250_000 },
  };
}

function withPartner(p: Plan): Plan {
  if (p.people.length > 1) return p;
  const first = p.people[0];
  return {
    ...p,
    people: [...p.people, { name: "", birthYear: first.birthYear, birthMonth: first.birthMonth, lifeExpectancy: first.lifeExpectancy, vision: "" }],
    goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
  };
}

const demote = <T extends When | Until>(w: T): T => (w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w);

function withoutPartner(p: Plan): Plan {
  if (p.people.length < 2) return p;
  return {
    ...p,
    people: p.people.slice(0, 1),
    freedom: { ...p.freedom, person: 0 },
    goals: p.goals.map((g) => ({ ...g, votes: g.votes.slice(0, 1), start: demote(g.start), end: demote(g.end) })),
    income: p.income
      .filter((s) => !(isSocialSecurity(s) && s.person === 1))
      .map((s) => (isOther(s) ? { ...s, start: demote(s.start), end: demote(s.end) } : s)),
  };
}

const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;
const matchingPreset = (a: Assumptions) => ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => Math.abs(p.values[k] - a[k]) < 1e-9));

/** What the plan holds, for the step list and for the review record. */
function summaryLines(p: Plan, start: { plan: Plan; rerun: boolean }): string[] {
  if (start.rerun) {
    const changes = describeChanges(start.plan, p);
    return changes.length > 0 ? changes : ["Went through every step; nothing changed."];
  }
  const lines = [p.people.length === 1 ? "1 person" : "2 people"];
  lines.push(`${p.goals.length} ${plural(p.goals.length, "goal", "goals")}`);
  lines.push(`Freedom at ${ageLabel(p.freedom.age)}`);
  lines.push(`${moneyShort(p.savings.balance)} invested`);
  lines.push(`Saving ${money(p.savings.monthlyContribution)} a month`);
  const ss = p.income.filter((s) => isSocialSecurity(s) && s.amount > 0).length;
  if (ss > 0) lines.push(`Social Security for ${ss === 1 ? "1 person" : `${ss} people`}`);
  const other = p.income.filter(isOther).length;
  if (other > 0) lines.push(`${other} other ${plural(other, "income", "incomes")}`);
  const on = p.baseline.filter((b) => b.enabled).length;
  lines.push(`${on} of ${p.baseline.length} built-in costs included`);
  lines.push(`${matchingPreset(p.assumptions)?.label ?? "Custom"} assumptions, ${pct2(p.assumptions.withdrawalTax)} tax on withdrawals`);
  return lines;
}

/* ---------------------------------------------------------------- bits */

function Avatar({ i, name, size }: { i: number; name: string; size?: "sm" }) {
  return (
    <span className={`su-avatar su-avatar--${i}${size ? ` su-avatar--${size}` : ""}`} aria-hidden>
      {initial(name, i)}
    </span>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <span className="su-switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="su-switch__track" aria-hidden />
    </span>
  );
}

/** A labelled control that is not a single input (so no wrapping <label>). */
function Q({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <span className="field__control">{children}</span>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

const savedStep = (max: number): number => {
  try {
    const n = Number(localStorage.getItem(STEP_KEY));
    return Number.isInteger(n) && n >= 0 && n <= max ? n : 0;
  } catch {
    return 0;
  }
};

/* ---------------------------------------------------------------- the page */

export function SetupPage({ plan, result, update, levers, recs, go }: PageProps) {
  const [start] = useState(() => ({ plan: structuredClone(plan), rerun: plan.setupDone && !plan.synthetic }));
  const [step, setStep] = useState(() => (plan.synthetic ? 0 : savedStep(STEP_COUNT - 1)));
  const [reached, setReached] = useState(() => (plan.setupDone ? STEP_COUNT - 1 : step));
  const [who, setWho] = useState<"one" | "two">(plan.people.length === 1 ? "one" : "two");
  const [yearText, setYearText] = useState<string[]>(() =>
    plan.people.map((p) => (plan.setupDone || p.birthYear !== PLACEHOLDER_YEAR || step > 1 ? String(p.birthYear) : "")),
  );
  const [notes, setNotes] = useState("");

  const people = plan.people;
  const couple = people.length > 1;
  const lead = leadOf(plan);

  const yearOk = (i: number) => {
    const t = yearText[i] ?? "";
    return /^\d{4}$/.test(t) && Number(t) >= MIN_BIRTH_YEAR && Number(t) <= MAX_BIRTH_YEAR;
  };
  const missing: string[] = [];
  people.forEach((p, i) => {
    if (!p.name.trim()) missing.push(`name ${i}`);
    if (!yearOk(i)) missing.push(`year ${i}`);
  });

  const commitWelcome = () => {
    const n = who === "one" ? 1 : 2;
    if (plan.synthetic) {
      update(() => blankFor(n));
      setYearText(Array.from({ length: n }, () => ""));
    } else if (people.length !== n) {
      update(n === 1 ? withoutPartner : withPartner);
    }
  };

  const goStep = (i: number) => {
    const next = Math.max(0, Math.min(STEP_COUNT - 1, i));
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
    update((p) => completeReview(p, project(p), { kind: "setup", changes: summaryLines(p, start), notes: notes.trim() }));
    try {
      localStorage.removeItem(STEP_KEY);
    } catch {
      /* ignore */
    }
    go("overview");
  };

  const income = plan.income.reduce((sum, s) => sum + (isSocialSecurity(s) ? s.amount * socialSecurityFactor(s.claimAge) : s.amount), 0);
  const costsOn = plan.baseline.filter((b) => b.enabled).length;
  const preset = matchingPreset(plan.assumptions);

  const steps: WizardStep[] = [
    { id: "welcome", title: "Welcome", summary: couple ? "The two of you" : "Just you" },
    { id: "about", title: "About you", summary: people.map((p, i) => nameOf(p, i)).join(" & ") },
    { id: "freedom", title: "Your freedom", summary: `${ageLabel(plan.freedom.age)} · ${monthLabel(monthAtAge(lead, plan.freedom.age))}` },
    { id: "goals", title: "What freedom holds", summary: `${plan.goals.length} ${plural(plan.goals.length, "goal", "goals")}` },
    { id: "money", title: "What you have", summary: `${moneyShort(plan.savings.balance)} + ${money(plan.savings.monthlyContribution)}/mo` },
    {
      id: "income",
      title: "What comes in",
      summary: income > 0 ? `${moneyShort(income)} a year` : "None counted yet",
    },
    { id: "costs", title: "Costs you might not list", summary: `${costsOn} of ${plan.baseline.length} included` },
    { id: "caution", title: "How cautious to be", summary: `${preset?.label ?? "Custom"} · ${pct2(plan.assumptions.withdrawalTax)} tax` },
    { id: "plan", title: "Your plan" },
  ];

  const showAside = step >= 3 && step <= 7;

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
          content: <AboutStep plan={plan} update={update} yearText={yearText} setYearText={setYearText} yearOk={yearOk} missing={missing} />,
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
          heading: "What you have today",
          lead: "Round numbers from your most recent statements are enough.",
          content: <MoneyStep plan={plan} update={update} />,
          next: "Next",
        };
      case 5:
        return {
          heading: "What comes in",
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
          content: <PlanStep plan={plan} result={result} levers={levers} recs={recs} update={update} notes={notes} setNotes={setNotes} />,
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
      aside={showAside ? <Destination plan={plan} result={result} /> : undefined}
      next={{ label: body.next, onClick: () => (step === STEP_COUNT - 1 ? finish() : goStep(step + 1)), disabled: body.disabled }}
    >
      {body.content}
    </Wizard>
  );
}

/* ---------------------------------------------------------------- the live destination */

function Destination({ plan, result: r }: { plan: Plan; result: Result }) {
  const t = r.timeline;
  const enough = plan.goals.some((g) => g.amount > 0);
  const away = t.freedom - t.start;
  const lasts = Number.isFinite(r.odds.lasts) ? r.odds.lasts : null;
  return (
    <section className="su-dest" aria-label="Your destination so far">
      <svg className="su-dest__ridges" viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden>
        <path d="M0 52 L40 30 L75 44 L120 18 L165 40 L205 24 L250 46 L300 28 L300 80 L0 80Z" fill="rgb(255 255 255 / 0.12)" />
        <path d="M0 66 L50 52 L100 62 L150 44 L200 60 L250 48 L300 58 L300 80 L0 80Z" fill="rgb(255 255 255 / 0.18)" />
      </svg>
      <h3 className="su-dest__title">Freedom in {monthLabelLong(t.freedom)}</h3>
      <p className="su-dest__sub">
        {plan.people.map((p, i) => `${nameOf(p, i)} ${ageLabel(ageAt(p, t.freedom))}`).join(" · ")}
        {away > 0 && <> · {duration(away)} away</>}
      </p>
      {enough ? (
        <div className="su-dest__body">
          <Ring value={Math.max(0, r.fundedRatio)} size={92} stroke={9} className="su-ring">
            <span className="su-ring__pct">{percent(Math.max(0, Math.min(r.fundedRatio, 9.99)))}</span>
            <span className="su-ring__label">funded</span>
          </Ring>
          <div className="su-dest__facts">
            {lasts !== null && (
              <p>
                <b>{percent(lasts)}</b> chance the money lasts
              </p>
            )}
            <p>{r.gap <= 0 ? <>Fully funded, <b>{moneyShort(-r.gap)}</b> to spare.</> : <><b>{moneyShort(r.gap)}</b> short of the {moneyShort(r.requirement.nestEgg)} it takes.</>}</p>
          </div>
        </div>
      ) : (
        <p className="su-dest__wait">Put a cost on what freedom holds and this fills in: how far along you are and whether the money lasts.</p>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- 1. welcome */

function WelcomeStep({ plan, who, setWho }: { plan: Plan; who: "one" | "two"; setWho: (w: "one" | "two") => void }) {
  const facts: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: Lock, title: "Private", text: "Everything you type stays on this computer. No account, no cloud, no AI." },
    { icon: Users, title: "Best together", text: "Sit side by side and take turns. Each of you answers in your own words; where you see things differently, talk it through." },
    { icon: Clock, title: "About 20 minutes", text: "Stop any time. Your answers are saved as you go and this picks up where you left off." },
    { icon: ListChecks, title: "Nine short steps", text: "Who you are, what freedom looks like and costs, what you have, what comes in, how cautious to be. Then your plan." },
  ];
  const resuming = !plan.synthetic && !plan.setupDone;
  return (
    <>
      <ul className="su-facts">
        {facts.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <span className="su-facts__icon" aria-hidden>
              <Icon size={19} strokeWidth={1.75} />
            </span>
            <div>
              <b>{title}</b>
              <span>{text}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="su-group">
        <h3 className="su-h3">Who is this plan for?</h3>
        <div className="su-choices su-choices--2" role="radiogroup" aria-label="Who is this plan for?">
          {(
            [
              { value: "one", label: "Just me", icon: User, text: "One person's plan." },
              { value: "two", label: "The two of us", icon: Users, text: "A couple, planning together." },
            ] as const
          ).map(({ value, label, icon: Icon, text }) => (
            <button key={value} type="button" role="radio" aria-checked={who === value} className="su-choice" onClick={() => setWho(value)}>
              <span className="su-choice__icon" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <span className="su-choice__text">
                <b>{label}</b>
                <span>{text}</span>
              </span>
              <i className="su-dot" aria-hidden />
            </button>
          ))}
        </div>
      </div>

      {plan.synthetic ? (
        <p className="su-notice su-notice--amber" role="note">
          <b>You're looking at a sample household right now.</b> Starting clears it and begins a blank plan for {who === "one" ? "you" : "the two of you"}. Nothing of yours is lost; the
          sample is made up.
        </p>
      ) : resuming ? (
        <p className="su-notice" role="note">
          <b>Welcome back.</b> What you entered earlier is still here. Carry on from where you left off.
        </p>
      ) : (
        <p className="su-notice" role="note">
          <b>You already have a plan.</b> Every step is filled in from it, so you can walk through and update what has changed. Nothing is cleared.
        </p>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- 2. about you */

function AboutStep({
  plan,
  update,
  yearText,
  setYearText,
  yearOk,
  missing,
}: {
  plan: Plan;
  update: UpdatePlan;
  yearText: string[];
  setYearText: (f: (t: string[]) => string[]) => void;
  yearOk: (i: number) => boolean;
  missing: string[];
}) {
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const setPerson = (i: number, patch: Partial<Person>) => update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const couple = plan.people.length > 1;
  const blur = (key: string) => setSeen((s) => ({ ...s, [key]: true }));
  return (
    <>
      <div className="su-people">
        {plan.people.map((person, i) => (
          <fieldset key={i} className="su-group su-person">
            <legend className="sr-only">Person {i + 1}</legend>
            <div className="su-person__head">
              <Avatar i={i} name={person.name} />
              <b>{person.name.trim() || (couple ? `Person ${i + 1}` : "You")}</b>
            </div>
            <Field label="First name">
              <input
                className="text-input"
                value={person.name}
                autoComplete="given-name"
                aria-invalid={seen[`n${i}`] && !person.name.trim() ? true : undefined}
                onBlur={() => blur(`n${i}`)}
                onChange={(e) => setPerson(i, { name: e.target.value })}
              />
            </Field>
            {seen[`n${i}`] && !person.name.trim() && <p className="su-hint">Add a name so the plan can talk to you by it.</p>}
            <div className="su-row">
              <Field label="Born, month">
                <select value={person.birthMonth} onChange={(e) => setPerson(i, { birthMonth: Number(e.target.value) })}>
                  {MONTHS.map((m, k) => (
                    <option key={m} value={k + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Born, year">
                <input
                  className="text-input su-year"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="1980"
                  value={yearText[i] ?? ""}
                  aria-invalid={seen[`y${i}`] && !yearOk(i) ? true : undefined}
                  onBlur={() => blur(`y${i}`)}
                  onChange={(e) => {
                    const t = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setYearText((all) => Array.from({ length: plan.people.length }, (_, k) => (k === i ? t : (all[k] ?? ""))));
                    const y = Number(t);
                    if (t.length === 4 && y >= MIN_BIRTH_YEAR && y <= MAX_BIRTH_YEAR) setPerson(i, { birthYear: y });
                  }}
                />
              </Field>
            </div>
            {seen[`y${i}`] && !yearOk(i) && <p className="su-hint">Enter a four-digit year, such as 1981.</p>}
            <Field
              label="Plan through age"
              hint="Plan past the average lifespan. Running out at 85 hurts far more than having money left at 95. Most people use 90 to 95."
            >
              <NumberField label={`${nameOf(person, i)} plan-through age`} value={person.lifeExpectancy} min={60} max={120} width="5rem" onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
            </Field>
          </fieldset>
        ))}
      </div>
      {missing.length > 0 && (
        <p className="su-need" role="status">
          {couple ? "To continue, add a name and a four-digit birth year for each of you." : "To continue, add your name and a four-digit birth year."}
        </p>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- 3. freedom */

const PROMPTS = [
  { label: "Where are you?", phrase: "I wake up in " },
  { label: "Who's there?", phrase: "The people around me are " },
  { label: "What does a Tuesday look like?", phrase: "A regular Tuesday looks like " },
];

function FreedomStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const { people } = plan;
  const couple = people.length > 1;
  const lead = leadOf(plan);
  const month = monthAtAge(lead, plan.freedom.age);
  const now = new Date();
  const away = month - monthOf(now.getFullYear(), now.getMonth() + 1);

  const setVision = (i: number, vision: string) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, vision } : q)) }));
  const insert = (i: number, phrase: string) => {
    const base = people[i].vision.trimEnd();
    const next = base ? `${base} ${phrase}` : phrase;
    setVision(i, next);
    requestAnimationFrame(() => {
      const el = refs.current[i];
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  /** Switching whose age counts keeps the same calendar date. */
  const setLead = (person: PersonIndex) =>
    update((p) => {
      const date = monthAtAge(leadOf(p), p.freedom.age);
      const age = Math.round(ageAt(p.people[person], date) * 4) / 4;
      return { ...p, freedom: { person, age: Math.min(70, Math.max(50, age)) } };
    });
  const setAge = (age: number) => update((p) => ({ ...p, freedom: { ...p.freedom, age } }));

  return (
    <>
      <div className="su-people">
        {people.map((person, i) => (
          <div key={i} className="su-group su-vision">
            <label className="su-vision__head" htmlFor={`su-vision-${i}`}>
              <Avatar i={i} name={person.name} />
              <b>{couple ? `${nameOf(person, i)}'s freedom` : "Your freedom"}</b>
            </label>
            <textarea
              id={`su-vision-${i}`}
              ref={(el) => {
                refs.current[i] = el;
              }}
              rows={5}
              value={person.vision}
              placeholder="Where are you? Who's there? What does an ordinary day feel like?"
              onChange={(e) => setVision(i, e.target.value)}
            />
            <div className="su-chips" role="group" aria-label={`Prompts for ${nameOf(person, i)}`}>
              {PROMPTS.map((pr) => (
                <button key={pr.label} type="button" className="su-chip" onClick={() => insert(i, pr.phrase)}>
                  {pr.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {couple && <p className="note">Write these separately, then read them to each other. The differences are the useful part.</p>}

      <div className="su-group su-when">
        <h3 className="su-h3">When does freedom start?</h3>
        {couple && (
          <Q label="Count by whose age">
            <Segmented
              label="Count by whose age"
              value={String(plan.freedom.person)}
              options={people.map((p, i) => ({ value: String(i), label: nameOf(p, i) }))}
              onChange={(v) => setLead(Number(v) as PersonIndex)}
            />
          </Q>
        )}
        <Slider label={`${nameOf(lead, plan.freedom.person)}'s age at freedom`} value={plan.freedom.age} min={50} max={70} step={0.25} onChange={setAge} format={(n) => `age ${ageLabel(n)}`} />
        <div className="su-when__out" aria-live="polite">
          <div>
            <b className="su-when__date">{monthLabelLong(month)}</b>
            <span className="su-when__away">{away > 0 ? `${duration(away)} from now` : "already here"}</span>
          </div>
          <ul className="su-ages">
            {people.map((p, i) => (
              <li key={i}>
                <Avatar i={i} name={p.name} size="sm" />
                {nameOf(p, i)} <b>{ageLabel(ageAt(p, month))}</b>
              </li>
            ))}
          </ul>
        </div>
        <p className="note">
          {plan.freedom.age < 59.5
            ? "Before 59½, most retirement accounts charge a 10% penalty on withdrawals, so early years usually run on money outside them. Health insurance until Medicare at 65 is also yours to pay."
            : plan.freedom.age < 65
              ? "From 59½ you can use most retirement accounts without the 10% early-withdrawal penalty. Until Medicare starts at 65, health insurance is still yours to pay."
              : "Medicare covers health care from 65, and Social Security can already be claimed. The earlier steps' penalties and gaps don't apply."}
        </p>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- 4. goals */

const TEMPLATE_ICON: Record<string, LucideIcon> = {
  "Everyday living": ShoppingBasket,
  "Home upkeep": Home,
  "Second home purchase": Building2,
  "Second home upkeep": Wrench,
  "Big trips": Plane,
  "Small trips": Tent,
  "Car every 8 years": Car,
  "Help with education": GraduationCap,
  "Gifts to family": Gift,
  "Charitable giving": HandHeart,
  "Something else": Sparkles,
};

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] }));
const VOTE_OPTIONS: { value: Vote; label: string; title: string }[] = [
  ...PRIORITIES.map((p) => ({ value: p as Vote, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] })),
  { value: "skip", label: "Skip", title: "Leave this out of the plan" },
];
const RANK: Record<Priority, number> = { need: 2, want: 1, wish: 0 };

/** The household priority from each person's vote: the more important one wins; skips don't count. */
function agreedPriority(votes: (Vote | null)[], current: Priority): Priority {
  const given = votes.filter((v): v is Priority => v !== null && v !== "skip");
  return given.length === 0 ? current : given.reduce((best, v) => (RANK[v] > RANK[best] ? v : best));
}

function whenWords(w: Goal["start"], people: Person[]): string {
  if (w.type === "freedom") return "freedom";
  if (w.type === "year") return String(w.year);
  return `${people[w.person]?.name || "someone"} is ${ageLabel(w.age)}`;
}

/** The goal in one line of plain words, e.g. "$12,500 × 2 a year from freedom until Alex is 85". */
function costWords(g: Goal, people: Person[]): string {
  const units = `${money(g.amount)}${g.count > 1 ? ` × ${g.count}` : ""}`;
  if (g.frequency === "once") return `${units}, once, ${g.start.type === "freedom" ? "at freedom" : g.start.type === "year" ? `in ${g.start.year}` : `when ${whenWords(g.start, people)}`}`;
  const every = Math.max(1, Math.round(g.everyYears));
  const rate = every === 1 ? "a year" : `every ${every} years`;
  const from = g.start.type === "freedom" ? "from freedom" : g.start.type === "year" ? `from ${g.start.year}` : `from when ${whenWords(g.start, people)}`;
  const to = g.end.type === "end" ? ", for life" : g.end.type === "freedom" ? " until freedom" : g.end.type === "year" ? ` until ${g.end.year}` : ` until ${whenWords(g.end, people)}`;
  return `${units} ${rate} ${from}${to}`;
}

/** One line to start the conversation, from two different answers. */
function talkPrompt(a: Vote, b: Vote, names: [string, string]): string {
  const [x, y] = names;
  if (a === "skip" || b === "skip") {
    const [leaver, keeper, kept] = a === "skip" ? [x, y, b] : [y, x, a];
    return `${leaver} would leave this out and ${keeper} calls it a ${PRIORITY_LABEL[kept as Vote].toLowerCase()}. What does ${keeper} get from it that ${leaver} doesn't see yet?`;
  }
  if (a === "need" || b === "need") {
    const [needer, other] = a === "need" ? [x, y] : [y, x];
    return `For ${needer} this is a need. What is it protecting, and could ${other} protect that another way?`;
  }
  const [higher, lower] = a === "want" ? [x, y] : [y, x];
  return `${higher} would pay for this before ${lower} would. What would make it worth moving up, or down?`;
}

/** Each of you has answered and the answers differ. */
const votesDiffer = (g: Goal) => g.votes[0] != null && g.votes[1] != null && g.votes[0] !== g.votes[1];

/** "$12,500 × 2 a year", "$650,000, once". */
function briefCost(g: Goal): string {
  if (g.amount <= 0) return "Add an amount";
  const units = `${money(g.amount)}${g.count > 1 ? ` × ${g.count}` : ""}`;
  if (g.frequency === "once") return `${units}, once`;
  const every = Math.max(1, Math.round(g.everyYears));
  return `${units} ${every === 1 ? "a year" : `every ${every} years`}`;
}

function GoalsStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const paired = people.length > 1;
  const [each, setEach] = useState(() => paired && plan.goals.some(votesDiffer));
  const [onlyDiffer, setOnlyDiffer] = useState(false);
  /** Only one goal's full editor is open at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Goals the household added with "Something else": their names stay editable. */
  const custom = useRef(new Set<string>());
  /** A switched-off goal keeps its numbers in case it is switched back on. */
  const stash = useRef(new Map<string, Goal>());

  const templates = GOAL_TEMPLATES.filter((t) => t.goal.name !== "");
  const other = GOAL_TEMPLATES.find((t) => t.goal.name === "") as GoalTemplate;
  const byGoal = new Map<string, GoalTemplate>();
  const byTemplate = new Map<string, Goal>();
  const claim = (t: GoalTemplate, g: Goal | undefined) => {
    if (!g) return;
    byGoal.set(g.id, t);
    byTemplate.set(t.label, g);
  };
  const free = (x: Goal) => !custom.current.has(x.id) && !byGoal.has(x.id);
  // Exact names first, so a template never takes a goal that names another one; then the same kind of goal under the household's own name.
  for (const t of templates) claim(t, plan.goals.find((x) => x.name === t.goal.name && free(x)));
  for (const t of templates) {
    if (!byTemplate.has(t.label)) claim(t, plan.goals.find((x) => x.category === t.goal.category && x.frequency === t.goal.frequency && free(x)));
  }

  const patch = (id: string, change: Partial<Goal>) => update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...change } : g)) }));
  const remove = (g: Goal) => {
    const t = byGoal.get(g.id);
    if (t) stash.current.set(t.label, g);
    setEditing((e) => (e === g.id ? null : e));
    update((p) => ({ ...p, goals: p.goals.filter((x) => x.id !== g.id) }));
  };

  const toggle = (t: GoalTemplate) => {
    const on = byTemplate.get(t.label);
    if (on) {
      remove(on);
      return;
    }
    const back = stash.current.get(t.label);
    const id = back?.id ?? newId();
    update((p) => ({
      ...p,
      goals: [...p.goals, back ? { ...back, votes: p.people.map((_, i) => back.votes[i] ?? null) } : { ...t.goal, id, votes: p.people.map(() => null), note: "" }],
    }));
    setEditing(id);
  };

  const addCustom = () => {
    const id = newId();
    custom.current.add(id);
    setFocusId(id);
    setEditing(id);
    update((p) => ({ ...p, goals: [...p.goals, { ...other.goal, id, votes: p.people.map(() => null), note: "" }] }));
  };

  const setPriority = (g: Goal, priority: Priority) => patch(g.id, { priority, votes: people.map(() => priority) });
  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({
      ...p,
      goals: p.goals.map((g) => {
        if (g.id !== id) return g;
        const votes = p.people.map((_, i) => (i === person ? vote : (g.votes[i] ?? null)));
        return { ...g, votes, priority: agreedPriority(votes, g.priority) };
      }),
    }));

  const names: [string, string] = [people[0] ? nameOf(people[0], 0) : "One of you", people[1] ? nameOf(people[1], 1) : "the other"];
  const differing = paired ? plan.goals.filter(votesDiffer).length : 0;
  const filtering = onlyDiffer && differing > 0;
  const unpriced = plan.goals.length > 0 && plan.goals.every((g) => g.amount <= 0);
  /** Chosen shapes in the order they are offered, then the household's own goals. */
  const rows = [...templates.flatMap((t) => byTemplate.get(t.label) ?? []), ...plan.goals.filter((g) => !byGoal.has(g.id))];

  return (
    <>
      <div className="su-picker" role="group" aria-label="What freedom holds">
        {templates.map((t) => {
          const Icon = TEMPLATE_ICON[t.label] ?? Sparkles;
          return (
            <button key={t.label} type="button" role="checkbox" aria-checked={byTemplate.has(t.label)} className="su-pick" onClick={() => toggle(t)}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              <span className="su-pick__label">{t.label}</span>
              <i className="su-dot" aria-hidden />
            </button>
          );
        })}
        <button type="button" className="su-pick su-pick--add" onClick={addCustom}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          <span className="su-pick__label">Something else</span>
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="su-empty">Nothing chosen yet.</p>
      ) : (
        <>
          <div className="su-listhead">
            <h3 className="su-h3">
              Your goals <span className="su-count">{rows.length}</span>
            </h3>
            {paired && (
              <button type="button" className="btn btn--line btn--sm" aria-expanded={each} onClick={() => setEach((v) => !v)}>
                <Users size={14} strokeWidth={1.9} aria-hidden /> {each ? "Hide separate ratings" : "Rate them separately"}
              </button>
            )}
          </div>
          <ul className="su-goals">
            {rows.map((g) => (
              <GoalItem
                key={g.id}
                goal={g}
                tpl={byGoal.get(g.id)}
                people={people}
                open={editing === g.id}
                autoFocus={focusId === g.id}
                onToggle={() => setEditing((e) => (e === g.id ? null : g.id))}
                onPatch={(change) => patch(g.id, change)}
                onPriority={(pr) => setPriority(g, pr)}
                onRemove={() => remove(g)}
              />
            ))}
          </ul>
        </>
      )}

      {each && paired && rows.length > 0 && (
        <div className="su-rate">
          <div className="su-rate__head">
            <b>How much does each goal matter to each of you?</b>
            {differing > 0 ? (
              <button type="button" className="su-chip su-chip--amber" aria-pressed={filtering} onClick={() => setOnlyDiffer((v) => !v)}>
                <MessageCircle size={13} strokeWidth={2} aria-hidden /> You see {differing} differently{filtering ? ": show all" : ""}
              </button>
            ) : (
              <span className="su-rate__same">The plan uses the more important of your two answers.</span>
            )}
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">Goal</th>
                {people.map((p, i) => (
                  <th key={i} scope="col">
                    <span className="su-rate__who">
                      <Avatar i={i} name={p.name} size="sm" />
                      {nameOf(p, i)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((g) => !filtering || votesDiffer(g))
                .map((g) => {
                  const label = g.name.trim() || "this goal";
                  const differ = votesDiffer(g);
                  const bothSkip = g.votes[0] === "skip" && g.votes[1] === "skip";
                  return [
                    <tr key={g.id} className={differ ? "is-differ" : undefined}>
                      <th scope="row">{g.name.trim() || "Unnamed goal"}</th>
                      {people.map((p, i) => (
                        <td key={i}>
                          <Segmented label={`${nameOf(p, i)}: how much does ${label} matter`} size="sm" value={g.votes[i] ?? null} options={VOTE_OPTIONS} onChange={(v) => setVote(g.id, i, v)} />
                        </td>
                      ))}
                    </tr>,
                    (differ || bothSkip) && (
                      <tr key={`${g.id}-talk`} className="su-rate__talk">
                        <td colSpan={1 + people.length}>
                          <MessageCircle size={14} strokeWidth={1.75} aria-hidden />
                          {differ ? talkPrompt(g.votes[0] as Vote, g.votes[1] as Vote, names) : "You'd both leave this out. Remove it, or keep it as a wish."}
                        </td>
                      </tr>
                    ),
                  ];
                })}
            </tbody>
          </table>
        </div>
      )}

      {unpriced && (
        <p className="su-need" role="status">
          Add an amount to at least one goal; the plan can't tell what freedom costs without one.
        </p>
      )}
    </>
  );
}

interface GoalItemProps {
  goal: Goal;
  tpl: GoalTemplate | undefined;
  people: Person[];
  open: boolean;
  autoFocus: boolean;
  onToggle: () => void;
  onPatch: (change: Partial<Goal>) => void;
  onPriority: (p: Priority) => void;
  onRemove: () => void;
}

/** One line per goal; the full editor opens underneath on request. */
function GoalItem({ goal: g, tpl, people, open, autoFocus, onToggle, onPatch, onPriority, onRemove }: GoalItemProps) {
  const Icon = (tpl && TEMPLATE_ICON[tpl.label]) || Sparkles;
  const recurring = g.frequency === "recurring";
  const label = g.name.trim() || "this goal";
  const editorId = `su-edit-${g.id}`;
  return (
    <li className={`su-goal su-goal--${g.priority}${open ? " is-open" : ""}`}>
      <div className="su-goal__line">
        <span className="su-goal__icon" aria-hidden>
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <span className="su-goal__text">
          <b className="su-goal__name">{g.name.trim() || "Unnamed goal"}</b>
          <small className={g.amount > 0 ? undefined : "is-empty"}>{briefCost(g)}</small>
        </span>
        <Segmented label={`${label}: how much does it matter`} size="sm" value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
        <button type="button" className="btn btn--line btn--sm su-goal__edit" aria-expanded={open} aria-controls={editorId} aria-label={`${open ? "Close editor for" : "Edit"} ${label}`} onClick={onToggle}>
          {open ? "Done" : "Edit"}
        </button>
        <button type="button" className="icon-btn su-goal__remove" aria-label={`Remove ${label}`} onClick={onRemove}>
          <Trash2 size={15} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="su-goal__editor" id={editorId} role="group" aria-label={`Edit ${label}`}>
          {!tpl && (
            <Field label="Name">
              <input
                className="text-input"
                placeholder="Name this goal"
                value={g.name}
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus={autoFocus}
                onChange={(e) => onPatch({ name: e.target.value })}
              />
            </Field>
          )}
          <div className="su-goal__fields">
            <Q label={recurring ? (g.count === 1 && g.everyYears <= 1 ? "Cost" : "Cost each time") : "Total cost"} hint={tpl?.goal.name === "Everyday living" ? "A normal month or year now, without work costs or retirement saving." : undefined}>
              {(g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1) ? (
                <AnnualAmount label={`${label}: cost`} value={g.amount} onChange={(amount) => onPatch({ amount })} />
              ) : (
                <NumberField label={`${label}: cost`} kind="money" min={0} width="8.5rem" value={g.amount} onChange={(amount) => onPatch({ amount })} />
              )}
            </Q>
            <Q label="How many">
              <NumberField label={`${label}: how many`} min={1} max={999} width="4.5rem" value={g.count} onChange={(count) => onPatch({ count })} />
            </Q>
            <Q label="How often">
              <Segmented
                label={`${label}: how often`}
                size="sm"
                value={g.frequency}
                options={[
                  { value: "recurring", label: "Repeats" },
                  { value: "once", label: "Once" },
                ]}
                onChange={(frequency) => onPatch({ frequency })}
              />
              {recurring && (
                <>
                  <span className="su-unit">every</span>
                  <NumberField label={`${label}: repeats every N years`} min={1} max={60} width="3.5rem" value={g.everyYears} onChange={(everyYears) => onPatch({ everyYears })} />
                  <span className="su-unit">{g.everyYears === 1 ? "year" : "years"}</span>
                </>
              )}
            </Q>
            <Q label={recurring ? "Starts" : "When"}>
              <WhenPicker label={`${label}: ${recurring ? "starts" : "when"}`} value={g.start} people={people} onChange={(start) => onPatch({ start })} />
            </Q>
            {recurring && (
              <Q label="Ends">
                <WhenPicker label={`${label}: ends`} value={g.end} people={people} allowEnd onChange={(end) => onPatch({ end })} />
              </Q>
            )}
          </div>
          <Field label="Note">
            <textarea rows={2} placeholder="Why it matters, or what you would change." value={g.note} onChange={(e) => onPatch({ note: e.target.value })} />
          </Field>
          {g.amount > 0 && <p className="su-goal__says">{costWords(g, people)}</p>}
        </div>
      )}
    </li>
  );
}

/* ---------------------------------------------------------------- 5. what you have */

const ACCOUNT_KINDS = [
  { label: "Retirement accounts", hint: "401(k), 403(b), IRAs" },
  { label: "Brokerage", hint: "taxable investment accounts" },
  { label: "Cash and savings", hint: "savings, money market, CDs" },
];

function MoneyStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { balance, monthlyContribution } = plan.savings;
  /** The quick breakdown is only a way to arrive at the total; it isn't stored. */
  const [parts, setParts] = useState<number[] | null>(null);
  const setSavings = (patch: Partial<Plan["savings"]>) => update((p) => ({ ...p, savings: { ...p.savings, ...patch } }));
  const setPart = (k: number, v: number) => {
    if (!parts) return;
    const next = parts.map((x, j) => (j === k ? v : x));
    setParts(next);
    setSavings({ balance: next.reduce((a, c) => a + c, 0) });
  };
  const couple = plan.people.length > 1;
  return (
    <>
      <div className="su-group">
        <h3 className="su-h3">Invested today</h3>
        <p className="comment">
          Everything {couple ? "the two of you" : "you"} could draw on in freedom: retirement accounts, brokerage and cash savings. Leave out the home you live in.
        </p>
        {parts ? (
          <div className="su-split">
            {ACCOUNT_KINDS.map((k, i) => (
              <Field key={k.label} label={k.label} hint={k.hint}>
                <NumberField label={k.label} kind="money" min={0} width="10rem" value={parts[i]} onChange={(v) => setPart(i, v)} />
              </Field>
            ))}
            <div className="su-split__total">
              <span>Adds up to</span>
              <b className="su-big num">{money(balance)}</b>
            </div>
          </div>
        ) : (
          <Field label="Total invested">
            <NumberField label="Total invested today" kind="money" min={0} width="11rem" value={balance} onChange={(v) => setSavings({ balance: v })} />
          </Field>
        )}
        <button type="button" className="link su-link" onClick={() => setParts(parts ? null : [balance, 0, 0])}>
          {parts ? "Enter one total instead" : "Add it up from your accounts instead"}
        </button>
      </div>

      <div className="su-group">
        <h3 className="su-h3">Saved each month</h3>
        <p className="comment">
          What goes into those accounts every month, including any employer match{couple ? " and both of your contributions" : ""}.
        </p>
        <Field label="Per month">
          <NumberField label="Saved each month" kind="money" min={0} width="11rem" value={monthlyContribution} onChange={(v) => setSavings({ monthlyContribution: v })} />
        </Field>
        {monthlyContribution > 0 && <p className="note">That's {money(monthlyContribution * 12)} a year.</p>}
      </div>
      {balance === 0 && monthlyContribution === 0 && (
        <p className="su-notice" role="note">
          Starting from nothing is fine. The plan will show what it would take to get there.
        </p>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- 6. what comes in */

const OTHER_KINDS = ["Pension", "Rental income", "Part-time work", "Something else"];

function IncomeStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const [unit, setUnit] = useState<"month" | "year">("month");
  const others = plan.income.filter(isOther);

  const setSS = (i: number, change: Partial<SocialSecurity>) =>
    update((p) => {
      const existing = p.income.find((s): s is SocialSecurity => isSocialSecurity(s) && s.person === i);
      if (existing) return { ...p, income: p.income.map((s) => (s === existing ? { ...existing, ...change } : s)) };
      const created: SocialSecurity = {
        id: newId(),
        kind: "social-security",
        name: `${nameOf(p.people[i], i)}: Social Security`,
        person: i as PersonIndex,
        amount: 0,
        claimAge: 67,
        ...change,
      };
      return { ...p, income: [...p.income, created] };
    });
  const setOther = (id: string, change: Partial<OtherIncome>) => update((p) => ({ ...p, income: p.income.map((s) => (s.id === id && isOther(s) ? { ...s, ...change } : s)) }));
  const removeIncome = (id: string) => update((p) => ({ ...p, income: p.income.filter((s) => s.id !== id) }));
  const addOther = (name: string) =>
    update((p) => ({ ...p, income: [...p.income, { id: newId(), kind: "other", name: name === "Something else" ? "" : name, amount: 0, start: { type: "freedom" }, end: { type: "end" } }] }));

  return (
    <>
      <div className="su-group">
        <div className="su-group__head">
          <h3 className="su-h3">Social Security</h3>
          <Segmented
            label="Enter benefits"
            size="sm"
            value={unit}
            options={[
              { value: "month", label: "Per month" },
              { value: "year", label: "Per year" },
            ]}
            onChange={setUnit}
          />
        </div>
        <p className="comment">
          Each of you has your own record. Sign in at ssa.gov to <b>my Social Security</b> and find your statement. Look for the benefit at <b>full retirement age (67)</b>; it is shown per month, in today's dollars.
        </p>
        <div className="su-people">
          {people.map((person, i) => {
            const s = plan.income.find((x): x is SocialSecurity => isSocialSecurity(x) && x.person === i);
            const amount = s?.amount ?? 0;
            const claimAge = s?.claimAge ?? 67;
            const factor = socialSecurityFactor(claimAge);
            const claimed = amount * factor;
            return (
              <div key={i} className="su-ss">
                <div className="su-person__head">
                  <Avatar i={i} name={person.name} />
                  <b>{nameOf(person, i)}</b>
                </div>
                <Field label={unit === "month" ? "Benefit at 67, per month" : "Benefit at 67, per year"}>
                  <NumberField
                    label={`${nameOf(person, i)}: benefit at 67`}
                    kind="money"
                    min={0}
                    width="9rem"
                    value={unit === "month" ? Math.round(amount / 12) : amount}
                    onChange={(n) => setSS(i, { amount: unit === "month" ? n * 12 : n })}
                  />
                </Field>
                <Q label="Start claiming at">
                  <Slider label={`${nameOf(person, i)}: claim age`} value={claimAge} min={62} max={70} step={0.25} mark={67} onChange={(a) => setSS(i, { claimAge: a })} format={(n) => `age ${ageLabel(n)}`} />
                </Q>
                {amount > 0 ? (
                  <p className="su-ss__out">
                    <b className="num">{money(claimed / 12)}</b> a month from {monthLabel(monthAtAge(person, claimAge))}
                    <span className="tag">{percent(factor)} of the age-67 benefit</span>
                  </p>
                ) : (
                  <p className="note">Nothing counted yet. No statement handy? Leave it at $0; the plan then counts no Social Security, the cautious choice. Add it at a later check-in.</p>
                )}
              </div>
            );
          })}
        </div>
        <p className="note">
          Each year you wait past 67, up to 70, raises the benefit by about 8%, and it is adjusted for inflation for life. Claiming at 62 cuts it by roughly 30%. When one of you dies, the survivor keeps the larger of the two benefits.
        </p>
      </div>

      <div className="su-group">
        <h3 className="su-h3">Anything else that comes in?</h3>
        <p className="comment">A pension, rent, part-time work, an annuity. Skip this if nothing applies.</p>
        {others.length > 0 && (
          <ul className="su-others">
            {others.map((s) => (
              <li key={s.id} className="su-other">
                <Field label="What it is">
                  <input className="text-input" value={s.name} placeholder="e.g. Pension" onChange={(e) => setOther(s.id, { name: e.target.value })} />
                </Field>
                <Field label="Amount">
                  <AnnualAmount label={`${s.name || "Income"}`} value={s.amount} onChange={(amount) => setOther(s.id, { amount })} />
                </Field>
                <Q label="Starts">
                  <WhenPicker label={`${s.name || "Income"} starts`} value={s.start} people={people} onChange={(start) => setOther(s.id, { start })} />
                </Q>
                <Q label="Ends">
                  <WhenPicker label={`${s.name || "Income"} ends`} value={s.end} people={people} allowEnd onChange={(end) => setOther(s.id, { end })} />
                </Q>
                <button type="button" className="icon-btn su-other__remove" aria-label={`Remove ${s.name || "this income"}`} onClick={() => removeIncome(s.id)}>
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="su-chips">
          {OTHER_KINDS.map((k) => (
            <button key={k} type="button" className="su-chip" onClick={() => addOther(k)}>
              <Plus size={13} strokeWidth={2.2} aria-hidden /> {k}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- 7. built-in costs */

const BASELINE_ICON: Record<BaselineId, LucideIcon> = {
  "health-before-medicare": Stethoscope,
  "health-medicare": HeartPulse,
  "long-term-care": HandHeart,
  unplanned: Umbrella,
};

function CostsStep({ plan, result, update }: { plan: Plan; result: Result; update: UpdatePlan }) {
  const defaults = new Map(defaultBaseline().map((b) => [b.id, b]));
  const lines = new Map(result.costs.map((c) => [c.id, c]));
  const n = plan.people.length;
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  const patch = (id: BaselineId, change: Partial<BaselineCost>) => update((p) => ({ ...p, baseline: p.baseline.map((b) => (b.id === id ? { ...b, ...change } : b)) }));
  return (
    <ul className="su-costs">
      {items.map((b) => {
        const info = BASELINE_INFO[b.id];
        const d = defaults.get(b.id) as BaselineCost;
        const Icon = BASELINE_ICON[b.id];
        const changed = b.enabled !== d.enabled || b.amount !== d.amount || (b.startAge ?? null) !== (d.startAge ?? null) || (b.years ?? null) !== (d.years ?? null);
        const avg = lines.get(b.id)?.averageAnnual ?? 0;
        return (
          <li key={b.id} className={`su-cost${b.enabled ? "" : " is-off"}`}>
            <div className="su-cost__top">
              <span className="su-cost__icon" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <h4 className="su-cost__label">{info.label}</h4>
              <Switch checked={b.enabled} onChange={(enabled) => patch(b.id, { enabled })} label={`Include ${info.label}`} />
            </div>
            <p className="su-cost__explain">{info.explain}</p>
            {b.enabled ? (
              <div className="su-cost__fields">
                {info.unit === "share" ? (
                  <Field label="Share of recurring goals">
                    <NumberField label="Share of recurring goals" kind="percent" min={0} max={1} width="6rem" value={b.amount} onChange={(amount) => patch(b.id, { amount })} />
                  </Field>
                ) : (
                  <Field label={n > 1 ? "Per person" : "Amount"}>
                    <AnnualAmount label={`${info.label}${n > 1 ? ", per person" : ""}`} value={b.amount} onChange={(amount) => patch(b.id, { amount })} />
                  </Field>
                )}
                {b.id === "long-term-care" && (
                  <>
                    <Field label="Care starts at age">
                      <NumberField label="Care starts at age" min={50} max={110} width="4.5rem" value={b.startAge ?? 85} onChange={(startAge) => patch(b.id, { startAge })} />
                    </Field>
                    <Field label="Years of care">
                      <NumberField label="Years of care" min={0} max={20} width="4.5rem" value={b.years ?? 2} onChange={(years) => patch(b.id, { years })} />
                    </Field>
                  </>
                )}
              </div>
            ) : (
              <p className="su-cost__off">Left out. The plan won't count this.</p>
            )}
            <div className="su-cost__foot">
              {b.enabled && avg > 0 && <span className="su-cost__avg">about {money(avg)} a year on average</span>}
              <span className={`tag${changed ? " tag--soon" : ""}`}>{changed ? "Changed by you" : "Kept as suggested"}</span>
              {changed && (
                <button type="button" className="link" onClick={() => patch(b.id, { enabled: d.enabled, amount: d.amount, startAge: d.startAge, years: d.years })}>
                  Use suggested
                </button>
              )}
            </div>
            <details className="su-why">
              <summary>Why this amount</summary>
              <p>{info.basis}</p>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------------- 8. how cautious */

const LEGACY: { mode: LegacyMode; title: string; text: string }[] = [
  { mode: "preserve", title: "Live off the returns", text: "Spend what the money earns and leave the nest egg you retire with untouched. Safest for your heirs, most expensive for you." },
  { mode: "target", title: "Leave an amount", text: "Plan to end with a figure you choose, in today's dollars. Everything above it is yours to spend." },
  { mode: "spend", title: "Spend it all", text: "Plan to end at zero by the last age in the plan. The smallest nest egg, with no cushion if you live longer or markets disappoint." },
];

const TAX_CHOICES = ["5", "10", "15", "20", "25"];

function CautionStep({ plan, result, update }: { plan: Plan; result: Result; update: UpdatePlan }) {
  const a = plan.assumptions;
  const preset = matchingPreset(a);
  const [advisor, setAdvisor] = useState<"yes" | "no" | null>(() => (a.fees > DEFAULT_FEES + 0.002 ? "yes" : plan.setupDone ? "no" : null));
  const [advisorPct, setAdvisorPct] = useState(() => (a.fees > DEFAULT_FEES + 0.002 ? Math.max(0, Math.round((a.fees - FUND_FEES) * 10000) / 10000) : 0.01));

  const setAssumptions = (change: Partial<Assumptions>) => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...change } }));
  const applyPreset = (id: string) => {
    const pr = ASSUMPTION_PRESETS.find((x) => x.id === id);
    if (pr) update((p) => ({ ...p, assumptions: { ...pr.values, withdrawalTax: p.assumptions.withdrawalTax, fees: p.assumptions.fees } }));
  };
  const chooseAdvisor = (v: "yes" | "no") => {
    setAdvisor(v);
    setAssumptions({ fees: v === "yes" ? advisorPct + FUND_FEES : DEFAULT_FEES });
  };
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const taxKey = String(Math.round(a.withdrawalTax * 100));

  return (
    <>
      <div className="su-group">
        <h3 className="su-h3">How the markets might behave</h3>
        <div className="su-choices su-choices--3" role="radiogroup" aria-label="Assumptions">
          {ASSUMPTION_PRESETS.map((pr) => (
            <button key={pr.id} type="button" role="radio" aria-checked={preset?.id === pr.id} className="su-choice su-choice--stack" onClick={() => applyPreset(pr.id)}>
              <span className="su-choice__row">
                <b>{pr.label}</b>
                <i className="su-dot" aria-hidden />
              </span>
              <span className="su-choice__sub">{pr.summary}</span>
              <span className="su-choice__fig">
                {pct2(pr.values.returnBefore)} saving, {pct2(pr.values.returnAfter)} in freedom, after inflation
              </span>
            </button>
          ))}
        </div>
        {!preset && <p className="note">Your assumptions are set by hand. Picking a card replaces them (fees and tax stay as they are).</p>}
        {preset?.id === "middle" && <p className="note">Middle is a sensible place to plan from.</p>}
      </div>

      <div className="su-group">
        <h3 className="su-h3">Do you pay an advisor a percentage of your assets?</h3>
        <p className="comment">Some advisors charge about 1% of what they manage, every year. It comes straight out of your returns, so it matters over decades.</p>
        <Segmented
          label="Pay an advisor a percentage of assets"
          value={advisor}
          options={[
            { value: "no", label: "No" },
            { value: "yes", label: "Yes" },
          ]}
          onChange={chooseAdvisor}
        />
        {advisor === "yes" && (
          <div className="su-advisor">
            <Field label="Advisor fee, per year" hint={`Plus about ${pct2(FUND_FEES)} for the funds themselves.`}>
              <NumberField
                label="Advisor fee, percent"
                kind="percent"
                min={0}
                max={0.04}
                width="6.5rem"
                value={advisorPct}
                onChange={(v) => {
                  setAdvisorPct(v);
                  setAssumptions({ fees: v + FUND_FEES });
                }}
              />
            </Field>
          </div>
        )}
        <p className="note">
          Fees in the plan: <b>{pct2(a.fees)}</b> a year{advisor === "no" ? ", low-cost index funds" : ""}.
          {feeCost !== undefined && Math.abs(feeCost) > 0 && <> That costs about {money(Math.abs(feeCost))} a year on average in freedom.</>}
        </p>
      </div>

      <div className="su-group">
        <h3 className="su-h3">Tax on what you withdraw</h3>
        <p className="comment">
          Money from retirement accounts is taxed like income when you take it out. Money from savings you already paid tax on mostly isn't. The plan uses one flat rate as a stand-in.
        </p>
        <div className="su-tax">
          <Segmented
            label="Tax on withdrawals"
            value={TAX_CHOICES.includes(taxKey) && Math.abs(a.withdrawalTax * 100 - Number(taxKey)) < 0.01 ? taxKey : null}
            options={TAX_CHOICES.map((t) => ({ value: t, label: `${t}%` }))}
            onChange={(v) => setAssumptions({ withdrawalTax: Number(v) / 100 })}
          />
          <NumberField label="Tax on withdrawals, percent" kind="percent" min={0} max={0.6} width="6rem" value={a.withdrawalTax} onChange={(withdrawalTax) => setAssumptions({ withdrawalTax })} />
        </div>
        <dl className="su-guide">
          <div>
            <dt>5% to 10%</dt>
            <dd>Most of your money is Roth or already-taxed savings, or you'll spend modestly.</dd>
          </div>
          <div>
            <dt>15%</dt>
            <dd>A mix of account types and moderate spending. A reasonable starting point.</dd>
          </div>
          <div>
            <dt>20% to 25%</dt>
            <dd>Nearly all pre-tax 401(k) or IRA money and high spending.</dd>
          </div>
        </dl>
      </div>

      <div className="su-group">
        <h3 className="su-h3">What do you want left at the end?</h3>
        <div className="su-choices su-choices--3" role="radiogroup" aria-label="What to leave behind">
          {LEGACY.map((l) => (
            <button
              key={l.mode}
              type="button"
              role="radio"
              aria-checked={plan.legacy.mode === l.mode}
              className="su-choice su-choice--stack"
              onClick={() => update((p) => ({ ...p, legacy: { mode: l.mode, target: l.mode === "target" && p.legacy.target <= 0 ? 250_000 : p.legacy.target } }))}
            >
              <span className="su-choice__row">
                <b>{l.title}</b>
                <i className="su-dot" aria-hidden />
              </span>
              <span className="su-choice__sub">{l.text}</span>
            </button>
          ))}
        </div>
        {plan.legacy.mode === "target" && (
          <Field label="Amount to leave, in today's dollars">
            <NumberField label="Amount to leave" kind="money" min={0} width="11rem" value={plan.legacy.target} onChange={(target) => update((p) => ({ ...p, legacy: { ...p.legacy, target } }))} />
          </Field>
        )}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- 9. the plan */

const CADENCES: { months: 3 | 6 | 12; title: string; text: string }[] = [
  { months: 3, title: "Every 3 months", text: "Best when freedom is close or things are changing fast." },
  { months: 6, title: "Every 6 months", text: "Right for most households: a pair of short sittings a year." },
  { months: 12, title: "Once a year", text: "Fine when the plan is steady and freedom is a long way off." },
];

const URGENCY_LABEL = { now: "Now", soon: "Before freedom", later: "Worth doing" } as const;

function PlanStep({
  plan,
  result: r,
  levers,
  recs,
  update,
  notes,
  setNotes,
}: Pick<PageProps, "plan" | "result" | "levers" | "recs" | "update"> & { notes: string; setNotes: (s: string) => void }) {
  const t = r.timeline;
  const away = t.freedom - t.start;
  const soon = away <= 36;
  const recommended: 3 | 6 | 12 = soon ? 3 : 6;
  const lasts = Number.isFinite(r.odds.lasts) ? r.odds.lasts : null;
  const topLevers = levers.slice(0, 3);
  const topRecs = recs.slice(0, 3);
  const cadence = plan.reviews.cadenceMonths;
  const nextDate = new Date();
  nextDate.setMonth(nextDate.getMonth() + cadence);

  return (
    <>
      <section className="su-reveal" aria-label="Your destination">
        <svg className="su-reveal__ridges" viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden>
          <path d="M0 150 L90 98 L160 130 L250 62 L340 120 L420 84 L520 140 L610 70 L700 112 L800 80 L800 220 L0 220Z" fill="rgb(255 255 255 / 0.10)" />
          <path d="M0 178 L70 140 L150 168 L240 118 L330 160 L430 126 L540 172 L640 128 L730 156 L800 136 L800 220 L0 220Z" fill="rgb(255 255 255 / 0.14)" />
          <path d="M0 204 L110 176 L210 196 L320 168 L440 198 L560 172 L680 196 L800 178 L800 220 L0 220Z" fill="rgb(255 255 255 / 0.2)" />
        </svg>
        <div className="su-reveal__body">
          <div className="su-reveal__text">
            <h3 className="su-reveal__title">Freedom in {monthLabelLong(t.freedom)}</h3>
            <p className="su-reveal__sub">
              {plan.people.map((p, i) => `${nameOf(p, i)} ${ageLabel(ageAt(p, t.freedom))}`).join(" · ")} · {away > 0 ? `${duration(away)} away` : "already here"}
            </p>
            <p className="su-reveal__status">
              {r.gap <= 0 ? (
                <>
                  You're on track: fully funded, with <b>{moneyShort(-r.gap)}</b> to spare.
                </>
              ) : (
                <>
                  You're <b>{moneyShort(r.gap)}</b> short of the {moneyShort(r.requirement.nestEgg)} it takes. That's normal at the start; the moves below show how to close it.
                </>
              )}
            </p>
          </div>
          <Ring value={Math.max(0, r.fundedRatio)} size={150} stroke={13} className="su-ring">
            <span className="su-ring__pct su-ring__pct--lg">{percent(Math.max(0, Math.min(r.fundedRatio, 9.99)))}</span>
            <span className="su-ring__label">funded</span>
          </Ring>
        </div>
      </section>

      <div className="su-two">
        <div className="su-group">
          <h3 className="su-h3">Will the money last?</h3>
          {lasts !== null ? (
            <>
              <div className="su-lasts">
                <Gauge value={lasts} label={`The money lasts in ${percent(lasts)} of simulated markets`} />
                <p>
                  <b className="su-big">{percent(lasts)}</b>
                  <span>chance the money lasts</span>
                </p>
              </div>
              <p className="note">{oddsSentence(r)}</p>
            </>
          ) : (
            <p className="note">The odds are still being worked out.</p>
          )}
        </div>
        <div className="su-group">
          <h3 className="su-h3">What a year of freedom costs</h3>
          <dl className="su-stmt">
            <div>
              <dt>A year, on average</dt>
              <dd className="num">{money(r.averageAnnualCost)}</dd>
            </div>
            <div>
              <dt>Covered by income in the first year</dt>
              <dd className="num">{money(r.incomeAtFreedom)}</dd>
            </div>
            <div>
              <dt>Nest egg it takes</dt>
              <dd className="num">{moneyShort(r.requirement.nestEgg)}</dd>
            </div>
            <div>
              <dt>On today's path</dt>
              <dd className="num">{moneyShort(r.projectedAtFreedom)}</dd>
            </div>
          </dl>
          <p className="note">Goals, built-in costs and tax, in today's dollars, before income.</p>
        </div>
      </div>

      {topLevers.length > 0 && (
        <div className="su-group">
          <h3 className="su-h3">The three moves that matter most</h3>
          <ol className="su-list">
            {topLevers.map((l) => (
              <li key={l.lever.id}>
                <div>
                  <b>{l.lever.label}</b>
                  <span>{l.lever.detail}</span>
                </div>
                {Math.abs(l.dFunded) >= 0.5 && <span className={`delta ${l.dFunded > 0 ? "delta--good" : "delta--bad"}`}>{points(l.dFunded)} funded</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {topRecs.length > 0 && (
        <div className="su-group">
          <h3 className="su-h3">Worth talking over</h3>
          <ol className="su-list">
            {topRecs.map((rec) => (
              <li key={rec.id}>
                <div>
                  <b>{rec.title}</b>
                  <span>{rec.why}</span>
                </div>
                <span className={`tag tag--${rec.urgency}`}>{URGENCY_LABEL[rec.urgency]}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="su-group">
        <h3 className="su-h3">How often will you check in?</h3>
        <p className="comment">
          Plans drift. A short sitting every few months keeps this one honest: update what you have, what changed, and whether you're still heading where you meant to.
        </p>
        <div className="su-choices su-choices--3" role="radiogroup" aria-label="How often to check in">
          {CADENCES.map((c) => (
            <button
              key={c.months}
              type="button"
              role="radio"
              aria-checked={cadence === c.months}
              className="su-choice su-choice--stack"
              onClick={() => update((p) => ({ ...p, reviews: { ...p.reviews, cadenceMonths: c.months } }))}
            >
              <span className="su-choice__row">
                <b>{c.title}</b>
                {c.months === recommended && <span className="tag tag--need">Recommended</span>}
                <i className="su-dot" aria-hidden />
              </span>
              <span className="su-choice__sub">{c.text}</span>
            </button>
          ))}
        </div>
        <p className="note">
          {soon ? "Freedom is within three years, so every 3 months is recommended. " : "Every 6 months is recommended. "}Your first check-in would be around{" "}
          <b>{nextDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b>.
        </p>
      </div>

      <div className="su-group">
        <label className="su-h3" htmlFor="su-notes">
          Anything to remember?
        </label>
        <textarea id="su-notes" rows={3} value={notes} placeholder="Something you decided today, a question for an advisor, what you'll look at next time." onChange={(e) => setNotes(e.target.value)} />
        <p className="note">Saved with this session so you'll see it at your next check-in.</p>
      </div>
    </>
  );
}
