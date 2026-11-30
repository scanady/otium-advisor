import type { UpdatePlan } from "../App";
import { Field, NumberField } from "../components/fields";
import type { LegacyMode, Plan } from "../plan";

interface Props {
  plan: Plan;
  update: UpdatePlan;
}

const LEGACY: { mode: LegacyMode; title: string; body: string }[] = [
  { mode: "preserve", title: "Live off returns", body: "Spend only what the money earns. The full nest egg passes to the next generation, in today's dollars." },
  { mode: "target", title: "Leave a set amount", body: "Spend down, but keep a chosen amount for heirs or causes at the end of the plan." },
  { mode: "spend", title: "Spend it all", body: "Use everything by the end of the plan. The smallest nest egg, and no margin past the last year." },
];

export function AssumptionsPage({ plan, update }: Props) {
  const a = plan.assumptions;
  const setA = (patch: Partial<Plan["assumptions"]>) => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...patch } }));

  return (
    <div className="page">
      <header className="page__head">
        <h1>Assumptions</h1>
        <p className="page__lede">The few numbers everything else rests on. Change one and the summary above shows what it moves.</p>
      </header>

      <section className="card">
        <div className="card__head">
          <h2>Legacy</h2>
        </div>
        <div className="choice-group" role="radiogroup" aria-label="Legacy">
          {LEGACY.map((o) => (
            <label key={o.mode} className={`choice${plan.legacy.mode === o.mode ? " is-selected" : ""}`}>
              <input
                type="radio"
                name="legacy"
                value={o.mode}
                checked={plan.legacy.mode === o.mode}
                onChange={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: o.mode } }))}
              />
              <span className="choice__title">{o.title}</span>
              <span className="choice__body">{o.body}</span>
            </label>
          ))}
        </div>
        {plan.legacy.mode === "target" && (
          <Field label="Amount to leave, in today's dollars">
            <NumberField kind="money" label="Legacy amount" value={plan.legacy.target} min={0} width="11rem" onChange={(target) => update((p) => ({ ...p, legacy: { ...p.legacy, target } }))} />
          </Field>
        )}
      </section>

      <section className="card">
        <div className="card__head">
          <h2>Markets and taxes</h2>
        </div>
        <div className="assumption-grid">
          <Field label="Return while saving" hint="After inflation, averaged over many years. Lower is more cautious.">
            <NumberField kind="percent" label="Return while saving" value={a.returnBefore} min={-0.05} max={0.15} width="6rem" onChange={(returnBefore) => setA({ returnBefore })} />
          </Field>
          <Field label="Return in freedom" hint="After inflation. Often set lower than while saving, since the mix usually gets safer once you draw on it.">
            <NumberField kind="percent" label="Return in freedom" value={a.returnAfter} min={-0.05} max={0.15} width="6rem" onChange={(returnAfter) => setA({ returnAfter })} />
          </Field>
          <Field label="Inflation" hint="Only converts today's dollars into future dollars for display. The plan itself is in today's dollars.">
            <NumberField kind="percent" label="Inflation" value={a.inflation} min={0} max={0.15} width="6rem" onChange={(inflation) => setA({ inflation })} />
          </Field>
          <Field label="Tax on withdrawals" hint="One blended rate across traditional (taxed), Roth (untaxed) and brokerage money.">
            <NumberField kind="percent" label="Tax on withdrawals" value={a.withdrawalTax} min={0} max={0.6} width="6rem" onChange={(withdrawalTax) => setA({ withdrawalTax })} />
          </Field>
        </div>
      </section>
    </div>
  );
}
