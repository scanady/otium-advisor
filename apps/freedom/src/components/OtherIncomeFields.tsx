import type { ReactNode } from "react";
import { LUMP_SUM_SOURCES, SURVIVOR_SOURCES, incomeLabel, type IncomeStream, type Payout, type Person, type PersonIndex } from "@kumiren/engine/plan";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { money, percent } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { AnnualAmount, WhenPicker } from "./fields";

type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const PAYOUT_OPTIONS: { value: Payout; label: string }[] = [
  { value: "yearly", label: "Payments" },
  { value: "once", label: "Lump sum" },
];

const INDEXED_OPTIONS: { value: "yes" | "no" | "set"; label: string }[] = [
  { value: "yes", label: "Rises with inflation" },
  { value: "no", label: "Stays the same" },
  { value: "set", label: "Rises by a set %" },
];

/** More a year than any pension, annuity or job in a household plan: a guide for the limit message, not a rule of the engine. */
const MOST_YEARLY = 1_000_000;
const MOST_LUMP_SUM = 20_000_000;

/** What a pension or annuity can pay the other person, as statements put it. */
const KEEPS = [
  { value: 0, label: "Nothing" },
  { value: 0.5, label: "Half" },
  { value: 2 / 3, label: "Two thirds" },
  { value: 0.75, label: "Three quarters" },
  { value: 1, label: "All of it" },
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
 * How it's paid, amount, whether it rises with prices and dates for a pension, part-time work, annuity or
 * other income, in the same order for each. The kind is the one chosen when it was added. A lump sum has one
 * amount and one date; payments have a yearly amount, a start and an end.
 */
export function OtherIncomeFields({ income: s, people, onChange }: { income: OtherIncome; people: Person[]; onChange: (patch: Partial<OtherIncome>) => void }) {
  const label = incomeLabel(s, people);
  const canLump = LUMP_SUM_SOURCES.includes(s.source);
  const goesOn = SURVIVOR_SOURCES.includes(s.source);
  const once = canLump && s.payout === "once";
  const couple = people.length > 1;
  const owner = couple && typeof s.owner === "number" ? s.owner : null;
  const other = owner === null ? "" : nameOf(people[owner === 0 ? 1 : 0], owner === 0 ? 1 : 0);
  const keeps = KEEPS.find((k) => s.survivor !== undefined && Math.abs(k.value - s.survivor) < 0.005);
  /** Saying whose it is moves dates still on their first setting to that person: their own last day of work, their own age. */
  const setOwner = (value: string) => {
    if (value === "" || value === "joint") return onChange({ owner: value === "" ? undefined : "joint", survivor: undefined });
    const who = Number(value) as PersonIndex;
    onChange({
      owner: who,
      ...(s.start.type === "freedom" || s.start.type === "retire" ? { start: { type: "retire", person: who } } : {}),
      ...(s.end.type === "age" ? { end: { ...s.end, person: who } } : {}),
    });
  };
  return (
    <>
      {couple && (
        <Group label="Whose" hint={s.owner === undefined ? "Until you say, the plan pays it in full for as long as either of you lives. That may be too much." : undefined}>
          <select aria-label={`${label}: whose`} value={String(s.owner ?? "")} onChange={(e) => setOwner(e.target.value)}>
            {s.owner === undefined && <option value="">Not answered</option>}
            {people.map((p, i) => (
              <option key={i} value={i}>
                {nameOf(p, i)}
              </option>
            ))}
            <option value="joint">Both of you</option>
          </select>
        </Group>
      )}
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
          <Group label="Amount" hint={s.indexed ? "In today's dollars, before tax." : goesOn ? "Before tax, for the age it starts. If the other person would keep a share, use the lower amount the statement gives with it." : "The dollar amount, before tax."}>
            <AnnualAmount label={label} maxYearly={MOST_YEARLY} value={s.amount} onChange={(amount) => onChange({ amount })} />
          </Group>
          <Group label="Each year it" hint={s.indexed ? "Keeps pace with prices, like Social Security." : s.rise ? "The rise on the statement, from when it starts." : "It buys less each year. Most pensions and annuities work this way."}>
            <select
              aria-label={`${label}: rises`}
              value={s.indexed ? "yes" : s.rise ? "set" : "no"}
              onChange={(e) => onChange({ indexed: e.target.value === "yes", rise: e.target.value === "set" ? 0.02 : undefined })}
            >
              {INDEXED_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {!s.indexed && s.rise !== undefined && <NumberField kind="percent" label={`${label}: rise a year`} min={0.001} max={0.2} width="6.5rem" value={s.rise} onChange={(rise) => onChange({ rise })} />}
          </Group>
        </>
      )}
      <Group label={once ? "Paid" : "Starts"} hint={goesOn && !once && s.start.type !== "age" && s.start.type !== "year" ? "Check the start age on the statement." : undefined}>
        <WhenPicker label={`${label} ${once ? "paid" : "start"}`} value={s.start} people={people} onChange={(start) => onChange({ start })} />
      </Group>
      {!once && (
        <Group label="Ends">
          <WhenPicker label={`${label} end`} value={s.end} people={people} allowEnd onChange={(end) => onChange({ end })} />
        </Group>
      )}
      {!once && goesOn && owner !== null && (
        <Group label={`If ${nameOf(people[owner], owner)} dies first, ${other} keeps`} hint={s.survivor === undefined ? "Counted as nothing until you know. The statement calls it a survivor or joint benefit." : s.survivor > 0 && s.amount > 0 ? `${money((s.amount * s.survivor) / 12)} a month.` : undefined}>
          <select
            aria-label={`${label}: what ${other} keeps`}
            value={s.survivor === undefined ? "" : keeps ? String(keeps.value) : String(s.survivor)}
            onChange={(e) => onChange({ survivor: e.target.value === "" ? undefined : Number(e.target.value) })}
          >
            <option value="">Not sure yet</option>
            {KEEPS.map((k) => (
              <option key={k.value} value={String(k.value)}>
                {k.label}
              </option>
            ))}
            {s.survivor !== undefined && !keeps && <option value={String(s.survivor)}>{percent(s.survivor)}</option>}
          </select>
        </Group>
      )}
      <Field label="Name">
        <input className="text-input" aria-label={`${label}: name`} placeholder={incomeLabel({ ...s, name: "" }, people)} value={s.name} onChange={(e) => onChange({ name: e.target.value })} />
      </Field>
    </>
  );
}
