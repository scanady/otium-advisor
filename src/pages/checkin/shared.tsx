import { Plus, Trash2 } from "lucide-react";
import { type ReactNode } from "react";
import { Delta } from "../../components/answer";
import { addFromTemplate, removeGoal } from "../../assets";
import { AnnualAmount, NumberField } from "../../components/fields";
import { type Advisor, type Result } from "../../engine";
import { duration, money, monthLabel, percent, points, rate, signed } from "../../format";
import { ASSUMPTION_PRESETS, BASELINE_INFO, GOAL_TEMPLATES, PRIORITIES, PRIORITY_HINT, PRIORITY_LABEL, newId, type Assumptions, type BaselineCost, type Goal, type GoalTemplate, type Plan, type Priority, type ReviewRecord, type Snapshot, type Vote } from "../../plan";
import { expectedBalance, monthsBetween } from "../../review";
import type { PageProps, UpdatePlan } from "../types";

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
export const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();
export const dateLong = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
export const dateShort = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

export function ago(from: Date, to: Date): string {
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (days < 1) return "today";
  if (days < 14) return `${days} days ago`;
  const months = monthsBetween(from, to);
  if (months < 2) return `${Math.round(days / 7)} weeks ago`;
  if (months < 24) return `${Math.round(months)} months ago`;
  return `${Math.round(months / 12)} years ago`;
}

export const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;
export const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
export const matchingPreset = (a: Assumptions) => ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => same(p.values[k], a[k])));

export const ADVISOR_INITIALS: Record<Advisor, string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };

export type Figs = Pick<Snapshot, "fundedRatio" | "lasts" | "nestEgg" | "projectedAtFreedom" | "requiredMonthly" | "freedomMonth" | "averageAnnualCost">;

export const figsOf = (r: Result): Figs => ({
  fundedRatio: r.fundedRatio,
  lasts: r.odds.lasts,
  nestEgg: r.requirement.nestEgg,
  projectedAtFreedom: r.projectedAtFreedom,
  requiredMonthly: r.requiredMonthly,
  freedomMonth: r.timeline.freedom,
  averageAnnualCost: r.averageAnnualCost,
});

export const fundedText = (ratio: number) => percent(Math.max(0, Math.min(ratio, 9.99)));
export const fundedPct = (ratio: number) => Math.max(0, Math.min(ratio, 9.99)) * 100;

/** How the savings compare with where last time's plan expected them to be. */
export function health(plan: Plan, last: ReviewRecord | undefined, today: Date) {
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

export const spendingAdjusted = (before: Plan, plan: Plan) => {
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

export const goalChanges = (before: Plan, plan: Plan) => {
  let n = 0;
  for (const g of plan.goals) {
    const b = before.goals.find((x) => x.id === g.id);
    if (!b || b.priority !== g.priority) n++;
  }
  for (const b of before.goals) if (!plan.goals.some((g) => g.id === b.id)) n++;
  return n;
};

export const assumptionChanges = (before: Plan, plan: Plan) => {
  let n = 0;
  for (const k of Object.keys(plan.assumptions) as Exclude<keyof Assumptions, "withdrawalTaxAuto">[]) if (k !== ("withdrawalTaxAuto" as string) && !same(before.assumptions[k] ?? 0, plan.assumptions[k])) n++;
  for (const c of plan.baseline) if (before.baseline.find((x) => x.id === c.id)?.enabled !== c.enabled) n++;
  return n;
};

export const votesOf = (g: Goal, n: number): (Vote | null)[] => Array.from({ length: n }, (_, i) => g.votes[i] ?? null);

export function alignment(g: Goal, paired: boolean): "agree" | "differ" | "open" {
  if (!paired) return "open";
  const a = g.votes[0] ?? null;
  const b = g.votes[1] ?? null;
  if (a === null || b === null) return "open";
  return a === b ? "agree" : "differ";
}

/** One line to start the conversation, from the two answers. */
export function prompt(a: Vote, b: Vote, names: [string, string]): string {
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

export const VOTE_OPTIONS: { value: Vote; label: string; title: string }[] = [
  ...PRIORITIES.map((p) => ({ value: p as Vote, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] })),
  { value: "skip", label: "Skip", title: "Leave this out of the plan" },
];
export const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] }));
export const TIER_TITLE: Record<Priority, string> = { need: "Needs", want: "Wants", wish: "Wishes" };

export function yearlyWords(g: Goal): string {
  const yearly = (g.amount * g.count) / g.everyYears;
  const detail = [g.count > 1 ? `${g.count} at ${money(g.amount)} each` : "", g.everyYears > 1 ? `every ${g.everyYears} years` : ""].filter(Boolean).join(", ");
  return `${money(yearly)} a year${detail ? ` (${detail})` : ""}`;
}

export function baselineWords(b: BaselineCost, people: number): string {
  if (BASELINE_INFO[b.id].unit === "share") return `${rate(b.amount)} on top of your recurring goals`;
  return `${money(b.amount)} a year${people > 1 ? " each" : ""}`;
}

export const addGoalFrom = (update: UpdatePlan, t: GoalTemplate) => update((p) => addFromTemplate(p, t, newId()));

export const removeGoalFrom = (update: UpdatePlan, id: string) => update((p) => removeGoal(p, id));

export const patchGoalIn = (update: UpdatePlan, id: string, patch: Partial<Goal>) =>
  update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

export interface Ctx {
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

/* ------------------------------------------------------------ small pieces */

export function Avatar({ index, name }: { index: number; name: string }) {
  return (
    <span className={`ci-avatar ci-avatar--${index}`} aria-hidden>
      {initial(name, index)}
    </span>
  );
}

export function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <span className="ci-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="ci-switch__track" aria-hidden />
    </span>
  );
}

export function Chips({ templates, onAdd, label }: { templates: string[]; onAdd: (t: GoalTemplate) => void; label: string }) {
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
export function NewGoalFields({ goal: g, update }: { goal: Goal; update: UpdatePlan }) {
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

export function AddedGoals({ plan, before, update }: Pick<Ctx, "plan" | "before" | "update">) {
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
export function Stats({ now, then, thenWord }: { now: Figs; then: Figs | null; thenWord: string }) {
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
      big: money(now.nestEgg),
      was: then ? money(then.nestEgg) : undefined,
      delta: then && <Delta value={now.nestEgg - then.nestEgg} format={(n) => signed(n)} better="down" />,
    },
    {
      id: "projected",
      label: "Projected at freedom",
      big: money(now.projectedAtFreedom),
      was: then ? money(then.projectedAtFreedom) : undefined,
      delta: then && <Delta value={now.projectedAtFreedom - then.projectedAtFreedom} format={(n) => signed(n)} better="up" />,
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
