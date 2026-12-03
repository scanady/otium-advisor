import { useState } from "react";
import { Avatar } from "../../components/Avatar";
import { PlanThroughField } from "../../components/PlanThroughField";
import { AnnualField, Field } from "../../components/fields";
import { MIN_BIRTH_YEAR } from "./shared";
import { nameOf } from "../../people";
import { type Person, type Plan } from "../../plan";
import type { UpdatePlan } from "../types";
import { MONTHS, birthYearOk } from "./shared";

export function AboutStep({
  plan,
  update,
  today,
  yearText,
  setYearText,
  yearOk,
  missing,
}: {
  plan: Plan;
  update: UpdatePlan;
  today: Date;
  yearText: string[];
  setYearText: (f: (t: string[]) => string[]) => void;
  yearOk: (i: number) => boolean;
  missing: string[];
}) {
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const setPerson = (i: number, patch: Partial<Person>) => update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const couple = plan.people.length > 1;
  const blur = (key: string) => setSeen((s) => ({ ...s, [key]: true }));
  return (
    <>
      <div className="su-people">
        {plan.people.map((person, i) => (
          <fieldset key={i} className="su-group su-person">
            <legend className="sr-only">Person {i + 1}</legend>
            <div className="su-person__head">
              <Avatar index={i} name={person.name} size={40} />
              <b>{person.name.trim() || (couple ? `Person ${i + 1}` : "You")}</b>
            </div>
            <Field label="First name">
              <input
                className="text-input"
                value={person.name}
                autoComplete="given-name"
                maxLength={40}
                aria-label={couple ? `First name, person ${i + 1}` : "First name"}
                aria-invalid={seen[`n${i}`] && !person.name.trim() ? true : undefined}
                onBlur={() => blur(`n${i}`)}
                onChange={(e) => setPerson(i, { name: e.target.value })}
              />
            </Field>
            {seen[`n${i}`] && !person.name.trim() && <p className="su-hint">Add a name so the plan can talk to you by it.</p>}
            <div className="su-row">
              <Field label="Born, month">
                <select
                  value={person.birthMonth}
                  aria-label={couple ? `Born, month, person ${i + 1}` : "Born, month"}
                  onChange={(e) => setPerson(i, { birthMonth: Number(e.target.value) })}
                >
                  {MONTHS.map((m, k) => (
                    <option key={m} value={k + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Born, year">
                <input
                  className="text-input su-year"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="1980"
                  autoComplete="bday-year"
                  aria-label={couple ? `Born, year, person ${i + 1}` : "Born, year"}
                  value={yearText[i] ?? ""}
                  aria-invalid={seen[`y${i}`] && !yearOk(i) ? true : undefined}
                  onBlur={() => blur(`y${i}`)}
                  onChange={(e) => {
                    const t = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setYearText((all) => Array.from({ length: plan.people.length }, (_, k) => (k === i ? t : (all[k] ?? ""))));
                    if (birthYearOk(t, today)) setPerson(i, { birthYear: Number(t) });
                  }}
                />
              </Field>
            </div>
            {seen[`y${i}`] && !yearOk(i) && <p className="su-hint">Enter a four-digit year from {MIN_BIRTH_YEAR} to {today.getFullYear() - 18}, such as 1981.</p>}
            <Field
              label="Plan through age"
              hint="Plan past the average lifespan. Running out at 85 hurts far more than having money left at 95. Most people use 90 to 95."
            >
              <PlanThroughField person={person} index={i} onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
            </Field>
            <AnnualField
              label="Take-home pay"
              amountLabel={`${nameOf(person, i)} take-home pay`}
              hint={
                couple
                  ? "After tax and after what you save. It sets the most you could save a month, covers a stretch where one of you works on after the other stops, and checks life cover. Leave it at zero if you'd rather not say."
                  : "After tax and after what you save. It sets the most you could save a month. Leave it at zero if you'd rather not say."
              }
              value={person.workIncome}
              onChange={(workIncome) => setPerson(i, { workIncome })}
            />
          </fieldset>
        ))}
      </div>
      {missing.length > 0 && (
        <p className="su-need" role="status">
          {couple ? "To continue, add a name and a four-digit birth year for each of you." : "To continue, add your name and a four-digit birth year."}
        </p>
      )}
    </>
  );
}
