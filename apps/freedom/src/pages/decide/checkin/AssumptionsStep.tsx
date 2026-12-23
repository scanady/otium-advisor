import { NumberField } from "@kumiren/ui/fields";
import { AnnualAmount } from "../../../components/fields";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { Switch } from "@kumiren/ui/Switch";
import { WithdrawalTax } from "../../../components/WithdrawalTax";
import { estimate, money, rate } from "@kumiren/engine/format";
import { ASSUMPTION_PRESETS, BASELINE_INFO, BASELINE_ORDER, DEFAULT_FEES, type BaselineCost } from "@kumiren/engine/plan";
import { matchingPreset, sameNumber } from "../../../presets";
import { type Ctx, baselineWords } from "./shared";

export function AssumptionsStep({ plan, before, result, update }: Ctx) {
  const a = plan.assumptions;
  const preset = matchingPreset(a);
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;
  const set = (key: "fees", value: number) => update((p) => ({ ...p, assumptions: { ...p.assumptions, [key]: value } }));
  const setAmount = (id: string, amount: number) => update((p) => ({ ...p, baseline: p.baseline.map((x) => (x.id === id ? { ...x, amount } : x)) }));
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
            <RadioCard
              key={pr.id}
              className="ci-preset"
              checked={preset?.id === pr.id}
              onSelect={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }))}
            >
              <b>{pr.label}</b>
              <span>{pr.summary}</span>
              <small>
                {rate(pr.values.returnBefore)} saving · {rate(pr.values.returnAfter)} in freedom
              </small>
            </RadioCard>
          ))}
          {!preset && (
            <RadioCard className="ci-preset" checked disabled>
              <b>Custom</b>
              <span>Your own numbers, set on the Assumptions page.</span>
              <small>
                {rate(a.returnBefore)} saving · {rate(a.returnAfter)} in freedom
              </small>
            </RadioCard>
          )}
        </RadioGroup>
        <p className="note">
          Change these only if the outlook has changed, not because of a good or bad year. Chasing recent results usually means assuming the most after the best run and the least after the worst.{" "}
          <a className="link" href="#/assumptions">
            Open the Assumptions page
          </a>{" "}
          for the details.
        </p>
      </section>

      <section className="ci-group" aria-label="Fees and tax">
        <div className="ci-ask">
          <span className="ci-ask__label">
            Did your planner's or fund fees change?
            <small>
              Yearly investment and advice fees, as a share of what you have invested.
              {feeCost !== undefined && <> At {rate(a.fees)}, they cost about {estimate(Math.abs(feeCost))} a year on average in freedom.</>}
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
          <WithdrawalTax plan={plan} update={update} lawOnlyIfStale />
        </div>
      </section>

      <section className="ci-group" aria-label="Built-in costs">
        <h3 className="ci-group__title">Built-in costs</h3>
        <p className="note">Costs nearly every household has in freedom. Keep each one unless you have a reason; switching one off makes the plan look better than it is. Change an amount only if you know what yours costs.</p>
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
              {b.enabled && (
                <div className="ci-builtin__amount">
                  {BASELINE_INFO[b.id].unit === "share" ? (
                    <NumberField kind="percent" label={`${BASELINE_INFO[b.id].label} amount`} min={0} width="6rem" value={b.amount} onChange={(n) => setAmount(b.id, n)} />
                  ) : (
                    <AnnualAmount label={`${BASELINE_INFO[b.id].label} amount`} value={b.amount} onChange={(n) => setAmount(b.id, n)} />
                  )}
                  {(() => {
                    const was = before.baseline.find((x) => x.id === b.id)?.amount;
                    return was !== undefined && Math.abs(was - b.amount) > 1e-9 ? <span className="ci-row__was">was {BASELINE_INFO[b.id].unit === "share" ? rate(was) : money(was)}</span> : null;
                  })()}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
