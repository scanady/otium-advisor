import { estimateTaxableNow, homeAsset, setHomeState } from "../derive";
import { money, percent } from "../format";
import { DEFAULT_TAX, type Plan } from "../plan";
import type { UpdatePlan } from "../pages/types";
import { STATES, STATE_CHOICES, stateRules } from "../states";
import { Field, NumberField } from "./fields";
import { useToday } from "./today";

type Props = { plan: Plan; update: UpdatePlan };

const set = (update: UpdatePlan, patch: Partial<Plan["tax"]>) => update((p) => ({ ...p, tax: { ...p.tax, ...patch } }));

/**
 * Where you live for tax. A home you've given a state for answers it; otherwise it's asked here,
 * and until someone answers, state income tax is counted as nothing and the page says so.
 */
export function HomeStateField({ plan, update }: Props) {
  const t = plan.tax;
  const state = t.homes[0]?.state ?? "other";
  const fromHome = homeAsset(plan)?.state;
  const known = STATES.some((s) => s.code === state);
  return (
    <>
      <Field
        label="State you live in"
        hint={
          t.homeSaid ? (
            <>
              {stateRules(state, plan).summary}.{fromHome ? " Kept in step with your home's state under Assets." : ""}
            </>
          ) : (
            <>Not chosen yet, so state income tax is counted as nothing. Choose yours; the plan uses it for state income tax and estate tax.</>
          )
        }
      >
        <select aria-label="State you live in" value={t.homeSaid ? (known ? state : "other") : ""} onChange={(e) => update((p) => setHomeState(p, e.target.value))}>
          {!t.homeSaid && (
            <option value="" disabled>
              Choose your state
            </option>
          )}
          {STATE_CHOICES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {t.homeSaid && !known && (
        <Field label="State income tax rate" hint="A flat rate on what's federally taxed, other than Social Security. Enter 0% if your state doesn't tax income.">
          <NumberField kind="percent" label="State income tax rate" value={t.stateRate} min={0} max={0.15} width="8rem" onChange={(stateRate) => set(update, { stateRate })} />
        </Field>
      )}
    </>
  );
}

/** This year's taxable income, with a rough guess from take-home pay for anyone without last year's return to hand. */
export function TaxableNowField({ plan, update }: Props) {
  const given = plan.tax.taxableNow;
  const today = useToday();
  const guess = given === null ? estimateTaxableNow(plan, today) : null;
  return (
    <Field
      label="Taxable income this year"
      hint={
        <>
          Last year's Form 1040, line 15, is the best guide. It sets which bracket your pay fills now, for choosing Roth or traditional and for tax on anything you draw before freedom.
          {given === null && (
            <>
              {" "}
              Not entered: the plan assumes your pay falls within the standard deduction.
              {guess !== null && (
                <>
                  {" "}
                  <button type="button" className="link" onClick={() => set(update, { taxableNow: guess })}>
                    Estimate {money(guess)} from your take-home pay
                  </button>{" "}
                  (rough: tax and saving taken back out).
                </>
              )}
            </>
          )}
        </>
      }
    >
      <NumberField kind="money" label="Taxable income this year" value={given ?? 0} min={0} width="9rem" onChange={(taxableNow) => set(update, { taxableNow })} />
    </Field>
  );
}

/** The income tax rate heirs pay on inherited pre-tax accounts. */
export function HeirsRateField({ plan, update }: Props) {
  return (
    <Field
      label="Your heirs' income tax rate"
      hint={`On inherited pre-tax accounts and HSAs, which they must empty within 10 years at their own bracket; Roth money passes tax-free. ${percent(DEFAULT_TAX.heirsRate)} is the starting point for heirs in their working years; use less if they'll have stopped working or earn little.`}
    >
      <NumberField kind="percent" label="Heirs' tax rate" value={plan.tax.heirsRate} min={0} max={0.5} width="8rem" onChange={(heirsRate) => set(update, { heirsRate })} />
    </Field>
  );
}
