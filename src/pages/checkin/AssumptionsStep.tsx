import { NumberField } from "../../components/fields";
import { RadioGroup } from "../../components/RadioGroup";
import { Switch } from "../../components/Switch";
import { WithdrawalTax } from "../../components/WithdrawalTax";
import { money, rate } from "../../format";
import { ASSUMPTION_PRESETS, BASELINE_INFO, BASELINE_ORDER, DEFAULT_FEES, type BaselineCost } from "../../plan";
import { matchingPreset, sameNumber } from "../../presets";
import { type Ctx, baselineWords } from "./shared";

export function AssumptionsStep({ plan, result, update, go }: Ctx) {
  const a = plan.assumptions;
  const preset = matchingPreset(a);
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const set = (key: "fees", value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  return (
    <>
      <section className="ci-group" aria-label="Return assumptions">
        <div className="ci-group__head">
          <h3 className="ci-group__title">Your set of assumptions</h3>
          <span className="ci-group__aside">{preset ? `On ${preset.label}` : "On Custom numbers"}</span>
        </div>
        <RadioGroup className="ci-presets" label="Assumption preset">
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
                {rate(pr.values.returnBefore)} saving · {rate(pr.values.returnAfter)} in freedom
              </small>
            </button>
          ))}
          {!preset && (
            <button type="button" role="radio" aria-checked className="ci-preset" disabled>
              <b>Custom</b>
              <span>Your own numbers, set on the Assumptions page.</span>
              <small>
                {rate(a.returnBefore)} saving · {rate(a.returnAfter)} in freedom
              </small>
            </button>
          )}
        </RadioGroup>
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
              {feeCost !== undefined && <> At {rate(a.fees)}, they cost about {money(Math.abs(feeCost))} a year on average in freedom.</>}
            </small>
          </span>
          <span className="ci-ask__control">
            <NumberField kind="percent" label="Fees, percent" min={0} max={0.05} width="7rem" value={a.fees} onChange={(n) => set("fees", n)} />
            {!sameNumber(a.fees, DEFAULT_FEES) && (
              <button type="button" className="link" onClick={() => set("fees", DEFAULT_FEES)}>
                Use the default {rate(DEFAULT_FEES)}
              </button>
            )}
          </span>
        </div>
        <div className="ci-ask ci-ask--stack">
          <span className="ci-ask__label">Tax on money you take out</span>
          <WithdrawalTax plan={plan} update={update} />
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
                <Switch checked={b.enabled} label={BASELINE_INFO[b.id].label} onChange={(enabled) => update((p) => ({ ...p, baseline: p.baseline.map((x) => (x.id === b.id ? { ...x, enabled } : x)) }))} />
              </label>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
