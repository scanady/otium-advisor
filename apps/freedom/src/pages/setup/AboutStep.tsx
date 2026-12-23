import { useEffect, useState } from "react";
import { Avatar } from "../../components/Avatar";
import { PlanThroughField } from "../../components/PlanThroughField";
import { Field } from "@kumiren/ui/fields";
import { AnnualField } from "../../components/fields";
import { MIN_BIRTH_YEAR } from "./shared";
import { nameOf, oneOfYou } from "@kumiren/engine/people";
import { HomeStateField } from "../../components/TaxBasics";
import { type Person, type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";
import { MONTHS, birthYearOk } from "./shared";

/** What is still missing, named: "add Jordan's birth year and a name for the second person". */
export function missingWords(people: Person[], missing: string[]): string {
  const parts = missing.map((key) => {
    const [what, at] = key.split(" ");
    const i = Number(at);
    const named = people[i]?.name.trim();
    if (what === "name") return people.length > 1 ? `a name for the ${i === 0 ? "first" : "second"} person` : "your name";
    const who = named ? `${named}'s` : people.length > 1 ? `the ${i === 0 ? "first" : "second"} person's` : "your";
    return `${who} four-digit birth year`;
  });
  const last = parts.pop();
  return `add ${parts.length ? `${parts.join(", ")} and ${last}` : last}`;
}

export function AboutStep({
  plan,
  update,
  today,
  yearText,
  setYearText,
  yearOk,
}: {
  plan: Plan;
  update: UpdatePlan;
  today: Date;
  yearText: string[];
  setYearText: (f: (t: string[]) => string[]) => void;
  yearOk: (i: number) => boolean;
}) {
  // A new household starts as "Person 1" and "Person 2": not names. Clear them so the fields ask, and the gate and avatars know nobody is named yet.
  useEffect(() => {
    if (plan.setupDone || !plan.people.some((p) => /^Person [12]$/.test(p.name))) return;
    update((p) => ({ ...p, people: p.people.map((x) => (/^Person [12]$/.test(x.name) ? { ...x, name: "" } : x)) }));
  }, []);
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
                placeholder={couple ? (i === 0 ? "For example, Alex" : "For example, Sam") : "For example, Alex"}
                autoComplete="given-name"
                maxLength={40}
                aria-label={couple ? `First name, person ${i + 1}` : "First name"}
                aria-invalid={seen[`n${i}`] && !person.name.trim() ? true : undefined}
                aria-describedby={seen[`n${i}`] && !person.name.trim() ? `su-name-hint-${i}` : undefined}
                onBlur={() => blur(`n${i}`)}
                onChange={(e) => setPerson(i, { name: e.target.value })}
              />
            </Field>
            {seen[`n${i}`] && !person.name.trim() && (
              <p className="su-hint" id={`su-name-hint-${i}`}>
                Add a name so the plan can talk to you by it.
              </p>
            )}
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
                  placeholder="YYYY"
                  autoComplete="bday-year"
                  aria-label={couple ? `Born, year, person ${i + 1}` : "Born, year"}
                  value={yearText[i] ?? ""}
                  aria-invalid={seen[`y${i}`] && !yearOk(i) ? true : undefined}
                  aria-describedby={seen[`y${i}`] && !yearOk(i) ? `su-year-hint-${i}` : undefined}
                  onBlur={() => blur(`y${i}`)}
                  onChange={(e) => {
                    const t = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setYearText((all) => Array.from({ length: plan.people.length }, (_, k) => (k === i ? t : (all[k] ?? ""))));
                    if (birthYearOk(t, today)) setPerson(i, { birthYear: Number(t) });
                  }}
                />
              </Field>
            </div>
            {seen[`y${i}`] && !yearOk(i) && (
              <p className="su-hint" id={`su-year-hint-${i}`}>
                Enter a four-digit year from {MIN_BIRTH_YEAR} to {today.getFullYear() - 18}, such as 1981.
              </p>
            )}
            <Field label="Plan through age">
              <PlanThroughField person={person} index={i} onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
            </Field>
            <AnnualField
              label="Take-home pay"
              amountLabel={`${nameOf(person, i)} take-home pay`}
              value={person.workIncome}
              onChange={(workIncome) => setPerson(i, { workIncome })}
            />
          </fieldset>
        ))}
      </div>
      <div className="su-notes">
        <p className="note">
          <b>Plan through age.</b> Plan past the average lifespan. Running out at 85 hurts far more than having money left at 95. Most people use 90 to 95.
        </p>
        <p className="note">
          <b>Take-home pay.</b> After tax and after what you save. It sets the most you could save a month{couple ? `, covers a stretch where ${oneOfYou(plan.people)} works on after the other stops,` : ""} and checks life cover. Leave it at zero if you'd rather not say.
        </p>
      </div>
      <div className="su-group">
        <h3 className="su-h3">Where you live</h3>
        <p className="comment">The plan works your tax out year by year. Your state is the one fact it can't see for itself.</p>
        <HomeStateField plan={plan} update={update} />
      </div>
    </>
  );
}
