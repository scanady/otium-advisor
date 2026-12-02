import { NumberField, Slider } from "../../components/fields";
import { money, percent } from "../../format";
import type { Plan } from "../../plan";
import type { PageProps } from "../types";

export function HowWeChoose({ plan, update, needsNow }: { plan: Plan; update: PageProps["update"]; needsNow: number }) {
  const obj = plan.objective;
  const setObj = (patch: Partial<Plan["objective"]>) => update((p) => ({ ...p, objective: { ...p.objective, ...patch } }));
  return (
    <>
      <section className="dc-group" aria-labelledby="dc-order">
        <h3 id="dc-order" className="dc-group__title">
          How the advisor weighs every choice, in this order
        </h3>
        <ol className="dc-rules">
          <li>
            <b>Needs are safe.</b> Your needs and built-in costs are paid in at least the share of market histories you set below. An option that misses it loses to one that makes it.
          </li>
          <li>
            <b>Everything is funded, as early as possible.</b> Then the most of your wants and wishes paid for, at the earliest freedom date.
          </li>
          <li>
            <b>The most is left for your heirs.</b> What's left at the end, after the tax your heirs would pay on retirement accounts.
          </li>
        </ol>
        <p className="note">Some choices are yours alone, like whether a goal is a need, or how much to leave. There the advisor starts from what you say and only steers you off it when needs wouldn't be safe.</p>
      </section>

      <section className="dc-group" aria-labelledby="dc-safe">
        <h3 id="dc-safe" className="dc-group__title">
          How sure do you want to be that needs are paid?
        </h3>
        <div className="dc-ask">
          <Slider label="Needs safe in this share of market histories" value={obj.needsSafe} min={0.7} max={0.95} step={0.05} onChange={(v) => setObj({ needsSafe: Math.round(v * 100) / 100 })} format={percent} />
          <p className="note">
            Today needs are safe in <b data-markets>{percent(needsNow)}</b> of 1,000 market histories. 85% is a common bar: high enough to sleep at night, without working years longer for the last few bad histories, where you'd cut back anyway.
          </p>
        </div>
      </section>

      <section className="dc-group" aria-labelledby="dc-max">
        <h3 id="dc-max" className="dc-group__title">
          What's the most you could save a month?
        </h3>
        <div className="dc-ask">
          {obj.maxMonthlySaving === null ? (
            <div className="dc-row">
              <span className="note">Not said yet. Without it, the advisor can recommend saving more than you can manage, and will say so.</span>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setObj({ maxMonthlySaving: Math.round(plan.savings.monthlyContribution) })}>
                Set an amount
              </button>
            </div>
          ) : (
            <div className="dc-row">
              <NumberField kind="money" label="Most you could save a month" value={obj.maxMonthlySaving} min={0} onChange={(n) => setObj({ maxMonthlySaving: n })} width="9rem" />
              <span className="note">a month, with employer matches. Today: {money(plan.savings.monthlyContribution)}.</span>
              <button type="button" className="link" onClick={() => setObj({ maxMonthlySaving: null })}>
                Not sure
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
