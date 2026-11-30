import type { ReactNode } from "react";
import { INCOME_SOURCES, LUMP_SUM_SOURCES, incomeLabel, type IncomeSource, type IncomeStream, type Payout, type Person } from "../plan";
import { AnnualAmount, NumberField, Segmented, WhenPicker } from "./fields";

type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const PAYOUT_OPTIONS: { value: Payout; label: string }[] = [
  { value: "yearly", label: "Payments" },
  { value: "once", label: "Lump sum" },
];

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
 * Kind, how it's paid, amount and dates for a pension, rental, annuity or other income.
 * A lump sum has one amount and one date; payments have a yearly amount, a start and an end.
 */
export function OtherIncomeFields({ income: s, people, onChange }: { income: OtherIncome; people: Person[]; onChange: (patch: Partial<OtherIncome>) => void }) {
  const label = incomeLabel(s, people);
  const canLump = LUMP_SUM_SOURCES.includes(s.source);
  const once = canLump && s.payout === "once";
  return (
    <>
      <Group label="Kind">
        <select
          aria-label={`${label} kind`}
          value={s.source}
          onChange={(e) => {
            const source = e.target.value as IncomeSource;
            onChange(LUMP_SUM_SOURCES.includes(source) ? { source } : { source, payout: "yearly" });
          }}
        >
          {(Object.keys(INCOME_SOURCES) as IncomeSource[]).map((k) => (
            <option key={k} value={k}>
              {INCOME_SOURCES[k].label}
            </option>
          ))}
        </select>
      </Group>
      {canLump && (
        <Group label="Paid as">
          <Segmented label={`${label}: paid as`} value={once ? "once" : "yearly"} options={PAYOUT_OPTIONS} onChange={(payout) => onChange({ payout })} />
        </Group>
      )}
      {once ? (
        <Group label="Lump sum, today's dollars" hint="The whole amount, before tax. It joins your savings the month it's paid and is taxed as you draw on it, like the rest.">
          <NumberField kind="money" label={`${label} lump sum`} min={0} width="9rem" value={s.amount} onChange={(amount) => onChange({ amount })} />
        </Group>
      ) : (
        <Group label="Amount, today's dollars">
          <AnnualAmount label={label} value={s.amount} onChange={(amount) => onChange({ amount })} />
        </Group>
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
