import { Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Delta } from "../../../components/answer";
import { AnnualAmount, NumberField, usePeriod } from "../../../components/fields";
import { estimate, money, percent, rate, signed } from "../../../format";
import { BASELINE_INFO, BASELINE_ORDER, PRIORITIES, PRIORITY_LABEL, type BaselineCost, type Goal } from "../../../plan";
import type { UpdatePlan } from "../../types";
import { Chips, type Ctx, addGoalFrom, baselineWords, patchGoalIn, yearlyWords } from "./shared";

export function AmountRow({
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
    </li>
  );
}

export function LivingCheck({ goal: g, update }: { goal: Goal; update: UpdatePlan }) {
  const [actual, setActual] = useState(0);
  // Said in the unit the field is typed in: a month or a year, as chosen beside it.
  const [period] = usePeriod();
  const per = (yearly: number) => (period === "month" ? `${money(yearly / 12)} a month` : `${money(yearly)} a year`);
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
          <small>The plan has {per(planned)}.</small>
        </span>
        <span className="ci-ask__control">
          <AnnualAmount label="Actual spending over the last 12 months" width="10rem" value={actual} onChange={setActual} />
        </span>
      </div>
      {actual > 0 && (
        <p className="comment" aria-live="polite">
          {Math.abs(diff) < planned * 0.03 ? (
            <>That's within 3% of what the plan assumes. The amount looks right.</>
          ) : (
            <>
              That's <b>{per(Math.abs(diff))}</b> {diff > 0 ? "more" : "less"} than the plan assumes ({percent(Math.abs(diff) / (planned || 1))}).{" "}
              {diff > 0 ? "If this is what life costs, the plan is underestimating it." : "If it's a real change, the plan is giving you more room than it needs."}{" "}
              <button type="button" className="link" onClick={() => patchGoalIn(update, g.id, { amount: Math.round((actual * g.everyYears) / g.count) })}>
                Use {per(actual)}
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}

export function SpendingStep({ plan, before, result, last, update }: Ctx) {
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
        Freedom costs about <b className="num">{estimate(spend)}</b> a year on average, in today's dollars.
        {thenSpend !== undefined && (
          <>
            {" "}
            <Delta value={spend - thenSpend} format={(n) => signed(n, estimate)} better="down" /> <span className="ci-cost__since">since last time</span>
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
