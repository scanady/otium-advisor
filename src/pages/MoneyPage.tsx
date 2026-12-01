import { Plus, Trash2 } from "lucide-react";
import { socialSecurityFactor } from "../engine";
import { ageLabel, money, monthLabelLong, percent } from "../format";
import { nameOf } from "../people";
import { ImportExport } from "../components/ImportExport";
import { Avatar } from "../components/Avatar";
import { OtherIncomeFields } from "../components/OtherIncomeFields";
import { RetirementDates } from "../components/RetirementDates";
import { AssetsEditor } from "../components/AssetsEditor";
import { PoliciesEditor } from "../components/PoliciesEditor";
import { SavingsEditor } from "../components/SavingsEditor";
import { AnnualAmount, AutoName, Field, NumberField, Slider } from "../components/fields";
import { INCOME_SOURCES, newId, incomeLabel, newIncome, type IncomeSource, type IncomeStream, type Person, type PersonIndex, type Until, type When } from "../plan";
import type { PageProps } from "./types";
import "./MoneyPage.css";

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const REFERENCE_AGES = [62, 67, 70];

/** Points a removed partner's index (1) at the first person instead. */
function demoteWhen<T extends When | Until>(w: T): T {
  if (w.type === "retire" || w.type === "all-retired") return { type: "freedom" } as T;
  return w.type === "age" && w.person === 1 ? ({ ...w, person: 0 } as T) : w;
}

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

/** The Money page's tabs, in the order Set up asks about them. */
export const MONEY_TABS = [
  { id: "people", label: "People" },
  { id: "assets", label: "Assets" },
  { id: "income", label: "Income" },
  { id: "protection", label: "Protection" },
] as const;

export type MoneyTab = (typeof MONEY_TABS)[number]["id"];

export function MoneyPage({ plan, result, update, go, section, today }: PageProps) {
  const tab: MoneyTab = MONEY_TABS.find((t) => t.id === section)?.id ?? "people";
  const { people } = plan;
  const couple = people.length > 1;

  const setPerson = (i: number, patch: Partial<Person>) =>
    update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  const addPartner = () =>
    update((p) => ({
      ...p,
      people: [...p.people, { name: "Partner", birthYear: p.people[0].birthYear, birthMonth: p.people[0].birthMonth, lifeExpectancy: p.people[0].lifeExpectancy, retireAge: p.people[0].retireAge, workIncome: 0, vision: "" }],
      goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
    }));

  const removePartner = () =>
    update((p) => {
      const demote = (s: IncomeStream): IncomeStream => (s.kind === "other" ? { ...s, start: demoteWhen(s.start), end: demoteWhen(s.end) } : s);
      return {
        ...p,
        people: p.people.slice(0, 1),
        goals: p.goals.map((g) => ({ ...g, votes: g.votes.slice(0, 1), start: demoteWhen(g.start), end: demoteWhen(g.end) })),
        income: p.income.filter((s) => !(s.kind === "social-security" && s.person === 1)).map(demote),
        policies: p.policies.filter((x) => x.insured !== 1).map((x) => (x.insured === "both" ? { ...x, insured: 0 as const, ends: x.ends && demoteWhen(x.ends) } : x)),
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
        { id: newId(), kind: "social-security", name: `${nameOf(p.people[person], person)}'s Social Security`, person, amount: 24000, claimAge: 67 },
      ],
    }));

  const addOther = (source: IncomeSource) => update((p) => ({ ...p, income: [...p.income, newIncome(source)] }));

  const others = plan.income.filter((s): s is OtherIncome => s.kind === "other");

  const spending = result.spendingAtFreedom;
  const share = spending > 0 ? result.incomeAtFreedom / spending : null;
  const builtIn = result.costs.filter((c) => c.group === "base").reduce((sum, c) => sum + c.averageAnnual, 0);
  const owned = result.assets.reduce((sum, a) => sum + a.equityToday, 0);
  const cover = plan.policies.reduce((sum, p) => sum + p.benefit, 0);
  const premiums = plan.policies.reduce((sum, p) => sum + p.premium, 0);

  return (
    <div className="stack money">
      <header className="page-head">
        <h1>Who you are and what you have</h1>
        <p>The people, the savings and the income that pay for freedom. Everything here stays on this machine.</p>
      </header>

      <nav className="mn-tabs" aria-label="Money sections">
        {MONEY_TABS.map((t) => (
          <a key={t.id} href={`#/money/${t.id}`} className="mn-tab" aria-current={t.id === tab ? "page" : undefined}>
            {t.label}
          </a>
        ))}
      </nav>

      <section className="mn-hero" aria-labelledby="mn-hero-title">
        <div className="mn-hero__body">
          {tab === "people" && (
            <div className="mn-hero__text">
              <h2 id="mn-hero-title" className="mn-hero__title">
                <span className="mn-hero__lead">Freedom starts</span>
                <span className="mn-hero__figure num">{monthLabelLong(result.timeline.freedom)}</span>
              </h2>
              <ul className="mn-hero__chips">
                {people.map((p, i) => (
                  <li key={i}>
                    {nameOf(p, i)} stops at <b>{ageLabel(p.retireAge)}</b>, plans through <b>{p.lifeExpectancy}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === "assets" && (
            <>
              <div className="mn-hero__text">
                <h2 id="mn-hero-title" className="mn-hero__title">
                  <span className="mn-hero__lead">Savings and what you own</span>
                  <span className="mn-hero__figure num">{money(plan.savings.balance + owned)}</span>
                </h2>
                <ul className="mn-hero__chips">
                  <li>
                    <b className="num">{money(plan.savings.balance)}</b> invested
                  </li>
                  {plan.assets.length > 0 && (
                    <li>
                      <b className="num">{money(owned)}</b> in your home and other assets, after loans
                    </li>
                  )}
                  <li>
                    <b className="num">{money(plan.savings.monthlyContribution)}</b> added each month
                  </li>
                </ul>
              </div>
              <div className="mn-hero__in">
                <span className="mn-hero__lead">Invested at freedom</span>
                <p className="mn-hero__income">
                  <b className="num">{money(result.projectedAtFreedom)}</b>
                </p>
                <p className="mn-hero__cover">On steady returns, by {monthLabelLong(result.timeline.freedom)}</p>
              </div>
            </>
          )}

          {tab === "income" && (
            <div className="mn-hero__text">
              <h2 id="mn-hero-title" className="mn-hero__title">
                <span className="mn-hero__lead">Coming in at freedom, before tax</span>
                <span className="mn-hero__figure num">{money(result.incomeAtFreedom)} a year</span>
              </h2>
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
          )}

          {tab === "protection" && (
            <>
              <div className="mn-hero__text">
                <h2 id="mn-hero-title" className="mn-hero__title">
                  <span className="mn-hero__lead">Life cover</span>
                  <span className="mn-hero__figure num">{money(cover)}</span>
                </h2>
                <ul className="mn-hero__chips">
                  <li>
                    {plan.policies.length} {plan.policies.length === 1 ? "policy" : "policies"}
                  </li>
                  <li>
                    <b className="num">{money(premiums)}</b> a year in premiums
                  </li>
                </ul>
              </div>
              {couple && (
                <div className="mn-hero__in">
                  <span className="mn-hero__lead">If one of you died early</span>
                  <p className="mn-hero__cover">What if shows how the other would fare, and the cover that would close any gap.</p>
                  <button type="button" className="btn btn--sm mn-hero__btn" onClick={() => go("whatif")}>
                    Check an early death
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {tab === "income" && (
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
            <span className="mn-stat__note">Social Security and other income, before tax, against those goals.</span>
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
      )}
      <div className="grid mn-grid">
        {tab === "people" && (
        <>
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
                  <Avatar index={i} name={person.name} size={44} />
                  <div className="mn-person__who">
                    <span className="mn-person__name">{nameOf(person, i)}</span>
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
                    <NumberField label={`${nameOf(person, i)} birth year`} value={person.birthYear} min={1900} max={today.getFullYear()} width="5.5rem" onChange={(birthYear) => setPerson(i, { birthYear })} />
                  </Field>
                </div>
                <Field label="Plan through age" hint="Plan past the average lifespan. Running out at 85 hurts far more than having money left at 95.">
                  <NumberField label={`${nameOf(person, i)} plan-through age`} value={person.lifeExpectancy} min={60} max={120} width="5rem" onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
                </Field>
                <Field label="Take-home pay a year" hint="After tax and before what you save. Used if one of you stops working before the other, and to check life cover">
                  <AnnualAmount label={`${nameOf(person, i)} take-home pay`} value={person.workIncome} onChange={(workIncome) => setPerson(i, { workIncome })} />
                </Field>
              </fieldset>
            ))}
          </div>
          {people.some((p) => p.workIncome > 0) && (
            <p className="note mn-income-sum">
              Income today, after tax:{" "}
              {people
                .filter((p) => p.workIncome > 0)
                .map((p, k, all) => (
                  <span key={k}>
                    <b className="num">{money(p.workIncome)}</b> {nameOf(p, people.indexOf(p))}
                    {k < all.length - 1 ? " + " : ""}
                  </span>
                ))}
              {plan.savings.monthlyContribution > 0 && (
                <>
                  {" "}
                  + <b className="num">{money(plan.savings.monthlyContribution * 12)}</b> a year you save
                </>
              )}{" "}
              = <b className="num">{money(people.reduce((s, p) => s + p.workIncome, 0) + plan.savings.monthlyContribution * 12)}</b> a year in all.
            </p>
          )}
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

        <section className="sec mn-span-12" aria-labelledby="m-freedom">
          <div className="sec__head">
            <h2 className="sec__title" id="m-freedom">
              {people.length > 1 ? "When each of you stops working" : "When you stop working"}
            </h2>
          </div>
          <RetirementDates plan={plan} update={update} />
        </section>
        </>
        )}

        {tab === "assets" && (
        <>
        <section className="sec mn-span-12" aria-labelledby="m-savings">
          <div className="sec__head">
            <h2 className="sec__title" id="m-savings">
              Savings
            </h2>
          </div>
          <ImportExport plan={plan} update={update} />
          <SavingsEditor plan={plan} update={update} />
        </section>

        <section className="sec mn-span-12" aria-labelledby="m-assets">
          <div className="sec__head">
            <h2 className="sec__title" id="m-assets">
              Home and other assets
            </h2>
          </div>
          <p className="comment mn-note">Sales and rent feed your savings; upkeep and loan payments are costs in the plan. What's left at the end can count toward your legacy.</p>
          <AssetsEditor plan={plan} update={update} result={result} />
        </section>
        </>
        )}

        {tab === "protection" && (
        <section className="sec mn-span-12" aria-labelledby="m-insurance">
          <div className="sec__head">
            <h2 className="sec__title" id="m-insurance">
              Life insurance
            </h2>
          </div>
          <p className="comment mn-note">
            Premiums are a cost from freedom. A payout joins your savings; one paid at the second death goes to your heirs and counts toward a legacy target.
          </p>
          <PoliciesEditor plan={plan} update={update} result={result} />
        </section>
        )}

        {tab === "income" && (
        <>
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
                      <Avatar index={i} name={person.name} size={44} />
                      <h3 className="mn-h3">{nameOf(person, i)}</h3>
                    </div>
                    <p className="comment">Not counted yet. Add it if {nameOf(person, i)} has worked long enough to qualify; your statement at ssa.gov shows the figure.</p>
                    <button type="button" className="btn btn--line btn--sm mn-ss-add" onClick={() => addSocialSecurity(i as PersonIndex)}>
                      <Plus size={14} strokeWidth={1.75} aria-hidden /> Add Social Security for {nameOf(person, i)}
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
                    <Avatar index={i} name={person.name} size={44} />
                    <h3 className="mn-h3">{nameOf(person, i)}</h3>
                    <button type="button" className="icon-btn mn-ss-remove" aria-label={`Remove Social Security for ${nameOf(person, i)}`} onClick={() => removeIncome(s.id)}>
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                  <Field label="Benefit at 67, before tax" hint="From your Social Security statement, in today's dollars: the line for full retirement age. Tax and Medicare premiums come off it in the plan.">
                    <AnnualAmount label={`${nameOf(person, i)} benefit at 67`} value={s.amount} onChange={(amount) => setIncome(s.id, { amount })} />
                  </Field>
                  <div className="field">
                    <span className="field__label">
                      <span id={`claim-${i}`}>Start claiming at</span>
                    </span>
                    <Slider
                      label={`${nameOf(person, i)} claim age`}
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
                  <ClaimBars amount={s.amount} claimAge={s.claimAge} name={nameOf(person, i)} />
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
            <span className="sec__aside">Pensions, part-time work, annuities. Rent goes under assets.</span>
          </div>
          {others.length === 0 ? (
            <p className="comment mn-empty">Nothing else is counted. Every dollar of goal spending beyond Social Security comes from your savings.</p>
          ) : (
            <ul className="mn-other">
              {others.map((s) => (
                <li key={s.id} className="mn-other-item">
                  <span className="income-name">
                    <AutoName thing="Income" value={s.name} auto={incomeLabel({ ...s, name: "" }, people)} onChange={(name) => setIncome(s.id, { name })} />
                  </span>
                  <OtherIncomeFields income={s} people={people} onChange={(patch) => setIncome(s.id, patch)} />
                  <button type="button" className="icon-btn mn-remove" aria-label={`Remove ${incomeLabel(s, people)}`} onClick={() => removeIncome(s.id)}>
                    <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mn-actions">
            {(["pension", "work", "annuity", "other"] as IncomeSource[]).map((k) => (
              <button key={k} type="button" className="mn-chip" onClick={() => addOther(k)}>
                <Plus size={14} strokeWidth={2} aria-hidden /> {INCOME_SOURCES[k].label}
              </button>
            ))}
          </div>
        </section>
        </>
        )}
      </div>
    </div>
  );
}
