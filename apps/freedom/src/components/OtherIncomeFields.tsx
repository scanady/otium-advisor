import type { ReactNode } from "react";
import { LUMP_SUM_SOURCES, incomeLabel, type IncomeStream, type Payout, type Person } from "@kumiren/engine/plan";
import { NumberField, Segmented } from "@kumiren/ui/fields";
import { AnnualAmount, WhenPicker } from "./fields";

type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const PAYOUT_OPTIONS: { value: Payout; label: string }[] = [
  { value: "yearly", label: "Payments" },
  { value: "once", label: "Lump sum" },
];

const INDEXED_OPTIONS: { value: "yes" | "no"; label: string }[] = [
  { value: "yes", label: "With inflation" },
  { value: "no", label: "Fixed amount" },
];

/** More a year than any pension, annuity or job in a household plan: a guide for the limit message, not a rule of the engine. */
const MOST_YEARLY = 1_000_000;
const MOST_LUMP_SUM = 20_000_000;

/** A labelled group of controls; not a <label>, since it can hold several inputs. */
function Group({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <span className="field__control">{children}</span>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

/**
 * How it's paid, amount, whether it rises with prices and dates for a pension, part-time work, annuity or
 * other income, in the same order for each. The kind is the one chosen when it was added. A lump sum has one
 * amount and one date; payments have a yearly amount, a start and an end.
 */
export function OtherIncomeFields({ income: s, people, onChange }: { income: OtherIncome; people: Person[]; onChange: (patch: Partial<OtherIncome>) => void }) {
  const label = incomeLabel(s, people);
  const canLump = LUMP_SUM_SOURCES.includes(s.source);
  const once = canLump && s.payout === "once";
  return (
    <>
      {canLump && (
        <Group label="Paid as">
          <Segmented label={`${label}: paid as`} value={once ? "once" : "yearly"} options={PAYOUT_OPTIONS} onChange={(payout) => onChange({ payout })} />
        </Group>
      )}
      {once ? (
        <Group label="Amount" hint="The whole amount, in today's dollars and before tax. It joins your savings the month it's paid and is taxed as you draw on it, like the rest.">
          <NumberField kind="money" label={`${label} lump sum`} min={0} max={MOST_LUMP_SUM} width="9rem" value={s.amount} onChange={(amount) => onChange({ amount })} />
        </Group>
      ) : (
        <>
          <Group label="Amount" hint={s.indexed ? "In today's dollars, before tax." : "The dollar figure on your statement, before tax."}>
            <AnnualAmount label={label} maxYearly={MOST_YEARLY} value={s.amount} onChange={(amount) => onChange({ amount })} />
          </Group>
          <Group label="Rises" hint={s.indexed ? "Keeps pace with prices, like Social Security." : "It stays the same, so it buys less each year. Most pensions and annuities work this way."}>
            <Segmented label={`${label}: rises`} value={s.indexed ? "yes" : "no"} options={INDEXED_OPTIONS} onChange={(v) => onChange({ indexed: v === "yes" })} />
          </Group>
        </>
      )}
      <Group label={once ? "Paid" : "Starts"}>
        <WhenPicker label={`${label} ${once ? "paid" : "start"}`} value={s.start} people={people} onChange={(start) => onChange({ start })} />
      </Group>
      {!once && (
        <Group label="Ends">
          <WhenPicker label={`${label} end`} value={s.end} people={people} allowEnd onChange={(end) => onChange({ end })} />
        </Group>
      )}
    </>
  );
}
