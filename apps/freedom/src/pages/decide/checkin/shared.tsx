import { Trash2 } from "lucide-react";
import { type ReactNode } from "react";
import { Delta } from "../../../components/answer";
import { addFromTemplate, removeGoal } from "@kumiren/engine/assets";
import { NumberField } from "@kumiren/ui/fields";
import { AnnualAmount } from "../../../components/fields";
import { AddRow } from "@kumiren/ui/AddRow";
import { type Result } from "@kumiren/engine";
import { chanceChange, chancePercent, duration, estimate, fundedPercent, money, monthLabel, points, rate, signed } from "@kumiren/engine/format";
import { PRESET_KEYS, matchingPreset, sameNumber } from "../../../presets";
import { BASELINE_INFO, GOAL_TEMPLATES, newId, type BaselineCost, type Goal, type GoalTemplate, type Plan, type ReviewRecord, type Snapshot } from "@kumiren/engine/plan";
import { expectedBalance, monthsBetween } from "../../../review";
import type { UpdatePlan } from "../../types";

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

export type Figs = Pick<Snapshot, "coreCoverage" | "needsHold" | "nestEgg" | "projectedAtFreedom" | "requiredMonthly" | "freedomMonth" | "averageAnnualCost">;

export const figsOf = (r: Result): Figs => ({
  coreCoverage: r.onPlan.coreCoverage,
  needsHold: r.odds.markets?.needsHold ?? null,
  nestEgg: r.requirement.nestEgg,
  projectedAtFreedom: r.projectedAtFreedom,
  requiredMonthly: r.requiredMonthly,
  freedomMonth: r.timeline.freedom,
  averageAnnualCost: r.averageAnnualCost,
});

export const fundedText = (ratio: number) => fundedPercent(ratio);
export const fundedPct = (ratio: number) => Math.max(0, Math.min(ratio, 1)) * 100;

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

/** Counted the way `describeChanges` lists them: a preset swap is one change, and a worked-out tax rate moving with the accounts is none. */
export const assumptionChanges = (before: Plan, plan: Plan) => {
  const was = before.assumptions;
  const now = plan.assumptions;
  const market = PRESET_KEYS.filter((k) => !sameNumber(was[k], now[k])).length;
  let n = market > 0 && matchingPreset(was) && matchingPreset(now) ? 1 : market;
  if (!(was.withdrawalTaxAuto && now.withdrawalTaxAuto) && !sameNumber(was.withdrawalTax, now.withdrawalTax)) n++;
  if (!sameNumber(was.gainsTax, now.gainsTax)) n++;
  if (!sameNumber(was.fees, now.fees)) n++;
  for (const c of plan.baseline) {
    const b = before.baseline.find((x) => x.id === c.id);
    if (b?.enabled !== c.enabled || (b && c.enabled && b.amount !== c.amount)) n++;
  }
  return n;
};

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

export const removeGoalFrom = (update: UpdatePlan, id: string, name: string) => update((p) => removeGoal(p, id), { undo: `Removed ${name.trim() || "the goal"}` });

export const patchGoalIn = (update: UpdatePlan, id: string, patch: Partial<Goal>) =>
  update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

export interface Ctx {
  plan: Plan;
  before: Plan;
  result: Result;
  update: UpdatePlan;
  last: ReviewRecord | undefined;
  today: Date;
}

/* ------------------------------------------------------------ small pieces */

export function Chips({ templates, onAdd, label }: { templates: string[]; onAdd: (t: GoalTemplate) => void; label: string }) {
  const list = GOAL_TEMPLATES.filter((t) => templates.includes(t.label));
  return <AddRow label={label} options={list.map((t) => ({ key: t.label, label: t.label, onAdd: () => onAdd(t) }))} />;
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
            <button type="button" className="icon-btn" aria-label={`Remove ${g.name || "this goal"}`} onClick={() => removeGoalFrom(update, g.id, g.name)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="note">Goals you add start at $0, so the plan isn't counting them until you price them.</p>
    </div>
  );
}

/** Stands in for the outcome figures on a plan with nothing entered: honest, and says what to enter first. */
export function NoFigures() {
  return (
    <div className="ci-group" role="note">
      <p className="note">
        There are no figures yet because nothing is entered: no goals priced and no savings. Add what you want freedom to hold and what you have saved, and the funding, the saving it takes and the freedom date appear here.
      </p>
      <p className="note">
        <a className="link" href="#/setup">
          Set up your plan
        </a>{" "}
        or{" "}
        <a className="link" href="#/money">
          add savings on Money
        </a>
        .
      </p>
    </div>
  );
}

/** Under 1% of the figure it is measured against: too small to colour. */
export const small = (base: number) => Math.abs(base) * 0.01;

/** Figures now against a reference, each with a green or red pill. */
export function Stats({ now, then, thenWord, marketsKnown = true }: { now: Figs; then: Figs | null; thenWord: string; /** False until the market histories have answered: that tile holds a skeleton rather than a dash. */ marketsKnown?: boolean }) {
  const cards: { id: string; label: string; big: string; was?: string; delta?: ReactNode }[] = [
    {
      id: "funded",
      label: "Core funded on your plan",
      big: now.coreCoverage === null ? "—" : fundedText(now.coreCoverage),
      // A check-in made before the freedom answer didn't record it.
      was: then?.coreCoverage != null ? fundedText(then.coreCoverage) : undefined,
      delta: then?.coreCoverage != null && now.coreCoverage !== null && <Delta value={fundedPct(now.coreCoverage) - fundedPct(then.coreCoverage)} format={points} better="up" immaterial={1} />,
    },
    {
      id: "holds",
      label: "Needs last to the end",
      big: marketsKnown && now.needsHold != null ? chancePercent(now.needsHold) : "",
      // A check-in made before this was recorded has no figure to compare with.
      was: then ? (then.needsHold != null ? chancePercent(then.needsHold) : "—") : undefined,
      delta: then?.needsHold != null && marketsKnown && now.needsHold != null && <Delta value={(now.needsHold - then.needsHold) * 100} format={chanceChange} better="up" immaterial={1} />,
    },
    {
      id: "nest",
      label: "Nest egg needed",
      big: estimate(now.nestEgg),
      was: then ? estimate(then.nestEgg) : undefined,
      delta: then && <Delta value={now.nestEgg - then.nestEgg} format={(n) => signed(n, estimate)} better="down" immaterial={small(then.nestEgg)} />,
    },
    {
      id: "projected",
      label: "Nest egg at freedom",
      big: estimate(now.projectedAtFreedom),
      was: then ? estimate(then.projectedAtFreedom) : undefined,
      delta: then && <Delta value={now.projectedAtFreedom - then.projectedAtFreedom} format={(n) => signed(n, estimate)} better="up" immaterial={small(then.projectedAtFreedom)} />,
    },
    {
      id: "saving",
      label: "Saving needed a month",
      big: now.requiredMonthly === null ? "Already free" : estimate(now.requiredMonthly),
      was: then ? (then.requiredMonthly === null ? "already free" : estimate(then.requiredMonthly)) : undefined,
      delta: then && now.requiredMonthly !== null && then.requiredMonthly !== null && (
        <Delta value={now.requiredMonthly - then.requiredMonthly} format={(n) => signed(n, estimate)} better="down" immaterial={small(then.requiredMonthly)} />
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
  // Against an earlier check-in only what moved is worth a card: a row of unchanged figures says nothing, and the page already shows them once.
  const moved = (c: (typeof cards)[number]) => c.big !== "" && c.was !== undefined && c.big.toLowerCase() !== c.was.toLowerCase();
  const shown = then ? cards.filter(moved) : cards;
  if (shown.length === 0) return <p className="note">Nothing has moved yet.</p>;
  return (
    <ul className="ci-stats">
      {shown.map((c) => (
        <li key={c.id} className="ci-stat">
          <span className="ci-stat__label">{c.label}</span>
          <b className={`ci-stat__big num${c.big === "" ? " ci-stat__big--wait" : ""}`} aria-busy={c.big === "" || undefined}>{c.big}</b>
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
