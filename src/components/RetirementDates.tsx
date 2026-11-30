import { ageAt, firstRetiree, monthOf, retireMonth, personContribution, type Month } from "../engine";
import { ageLabel, duration, money, monthLabel, monthLabelLong } from "../format";
import type { Person, Plan } from "../plan";
import type { UpdatePlan } from "../pages/types";
import { AnnualAmount, Field, Slider } from "./fields";
import "./RetirementDates.css";

const MIN_AGE = 50;
const MAX_AGE = 75;

const nameOf = (p: Person, i: number) => p.name.trim() || `Person ${i + 1}`;
const initial = (p: Person, i: number) => (p.name.trim()[0] ?? String(i + 1)).toUpperCase();
const thisMonth = (): Month => {
  const now = new Date();
  return monthOf(now.getFullYear(), now.getMonth() + 1);
};

/** "3 yr 2 mo from now" / "this month" / "2 yr ago". */
function fromNow(m: Month, now: Month): string {
  if (m === now) return "this month";
  return m > now ? `${duration(m - now)} from now` : `${duration(now - m)} ago`;
}

/**
 * When each person stops working. Freedom starts with the first; whoever is still working
 * keeps earning and saving until they stop too.
 */
export function RetirementDates({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const couple = people.length > 1;
  const now = thisMonth();
  const months = people.map(retireMonth);
  const first = firstRetiree(people);
  const freedom = months[first];
  const later = couple ? (first === 0 ? 1 : 0) : null;
  const gap = later === null ? 0 : months[later] - freedom;

  const setPerson = (i: number, patch: Partial<Person>) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));

  // The lanes run from today to a little past the last stop.
  const from = Math.min(now, ...months);
  const to = Math.max(...months, now + 12) + 18;
  const at = (m: Month) => `${((Math.min(to, Math.max(from, m)) - from) / (to - from)) * 100}%`;
  // The 59½ and 65 rules apply to whoever is youngest when withdrawals begin.
  const youngest = Math.min(...people.map((p) => ageAt(p, freedom)));

  return (
    <div className="rd">
      <div className="rd-people">
        {people.map((p, i) => (
          <div key={i} className="rd-person">
            <div className="rd-person__head">
              <span className={`rd-avatar rd-avatar--${i}`} aria-hidden>
                {initial(p, i)}
              </span>
              <span className="rd-person__name">{couple ? `${nameOf(p, i)} stops working` : "You stop working"}</span>
              <span className="rd-person__when">
                <b>{monthLabel(months[i])}</b> · {fromNow(months[i], now)}
              </span>
            </div>
            <Slider
              label={`${nameOf(p, i)}'s age when they stop working`}
              value={p.retireAge}
              min={Math.min(MIN_AGE, Math.floor(p.retireAge))}
              max={Math.max(MAX_AGE, Math.ceil(p.retireAge))}
              step={0.25}
              onChange={(retireAge) => setPerson(i, { retireAge })}
              format={(n) => `age ${ageLabel(n)}`}
            />
          </div>
        ))}
      </div>

      {couple && (
        <div className="rd-lanes" aria-hidden>
          {people.map((p, i) => (
            <div key={i} className="rd-lane">
              <span className="rd-lane__name">{nameOf(p, i)}</span>
              <span className="rd-lane__track">
                <i className={`rd-lane__work rd-lane__work--${i}`} style={{ left: at(from), width: `calc(${at(months[i])} - ${at(from)})` }} />
                <i className="rd-lane__free" style={{ left: at(months[i]), right: 0 }} />
              </span>
            </div>
          ))}
          <div className="rd-lane rd-lane--axis">
            <span />
            <span className="rd-lane__track">
              {gap > 0 && <i className="rd-lane__overlap" style={{ left: at(freedom), width: `calc(${at(freedom + gap)} - ${at(freedom)})` }} />}
              <i className="rd-lane__mark" style={{ left: at(freedom) }} />
              <span className="rd-lane__tick rd-lane__tick--today" style={{ left: at(now) }}>
                Today
              </span>
              <span className="rd-lane__tick rd-lane__tick--freedom" style={{ left: at(freedom) }}>
                Freedom
              </span>
            </span>
          </div>
        </div>
      )}

      <div className="rd-sum" aria-live="polite">
        <span className="rd-sum__label">Freedom begins</span>
        <b className="rd-sum__date">{monthLabelLong(freedom)}</b>
        <span className="rd-sum__text">
          {!couple
            ? `${fromNow(freedom, now)}.`
            : gap === 0
              ? "You both stop working that month."
              : `when ${nameOf(people[first], first)} stops working. ${nameOf(people[later!], later!)} keeps working ${duration(gap)} more, until ${monthLabelLong(months[later!])}.`}
        </span>
      </div>

      {later !== null && gap > 0 && (
        <Field
          label={`${nameOf(people[later], later)}'s take-home pay in those ${duration(gap)}`}
          hint={
            <>
              After tax, in today's dollars. It pays for freedom's costs before your savings do. {nameOf(people[later], later)} keeps saving their share of the monthly
              saving too ({money(personContribution(plan, later))} a month) until they stop. Leave it at $0 to count only that saving.
            </>
          }
        >
          <AnnualAmount label={`${nameOf(people[later], later)}'s take-home pay`} value={people[later].workIncome} onChange={(workIncome) => setPerson(later, { workIncome })} />
        </Field>
      )}

      <p className="note">
        {youngest < 59.5
          ? "Before 59½, most retirement accounts charge a 10% penalty on withdrawals, so the early years usually run on money outside them. Health insurance until Medicare at 65 is also yours to pay."
          : youngest < 65
            ? "From 59½ you can use most retirement accounts without the 10% early-withdrawal penalty. Until Medicare starts at 65, health insurance is yours to pay for each of you once you stop working."
            : "Medicare covers health care from 65, and Social Security can already be claimed."}
      </p>
    </div>
  );
}
