import { Plus, Trash2, UserMinus, UserPlus } from "lucide-react";
import type { UpdatePlan } from "../App";
import { Field, NumberField, WhenPicker } from "../components/fields";
import { newId, type IncomeStream, type Person, type PersonIndex, type Plan } from "../plan";

interface Props {
  plan: Plan;
  update: UpdatePlan;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function IncomePage({ plan, update }: Props) {
  const setPerson = (i: number, patch: Partial<Person>) =>
    update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const setStream = (id: string, patch: Partial<IncomeStream>) =>
    update((p) => ({ ...p, income: p.income.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  return (
    <div className="page">
      <header className="page__head">
        <h1>Income & savings</h1>
        <p className="page__lede">Who the plan is for, what you have saved, and what income arrives once you stop working.</p>
      </header>

      <section className="card">
        <div className="card__head">
          <h2>Household</h2>
          {plan.people.length === 1 ? (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => update((p) => ({ ...p, people: [...p.people, { name: "Partner", birthYear: p.people[0].birthYear, birthMonth: 1, lifeExpectancy: 95 }] }))}
            >
              <UserPlus size={16} strokeWidth={1.75} aria-hidden /> Add partner
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => update((p) => ({ ...p, people: p.people.slice(0, 1), freedom: { ...p.freedom, person: 0 } }))}
            >
              <UserMinus size={16} strokeWidth={1.75} aria-hidden /> Remove {plan.people[1].name}
            </button>
          )}
        </div>
        <div className="people">
          {plan.people.map((person, i) => (
            <fieldset key={i} className="person">
              <legend className="sr-only">Person {i + 1}</legend>
              <Field label="Name">
                <input className="text-input" value={person.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
              </Field>
              <div className="row">
                <Field label="Born">
                  <select value={person.birthMonth} onChange={(e) => setPerson(i, { birthMonth: Number(e.target.value) })}>
                    {MONTHS.map((m, k) => (
                      <option key={m} value={k + 1}>{m}</option>
                    ))}
                  </select>
                  <NumberField label="Birth year" value={person.birthYear} min={1900} max={2100} width="5.5rem" onChange={(birthYear) => setPerson(i, { birthYear })} />
                </Field>
                <Field label="Plan through age" hint="Planning past the expected lifespan is the safe side.">
                  <NumberField label="Plan through age" value={person.lifeExpectancy} min={50} max={120} width="4.5rem" onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
                </Field>
              </div>
            </fieldset>
          ))}
        </div>
        <div className="freedom-row">
          <Field label="Freedom begins when" hint="Your freedom date. 59½ is when retirement accounts can be withdrawn without penalty.">
            <select
              value={plan.freedom.person}
              onChange={(e) => update((p) => ({ ...p, freedom: { ...p.freedom, person: Number(e.target.value) as PersonIndex } }))}
            >
              {plan.people.map((p, i) => (
                <option key={i} value={i}>{p.name}</option>
              ))}
            </select>
            <span>turns</span>
            <NumberField label="Freedom age" value={plan.freedom.age} min={20} max={100} width="4.5rem" onChange={(age) => update((p) => ({ ...p, freedom: { ...p.freedom, age } }))} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <h2>Savings</h2>
        </div>
        <div className="row">
          <Field label="Invested for the future today" hint="Retirement accounts, brokerage, cash set aside for this. Not your homes.">
            <NumberField kind="money" label="Invested today" value={plan.savings.balance} min={0} width="11rem" onChange={(balance) => update((p) => ({ ...p, savings: { ...p.savings, balance } }))} />
          </Field>
          <Field label="Saved each month, together" hint="Including employer matches. Held flat in today's dollars until freedom.">
            <NumberField
              kind="money"
              label="Saved each month"
              value={plan.savings.monthlyContribution}
              min={0}
              width="9rem"
              onChange={(monthlyContribution) => update((p) => ({ ...p, savings: { ...p.savings, monthlyContribution } }))}
            />
          </Field>
        </div>
      </section>

      <section className="card card--flush">
        <div className="card__head card__head--pad">
          <h2>Income in freedom</h2>
          <p className="muted">Social Security, pensions, rent. Counted from the freedom date on, per year in today's dollars.</p>
        </div>
        <ul className="income-list">
          {plan.income.map((s) => (
            <li key={s.id} className="income-grid">
              <input className="text-input" aria-label="Income name" value={s.name} onChange={(e) => setStream(s.id, { name: e.target.value })} />
              <span className="inline">
                <NumberField kind="money" label="Per year" value={s.amount} min={0} width="8.5rem" onChange={(amount) => setStream(s.id, { amount })} />
                <span className="muted">per year</span>
              </span>
              <span className="inline">
                <span className="goal-when__label">From</span>
                <WhenPicker label="Starts" value={s.start} people={plan.people} onChange={(start) => setStream(s.id, { start })} />
              </span>
              <span className="inline">
                <span className="goal-when__label">Until</span>
                <WhenPicker label="Ends" value={s.end} people={plan.people} allowEnd onChange={(end) => setStream(s.id, { end })} />
              </span>
              <button type="button" className="icon-btn" aria-label={`Remove ${s.name || "income"}`} onClick={() => update((p) => ({ ...p, income: p.income.filter((x) => x.id !== s.id) }))}>
                <Trash2 size={16} strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
        {plan.income.length === 0 && <p className="empty">No income in freedom yet. Add Social Security from your SSA statement.</p>}
        <div className="card__foot">
          <button
            type="button"
            className="btn"
            onClick={() =>
              update((p) => ({
                ...p,
                income: [...p.income, { id: newId(), name: "", amount: 0, start: { type: "age", person: 0, age: 67 }, end: { type: "end" } }],
              }))
            }
          >
            <Plus size={16} strokeWidth={2} aria-hidden /> Add income
          </button>
        </div>
      </section>
    </div>
  );
}
