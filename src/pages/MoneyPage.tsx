import { Plus, Trash2 } from "lucide-react";
import { ageAt, monthAtAge, socialSecurityFactor } from "../engine";
import { ageLabel, money, monthLabelLong, percent } from "../format";
import { Field, NumberField, Segmented, Slider, WhenPicker } from "../components/fields";
import { newId, type IncomeStream, type Person, type PersonIndex, type Until, type When } from "../plan";
import type { PageProps } from "./types";
import "./MoneyPage.css";

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Points a removed partner's index (1) at the first person instead. */
function demoteWhen<T extends When | Until>(w: T): T {
  return w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w;
}

export function MoneyPage({ plan, result, update, go }: PageProps) {
  const { people } = plan;
  const couple = people.length > 1;

  const setPerson = (i: number, patch: Partial<Person>) =>
    update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  const addPartner = () =>
    update((p) => ({
      ...p,
      people: [...p.people, { name: "Partner", birthYear: p.people[0].birthYear, birthMonth: p.people[0].birthMonth, lifeExpectancy: p.people[0].lifeExpectancy, vision: "" }],
      goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
    }));

  const removePartner = () =>
    update((p) => {
      const demote = (s: IncomeStream): IncomeStream => (s.kind === "other" ? { ...s, start: demoteWhen(s.start), end: demoteWhen(s.end) } : s);
      return {
        ...p,
        people: p.people.slice(0, 1),
        freedom: { ...p.freedom, person: 0 },
        goals: p.goals.map((g) => ({ ...g, votes: g.votes.slice(0, 1), start: demoteWhen(g.start), end: demoteWhen(g.end) })),
        income: p.income.filter((s) => !(s.kind === "social-security" && s.person === 1)).map(demote),
      };
    });

  const setIncome = (id: string, patch: Partial<SocialSecurity> | Partial<OtherIncome>) =>
    update((p) => ({ ...p, income: p.income.map((s) => (s.id === id ? ({ ...s, ...patch } as IncomeStream) : s)) }));

  const removeIncome = (id: string) => update((p) => ({ ...p, income: p.income.filter((s) => s.id !== id) }));

  const addSocialSecurity = (person: PersonIndex) =>
    update((p) => ({
      ...p,
      income: [
        ...p.income,
        { id: newId(), kind: "social-security", name: `${p.people[person].name}'s Social Security`, person, amount: 24000, claimAge: 67 },
      ],
    }));

  const addOther = () =>
    update((p) => ({
      ...p,
      income: [...p.income, { id: newId(), kind: "other", name: "Part-time work", amount: 0, start: { type: "freedom" }, end: { type: "end" } }],
    }));

  const others = plan.income.filter((s): s is OtherIncome => s.kind === "other");

  const freedomPerson = people[plan.freedom.person] ?? people[0];
  const freedomMonth = monthAtAge(freedomPerson, plan.freedom.age);
  const spending = result.spendingAtFreedom;
  const share = spending > 0 ? result.incomeAtFreedom / spending : null;
  const builtIn = result.costs.filter((c) => c.group === "base").reduce((sum, c) => sum + c.averageAnnual, 0);

  return (
    <div className="money">
      <header className="page-head">
        <h1>Who you are and what you have</h1>
        <p>The people, the savings and the income that pay for freedom. Everything here stays on this machine.</p>
      </header>

      <div className="grid money__grid">
        <div className="stack money__main">
          <section className="sec" aria-labelledby="m-household">
            <div className="sec__head">
              <h2 className="sec__title" id="m-household">Household</h2>
              <span className="sec__aside">{couple ? "Two people" : "One person"}</span>
            </div>
            <div className="money__people">
              {people.map((person, i) => (
                <fieldset key={i} className="money__person">
                  <legend className="sr-only">Person {i + 1}</legend>
                  <Field label="Name">
                    <input className="text-input" value={person.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
                  </Field>
                  <div className="money__row">
                    <Field label="Born, month">
                      <select value={person.birthMonth} onChange={(e) => setPerson(i, { birthMonth: Number(e.target.value) })}>
                        {MONTHS.map((m, k) => (
                          <option key={m} value={k + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Born, year">
                      <NumberField label={`${person.name} birth year`} value={person.birthYear} min={1900} max={new Date().getFullYear()} width="5.5rem" onChange={(birthYear) => setPerson(i, { birthYear })} />
                    </Field>
                  </div>
                  <Field label="Plan through age" hint="Plan past the average lifespan. Running out at 85 hurts far more than having money left at 95.">
                    <NumberField label={`${person.name} plan-through age`} value={person.lifeExpectancy} min={60} max={120} width="5rem" onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
                  </Field>
                </fieldset>
              ))}
            </div>
            <div className="money__actions">
              {couple ? (
                <button type="button" className="btn btn--line btn--sm" onClick={removePartner}>
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden /> Plan for one person
                </button>
              ) : (
                <button type="button" className="btn btn--line btn--sm" onClick={addPartner}>
                  <Plus size={14} strokeWidth={1.75} aria-hidden /> Add a partner
                </button>
              )}
              {couple && <span className="note">Removing the second person also removes their Social Security and their votes on goals.</span>}
            </div>
          </section>

          <section className="sec" aria-labelledby="m-freedom">
            <div className="sec__head">
              <h2 className="sec__title" id="m-freedom">When freedom starts</h2>
            </div>
            <div className="money__freedom">
              <div className="money__row">
                {couple && (
                  <Field label="Whose age sets the date">
                    <Segmented
                      label="Whose age sets the date"
                      value={String(plan.freedom.person)}
                      options={people.map((p, i) => ({ value: String(i), label: p.name }))}
                      onChange={(v) => update((p) => ({ ...p, freedom: { ...p.freedom, person: Number(v) as PersonIndex } }))}
                    />
                  </Field>
                )}
                <Field label="At age" hint="Quarter years are fine: 59.5 is 59½. Money in most retirement accounts opens without a penalty at 59½.">
                  <NumberField
                    label="Freedom age"
                    value={plan.freedom.age}
                    min={30}
                    max={90}
                    width="5rem"
                    onChange={(age) => update((p) => ({ ...p, freedom: { ...p.freedom, age: Math.round(age * 4) / 4 } }))}
                  />
                </Field>
              </div>
              <p className="comment money__when">
                That is <b>{monthLabelLong(freedomMonth)}</b>.{" "}
                {people.map((p, i) => (
                  <span key={i}>
                    {i > 0 && (i === people.length - 1 ? " and " : ", ")}
                    {p.name} will be <b>{ageLabel(ageAt(p, freedomMonth))}</b>
                  </span>
                ))}
                .
              </p>
            </div>
          </section>

          <section className="sec" aria-labelledby="m-savings">
            <div className="sec__head">
              <h2 className="sec__title" id="m-savings">Savings</h2>
            </div>
            <div className="money__row money__row--wide">
              <Field label="Invested today" hint="Retirement accounts, brokerage and any cash you would draw on in freedom, added together. Leave out the house you live in.">
                <NumberField label="Invested today" kind="money" min={0} value={plan.savings.balance} width="10rem" onChange={(balance) => update((p) => ({ ...p, savings: { ...p.savings, balance } }))} />
              </Field>
              <Field label="Saved each month, together" hint="What you both add to those accounts, including any employer match. It stops when freedom starts.">
                <NumberField
                  label="Saved each month"
                  kind="money"
                  min={0}
                  value={plan.savings.monthlyContribution}
                  width="9rem"
                  onChange={(monthlyContribution) => update((p) => ({ ...p, savings: { ...p.savings, monthlyContribution } }))}
                />
              </Field>
            </div>
          </section>

          <section className="sec" aria-labelledby="m-ss">
            <div className="sec__head">
              <h2 className="sec__title" id="m-ss">Social Security</h2>
              <span className="sec__aside">Each person's own record</span>
            </div>
            <div className="money__ss">
              {people.map((person, i) => {
                const s = plan.income.find((x): x is SocialSecurity => x.kind === "social-security" && x.person === i);
                if (!s) {
                  return (
                    <div key={i} className="money__ss-item">
                      <h3 className="money__h3">{person.name}</h3>
                      <p className="comment">Not counted yet. Add it if {person.name} has worked long enough to qualify; your statement at ssa.gov shows the figure.</p>
                      <button type="button" className="btn btn--line btn--sm" onClick={() => addSocialSecurity(i as PersonIndex)}>
                        <Plus size={14} strokeWidth={1.75} aria-hidden /> Add Social Security for {person.name}
                      </button>
                    </div>
                  );
                }
                const claimed = s.amount * socialSecurityFactor(s.claimAge);
                return (
                  <div key={i} className="money__ss-item">
                    <div className="money__ss-head">
                      <h3 className="money__h3">{person.name}</h3>
                      <button type="button" className="icon-btn" aria-label={`Remove Social Security for ${person.name}`} onClick={() => removeIncome(s.id)}>
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                      </button>
                    </div>
                    <Field label="Benefit at 67, per year" hint="From your Social Security statement, in today's dollars: the line for full retirement age.">
                      <NumberField label={`${person.name} benefit at 67 per year`} kind="money" min={0} value={s.amount} width="9rem" onChange={(amount) => setIncome(s.id, { amount })} />
                    </Field>
                    <div className="field">
                      <span className="field__label">
                        <span id={`claim-${i}`}>Start claiming at</span>
                      </span>
                      <Slider
                        label={`${person.name} claim age`}
                        value={s.claimAge}
                        min={62}
                        max={70}
                        step={0.25}
                        format={(n) => `Age ${ageLabel(n)}`}
                        mark={67}
                        onChange={(claimAge) => setIncome(s.id, { claimAge })}
                      />
                    </div>
                    <p className="money__claimed">
                      <b>{money(claimed)}</b> a year <span className="muted">({percent(socialSecurityFactor(s.claimAge))} of the age-67 benefit)</span>
                    </p>
                    <table className="table money__compare">
                      <caption className="sr-only">Yearly benefit for {person.name} by claim age</caption>
                      <thead>
                        <tr>
                          {[62, 67, 70].map((a) => (
                            <th key={a} scope="col" className="r">
                              At {a}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          {[62, 67, 70].map((a) => (
                            <td key={a} className="r">
                              {money(s.amount * socialSecurityFactor(a))}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
            <p className="comment money__ss-note">
              Each year you wait past 67, up to 70, raises the benefit by about <b>8%</b> and it is adjusted for inflation for life. Claiming at 62 cuts it by about 30%. When one of you dies, the survivor keeps the <b>larger</b> of the two benefits, so the higher earner waiting often protects the one who lives longer.
            </p>
          </section>

          <section className="sec" aria-labelledby="m-other">
            <div className="sec__head">
              <h2 className="sec__title" id="m-other">Other income in freedom</h2>
              <span className="sec__aside">Pensions, rent, part-time work, annuities</span>
            </div>
            {others.length === 0 ? (
              <p className="comment">Nothing else is counted. Every dollar of goal spending beyond Social Security comes from your savings.</p>
            ) : (
              <ul className="money__other">
                {others.map((s) => (
                  <li key={s.id} className="money__other-item">
                    <Field label="What it is">
                      <input className="text-input" value={s.name} onChange={(e) => setIncome(s.id, { name: e.target.value })} />
                    </Field>
                    <Field label="Per year, today's dollars">
                      <NumberField label={`${s.name} per year`} kind="money" min={0} value={s.amount} width="9rem" onChange={(amount) => setIncome(s.id, { amount })} />
                    </Field>
                    <Field label="Starts">
                      <WhenPicker label={`${s.name} start`} value={s.start} people={people} onChange={(start) => setIncome(s.id, { start })} />
                    </Field>
                    <Field label="Ends">
                      <WhenPicker label={`${s.name} end`} value={s.end} people={people} allowEnd onChange={(end) => setIncome(s.id, { end })} />
                    </Field>
                    <button type="button" className="icon-btn money__remove" aria-label={`Remove ${s.name}`} onClick={() => removeIncome(s.id)}>
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="money__actions">
              <button type="button" className="btn btn--line btn--sm" onClick={addOther}>
                <Plus size={14} strokeWidth={1.75} aria-hidden /> Add income
              </button>
            </div>
          </section>
        </div>

        <aside className="money__aside" aria-label="Income summary">
          <section className="sec">
            <div className="sec__head">
              <h2 className="sec__title">Income in freedom</h2>
            </div>
            <div className="stmt">
              <div className="stmt__row">
                <span className="stmt__label">
                  Income, first year
                  <small>Social Security and other income, in today's dollars, in the first 12 months of freedom.</small>
                </span>
                <span className="stmt__value">{money(result.incomeAtFreedom)}</span>
              </div>
              <div className="stmt__row">
                <span className="stmt__label">
                  Share of goal spending covered
                  <small>Against {money(spending)} of goals in that first year.</small>
                </span>
                <span className="stmt__value">{share === null ? "–" : percent(share)}</span>
              </div>
              <div className="stmt__row">
                <span className="stmt__label">
                  Worth today
                  <small>All income across freedom, discounted at your after-freedom return.</small>
                </span>
                <span className="stmt__value">{money(result.incomePV)}</span>
              </div>
              <div className="stmt__row">
                <span className="stmt__label">
                  Built-in costs, average a year
                  <small>Health, long-term care and the cushion for the unplanned, counted on top of your goals.</small>
                </span>
                <span className="stmt__value">{money(builtIn)}</span>
              </div>
            </div>
            <p className="money__aside-link">
              <button type="button" className="btn btn--line btn--sm" onClick={() => go("goals")}>
                See or adjust
              </button>
            </p>
            <p className="comment money__aside-note">
              {share === null
                ? "Add goals to see how much of your spending income covers."
                : share >= 1
                  ? "Income covers everything you have planned for the first year. Savings only have to handle taxes, shocks and later years."
                  : `Income covers about ${percent(share)} of the first year. Your savings pay the other ${money(Math.max(0, spending - result.incomeAtFreedom))}, which is why the nest egg is the size it is.`}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

