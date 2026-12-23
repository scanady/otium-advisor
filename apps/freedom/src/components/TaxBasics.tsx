import { estimateTaxableNow, homeAsset, setHomeState } from "../derive";
import { compareReturn, returnSentence } from "../figures";
import { money } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { STATES, STATE_CHOICES, stateRules } from "@kumiren/engine/states";
import { Field, NumberField } from "@kumiren/ui/fields";
import "./LawNote.css";
import { useToday } from "./today";
import { useMemo } from "react";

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

/**
 * Last year's return, asked once to check the plan's tax against what was really paid. Both are optional and feed
 * nothing: with both, the two rates are shown side by side, and a clear contradiction is said in amber.
 */
export function LastReturnFields({ plan, update }: Props) {
  const t = plan.tax;
  const today = useToday();
  const cmp = useMemo(() => compareReturn(plan, today), [plan, today]);
  return (
    <>
      <Field label="Total tax on last year's federal return (Form 1040, line 24)" hint="Optional. The plan compares it with the tax it works out.">
        <NumberField kind="money" label="Total tax on last year's return" value={t.lastYearTax ?? 0} min={0} width="9rem" onChange={(lastYearTax) => set(update, { lastYearTax })} />
      </Field>
      <Field label="Total income (line 9)" hint="From the same return, before deductions.">
        <NumberField kind="money" label="Total income on last year's return" value={t.lastYearIncome ?? 0} min={0} width="9rem" onChange={(lastYearIncome) => set(update, { lastYearIncome })} />
      </Field>
      {cmp && t.lastYearTax !== null && t.lastYearIncome !== null && (
        <div className="law">
          <p>{returnSentence(cmp, t.lastYearTax, t.lastYearIncome)}</p>
          {cmp.flag && <p className="law--stale">{cmp.flag}</p>}
        </div>
      )}
    </>
  );
}
