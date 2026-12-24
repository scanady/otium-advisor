import { Minus, Plus } from "lucide-react";
import { Fold } from "@kumiren/ui/Fold";
import { useId, useState, type ReactNode } from "react";
import { Delta } from "../../../components/answer";
import { NumberField } from "@kumiren/ui/fields";
import { AnnualAmount } from "../../../components/fields";
import { estimate, money, percent, rate, signed } from "@kumiren/engine/format";
import { PRIORITIES, PRIORITY_LABEL, type Goal } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../../types";
import { Chips, type Ctx, addGoalFrom, patchGoalIn, spendingAdjusted, yearlyWords } from "./shared";

export function AmountRow({
  name,
  tag,
  words,
  value,
  was,
  kind,
  periodic = false,
  extra,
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
  /** Something that belongs with this amount, shown under it across the row. */
  extra?: ReactNode;
  onChange: (n: number) => void;
}) {
  const nudge = (f: number) => onChange(kind === "percent" ? Math.round(value * f * 10000) / 10000 : Math.round(value * f));
  const fmt = (n: number) => (kind === "percent" ? rate(n) : money(n));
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
      {extra && <div className="ci-row__extra">{extra}</div>}
    </li>
  );
}

/** What the last 12 months of statements say, typed against the amount above it. Empty means nothing was entered, and nothing is changed. */
export function ActualSpend({ goal: g, update }: { goal: Goal; update: UpdatePlan }) {
  const [text, setText] = useState("");
  const planned = (g.amount * g.count) / g.everyYears;
  const typed = Number.parseFloat(text.replace(/[$,\s]/g, ""));
  const actual = Number.isFinite(typed) && typed > 0 ? typed : 0;
  const diff = actual - planned;
  const id = useId();
  return (
    <div className="ci-actual">
      <label className="ci-actual__label" htmlFor={id}>
        Spent in the last 12 months, from your statements
        <small>Optional. Leave out one-off big items that have their own goal.</small>
      </label>
      <span className="ci-actual__field">
        <input id={id} className="text-input" inputMode="decimal" placeholder="Total for the year" value={text} onChange={(e) => setText(e.target.value)} />
        <small>a year</small>
      </span>
      <p className="note ci-actual__result" aria-live="polite">
        {actual === 0 ? (
          <>Skipping this changes nothing.</>
        ) : Math.abs(diff) < planned * 0.03 ? (
          <>That's within 3% of what the plan assumes. The amount looks right.</>
        ) : (
          <>
            That's <b>{money(Math.abs(diff))} a year</b> {diff > 0 ? "more" : "less"} than the plan assumes ({percent(Math.abs(diff) / (planned || 1))}).{" "}
            {diff > 0 ? "If this is what life costs, the plan is underestimating it." : "If it's a real change, the plan is giving you more room than it needs."}{" "}
            <button type="button" className="link" onClick={() => patchGoalIn(update, g.id, { amount: Math.round((actual * g.everyYears) / g.count) })}>
              Use {money(actual)} a year
            </button>
          </>
        )}
      </p>
    </div>
  );
}

export function SpendingStep({ plan, before, result, last, update }: Ctx) {
  const recurring = plan.goals.filter((g) => g.frequency === "recurring");
  const living = recurring.filter((g) => g.category === "living");
  const rest = PRIORITIES.flatMap((p) => recurring.filter((g) => g.category !== "living" && g.priority === p));
  const wasGoal = (id: string) => {
    const b = before.goals.find((g) => g.id === id);
    return b && b.frequency === "recurring" ? b.amount : undefined;
  };
  const row = (g: Goal, extra?: ReactNode) => (
    <AmountRow
      key={g.id}
      name={g.name}
      tag={<span className={`tag tag--${g.priority}`}>{PRIORITY_LABEL[g.priority]}</span>}
      words={g.amount > 0 ? yearlyWords(g) : "Not priced yet, so the plan isn't counting it"}
      value={g.amount}
      was={wasGoal(g.id)}
      kind="money"
      periodic={g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1}
      extra={extra}
      onChange={(amount) => patchGoalIn(update, g.id, { amount })}
    />
  );
  const spend = result.averageAnnualCost;
  const thenSpend = last?.snapshot.averageAnnualCost;
  return (
    <>
      <p className="ci-cost">
        Freedom costs about <b className="num">{estimate(spend)}</b> a year on average, in today's dollars.
        {thenSpend !== undefined && (
          <>
            {" "}
            <Delta value={spend - thenSpend} format={(n) => signed(n, estimate)} better="down" /> <span className="ci-cost__since">since last time</span>
          </>
        )}
      </p>

      {living.length > 0 ? (
        <section className="ci-group" aria-label="Everyday living">
          <h3 className="ci-group__title">Is everyday living still about right?</h3>
          <p className="note">This is usually the biggest number, and the one that drifts most. Change the amount, or nudge it 10% up or down. Today's dollars.</p>
          <ul className="ci-rows">{living.map((g) => row(g, <ActualSpend goal={g} update={update} />))}</ul>
        </section>
      ) : (
        <div className="ci-living">
          <h3 className="ci-group__title">Everyday living isn't on your list</h3>
          <p className="comment">It's usually the biggest number. Add it, then price it from the last 12 months of statements.</p>
          <Chips label="Add everyday living" templates={["Everyday living"]} onAdd={(t) => addGoalFrom(update, t)} />
        </div>
      )}

      {rest.length > 0 && (
        <Fold className="ci-expand" label="Adjust other costs" open={spendingAdjusted(before, plan) > 0}>
          <section className="ci-group" aria-label="Other recurring costs">
            <p className="note">Change an amount, or nudge it 10% up or down. Today's dollars. One-time goals, like a second home, are in the next step; built-in costs are under assumptions.</p>
            <ul className="ci-rows">{rest.map((g) => row(g))}</ul>
          </section>
        </Fold>
      )}
    </>
  );
}
