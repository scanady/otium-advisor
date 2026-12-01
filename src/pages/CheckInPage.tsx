import { Briefcase, CalendarClock, Gift, HeartPulse, House, Minus, Plus, Sparkles, Trash2, Users, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Delta } from "../components/answer";
import { ImportExport } from "../components/ImportExport";
import { SavingsEditor } from "../components/SavingsEditor";
import { AssetsEditor } from "../components/AssetsEditor";
import { PoliciesEditor } from "../components/PoliciesEditor";
import { addFromTemplate, removeGoal } from "../assets";
import { setSavings, switchDetail } from "../accounts";
import { AnnualAmount, NumberField, Segmented, Slider } from "../components/fields";
import { Ring } from "../components/viz";
import { Wizard, type WizardStep } from "../components/Wizard";
import { describeChanges } from "../changes";
import { project, retireMonth, type Advisor, type Result } from "../engine";
import { ageLabel, duration, money, moneyShort, monthLabel, percent, points, signed } from "../format";
import { ADVISORS } from "../guidance";
import {
  ASSUMPTION_PRESETS,
  BASELINE_INFO,
  BASELINE_ORDER,
  DEFAULT_FEES,
  GOAL_TEMPLATES,
  PRIORITIES,
  PRIORITY_HINT,
  PRIORITY_LABEL,
  newId,
  type Assumptions,
  type BaselineCost,
  type Goal,
  type GoalTemplate,
  type Plan,
  type Priority,
  type ReviewRecord,
  type Snapshot,
  type Vote,
} from "../plan";
import { completeReview, expectedBalance, lastReview, monthsBetween } from "../review";
import { advisorView, setActionDone, standingActions } from "../decisions";
import type { PageProps, UpdatePlan } from "./types";
import "./CheckInPage.css";

/* ------------------------------------------------------------------ resume */

const STEP_KEY = "haus-checkin-step";
const DRAFT_KEY = "haus-checkin-draft";
/** A half-finished check-in older than this (since it was last touched) starts over. */
const STALE_MS = 30 * 86_400_000;
const STEP_COUNT = 7;
const LAST_STEP = STEP_COUNT - 1;

type LifeId = "income" | "health" | "family" | "home" | "windfall" | "date" | "dream";
type LifeState = Partial<Record<LifeId, { on: boolean; note: string }>>;

/** Everything a half-finished check-in needs to come back to, kept in this browser only. */
interface Draft {
  at: number;
  historyLength: number;
  step: number;
  /** The plan as it was when this check-in began, so "what changed" survives leaving and returning. */
  before: Plan;
  life: LifeState;
  notes: string;
  sameOk: boolean;
}

function loadDraft(plan: Plan): Draft {
  try {
    const step = Number(localStorage.getItem(STEP_KEY));
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw && localStorage.getItem(STEP_KEY) !== null) {
      const d = JSON.parse(raw) as Partial<Draft>;
      const fresh = typeof d.at === "number" && Date.now() - d.at < STALE_MS;
      if (d.before && fresh && d.historyLength === plan.reviews.history.length && Number.isInteger(step) && step >= 0 && step < STEP_COUNT) {
        return { at: d.at ?? 0, historyLength: d.historyLength, step, before: d.before, life: d.life ?? {}, notes: d.notes ?? "", sameOk: d.sameOk ?? false };
      }
    }
  } catch {
    /* unreadable draft: start fresh */
  }
  return { at: 0, historyLength: plan.reviews.history.length, step: 0, before: plan, life: {}, notes: "", sameOk: false };
}

function clearDraft() {
  try {
    localStorage.removeItem(STEP_KEY);
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}

/* ----------------------------------------------------------------- helpers */

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const pct1 = (n: number) => `${Math.round(n * 1000) / 10}%`;
const pct2 = (n: number) => `${Math.round(n * 10000) / 100}%`;
const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();
const dateLong = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const dateShort = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

function ago(from: Date, to: Date): string {
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 14) return `${days} days ago`;
  const months = monthsBetween(from, to);
  if (months < 2) return `${Math.round(days / 7)} weeks ago`;
  if (months < 24) return `${Math.round(months)} months ago`;
  return `${Math.round(months / 12)} years ago`;
}

const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const matchingPreset = (a: Assumptions) => ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => same(p.values[k], a[k])));

const ADVISOR_INITIALS: Record<Advisor, string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };

type Figs = Pick<Snapshot, "fundedRatio" | "lasts" | "nestEgg" | "projectedAtFreedom" | "requiredMonthly" | "freedomMonth" | "averageAnnualCost">;

const figsOf = (r: Result): Figs => ({
  fundedRatio: r.fundedRatio,
  lasts: r.odds.lasts,
  nestEgg: r.requirement.nestEgg,
  projectedAtFreedom: r.projectedAtFreedom,
  requiredMonthly: r.requiredMonthly,
  freedomMonth: r.timeline.freedom,
  averageAnnualCost: r.averageAnnualCost,
});

const fundedText = (ratio: number) => percent(Math.max(0, Math.min(ratio, 9.99)));
const fundedPct = (ratio: number) => Math.max(0, Math.min(ratio, 9.99)) * 100;

/** How the savings compare with where last time's plan expected them to be. */
function health(plan: Plan, last: ReviewRecord | undefined, today: Date) {
  if (!last) return null;
  const since = new Date(last.date);
  const months = Math.max(0, monthsBetween(since, today));
  const expected = expectedBalance(last.snapshot, since, today);
  const actual = plan.savings.balance;
  const diff = actual - expected;
  const pct = expected > 0 ? diff / expected : 0;
  const state: "on" | "ahead" | "behind" = Math.abs(pct) < 0.02 ? "on" : diff > 0 ? "ahead" : "behind";
  return { months, expected, actual, diff, pct, state, untouched: actual === last.snapshot.balance, contributed: last.snapshot.monthlyContribution * months };
}

const spendingAdjusted = (before: Plan, plan: Plan) => {
  let n = 0;
  for (const g of plan.goals) {
    const b = before.goals.find((x) => x.id === g.id);
    if (b && b.frequency === "recurring" && b.amount !== g.amount) n++;
  }
  for (const c of plan.baseline) {
    const b = before.baseline.find((x) => x.id === c.id);
    if (b && b.amount !== c.amount) n++;
  }
  return n;
};

const goalChanges = (before: Plan, plan: Plan) => {
  let n = 0;
  for (const g of plan.goals) {
    const b = before.goals.find((x) => x.id === g.id);
    if (!b || b.priority !== g.priority) n++;
  }
  for (const b of before.goals) if (!plan.goals.some((g) => g.id === b.id)) n++;
  return n;
};

const assumptionChanges = (before: Plan, plan: Plan) => {
  let n = 0;
  for (const k of Object.keys(plan.assumptions) as Exclude<keyof Assumptions, "withdrawalTaxAuto">[]) if (k !== ("withdrawalTaxAuto" as string) && !same(before.assumptions[k] ?? 0, plan.assumptions[k])) n++;
  for (const c of plan.baseline) if (before.baseline.find((x) => x.id === c.id)?.enabled !== c.enabled) n++;
  return n;
};

const votesOf = (g: Goal, n: number): (Vote | null)[] => Array.from({ length: n }, (_, i) => g.votes[i] ?? null);

function alignment(g: Goal, paired: boolean): "agree" | "differ" | "open" {
  if (!paired) return "open";
  const a = g.votes[0] ?? null;
  const b = g.votes[1] ?? null;
  if (a === null || b === null) return "open";
  return a === b ? "agree" : "differ";
}

/** One line to start the conversation, from the two answers. */
function prompt(a: Vote, b: Vote, names: [string, string]): string {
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

const VOTE_OPTIONS: { value: Vote; label: string; title: string }[] = [
  ...PRIORITIES.map((p) => ({ value: p as Vote, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] })),
  { value: "skip", label: "Skip", title: "Leave this out of the plan" },
];
const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] }));
const TIER_TITLE: Record<Priority, string> = { need: "Needs", want: "Wants", wish: "Wishes" };

function yearlyWords(g: Goal): string {
  const yearly = (g.amount * g.count) / g.everyYears;
  const detail = [g.count > 1 ? `${g.count} at ${money(g.amount)} each` : "", g.everyYears > 1 ? `every ${g.everyYears} years` : ""].filter(Boolean).join(", ");
  return `${money(yearly)} a year${detail ? ` (${detail})` : ""}`;
}

function baselineWords(b: BaselineCost, people: number): string {
  if (BASELINE_INFO[b.id].unit === "share") return `${pct1(b.amount)} on top of your recurring goals`;
  return `${money(b.amount)} a year${people > 1 ? " each" : ""}`;
}

const addGoalFrom = (update: UpdatePlan, t: GoalTemplate) => update((p) => addFromTemplate(p, t, newId()));

const removeGoalFrom = (update: UpdatePlan, id: string) => update((p) => removeGoal(p, id));

const patchGoalIn = (update: UpdatePlan, id: string, patch: Partial<Goal>) =>
  update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

interface Ctx {
  plan: Plan;
  before: Plan;
  result: Result;
  update: UpdatePlan;
  go: PageProps["go"];
  goStep: (i: number) => void;
  last: ReviewRecord | undefined;
  today: Date;
  advisor: PageProps["advisor"];
}

/** Open to-dos from recorded decisions, and decisions worth another look. */
function DecisionsSince({ plan, update, go, advisor, today }: Pick<Ctx, "plan" | "update" | "go" | "advisor" | "today">) {
  const material = useMemo(() => (advisor ? new Map(advisor.material) : null), [advisor]);
  const revisit = useMemo(() => advisorView(plan, advisor?.priced ?? null, material, today).items.filter((i) => i.status.record && i.status.revisit.length), [plan, advisor, material, today]);
  const open = standingActions(plan).filter((t) => !t.action.done);
  if (!open.length && !revisit.length) return null;
  return (
    <section className="ci-group" aria-label="Your decisions">
      <div className="ci-group__head">
        <h3 className="ci-group__title">From your decisions</h3>
        <button type="button" className="link" onClick={() => go("decide", "journal")}>
          Open Decisions
        </button>
      </div>
      {open.length > 0 && (
        <ul className="ci-todos">
          {open.map(({ action: a }) => (
            <li key={a.id}>
              <label>
                <input type="checkbox" checked={false} onChange={() => update((p) => setActionDone(p, a.id, true, today))} />
                <span>
                  {a.text}
                  {a.due && <small> · by {dateShort(new Date(`${a.due}T12:00:00`))}</small>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {revisit.length > 0 && (
        <>
          <p className="comment">Worth another look:</p>
          <ul className="ci-bullets">
            {revisit.map((v) => (
              <li key={v.decision.key}>
                <button type="button" className="link" onClick={() => go("decide", v.decision.stage)}>
                  {v.decision.question}
                </button>{" "}
                {v.status.revisit[0]}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------ small pieces */

function Avatar({ index, name }: { index: number; name: string }) {
  return (
    <span className={`ci-avatar ci-avatar--${index}`} aria-hidden>
      {initial(name, index)}
    </span>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <span className="ci-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="ci-switch__track" aria-hidden />
    </span>
  );
}

function Chips({ templates, onAdd, label }: { templates: string[]; onAdd: (t: GoalTemplate) => void; label: string }) {
  const list = GOAL_TEMPLATES.filter((t) => templates.includes(t.label));
  return (
    <div className="ci-chips" role="group" aria-label={label}>
      {list.map((t) => (
        <button key={t.label} type="button" className="ci-chip" onClick={() => onAdd(t)}>
          <Plus size={14} strokeWidth={2} aria-hidden />
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Name and price for a goal added during this check-in. */
function NewGoalFields({ goal: g, update }: { goal: Goal; update: UpdatePlan }) {
  return (
    <div className="ci-newgoal">
      <input className="text-input" aria-label="Goal name" placeholder="Name this goal" value={g.name} onChange={(e) => patchGoalIn(update, g.id, { name: e.target.value })} />
      <span className="ci-newgoal__price">
        {(g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1) ? (
          <AnnualAmount label={`${g.name || "New goal"}: cost`} value={g.amount} onChange={(amount) => patchGoalIn(update, g.id, { amount })} />
        ) : (
          <NumberField kind="money" label={`${g.name || "New goal"}: cost`} min={0} width="9rem" value={g.amount} onChange={(amount) => patchGoalIn(update, g.id, { amount })} />
        )}
        <small>{g.frequency === "once" ? "one time" : g.everyYears > 1 ? `every ${g.everyYears} years` : "a year"}</small>
      </span>
    </div>
  );
}

function AddedGoals({ plan, before, update }: Pick<Ctx, "plan" | "before" | "update">) {
  const added = plan.goals.filter((g) => !before.goals.some((b) => b.id === g.id));
  if (added.length === 0) return null;
  return (
    <div className="ci-group">
      <h3 className="ci-group__title">Added in this check-in</h3>
      <ul className="ci-added">
        {added.map((g) => (
          <li key={g.id}>
            <NewGoalFields goal={g} update={update} />
            <button type="button" className="icon-btn" aria-label={`Remove ${g.name || "this goal"}`} onClick={() => removeGoalFrom(update, g.id)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="note">Goals you add start at $0, so the plan isn't counting them until you price them.</p>
    </div>
  );
}

/** Figures now against a reference, each with a green or red pill. */
function Stats({ now, then, thenWord }: { now: Figs; then: Figs | null; thenWord: string }) {
  const cards: { id: string; label: string; big: string; was?: string; delta?: ReactNode }[] = [
    {
      id: "funded",
      label: "Funded",
      big: fundedText(now.fundedRatio),
      was: then ? fundedText(then.fundedRatio) : undefined,
      delta: then && <Delta value={fundedPct(now.fundedRatio) - fundedPct(then.fundedRatio)} format={points} better="up" />,
    },
    {
      id: "lasts",
      label: "Chance your money lasts",
      big: percent(now.lasts),
      was: then ? percent(then.lasts) : undefined,
      delta: then && <Delta value={(now.lasts - then.lasts) * 100} format={points} better="up" />,
    },
    {
      id: "nest",
      label: "Nest egg needed",
      big: moneyShort(now.nestEgg),
      was: then ? moneyShort(then.nestEgg) : undefined,
      delta: then && <Delta value={now.nestEgg - then.nestEgg} format={(n) => signed(n, moneyShort)} better="down" />,
    },
    {
      id: "projected",
      label: "Projected at freedom",
      big: moneyShort(now.projectedAtFreedom),
      was: then ? moneyShort(then.projectedAtFreedom) : undefined,
      delta: then && <Delta value={now.projectedAtFreedom - then.projectedAtFreedom} format={(n) => signed(n, moneyShort)} better="up" />,
    },
    {
      id: "saving",
      label: "Saving needed a month",
      big: now.requiredMonthly === null ? "Already free" : money(now.requiredMonthly),
      was: then ? (then.requiredMonthly === null ? "already free" : money(then.requiredMonthly)) : undefined,
      delta: then && now.requiredMonthly !== null && then.requiredMonthly !== null && (
        <Delta value={now.requiredMonthly - then.requiredMonthly} format={(n) => signed(n)} better="down" />
      ),
    },
    {
      id: "date",
      label: "Freedom date",
      big: monthLabel(now.freedomMonth),
      was: then ? monthLabel(then.freedomMonth) : undefined,
      delta: then && <Delta value={now.freedomMonth - then.freedomMonth} format={(n) => `${duration(n)} ${n > 0 ? "later" : "earlier"}`} better="down" />,
    },
  ];
  return (
    <ul className="ci-stats">
      {cards.map((c) => (
        <li key={c.id} className="ci-stat">
          <span className="ci-stat__label">{c.label}</span>
          <b className="ci-stat__big num">{c.big}</b>
          {c.was !== undefined && (
            <span className="ci-stat__then">
              {thenWord} {c.was}
              {c.delta}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------------------------------------- 1. since */

function SinceStep({ plan, result, last, today, update, go, advisor }: Ctx) {
  const now = figsOf(result);
  const names = plan.people.map((p) => p.name);
  const when = last ? new Date(last.date) : null;
  return (
    <>
      {last && when ? (
        <section className="ci-group" aria-label="What you decided last time">
          <div className="ci-group__head">
            <h3 className="ci-group__title">What you decided last time</h3>
            <span className="ci-group__aside">
              <span className="tag">{last.kind === "setup" ? "Setup" : "Check-in"}</span> {dateLong(when)}, {ago(when, today)}
            </span>
          </div>
          {last.changes.length > 0 ? (
            <ul className="ci-bullets">
              {last.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="comment">No changes were recorded; you kept the plan as it was.</p>
          )}
          {last.notes.trim() && <blockquote className="ci-quote">{last.notes}</blockquote>}
        </section>
      ) : (
        <section className="ci-group" aria-label="First check-in">
          <h3 className="ci-group__title">This is your first check-in</h3>
          <p className="comment">
            There is nothing earlier to compare with, so the figures below become your starting point. Next time you'll see how each one moved.
          </p>
        </section>
      )}

      <DecisionsSince plan={plan} update={update} go={go} advisor={advisor} today={today} />

      <section aria-label="Then and now">
        <h3 className="ci-sub">{last ? "Then and now" : "Where you stand"}</h3>
        <Stats now={now} then={last ? last.snapshot : null} thenWord="Then" />
        <p className="note ci-stats__note">
          {last
            ? "Today's figures use the plan as it stands. They'll move as you update it over the next few steps; the last step shows the final comparison."
            : "These use the plan as it stands now."}
        </p>
      </section>

      <section className="ci-group" aria-label="Have these handy">
        <h3 className="ci-group__title">Have these within reach</h3>
        <ul className="ci-bullets">
          <li>The latest statement for every invested account, for {names.length > 1 ? "each of you" : "you"}.</li>
          <li>Bank and credit-card totals for the last 12 months.</li>
          <li>Anything that changed since last time: work, health, family, home.</li>
        </ul>
        <p className="note">{names.length > 1 ? "Take turns holding the mouse; talk before you type." : "Take your time; you can stop and pick this up later."}</p>
      </section>
    </>
  );
}

/* -------------------------------------------------------------- 2. savings */

function SavingsStep({ plan, before, last, today, update, sameOk, setSameOk }: Ctx & { sameOk: boolean; setSameOk: (v: boolean) => void }) {
  const h = health(plan, last, today);
  const then = last?.snapshot;
  const needsEntry = h !== null && h.months >= 1 && h.untouched && !sameOk;
  const scale = h ? Math.max(h.expected, h.actual, 1) : 1;
  return (
    <>
      <ImportExport plan={plan} update={update} />
      {plan.savings.detail === "total" ? (
        <section className="ci-group" aria-label="Invested total">
          <div className="ci-ask">
            <span className="ci-ask__label">
              Everything you have invested today
              <small>Add up every account for {plan.people.length > 1 ? "both of you" : "you"}: retirement accounts and brokerage. Leave out your home and cash you'd spend this year.</small>
            </span>
            <NumberField kind="money" label="Invested total today" min={0} width="13rem" value={plan.savings.balance} onChange={(balance) => update((p) => ({ ...p, savings: { ...p.savings, balance } }))} />
          </div>
          <p className="note">
            Just use what the statements say today. The plan works in today's dollars, so there's nothing to adjust for inflation.{" "}
            <button type="button" className="link" onClick={() => update((p) => setSavings(p, (x) => switchDetail(x, "accounts")))}>
              Track each account instead
            </button>{" "}
            makes the next check-in a matter of copying each statement.
          </p>
        </section>
      ) : (
        <section className="ci-group" aria-label="Your accounts">
          <h3 className="ci-group__title">{plan.savings.detail === "accounts" ? "Update each account from its latest statement" : "Update each group from your latest statements"}</h3>
          <SavingsEditor plan={plan} update={update} before={before} lockDetail={plan.savings.detail === "accounts"} />
        </section>
      )}

      <section className="ci-group" aria-label="Your home and anything else you own">
        <h3 className="ci-group__title">Your home and anything else you own</h3>
        <p className="note">Update what each is worth today, what you still owe, and any plans to sell.</p>
        <AssetsEditor plan={plan} update={update} before={before} />
      </section>

      <section className="ci-group" aria-label="Life insurance">
        <h3 className="ci-group__title">Life insurance</h3>
        <p className="note">Update each policy's death benefit and premium, and add or remove any that changed.</p>
        <PoliciesEditor plan={plan} update={update} before={before} />
      </section>

      {h && (
        <section className="ci-group ci-health" aria-label="Portfolio health" aria-live="polite">
          <h3 className="ci-group__title">How your savings are doing</h3>
          {needsEntry ? (
            <p className="comment">
              Enter today's total above and you'll see whether you're ahead of or behind what last time's plan expected.{" "}
              <button type="button" className="link" onClick={() => setSameOk(true)}>
                It really is the same
              </button>
            </p>
          ) : (
            <>
              <div className="ci-health__top">
                <b className={`ci-health__figure ci-health__figure--${h.state} num`}>
                  {h.state === "on" ? "On track" : `${h.state === "ahead" ? "Ahead" : "Behind"} by ${money(Math.abs(h.diff))}`}
                </b>
                {h.state !== "on" && (
                  <>
                    <Delta value={h.pct * 100} format={(n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n * 10) / 10)}%`} better="up" />
                  </>
                )}
              </div>
              <div className="ci-bars" role="img" aria-label={`Expected ${money(h.expected)}, actual ${money(h.actual)}`}>
                <div className="ci-bar">
                  <span className="ci-bar__label">Plan expected</span>
                  <span className="ci-bar__track">
                    <i className="ci-bar__fill ci-bar__fill--expected" style={{ width: `${(h.expected / scale) * 100}%` }} />
                  </span>
                  <b className="num">{moneyShort(h.expected)}</b>
                </div>
                <div className="ci-bar">
                  <span className="ci-bar__label">You have</span>
                  <span className="ci-bar__track">
                    <i className={`ci-bar__fill ci-bar__fill--${h.state}`} style={{ width: `${(h.actual / scale) * 100}%` }} />
                  </span>
                  <b className="num">{moneyShort(h.actual)}</b>
                </div>
              </div>
              <p className="comment">
                {h.state === "on" && "Within 2% of what last time's plan expected. Markets and your saving have gone about as assumed."}
                {h.state === "ahead" && "Ahead of plan. Markets did better than the plan assumed, you saved more than planned, or both. Don't count on the extra repeating; treat it as a cushion."}
                {h.state === "behind" &&
                  "Behind plan. Markets did worse than the plan assumed, you saved less than planned, or you took some money out. One stretch of markets isn't a verdict; the numbers on the right show what it does to your chances."}
              </p>
              {h.months >= 1 && then && (
                <p className="note">
                  Last time's plan started from {money(then.balance)}, added {money(then.monthlyContribution)} a month for {Math.round(h.months)} {plural(Math.round(h.months), "month", "months")}
                  {h.contributed > 0 && <> ({money(h.contributed)})</>}, and grew it at {pct1(then.returnBefore)} a year after fees.
                </p>
              )}
            </>
          )}
        </section>
      )}

      {plan.savings.detail !== "accounts" && (
      <section className="ci-group" aria-label="Monthly saving">
        <div className="ci-ask">
          <span className="ci-ask__label">
            Still saving {money(plan.savings.monthlyContribution)} a month?
            <small>
              Count what you both put in: contributions, employer match, automatic transfers.
              {then && <> Last time you planned {money(then.monthlyContribution)}.</>}
            </small>
          </span>
          <span className="ci-ask__control">
            <NumberField kind="money" label="Saved each month" min={0} width="10rem" value={plan.savings.monthlyContribution} onChange={(monthlyContribution) => update((p) => ({ ...p, savings: { ...p.savings, monthlyContribution } }))} />
            <small>a month</small>
            {then && <Delta value={plan.savings.monthlyContribution - then.monthlyContribution} format={(n) => signed(n)} better="up" />}
          </span>
        </div>
      </section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 3. life */

interface LifeItem {
  id: LifeId;
  title: string;
  short: string;
  text: string;
  icon: LucideIcon;
  placeholder: string;
}

const LIFE: LifeItem[] = [
  { id: "income", title: "A job or income change", short: "Work or income", text: "A new job, a raise, fewer hours, a layoff, or a partner starting or stopping work.", icon: Briefcase, placeholder: "What changed, and for whom" },
  { id: "health", title: "A change in health", short: "Health", text: "A diagnosis, a new ongoing cost, or a different view of how long you'll be active.", icon: HeartPulse, placeholder: "What's different, and who it affects" },
  { id: "family", title: "A change in the family", short: "Family", text: "Children, grandchildren, or parents who may need your help or support.", icon: Users, placeholder: "Who, and what kind of help" },
  { id: "home", title: "Something with the home", short: "Home", text: "Moving, selling, buying, or a big repair on the way.", icon: House, placeholder: "What's planned, and roughly when" },
  { id: "windfall", title: "A windfall or inheritance", short: "Windfall", text: "Money that arrived, or is about to, beyond your regular saving.", icon: Gift, placeholder: "Roughly how much, and when" },
  { id: "date", title: "You want to change the freedom date", short: "Freedom date", text: "Sooner, later, or you've simply started to feel differently about it.", icon: CalendarClock, placeholder: "Why the change of heart" },
  { id: "dream", title: "A new dream, or something you no longer want", short: "Dreams", text: "A trip, a place, a project, or a goal that has lost its pull.", icon: Sparkles, placeholder: "What's new, or what's off the list" },
];

function Windfall({ update }: { update: UpdatePlan }) {
  const [amount, setAmount] = useState(0);
  const [added, setAdded] = useState<number | null>(null);
  return (
    <div className="ci-more__row">
      <span className="ci-more__label">Put it into your invested total</span>
      <span className="ci-more__control">
        <NumberField kind="money" label="Amount to add to savings" min={0} width="10rem" value={amount} onChange={(n) => (setAdded(null), setAmount(n))} />
        <button
          type="button"
          className="btn btn--line btn--sm"
          disabled={amount <= 0}
          onClick={() => {
            update((p) => ({ ...p, savings: { ...p.savings, balance: p.savings.balance + amount } }));
            setAdded(amount);
            setAmount(0);
          }}
        >
          Add to savings
        </button>
        {added !== null && <span className="ci-ok">Added {money(added)}</span>}
      </span>
    </div>
  );
}

function LifeControls({ id, ctx }: { id: LifeId; ctx: Ctx }) {
  const { plan, before, update, go, goStep } = ctx;
  switch (id) {
    case "income":
      return (
        <>
          <div className="ci-more__row">
            <span className="ci-more__label">Saved each month now</span>
            <span className="ci-more__control">
              <NumberField kind="money" label="Saved each month" min={0} width="10rem" value={plan.savings.monthlyContribution} onChange={(monthlyContribution) => update((p) => ({ ...p, savings: { ...p.savings, monthlyContribution } }))} />
              <small>a month</small>
            </span>
          </div>
          <p className="note">
            Pay or Social Security changed?{" "}
            <button type="button" className="link" onClick={() => go("money", "income")}>
              Update income on the Money page
            </button>
            . Your place here is saved.
          </p>
        </>
      );
    case "health":
      return (
        <>
          <div className="ci-more__row">
            <span className="ci-more__label">Plan through age</span>
            <span className="ci-more__control ci-more__control--wrap">
              {plan.people.map((p, i) => (
                <span key={i} className="ci-person">
                  <Avatar index={i} name={p.name} />
                  <NumberField
                    label={`Plan ${p.name} through age`}
                    min={60}
                    max={120}
                    width="5rem"
                    value={p.lifeExpectancy}
                    onChange={(lifeExpectancy) => update((q) => ({ ...q, people: q.people.map((x, k) => (k === i ? { ...x, lifeExpectancy } : x)) }))}
                  />
                </span>
              ))}
            </span>
          </div>
          <p className="note">
            Planning through a later age is the safer choice. Health costs are among the built-in costs;{" "}
            <button type="button" className="link" onClick={() => goStep(5)}>
              review them in the assumptions step
            </button>
            .
          </p>
        </>
      );
    case "family":
      return (
        <>
          <Chips label="Add a family goal" templates={["Help with education", "Gifts to family", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">Supporting a parent? Add "Something else", name it, and price it. Added goals show up below.</p>
        </>
      );
    case "home":
      return (
        <>
          <Chips label="Add a home goal" templates={["Home upkeep", "Second home", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">
            The plan doesn't model selling or downsizing a home. Price a big repair or purchase as a goal here, and bring a sale to your planner.
          </p>
        </>
      );
    case "windfall":
      return (
        <>
          <Windfall update={update} />
          <p className="note">Before it's spent or invested, a tax advisor can tell you what's owed on it.</p>
        </>
      );
    case "date":
      return (
        <>
          {plan.people.map((person, i) => (
            <div key={i} className="ci-more__row ci-more__row--slider">
              <span className="ci-more__label">
                When {person.name} stops working <b>{monthLabel(retireMonth(person))}</b>
              </span>
              <Slider
                label={`${person.name}'s age when they stop working`}
                value={person.retireAge}
                min={Math.min(50, Math.floor(person.retireAge))}
                max={Math.max(75, Math.ceil(person.retireAge))}
                step={0.25}
                mark={before.people[i]?.retireAge}
                onChange={(retireAge) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, retireAge } : q)) }))}
                format={(n) => `age ${ageLabel(n)}`}
              />
            </div>
          ))}
        </>
      );
    case "dream":
      return (
        <>
          <Chips label="Add a goal" templates={["Big trips", "Small trips", "Second home", "Charitable giving", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">
            Something you no longer want?{" "}
            <button type="button" className="link" onClick={() => goStep(4)}>
              Take it off in the goals step
            </button>
            .
          </p>
        </>
      );
  }
}

function LifeStep({ ctx, life, setLife }: { ctx: Ctx; life: LifeState; setLife: (fn: (l: LifeState) => LifeState) => void }) {
  const couple = ctx.plan.people.length > 1;
  const set = (id: LifeId, patch: Partial<{ on: boolean; note: string }>) =>
    setLife((l) => ({ ...l, [id]: { on: l[id]?.on ?? false, note: l[id]?.note ?? "", ...patch } }));
  return (
    <>
      <p className="note ci-life__hint">
        {couple ? "Ask each other each question; either of you can say yes." : "Ask yourself each question."} A yes opens the controls to act on it right here. Skip anything that doesn't apply.
      </p>
      <ul className="ci-lifelist">
        {LIFE.map((item) => {
          const state = life[item.id];
          const on = state?.on ?? false;
          const Icon = item.icon;
          return (
            <li key={item.id} className={`ci-life${on ? " is-on" : ""}`}>
              <label className="ci-life__top">
                <span className="ci-life__icon" aria-hidden>
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="ci-life__text">
                  <b>{item.title}</b>
                  <small>{item.text}</small>
                </span>
                <span className="ci-life__answer">
                  <span className="ci-life__yes" aria-hidden>
                    {on ? "Yes" : "No"}
                  </span>
                  <Switch checked={on} onChange={(v) => set(item.id, { on: v })} />
                </span>
              </label>
              {on && (
                <div className="ci-more">
                  <LifeControls id={item.id} ctx={ctx} />
                  <input className="text-input" aria-label={`${item.title}: a note for your records`} placeholder={item.placeholder} value={state?.note ?? ""} onChange={(e) => set(item.id, { note: e.target.value })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <AddedGoals plan={ctx.plan} before={ctx.before} update={ctx.update} />
    </>
  );
}

/* ---------------------------------------------------------------- 4. spend */

function AmountRow({
  name,
  tag,
  words,
  value,
  was,
  kind,
  periodic = false,
  onChange,
}: {
  name: string;
  tag: ReactNode;
  words: string;
  value: number;
  was: number | undefined;
  kind: "money" | "percent";
  /** A yearly amount that can be typed per month instead. */
  periodic?: boolean;
  onChange: (n: number) => void;
}) {
  const nudge = (f: number) => onChange(kind === "percent" ? Math.round(value * f * 10000) / 10000 : Math.round(value * f));
  const fmt = (n: number) => (kind === "percent" ? pct1(n) : money(n));
  return (
    <li className="ci-row">
      <div className="ci-row__what">
        <span className="ci-row__name">
          <b>{name || "Unnamed goal"}</b>
          {tag}
        </span>
        <small>{words}</small>
      </div>
      <div className="ci-row__ctl">
        <button type="button" className="ci-nudge" aria-label={`Lower ${name} by 10%`} disabled={value <= 0} onClick={() => nudge(0.9)}>
          <Minus size={12} strokeWidth={2.4} aria-hidden />
          10%
        </button>
        {periodic ? (
          <AnnualAmount label={`${name} amount`} value={value} onChange={onChange} />
        ) : (
          <NumberField kind={kind} label={`${name} amount`} min={0} width={kind === "percent" ? "6rem" : "9rem"} value={value} onChange={onChange} />
        )}
        <button type="button" className="ci-nudge" aria-label={`Raise ${name} by 10%`} disabled={value <= 0} onClick={() => nudge(1.1)}>
          <Plus size={12} strokeWidth={2.4} aria-hidden />
          10%
        </button>
      </div>
      {was !== undefined && Math.abs(was - value) > 1e-9 && <span className="ci-row__was">was {fmt(was)}</span>}
    </li>
  );
}

function LivingCheck({ goal: g, update }: { goal: Goal; update: UpdatePlan }) {
  const [actual, setActual] = useState(0);
  const planned = (g.amount * g.count) / g.everyYears;
  const diff = actual - planned;
  return (
    <div className="ci-living">
      <h3 className="ci-group__title">Check everyday living against real life</h3>
      <p className="comment">
        This is usually the biggest number, and the one that drifts most. Add up the last 12 months from your bank and credit-card statements, leaving out one-off big items that have their own goal.
      </p>
      <div className="ci-ask">
        <span className="ci-ask__label">
          Actual spending, last 12 months
          <small>The plan has {money(planned)} a year.</small>
        </span>
        <span className="ci-ask__control">
          <AnnualAmount label="Actual spending over the last 12 months" width="10rem" value={actual} onChange={setActual} />
          <small>a year</small>
        </span>
      </div>
      {actual > 0 && (
        <p className="comment" aria-live="polite">
          {Math.abs(diff) < planned * 0.03 ? (
            <>That's within 3% of what the plan assumes. The amount looks right.</>
          ) : (
            <>
              That's <b>{money(Math.abs(diff))}</b> {diff > 0 ? "more" : "less"} than the plan assumes ({pct1(Math.abs(diff) / (planned || 1))}).{" "}
              {diff > 0 ? "If this is what life costs, the plan is underestimating it." : "If it's a real change, the plan is giving you more room than it needs."}{" "}
              <button type="button" className="link" onClick={() => patchGoalIn(update, g.id, { amount: Math.round((actual * g.everyYears) / g.count) })}>
                Use {money(actual)}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function SpendingStep({ plan, before, result, last, update }: Ctx) {
  const recurring = plan.goals.filter((g) => g.frequency === "recurring");
  const living = recurring.filter((g) => g.category === "living");
  const rest = PRIORITIES.flatMap((p) => recurring.filter((g) => g.category !== "living" && g.priority === p));
  const builtIn = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined && b.enabled);
  const wasGoal = (id: string) => {
    const b = before.goals.find((g) => g.id === id);
    return b && b.frequency === "recurring" ? b.amount : undefined;
  };
  const row = (g: Goal) => (
    <AmountRow
      key={g.id}
      name={g.name}
      tag={<span className={`tag tag--${g.priority}`}>{PRIORITY_LABEL[g.priority]}</span>}
      words={g.amount > 0 ? yearlyWords(g) : "Not priced yet, so the plan isn't counting it"}
      value={g.amount}
      was={wasGoal(g.id)}
      kind="money"
      periodic={(g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1)}
      onChange={(amount) => patchGoalIn(update, g.id, { amount })}
    />
  );
  const spend = result.averageAnnualCost;
  const thenSpend = last?.snapshot.averageAnnualCost;
  return (
    <>
      <p className="ci-cost">
        Freedom costs about <b className="num">{money(spend)}</b> a year on average, in today's dollars.
        {thenSpend !== undefined && (
          <>
            {" "}
            <Delta value={spend - thenSpend} format={(n) => signed(n)} better="down" /> <span className="ci-cost__since">since last time</span>
          </>
        )}
      </p>

      {living.length > 0 ? (
        <>
          {living.map((g) => (
            <LivingCheck key={g.id} goal={g} update={update} />
          ))}
        </>
      ) : (
        <div className="ci-living">
          <h3 className="ci-group__title">Everyday living isn't on your list</h3>
          <p className="comment">It's usually the biggest number. Add it, then price it from the last 12 months of statements.</p>
          <Chips label="Add everyday living" templates={["Everyday living"]} onAdd={(t) => addGoalFrom(update, t)} />
        </div>
      )}

      <section className="ci-group" aria-label="Recurring costs">
        <h3 className="ci-group__title">Still about right?</h3>
        <p className="note">Change an amount, or nudge it 10% up or down. Today's dollars. One-time goals, like a second home, are in the next step.</p>
        {recurring.length === 0 && builtIn.length === 0 ? (
          <p className="comment">No recurring goals yet.</p>
        ) : (
          <ul className="ci-rows">
            {living.map(row)}
            {rest.map(row)}
          </ul>
        )}
      </section>

      {builtIn.length > 0 && (
        <section className="ci-group" aria-label="Built-in costs">
          <h3 className="ci-group__title">Built-in costs</h3>
          <p className="note">Health care, long-term care and the unplanned-costs cushion. Switch any of them off in the assumptions step.</p>
          <ul className="ci-rows">
            {builtIn.map((b) => (
              <AmountRow
                key={b.id}
                name={BASELINE_INFO[b.id].label}
                tag={<span className="tag ci-tag--base">Built in</span>}
                words={baselineWords(b, plan.people.length)}
                value={b.amount}
                was={before.baseline.find((x) => x.id === b.id)?.amount}
                kind={BASELINE_INFO[b.id].unit === "share" ? "percent" : "money"}
                periodic={BASELINE_INFO[b.id].unit !== "share"}
                onChange={(amount) => update((p) => ({ ...p, baseline: p.baseline.map((x) => (x.id === b.id ? { ...x, amount } : x)) }))}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- 5. goals */

function GoalsStep({ plan, before, update }: Ctx) {
  const people = plan.people;
  const paired = people.length >= 2;
  const [mode, setMode] = useState<"together" | "each">(paired ? "each" : "together");
  const names: [string, string] = [people[0]?.name ?? "One of you", people[1]?.name ?? "the other"];
  const showEach = paired && mode === "each";

  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({
      ...p,
      goals: p.goals.map((g) => (g.id === id ? { ...g, votes: Array.from({ length: p.people.length }, (_, i) => (i === person ? vote : (g.votes[i] ?? null))) } : g)),
    }));
  /** Settle a goal on one priority: the plan uses it and both of you have said it. */
  const agree = (g: Goal, priority: Priority) =>
    update((p) => ({ ...p, goals: p.goals.map((x) => (x.id === g.id ? { ...x, priority, votes: p.people.map(() => priority) } : x)) }));

  const counts = { agree: 0, differ: 0, open: 0 };
  for (const g of plan.goals) counts[alignment(g, paired)]++;
  const total = plan.goals.length;

  return (
    <>
      {paired && (
        <div className="ci-group">
          <Segmented
            label="How you set priorities"
            value={mode}
            options={[
              { value: "together", label: "Decide together", title: "Set one agreed priority for each goal" },
              { value: "each", label: "Each of you", title: "Each of you says how you see every goal" },
            ]}
            onChange={setMode}
          />
          <p className="comment" aria-live="polite">
            {total === 0
              ? "No goals yet. Add one below."
              : counts.open === total
                ? "Neither of you has said how you see these yet. Take turns: each of you answers every goal."
                : counts.differ === 0 && counts.open === 0
                  ? `You agree on all ${total} ${plural(total, "goal", "goals")}.`
                  : `You agree on ${counts.agree} of ${total}. ${counts.differ > 0 ? `You see ${counts.differ} differently: talk those through.` : ""}${counts.open > 0 ? ` ${counts.open} still ${plural(counts.open, "needs", "need")} an answer.` : ""}`}
          </p>
          {showEach && <p className="note">The plan uses the agreed priority. Where you differ, talk it through and settle on one.</p>}
        </div>
      )}

      {PRIORITIES.map((priority) => {
        const goals = plan.goals.filter((g) => g.priority === priority);
        return (
          <section key={priority} className={`ci-tier ci-tier--${priority}`} aria-label={TIER_TITLE[priority]}>
            <div className="ci-tier__head">
              <h3>{TIER_TITLE[priority]}</h3>
              <span>{PRIORITY_HINT[priority]}</span>
            </div>
            {goals.length === 0 ? (
              <p className="note ci-tier__empty">Nothing here. Move a goal here, or add one below.</p>
            ) : (
              <ul className="ci-goals">
                {goals.map((g) => {
                  const votes = votesOf(g, people.length);
                  const state = alignment(g, paired);
                  const a = votes[0];
                  const b = votes[1];
                  const label = g.name.trim() || "this goal";
                  const isNew = !before.goals.some((x) => x.id === g.id);
                  const bothSame = paired && a !== null && a === b && a !== "skip" && a !== g.priority ? (a as Priority) : null;
                  return (
                    <li key={g.id} className={`ci-goal${state === "differ" && showEach ? " is-differ" : ""}`}>
                      <div className="ci-goal__main">
                        <div className="ci-goal__name">
                          {isNew ? (
                            <NewGoalFields goal={g} update={update} />
                          ) : (
                            <>
                              <b>{label}</b>
                              <small>{g.amount > 0 ? yearlyWords(g).replace(" a year", g.frequency === "once" ? "" : " a year") : "Not priced yet"}</small>
                            </>
                          )}
                        </div>
                        <div className="ci-goal__ctl">
                          {showEach ? (
                            people.slice(0, 2).map((p, i) => (
                              <span className="ci-vote" key={i}>
                                <Avatar index={i} name={p.name} />
                                <Segmented size="sm" label={`${p.name}'s view of ${label}`} value={votes[i]} options={VOTE_OPTIONS} onChange={(v) => setVote(g.id, i, v)} />
                              </span>
                            ))
                          ) : (
                            <Segmented size="sm" label={`Agreed priority for ${label}`} value={g.priority} options={PRIORITY_OPTIONS} onChange={(p) => patchGoalIn(update, g.id, { priority: p })} />
                          )}
                        </div>
                        <button type="button" className="icon-btn" aria-label={`Remove ${label}`} onClick={() => removeGoalFrom(update, g.id)}>
                          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                      {showEach && state === "differ" && a !== null && b !== null && (
                        <div className="ci-talk">
                          <p className="comment">
                            {names[0]}: <b>{PRIORITY_LABEL[a]}</b> · {names[1]}: <b>{PRIORITY_LABEL[b]}</b>. {prompt(a, b, names)}
                          </p>
                          <span className="ci-talk__actions">
                            <span>Agree on</span>
                            {PRIORITIES.filter((p) => p === a || p === b).map((p) => (
                              <button key={p} type="button" className="btn btn--line btn--sm" aria-label={`Agree on ${PRIORITY_LABEL[p]} for ${label}`} onClick={() => agree(g, p)}>
                                {PRIORITY_LABEL[p]}
                              </button>
                            ))}
                          </span>
                        </div>
                      )}
                      {showEach && state !== "differ" && bothSame && (
                        <p className="ci-talk ci-talk--same">
                          <span>
                            You both said <b>{PRIORITY_LABEL[bothSame]}</b>; the plan has <b>{PRIORITY_LABEL[g.priority]}</b>.
                          </span>
                          <button type="button" className="link" aria-label={`Use ${PRIORITY_LABEL[bothSame]} for ${label}`} onClick={() => agree(g, bothSame)}>
                            Use {PRIORITY_LABEL[bothSame]}
                          </button>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <div className="ci-group">
        <h3 className="ci-group__title">Add a goal</h3>
        <Chips label="Add a goal" templates={GOAL_TEMPLATES.map((t) => t.label)} onAdd={(t) => addGoalFrom(update, t)} />
      </div>
    </>
  );
}

/* ------------------------------------------------------------ 6. assumptions */

function AssumptionsStep({ plan, result, update, go }: Ctx) {
  const a = plan.assumptions;
  const preset = matchingPreset(a);
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const set = (key: "withdrawalTax" | "fees", value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  return (
    <>
      <section className="ci-group" aria-label="Return assumptions">
        <div className="ci-group__head">
          <h3 className="ci-group__title">Your set of assumptions</h3>
          <span className="ci-group__aside">{preset ? `On ${preset.label}` : "On Custom numbers"}</span>
        </div>
        <div className="ci-presets" role="radiogroup" aria-label="Assumption preset">
          {ASSUMPTION_PRESETS.map((pr) => (
            <button
              key={pr.id}
              type="button"
              role="radio"
              aria-checked={preset?.id === pr.id}
              className="ci-preset"
              onClick={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }))}
            >
              <b>{pr.label}</b>
              <span>{pr.summary}</span>
              <small>
                {pct1(pr.values.returnBefore)} saving · {pct1(pr.values.returnAfter)} in freedom
              </small>
            </button>
          ))}
          {!preset && (
            <button type="button" role="radio" aria-checked className="ci-preset" disabled>
              <b>Custom</b>
              <span>Your own numbers, set on the Assumptions page.</span>
              <small>
                {pct1(a.returnBefore)} saving · {pct1(a.returnAfter)} in freedom
              </small>
            </button>
          )}
        </div>
        <p className="note">
          Change these only if the outlook has changed, not because of a good or bad year. Chasing recent results usually means assuming the most after the best run and the least after the worst.{" "}
          <button type="button" className="link" onClick={() => go("assumptions")}>
            Open the Assumptions page
          </button>{" "}
          for the details.
        </p>
      </section>

      <section className="ci-group" aria-label="Fees and tax">
        <div className="ci-ask">
          <span className="ci-ask__label">
            Did your advisor or fund fees change?
            <small>
              Yearly investment and advice fees, as a share of what you have invested.
              {feeCost !== undefined && <> At {pct2(a.fees)}, they cost about {money(Math.abs(feeCost))} a year on average in freedom.</>}
            </small>
          </span>
          <span className="ci-ask__control">
            <NumberField kind="percent" label="Fees, percent" min={0} max={0.05} width="7rem" value={a.fees} onChange={(n) => set("fees", n)} />
            {!same(a.fees, DEFAULT_FEES) && (
              <button type="button" className="link" onClick={() => set("fees", DEFAULT_FEES)}>
                Use the default {pct2(DEFAULT_FEES)}
              </button>
            )}
          </span>
        </div>
        <div className="ci-ask">
          <span className="ci-ask__label">
            Tax on money you take out
            <small>
              One flat rate on withdrawals. A tax advisor can turn it into a real strategy.{" "}
              <button type="button" className="link" onClick={() => go("next")}>
                See next steps
              </button>
            </small>
          </span>
          <span className="ci-ask__control">
            <NumberField kind="percent" label="Tax on withdrawals, percent" min={0} max={0.6} width="7rem" value={a.withdrawalTax} onChange={(n) => set("withdrawalTax", n)} />
          </span>
        </div>
      </section>

      <section className="ci-group" aria-label="Built-in costs">
        <h3 className="ci-group__title">Built-in costs</h3>
        <p className="note">Costs nearly every household has in freedom. Keep each one unless you have a reason; switching one off makes the plan look better than it is.</p>
        <ul className="ci-builtin">
          {items.map((b) => (
            <li key={b.id} className={b.enabled ? "" : "is-off"}>
              <label>
                <span className="ci-builtin__text">
                  <b>{BASELINE_INFO[b.id].label}</b>
                  <small>{b.enabled ? baselineWords(b, plan.people.length) : "Off: the plan isn't counting it"}</small>
                </span>
                <Switch checked={b.enabled} onChange={(enabled) => update((p) => ({ ...p, baseline: p.baseline.map((x) => (x.id === b.id ? { ...x, enabled } : x)) }))} />
                <span className="sr-only">{BASELINE_INFO[b.id].label}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/* ----------------------------------------------------------------- 7. wrap */

function WrapStep({
  ctx,
  start,
  life,
  recs,
  notes,
  setNotes,
}: {
  ctx: Ctx;
  start: Result | null;
  life: LifeState;
  recs: PageProps["recs"];
  notes: string;
  setNotes: (s: string) => void;
}) {
  const { plan, before, result, update, today } = ctx;
  const changes = useMemo(() => describeChanges(before, plan), [before, plan]);
  const noted = LIFE.filter((l) => life[l.id]?.on);
  const cadence = plan.reviews.cadenceMonths;
  const next = addMonths(today, cadence);
  return (
    <>
      <section className="ci-group" aria-label="What changed">
        <h3 className="ci-group__title">What changed in this check-in</h3>
        {changes.length > 0 ? (
          <ul className="ci-bullets">
            {changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        ) : (
          <p className="comment">Nothing changed in the plan. That's a perfectly good result: the plan still fits your life.</p>
        )}
        {noted.length > 0 && (
          <div className="ci-noted">
            <b>You told each other</b>
            <ul className="ci-bullets">
              {noted.map((l) => (
                <li key={l.id}>
                  {l.short}: {life[l.id]?.note.trim() || "yes"}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="ci-wrapstats" aria-label="Outcome now against the start">
        <div className="ci-wrapstats__ring">
          <Ring value={Math.max(0, result.fundedRatio)} size={132} stroke={12}>
            <span className="ci-ring__pct">{fundedText(result.fundedRatio)}</span>
            <span className="ci-ring__label">funded</span>
          </Ring>
          <p className="note">{start ? "Now, against when this check-in began" : "Working out where you started…"}</p>
        </div>
        <Stats now={figsOf(result)} then={start ? figsOf(start) : null} thenWord="Started at" />
      </section>

      {recs.length > 0 && (
        <section className="ci-group" aria-label="Bring these to your advisors">
          <h3 className="ci-group__title">Bring these to your planner or tax advisor</h3>
          <ul className="ci-recs">
            {recs.slice(0, 3).map((r) => (
              <li key={r.id}>
                <span className={`ci-advisor ci-advisor--${r.advisor}`} aria-hidden>
                  {ADVISOR_INITIALS[r.advisor]}
                </span>
                <span className="ci-recs__text">
                  <b>{r.title}</b>
                  <small>{ADVISORS[r.advisor].title}</small>
                </span>
                <span className={`tag tag--${r.urgency}`}>{{ now: "Now", soon: "Before freedom", later: "Worth doing" }[r.urgency]}</span>
              </li>
            ))}
          </ul>
          <button type="button" className="link ci-recs__all" onClick={() => ctx.go("next")}>
            See all next steps
          </button>
        </section>
      )}

      <section className="ci-group" aria-label="Next check-in">
        <div className="ci-ask">
          <span className="ci-ask__label">
            How often would you like to check in?
            <small>
              Next check-in around <b>{dateLong(next)}</b>.
            </small>
          </span>
          <Segmented
            label="Check-in cadence"
            value={String(cadence) as "3" | "6" | "12"}
            options={[
              { value: "3", label: "Every 3 months" },
              { value: "6", label: "Every 6 months" },
              { value: "12", label: "Every year" },
            ]}
            onChange={(v) => update((p) => ({ ...p, reviews: { ...p.reviews, cadenceMonths: Number(v) as 3 | 6 | 12 } }))}
          />
        </div>
      </section>

      <section className="ci-group" aria-label="Notes">
        <label className="ci-group__title" htmlFor="ci-notes">
          Notes for next time
        </label>
        <textarea id="ci-notes" rows={4} placeholder="Anything you decided, or want to remember to raise with an advisor." value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>
    </>
  );
}

/* ----------------------------------------------------------------- aside */


/* --------------------------------------------------------------- history */

function History({ history }: { history: ReviewRecord[] }) {
  if (history.length === 0) return null;
  const rows = [...history].reverse();
  return (
    <section className="sec ci-hist" aria-labelledby="ci-hist-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ci-hist-title">
          Your reviews so far
        </h2>
        <span className="sec__aside">
          {history.length} {plural(history.length, "review", "reviews")}
        </span>
      </div>
      <ol className="ci-timeline">
        {rows.map((r) => {
          const n = r.changes.length;
          return (
            <li key={r.id} className="ci-timeline__item">
              <span className="ci-timeline__dot" aria-hidden />
              <div className="ci-timeline__row">
                <b>{dateShort(new Date(r.date))}</b>
                <span className="tag">{r.kind === "setup" ? "Setup" : "Check-in"}</span>
                <span className="ci-timeline__fig">
                  <b className="num">{fundedText(r.snapshot.fundedRatio)}</b> funded
                </span>
                <span className="ci-timeline__fig">
                  <b className="num">{percent(r.snapshot.lasts)}</b> chance
                </span>
                <span className="ci-timeline__fig">
                  <b className="num">{n}</b> {plural(n, "change", "changes")}
                </span>
              </div>
              {(n > 0 || r.notes.trim()) && (
                <details className="ci-timeline__more">
                  <summary>Details</summary>
                  {n > 0 && (
                    <ul className="ci-bullets">
                      {r.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {r.notes.trim() && <blockquote className="ci-quote">{r.notes}</blockquote>}
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ page */

function NeedsSetup() {
  return (
    <div className="stack ci">
      <header className="page-head">
        <h1>Check-in</h1>
        <p>A regular review of your plan, like the one a good advisor would run with you.</p>
      </header>
      <section className="sec ci-needs" aria-labelledby="ci-needs-title">
        <div>
          <h2 className="sec__title" id="ci-needs-title">
            Set up your plan first
          </h2>
          <p className="comment">
            A check-in compares today with the last time you looked, so it needs a starting point. The guided setup takes about 20 minutes and you can stop and pick it up later.
          </p>
        </div>
        <a className="btn" href="#/setup">
          Start the setup
        </a>
      </section>
    </div>
  );
}

function Flow(props: PageProps) {
  const { plan, result, update, recs, go, advisor } = props;
  const [draft] = useState(() => loadDraft(plan));
  const before = draft.before;
  const [today] = useState(() => new Date());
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
  const start = useMemo(() => (reachedWrap ? project(before, { skipEarliest: true }) : null), [before, reachedWrap]);

  const ctx: Ctx = { plan, before, result, update, go, goStep, last, today, advisor };

  const finish = () => {
    finished.current = true;
    const lifeLines = LIFE.filter((l) => life[l.id]?.on).map((l) => `${l.short}: ${life[l.id]?.note.trim() || "yes"}`);
    const text = [...lifeLines, notes.trim()].filter(Boolean).join("\n");
    update((p) => completeReview(p, project(p), { kind: "check-in", changes: describeChanges(before, p), notes: text }));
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
    ? moneyShort(plan.savings.balance)
    : h.months >= 1 && h.untouched && !sameOk
      ? `${moneyShort(plan.savings.balance)}, not updated`
      : h.state === "on"
        ? `${moneyShort(plan.savings.balance)}, on track`
        : `${moneyShort(plan.savings.balance)}, ${h.state === "ahead" ? "ahead" : "behind"} ${moneyShort(Math.abs(h.diff))}`;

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

export function CheckInPage(props: PageProps) {
  if (!props.plan.setupDone) return <NeedsSetup />;
  return <Flow {...props} />;
}
