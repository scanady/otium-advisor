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

const REFERENCE_AGES = [62, 67, 70];

/** Points a removed partner's index (1) at the first person instead. */
function demoteWhen<T extends When | Until>(w: T): T {
  return w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w;
}

const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();

/** Yearly benefit at 62, 67 and 70, with the chosen claim age raised and coloured. */
function ClaimBars({ amount, claimAge, name }: { amount: number; claimAge: number; name: string }) {
  const ages = REFERENCE_AGES.includes(claimAge) ? REFERENCE_AGES : [...REFERENCE_AGES, claimAge].sort((a, b) => a - b);
  const values = ages.map((a) => amount * socialSecurityFactor(a));
  const max = Math.max(...values, 1);
  return (
    <ul className="mn-bars" aria-label={`Yearly benefit for ${name} by claim age`}>
      {ages.map((a, k) => {
        const picked = a === claimAge;
        return (
          <li key={a} className={`mn-bar${picked ? " is-pick" : ""}`}>
            <span className="mn-bar__value">{money(values[k])}</span>
            <span className="mn-bar__col" aria-hidden>
              <i style={{ height: `${Math.max(4, (values[k] / max) * 100)}%` }} />
            </span>
            <span className="mn-bar__age">
              At {ageLabel(a)}
              {picked && <span className="sr-only"> (your choice)</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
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
    <div className="stack money">
      <header className="page-head">
        <h1>Who you are and what you have</h1>
        <p>The people, the savings and the income that pay for freedom. Everything here stays on this machine.</p>
      </header>

      <section className="mn-hero" aria-labelledby="mn-hero-title">
        <div className="mn-hero__body">
          <div className="mn-hero__text">
            <h2 id="mn-hero-title" className="mn-hero__title">
              <span className="mn-hero__lead">Invested today</span>
              <span className="mn-hero__figure num">{money(plan.savings.balance)}</span>
            </h2>
            <ul className="mn-hero__chips">
              <li>
                <b className="num">{money(plan.savings.monthlyContribution)}</b> added each month
              </li>
              <li>
                Freedom starts <b>{monthLabelLong(freedomMonth)}</b>
              </li>
            </ul>
          </div>

          <div className="mn-hero__in">
            <span className="mn-hero__lead">Coming in at freedom</span>
            <p className="mn-hero__income">
              <b className="num">{money(result.incomeAtFreedom)}</b>
              <span> a year</span>
            </p>
            {share === null ? (
              <p className="mn-hero__cover">Add goals to see how much of your spending income covers.</p>
            ) : (
              <>
                <span className="mn-hero__meter" role="img" aria-label={`Income covers ${percent(share)} of first-year goal spending`}>
                  <i style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }} />
                </span>
                <p className="mn-hero__cover">
                  Covers <b>{percent(share)}</b> of goal spending in the first year
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="m-income">
        <div className="sec__head">
          <h2 className="sec__title" id="m-income">
            Income in freedom
          </h2>
          <button type="button" className="btn btn--line btn--sm" onClick={() => go("goals")}>
            See or adjust goals
          </button>
        </div>
        <div className="mn-stats">
          <div className="mn-stat">
            <span className="mn-stat__label">Goal spending, first year</span>
            <b className="mn-stat__value num">{money(spending)}</b>
            <span className="mn-stat__note">What your goals cost in the first 12 months of freedom, in today's dollars.</span>
          </div>
          <div className="mn-stat">
            <span className="mn-stat__label">Share covered by income</span>
            <b className="mn-stat__value mn-stat__value--green num">{share === null ? "–" : percent(share)}</b>
            <span className="mn-stat__note">Social Security and other income, against those goals.</span>
          </div>
          <div className="mn-stat">
            <span className="mn-stat__label">Worth today</span>
            <b className="mn-stat__value num">{money(result.incomePV)}</b>
            <span className="mn-stat__note">All income across freedom, discounted at your after-freedom return.</span>
          </div>
          <div className="mn-stat mn-stat--base">
            <span className="mn-stat__label">
              <span className="mn-dot" aria-hidden />
              Built-in costs, average a year
            </span>
            <b className="mn-stat__value num">{money(builtIn)}</b>
            <span className="mn-stat__note">Health, long-term care and the cushion for the unplanned, counted on top of your goals.</span>
          </div>
        </div>
        <p className="comment mn-note">
          {share === null
            ? "Add goals to see how much of your spending income covers."
            : share >= 1
              ? "Income covers everything you have planned for the first year. Savings only have to handle taxes, shocks and later years."
              : `Income covers about ${percent(share)} of the first year. Your savings pay the other ${money(Math.max(0, spending - result.incomeAtFreedom))}, which is why the nest egg is the size it is.`}
        </p>
      </section>

      <div className="grid mn-grid">
        <section className="sec mn-span-12" aria-labelledby="m-household">
          <div className="sec__head">
            <h2 className="sec__title" id="m-household">
              Household
            </h2>
            <span className="tag mn-count">{couple ? "Two people" : "One person"}</span>
          </div>
          <div className="mn-people">
            {people.map((person, i) => (
              <fieldset key={i} className="mn-person">
                <legend className="sr-only">Person {i + 1}</legend>
                <div className="mn-person__head">
                  <span className={`mn-avatar mn-avatar--${i}`} aria-hidden>
                    {initial(person.name, i)}
                  </span>
                  <div className="mn-person__who">
                    <span className="mn-person__name">{person.name || `Person ${i + 1}`}</span>
                    <span className="mn-person__meta">
                      Born {MONTHS[person.birthMonth - 1]} {person.birthYear} · plans through {person.lifeExpectancy}
                    </span>
                  </div>
                </div>
                <Field label="Name">
                  <input className="text-input" value={person.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
                </Field>
                <div className="mn-row">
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
          <div className="mn-actions">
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

        <section className="sec mn-span-6" aria-labelledby="m-freedom">
          <div className="sec__head">
            <h2 className="sec__title" id="m-freedom">
              When freedom starts
            </h2>
          </div>
          <div className="mn-freedom">
            <div className="mn-row">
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
            <div className="mn-when">
              <span className="mn-when__label">That is</span>
              <b className="mn-when__date">{monthLabelLong(freedomMonth)}</b>
              <ul className="mn-when__ages">
                {people.map((p, i) => (
                  <li key={i}>
                    <span className={`mn-avatar mn-avatar--sm mn-avatar--${i}`} aria-hidden>
                      {initial(p.name, i)}
                    </span>
                    {p.name} will be <b>{ageLabel(ageAt(p, freedomMonth))}</b>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="sec mn-span-6" aria-labelledby="m-savings">
          <div className="sec__head">
            <h2 className="sec__title" id="m-savings">
              Savings
            </h2>
          </div>
          <div className="mn-savings">
            <div className="mn-tile">
              <Field label="Invested today" hint="Retirement accounts, brokerage and any cash you would draw on in freedom, added together. Leave out the house you live in.">
                <NumberField label="Invested today" kind="money" min={0} value={plan.savings.balance} width="10rem" onChange={(balance) => update((p) => ({ ...p, savings: { ...p.savings, balance } }))} />
              </Field>
            </div>
            <div className="mn-tile">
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
          </div>
        </section>

        <section className="sec mn-span-12" aria-labelledby="m-ss">
          <div className="sec__head">
            <h2 className="sec__title" id="m-ss">
              Social Security
            </h2>
            <span className="sec__aside">Each person's own record</span>
          </div>
          <div className="mn-ss">
            {people.map((person, i) => {
              const s = plan.income.find((x): x is SocialSecurity => x.kind === "social-security" && x.person === i);
              if (!s) {
                return (
                  <div key={i} className="mn-ss-item">
                    <div className="mn-ss-head">
                      <span className={`mn-avatar mn-avatar--${i}`} aria-hidden>
                        {initial(person.name, i)}
                      </span>
                      <h3 className="mn-h3">{person.name}</h3>
                    </div>
                    <p className="comment">Not counted yet. Add it if {person.name} has worked long enough to qualify; your statement at ssa.gov shows the figure.</p>
                    <button type="button" className="btn btn--line btn--sm mn-ss-add" onClick={() => addSocialSecurity(i as PersonIndex)}>
                      <Plus size={14} strokeWidth={1.75} aria-hidden /> Add Social Security for {person.name}
                    </button>
                  </div>
                );
              }
              const factor = socialSecurityFactor(s.claimAge);
              const claimed = s.amount * factor;
              const tone = factor > 1.0005 ? "up" : factor < 0.9995 ? "down" : "same";
              return (
                <div key={i} className="mn-ss-item">
                  <div className="mn-ss-head">
                    <span className={`mn-avatar mn-avatar--${i}`} aria-hidden>
                      {initial(person.name, i)}
                    </span>
                    <h3 className="mn-h3">{person.name}</h3>
                    <button type="button" className="icon-btn mn-ss-remove" aria-label={`Remove Social Security for ${person.name}`} onClick={() => removeIncome(s.id)}>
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
                  <p className="mn-claimed">
                    <b className="num">{money(claimed)}</b>
                    <span>a year</span>
                    <span className={`tag mn-claimed__pill mn-claimed__pill--${tone}`}>{percent(factor)} of the age-67 benefit</span>
                  </p>
                  <ClaimBars amount={s.amount} claimAge={s.claimAge} name={person.name} />
                </div>
              );
            })}
          </div>
          <p className="comment mn-ss-note">
            Each year you wait past 67, up to 70, raises the benefit by about <b>8%</b> and it is adjusted for inflation for life. Claiming at 62 cuts it by about 30%. When one of you dies, the survivor keeps the <b>larger</b> of the two benefits, so the higher earner waiting often protects the one who lives longer.
          </p>
        </section>

        <section className="sec mn-span-12" aria-labelledby="m-other">
          <div className="sec__head">
            <h2 className="sec__title" id="m-other">
              Other income in freedom
            </h2>
            <span className="sec__aside">Pensions, rent, part-time work, annuities</span>
          </div>
          {others.length === 0 ? (
            <p className="comment mn-empty">Nothing else is counted. Every dollar of goal spending beyond Social Security comes from your savings.</p>
          ) : (
            <ul className="mn-other">
              {others.map((s) => (
                <li key={s.id} className="mn-other-item">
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
                  <button type="button" className="icon-btn mn-remove" aria-label={`Remove ${s.name}`} onClick={() => removeIncome(s.id)}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mn-actions">
            <button type="button" className="mn-chip" onClick={addOther}>
              <Plus size={14} strokeWidth={2} aria-hidden /> Add income
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
