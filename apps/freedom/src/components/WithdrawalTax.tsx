import { useMemo } from "react";
import { percent } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { taxPlan } from "@kumiren/engine/taxplan";
import { NumberField } from "@kumiren/ui/fields";
import { LawNote } from "./LawNote";
import { useToday } from "./today";

/**
 * The tax on withdrawals: worked out year by year by default, with your own rate as an override
 * and a way back. Typing a rate is the only thing that turns the worked-out rate off.
 */
export function WithdrawalTax({ plan, update, lawOnlyIfStale = false }: { plan: Plan; update: UpdatePlan; /** Say which year's law is used only when it is out of date (the check-in). */ lawOnlyIfStale?: boolean }) {
  const a = plan.assumptions;
  const today = useToday();
  const worked = useMemo(() => taxPlan(plan, today).taxShare, [plan, today]);
  const setAuto = (withdrawalTaxAuto: boolean) => update((p) => ({ ...p, assumptions: { ...p.assumptions, withdrawalTaxAuto, ...(!withdrawalTaxAuto && { withdrawalTax: Math.round(worked * 1000) / 1000 }) } }));
  return (
    <div className="wtax">
      {a.withdrawalTaxAuto ? (
        <p className="comment">
          About <b>{percent(worked)}</b> of everything you take out of savings goes to tax, worked out year by year from your accounts, income, home state and Social Security. It follows your
          plan as it changes.{" "}
          <button type="button" className="link" onClick={() => setAuto(false)}>
            Use my own rate
          </button>
        </p>
      ) : (
        <p className="comment">
          The plan uses your own rate instead of the worked-out {percent(worked)}.{" "}
          <button type="button" className="link" onClick={() => setAuto(true)}>
            Use the worked-out rate
          </button>
        </p>
      )}
      <LawNote plan={plan} today={today} quiet={lawOnlyIfStale} />
      {!a.withdrawalTaxAuto && (
        <NumberField label="Your own tax rate on withdrawals, percent" kind="percent" min={0} max={0.6} width="6rem" value={a.withdrawalTax} onChange={(withdrawalTax) => update((p) => ({ ...p, assumptions: { ...p.assumptions, withdrawalTax } }))} />
      )}
    </div>
  );
}
