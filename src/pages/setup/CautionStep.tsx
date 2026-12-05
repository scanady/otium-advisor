import { useState } from "react";
import { Field, NumberField, Segmented } from "../../components/fields";
import { RadioCard, RadioGroup } from "../../components/RadioGroup";
import { Switch } from "../../components/Switch";
import { WithdrawalTax } from "../../components/WithdrawalTax";
import { type Result } from "../../engine";
import { estimate, rate } from "../../format";
import { ASSUMPTION_PRESETS, DEFAULT_FEES, type Assumptions, type LegacyMode, type Plan } from "../../plan";
import { matchingPreset } from "../../presets";
import type { UpdatePlan } from "../types";
import { Q, FUND_FEES } from "./shared";
import { HomeStateField } from "../../components/TaxBasics";

const LEGACY: { mode: LegacyMode; title: string; text: string }[] = [
  { mode: "spend", title: "Spend it all", text: "Plan to end at zero by the last age in the plan. The smallest nest egg, with no cushion if you live longer or markets disappoint." },
  { mode: "target", title: "Leave a set amount", text: "Plan to end with a figure you choose, in today's dollars. Everything above it is yours to spend." },
  { mode: "preserve", title: "Live off the returns", text: "Spend what the money earns and leave the nest egg you start freedom with untouched. Safest for your heirs, most expensive for you." },
];

export function CautionStep({ plan, result, update }: { plan: Plan; result: Result; update: UpdatePlan }) {
  const a = plan.assumptions;
  const preset = matchingPreset(a);
  const [advisor, setAdvisor] = useState<"yes" | "no">(() => (a.fees > DEFAULT_FEES + 0.002 ? "yes" : "no"));
  const [advisorPct, setAdvisorPct] = useState(() => (a.fees > DEFAULT_FEES + 0.002 ? Math.max(0, Math.round((a.fees - FUND_FEES) * 10000) / 10000) : 0.01));

  const setAssumptions = (change: Partial<Assumptions>) => update((p) => ({ ...p, assumptions: { ...p.assumptions, ...change } }));
  const applyPreset = (id: string) => {
    const pr = ASSUMPTION_PRESETS.find((x) => x.id === id);
    if (pr) update((p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }));
  };
  const chooseAdvisor = (v: "yes" | "no") => {
    setAdvisor(v);
    setAssumptions({ fees: v === "yes" ? advisorPct + FUND_FEES : DEFAULT_FEES });
  };
  const feeCost = result.costs.find((c) => c.id === "fees")?.averageAnnual;

  const leaves = plan.legacy.mode !== "spend";
  const { nestEgg, legacyPV } = result.requirement;

  return (
    <>
      <section className="su-section" aria-labelledby="su-markets">
        <h3 className="su-section__title" id="su-markets">Markets</h3>
        <div className="su-group">
          <h4 className="su-h3">How the markets might behave</h4>
          <RadioGroup className="su-choices su-choices--3" label="Assumptions">
            {ASSUMPTION_PRESETS.map((pr) => (
              <RadioCard key={pr.id} className="su-choice su-choice--stack" checked={preset?.id === pr.id} onSelect={() => applyPreset(pr.id)}>
                <span className="su-choice__row">
                  <b>{pr.label}</b>
                  <i className="su-dot" aria-hidden />
                </span>
                <span className="su-choice__sub">{pr.summary}</span>
                <span className="su-choice__fig">
                  {rate(pr.values.returnBefore)} saving, {rate(pr.values.returnAfter)} in freedom, after inflation
                </span>
              </RadioCard>
            ))}
          </RadioGroup>
          {!preset && <p className="note">Your assumptions are set by hand. Picking a card replaces them (fees and tax stay as they are).</p>}
          {preset?.id === "middle" && <p className="note">Middle is a sensible place to plan from.</p>}
        </div>

        <div className="su-group">
          <h4 className="su-h3">Do you pay a planner a percentage of your assets?</h4>
          <p className="comment">Some planners charge about 1% of what they manage, every year. It comes straight out of your returns, so it matters over decades.</p>
          <Segmented
            label="Pay a planner a percentage of assets"
            value={advisor}
            options={[
              { value: "no", label: "No" },
              { value: "yes", label: "Yes" },
            ]}
            onChange={chooseAdvisor}
          />
          {advisor === "yes" && (
            <div className="su-advisor">
              <Field label="Planner fee a year" hint={`Plus about ${rate(FUND_FEES)} for the funds themselves.`}>
                <NumberField
                  label="Planner fee, percent"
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
            Fees in the plan: <b>{rate(a.fees)}</b> a year{advisor === "no" ? ", low-cost index funds" : ""}.
            {feeCost !== undefined && Math.abs(feeCost) > 0 && <> That costs about {estimate(Math.abs(feeCost))} a year on average in freedom.</>}
          </p>
        </div>
      </section>

      <section className="su-section" aria-labelledby="su-taxes">
        <h3 className="su-section__title" id="su-taxes">Taxes and what you leave</h3>
        <div className="su-group">
          <h4 className="su-h3">Where you live</h4>
          <p className="comment">The plan works your tax out year by year. Your state is the one fact it can't see for itself.</p>
          <HomeStateField plan={plan} update={update} />
        </div>

        <div className="su-group">
          <h4 className="su-h3">Tax on what you withdraw</h4>
          <WithdrawalTax plan={plan} update={update} />
        </div>

        <div className="su-group">
          <h4 className="su-h3">What do you want left at the end?</h4>
          <RadioGroup className="su-choices su-choices--3" label="What to leave behind">
            {LEGACY.map((l) => (
              <RadioCard
                key={l.mode}
                className="su-choice su-choice--stack"
                checked={plan.legacy.mode === l.mode}
                onSelect={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: l.mode, target: l.mode === "target" && p.legacy.target <= 0 ? 250_000 : p.legacy.target } }))}
              >
                <span className="su-choice__row">
                  <b>{l.title}</b>
                  <i className="su-dot" aria-hidden />
                </span>
                <span className="su-choice__sub">{l.text}</span>
              </RadioCard>
            ))}
          </RadioGroup>
          {plan.legacy.mode === "target" && (
            <Field label="Amount to leave, in today's dollars" hint="A starting suggestion. Change it to what you'd like to leave.">
              <NumberField label="Amount to leave" kind="money" min={0} width="11rem" value={plan.legacy.target} onChange={(target) => update((p) => ({ ...p, legacy: { ...p.legacy, target } }))} />
            </Field>
          )}
          {leaves && nestEgg > 0 && (
            <p className="note" aria-live="polite">
              {plan.legacy.mode === "target" ? "Leaving this" : "Living off the returns"} raises the nest egg you need by about <b>{estimate(Math.max(0, legacyPV))}</b>, to <b>{estimate(nestEgg)}</b>. Spend it all
              needs the least.
            </p>
          )}
          {plan.legacy.mode === "target" && plan.assets.length > 0 && (
            <Q label="Count our home and other assets toward this" hint="They count at their projected value, less selling costs and loans.">
              <Switch
                checked={plan.legacy.countAssets}
                onChange={(countAssets) => update((p) => ({ ...p, legacy: { ...p.legacy, countAssets } }))}
                label="Count our home and other assets toward this"
              />
            </Q>
          )}
        </div>
      </section>
    </>
  );
}
