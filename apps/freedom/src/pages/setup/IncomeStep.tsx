import { Plus, Trash2 } from "lucide-react";
import { Fold } from "@kumiren/ui/Fold";
import { useState } from "react";
import { Avatar } from "@kumiren/ui/Avatar";
import { useToday } from "../../components/today";
import { OtherIncomeFields } from "../../components/OtherIncomeFields";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { AutoName, Slider } from "../../components/fields";
import { freedomMonth, monthAtAge, socialSecurityFactor } from "@kumiren/engine";
import { ageLabel, duration, estimate, money, monthLabel, percent } from "@kumiren/engine/format";
import { limitsFor } from "@kumiren/engine/limits";
import { nameOf } from "@kumiren/engine/people";
import { newId, type IncomeSource, type PersonIndex, type Plan, INCOME_SOURCES, incomeLabel, newIncome } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";
import { Q, isOther, isSocialSecurity, type OtherIncome, type SocialSecurity } from "./shared";

/** No benefit at 67 is near this a month; a larger figure is a slip, and the field says so. */
const SS_MOST_MONTHLY = 6_000;

const OTHER_SOURCES: IncomeSource[] = ["pension", "work", "annuity", "other"];

export function IncomeStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const [unit, setUnit] = useState<"month" | "year">("month");
  const others = plan.income.filter(isOther);
  // The SSA's largest benefit at full retirement age this year (limits.ts), a month.
  const most = limitsFor(useToday().getFullYear()).socialSecurityMaxAtFullAge;

  // When the first benefit arrives, against when freedom starts: the years between lean on savings.
  const starts = plan.income.filter(isSocialSecurity).filter((s) => s.amount > 0 && people[s.person]).map((s) => monthAtAge(people[s.person], s.claimAge));
  const first = starts.length > 0 ? Math.min(...starts) : null;
  const freedom = freedomMonth(plan);

  const setSS = (i: number, change: Partial<SocialSecurity>) =>
    update((p) => {
      const existing = p.income.find((s): s is SocialSecurity => isSocialSecurity(s) && s.person === i);
      if (existing) return { ...p, income: p.income.map((s) => (s === existing ? { ...existing, ...change } : s)) };
      const created: SocialSecurity = {
        id: newId(),
        kind: "social-security",
        name: `${nameOf(p.people[i], i)}: Social Security`,
        person: i as PersonIndex,
        amount: 0,
        claimAge: 67,
        ...change,
      };
      return { ...p, income: [...p.income, created] };
    });
  const setOther = (id: string, change: Partial<OtherIncome>) => update((p) => ({ ...p, income: p.income.map((s) => (s.id === id && isOther(s) ? { ...s, ...change } : s)) }));
  const removeIncome = (id: string) => {
    const gone = plan.income.find((s) => s.id === id);
    update((p) => ({ ...p, income: p.income.filter((s) => s.id !== id) }), { undo: gone ? `Removed ${incomeLabel(gone, people)}` : undefined });
  };
  const addOther = (source: IncomeSource) => update((p) => ({ ...p, income: [...p.income, newIncome(source)] }));

  return (
    <>
      <div className="su-group">
        <div className="su-group__head">
          <h3 className="su-h3">Social Security</h3>
          <Segmented
            label="Enter benefits"
            size="sm"
            value={unit}
            options={[
              { value: "month", label: "By the month" },
              { value: "year", label: "By the year" },
            ]}
            onChange={setUnit}
          />
        </div>
        <p className="comment">
          {people.length > 1 ? "Each of you has your own record." : "It is your own record."} Sign in at ssa.gov to <b>my Social Security</b> and find your statement. Look for the benefit at <b>full retirement age (67)</b>; it is shown a month, in today's dollars. About $2,000 a month is typical; the most anyone gets is {money(most)}.
        </p>
        <div className="person-cards">
          {people.map((person, i) => {
            const s = plan.income.find((x): x is SocialSecurity => isSocialSecurity(x) && x.person === i);
            const amount = s?.amount ?? 0;
            const claimAge = s?.claimAge ?? 67;
            const factor = socialSecurityFactor(claimAge);
            const claimed = amount * factor;
            return (
              <div key={i} className="person-card su-ss">
                <div className="person-card__head">
                  <Avatar index={i} name={person.name} size={40} />
                  <span className="person-card__name">{nameOf(person, i)}</span>
                </div>
                <Field label={unit === "month" ? "Benefit at 67 a month" : "Benefit at 67 a year"}>
                  <NumberField
                    label={`${nameOf(person, i)}: benefit at 67`}
                    kind="money"
                    min={0}
                    max={unit === "month" ? SS_MOST_MONTHLY : SS_MOST_MONTHLY * 12}
                    width="9rem"
                    value={unit === "month" ? Math.round(amount / 12) : amount}
                    onChange={(n) => setSS(i, { amount: unit === "month" ? n * 12 : n })}
                  />
                </Field>
                <Q label="Start claiming at">
                  <Slider label={`${nameOf(person, i)}: claim age`} value={claimAge} min={62} max={70} step={0.25} mark={67} onChange={(a) => setSS(i, { claimAge: a })} format={(n) => `age ${ageLabel(n)}`} />
                </Q>
                {amount > most * 12 * 1.01 && <p className="note">That is more than the most anyone gets at 67 ({money(most)} a month). Check it against your statement.</p>}
                {amount > 0 && (
                  <p className="su-ss__out">
                    <b className="num">{estimate(claimed / 12)}</b> a month from {monthLabel(monthAtAge(person, claimAge))}
                    <span className="tag">{percent(factor)} of the age-67 benefit</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {people.some((_, i) => !plan.income.some((x) => isSocialSecurity(x) && x.person === i && x.amount > 0)) && (
          <p className="note">No statement handy? Leave a benefit at $0: the plan then counts no Social Security for that person, the cautious choice. Add it at a later check-in.</p>
        )}
        {first !== null && first > freedom && (
          <p className="note">
            No Social Security arrives until <b>{monthLabel(first)}</b>, {duration(first - freedom)} into freedom. Savings and other income cover the years before.
          </p>
        )}
        <Fold className="su-why" small label="How the claiming age changes the benefit">
          <p>
            Each year you wait past 67, up to 70, raises the benefit by about 8%, and it is adjusted for inflation for life. Claiming at 62 cuts it by roughly 30%.
            {people.length > 1 ? " When one of you dies, the survivor keeps the larger of the two benefits." : ""}
          </p>
        </Fold>
      </div>

      <div className="su-group">
        <h3 className="su-h3">Anything else that comes in?</h3>
        <p className="comment">A pension, rent, part-time work, an annuity. Skip this if nothing applies.</p>
        {others.length > 0 && (
          <ul className="su-others">
            {others.map((s) => (
              <li key={s.id} id={s.id} className="su-other">
                <span className="income-name">
                  <AutoName thing="Income" value={s.name} auto={incomeLabel({ ...s, name: "" }, people)} onChange={(name) => setOther(s.id, { name })} />
                </span>
                <OtherIncomeFields income={s} people={people} onChange={(patch) => setOther(s.id, patch)} />
                <button type="button" className="icon-btn su-other__remove" aria-label={`Remove ${incomeLabel(s, people)}`} onClick={() => removeIncome(s.id)}>
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="su-chips">
          {OTHER_SOURCES.map((k) => (
            <button key={k} type="button" className="su-chip" onClick={() => addOther(k)}>
              <Plus size={13} strokeWidth={2.2} aria-hidden /> {INCOME_SOURCES[k].label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
