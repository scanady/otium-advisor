import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ageAt, deathMonth, firstRetiree, incomeInTodaysDollars, incomeShare, incomeStart, monthOf, personContribution, resolveUntil, retireMonth, socialSecurityFactor } from "@kumiren/engine";
import { ageLabel, estimate, monthLabelLong, percent } from "@kumiren/engine/format";
import { DEFINITIONS, named } from "../narrative";
import { useDrivers } from "../useDrivers";
import { decideAt, hrefTo } from "../routes";
import { nameOf } from "@kumiren/engine/people";
import { ImportExport } from "../components/ImportExport";
import { Avatar } from "@kumiren/ui/Avatar";
import { OtherIncomes } from "../components/OtherIncomes";
import { RetirementDates, retirementSummary } from "../components/RetirementDates";
import { DefineFigure } from "../components/answer";
import { DecidedNote } from "../components/DecidedNote";
import { AssetsEditor } from "../components/AssetsEditor";
import { PoliciesEditor } from "../components/PoliciesEditor";
import { SavingsEditor } from "../components/SavingsEditor";
import { PlanThroughField } from "../components/PlanThroughField";
import { Field, NumberField } from "@kumiren/ui/fields";
import { AnnualAmount, AnnualField, Slider } from "../components/fields";
import { LUMP_SUM_SOURCES, hasPricedGoal, isBlankPlan, newId, incomeLabel, placeholderBirthYear, type IncomeStream, type Person, type PersonIndex } from "@kumiren/engine/plan";
import { withoutPartner } from "./setup/plan-edits";
import type { PageProps } from "./types";
import { PhoneFold } from "../components/PhoneFold";
import { PageTabs } from "../components/PageTabs";
import "./MoneyPage.css";

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The most a Social Security benefit at 67 can be, a year: far above the real maximum, so the limit message is a guide. */
const MOST_SOCIAL_SECURITY = 120_000;

const REFERENCE_AGES = [62, 67, 70];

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
            <span className="mn-bar__value">{estimate(values[k])}</span>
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

export function MoneyPage({ plan, result, update, section, today }: PageProps) {
  const tab: MoneyTab = MONEY_TABS.find((t) => t.id === section)?.id ?? "people";
  const { people } = plan;
  const couple = people.length > 1;
  /** People whose Social Security claim age is open to change although the benefit is already in pay. */
  /** A blank plan's year that someone has typed, even when it is the stand-in's own. */
  const [typedYear, setTypedYear] = useState<number[]>([]);
  const [claimEdit, setClaimEdit] = useState<number[]>([]);
  // What the figures at the top of each tab rest on is worked out in the background from the moment the page opens.
  useDrivers(plan, today);

  const setPerson = (i: number, patch: Partial<Person>) =>
    update((p) => ({ ...p, people: p.people.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));

  const addPartner = () =>
    update((p) => ({
      ...p,
      people: [...p.people, { id: newId(), name: "Partner", birthYear: p.people[0].birthYear, birthMonth: p.people[0].birthMonth, lifeExpectancy: p.people[0].lifeExpectancy, retireAge: p.people[0].retireAge, workIncome: 0, vision: "" }],
      goals: p.goals.map((g) => ({ ...g, votes: [...g.votes, null] })),
    }));

  const removePartner = () => update(withoutPartner, { undo: `Removed ${nameOf(people[1], 1)} from the plan` });

  /** Where focus goes once an income is added or removed and the list has re-rendered: the first control matching a selector, in order. */
  const root = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<{ selectors: string[]; reveal?: boolean } | null>(null);
  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    pendingFocus.current = null;
    const target = p.selectors.map((s) => root.current?.querySelector<HTMLElement>(s)).find(Boolean);
    target?.focus();
    if (p.reveal) target?.closest("li, .person-card")?.scrollIntoView({ block: "nearest" });
  }, [plan.income]);

  const setIncome = (id: string, patch: Partial<SocialSecurity>) =>
    update((p) => ({ ...p, income: p.income.map((s) => (s.id === id ? ({ ...s, ...patch } as IncomeStream) : s)) }));

  const others = plan.income.filter((s) => s.kind === "other");

  const removeSocialSecurity = (s: SocialSecurity) => {
    pendingFocus.current = { selectors: [`[data-ss="${s.person}"] [data-ctl="add"]`] };
    update((p) => ({ ...p, income: p.income.filter((x) => x.id !== s.id) }), { undo: `Removed ${incomeLabel(s, people)}` });
  };

  const addSocialSecurity = (person: PersonIndex) => {
    pendingFocus.current = { selectors: [`[data-ss="${person}"] input`], reveal: true };
    update((p) => ({
      ...p,
      income: [
        ...p.income,
        { id: newId(), kind: "social-security", name: `${nameOf(p.people[person], person)}'s Social Security`, person, amount: 24000, claimAge: 67 },
      ],
    }));
  };

  const blank = isBlankPlan(plan);
  const begun = result.timeline.freedom <= result.timeline.start;
  const spending = result.spendingAtFreedom;
  const share = hasPricedGoal(plan) && spending > 0 ? result.incomeAtFreedom / spending : null;
  const owned = result.assets.reduce((sum, a) => sum + a.equityToday, 0);
  const policies = plan.policies;
  // A policy with no death benefit pays nothing yet, so it isn't cover; its premium is a cost all the same.
  const counted = policies.filter((p) => p.benefit > 0);
  const cover = counted.reduce((sum, p) => sum + p.benefit, 0);
  const uncovered = people.filter((_, i) => !counted.some((p) => p.insured === i)).map((p) => nameOf(p, people.indexOf(p)));
  const premiums = policies.reduce((sum, p) => sum + p.premium, 0);

  // Every source of income in freedom, with what it brings a year and when it starts: Social Security and the other incomes alike.
  const nowMonth = monthOf(today.getFullYear(), today.getMonth() + 1);
  const freedom = result.timeline.freedom;
  const sources = plan.income
    .filter((s) => s.amount > 0 && !(s.kind === "other" && LUMP_SUM_SOURCES.includes(s.source) && s.payout === "once"))
    .map((s) => ({
      id: s.id,
      stream: s,
      label: incomeLabel(s, people),
      ...incomeStart(s, people, freedom),
      end: s.kind === "social-security" ? deathMonth(people[s.person] ?? people[0]) : Math.min(resolveUntil(s.end, people, freedom), typeof s.owner === "number" && couple && incomeShare(s, people, Infinity) === 0 ? deathMonth(people[s.owner]) : Infinity),
      // Social Security runs for life; another income says when it stops, if it does.
      until: s.kind === "other" && s.end.type !== "end" ? resolveUntil(s.end, people, freedom) : null,
    }))
    // Only what pays during freedom: an income that stops before it isn't part of this tab's answer.
    .filter((x) => x.end > freedom)
    .sort((a, b) => a.start - b.start);
  /** What a source brings a year in month `m`, in today's dollars like every other figure: a fixed pension buys less each year. */
  const worth = (x: (typeof sources)[number], m: number) => incomeInTodaysDollars(x.stream, x.annual, x.start, m, nowMonth, plan.assumptions.inflation) * incomeShare(x.stream, people, m);
  // The most that comes in at once during freedom: sources start and stop at different times, so it isn't simply their sum.
  const peak = sources.reduce<{ amount: number; from: number }>(
    (best, at) => {
      const m = Math.max(at.start, freedom);
      const amount = sources.filter((x) => x.start <= m && m < x.end).reduce((sum, x) => sum + worth(x, m), 0);
      return amount > best.amount + 0.5 ? { amount, from: m } : best;
    },
    { amount: 0, from: freedom },
  );
  /** Beside the headline each source shows its amount in the headline's month, so the parts add up to it; one not paying then, as it starts. */
  const shown = (x: (typeof sources)[number]) => worth(x, x.start <= peak.from && peak.from < x.end ? peak.from : Math.max(x.start, freedom));
  // Whose money the first year of freedom rests on: pay from whoever is still working (with what they would have saved from it), and any source already paying.
  const payers = people.filter((p) => retireMonth(p) > freedom && p.workIncome > 0);
  // What someone still working would have saved in that first year goes to spending too, beside their pay.
  const contributions = people.map((_, i) => personContribution(plan, i));
  const contributed = contributions.reduce((a, b) => a + b, 0);
  const stillSaved = payers.reduce((sum, p) => sum + (contributed > 0 ? contributions[people.indexOf(p)] / contributed : 1 / people.length) * plan.savings.monthlyContribution * Math.min(12, retireMonth(p) - Math.max(freedom, nowMonth)), 0);
  const lastPay = payers.length ? Math.max(...payers.map(retireMonth)) : null;
  // The first stretch of freedom with no pay and no income: the years that lean on savings alone.
  const dry = (() => {
    const from = Math.max(freedom, nowMonth, lastPay ?? 0);
    const to = Math.min(...sources.map((x) => x.start));
    return sources.length > 0 && to > from ? { from, to } : null;
  })();
  const paying = [...payers.map((p) => `${nameOf(p, people.indexOf(p))}'s pay`), ...sources.filter((x) => x.start < freedom + 12).map((x) => x.label)];
  const paidBy = paying.length ? named(paying, 4) : "other income";
  const startWords = (start: number) => (start <= freedom ? (start <= nowMonth ? "already paying" : "from freedom") : `from ${monthLabelLong(start)}`);
  // The birth year a blank plan fills in so the page has something to work on: not a fact anybody entered.
  const standIn = (p: Person, i: number) => blank && p.birthYear === placeholderBirthYear(today) && !typedYear.includes(i);
  const anyWorking = people.some((p) => retireMonth(p) > nowMonth);
  const ssWaiting = !plan.income.some((x) => x.kind === "social-security") || plan.income.some((x) => x.kind === "social-security" && incomeStart(x, people, freedom).start > nowMonth);
  /** What the age rules mean for the household, in the words of where it stands: before freedom, in it, or past 65. Nothing once it no longer applies. */
  const retirementNote = (() => {
    if (blank) return null;
    const age = Math.min(...people.map((p) => ageAt(p, begun ? nowMonth : freedom)));
    if (age < 59.5)
      return `Before 59½, most retirement accounts charge a 10% penalty on withdrawals, so the early years usually run on money outside them. Health insurance until Medicare at 65 is also yours to pay${couple && begun ? " for each of you" : ""}.`;
    if (age < 65)
      return begun
        ? `Until Medicare starts at 65, health insurance is yours to pay${couple ? " for each of you" : ""}.`
        : `From 59½ you can use most retirement accounts without the 10% early-withdrawal penalty. Until Medicare starts at 65, health insurance is yours to pay${couple ? " for each of you" : ""} once you stop working.`;
    return begun ? null : "Medicare covers health care from 65, and Social Security can already be claimed.";
  })();

  return (
    <div className="stack money" ref={root}>
      <header className="page-head">
        <h1>Money</h1>
        <p>The people, savings and income that fund freedom, all kept on this computer.</p>
      </header>

      <PageTabs page="money" tabs={MONEY_TABS} current={tab} label="Money sections" />

      {!(blank && tab === "people") && (
      <section className="mn-hero" aria-labelledby="mn-hero-title">
        <div className="mn-hero__body">
          {tab === "people" && (
            <div className="mn-hero__text">
              <h2 id="mn-hero-title" className="mn-hero__title">
                <span className="mn-hero__lead">{begun ? "Freedom since" : "Freedom starts"}</span>
                <span className="sr-only">: </span>
                <span className="mn-hero__figure num">{monthLabelLong(begun ? retireMonth(people[firstRetiree(people)]) : result.timeline.freedom)}</span>
              </h2>
              {<p className="mn-hero__cover">{retirementSummary(people, monthOf(today.getFullYear(), today.getMonth() + 1))}</p>}
            </div>
          )}

          {tab === "assets" && (
            <>
              <div className="mn-hero__text">
                <h2 id="mn-hero-title" className="mn-hero__title">
                  <span className="mn-hero__lead">Savings and what you own</span>
                  <span className="sr-only">: </span>
                  <span className="mn-hero__figure num">{plan.savings.balance + owned > 0 ? estimate(plan.savings.balance + owned) : "Nothing yet"}</span>
                </h2>
                {plan.assets.length > 0 && <p className="mn-hero__cover">Savings, and your home and other assets after loans.</p>}
              </div>
              {plan.assets.length > 0 && (
                <PhoneFold label="What makes it up">
                <ul className="mn-hero__in mn-hero__list" aria-label="What makes it up">
                  <li>
                    <span>Savings</span>
                    <b className="num">{estimate(plan.savings.balance)}</b>
                  </li>
                  {result.assets
                    .filter((a) => a.bought === null)
                    .map((a) => (
                      <li key={a.id}>
                        <span>{a.label}</span>
                        <b className="num">{estimate(a.equityToday)}</b>
                      </li>
                    ))}
                </ul>
                </PhoneFold>
              )}
            </>
          )}

          {tab === "income" && (
            <>
              <div className="mn-hero__text">
                <h2 id="mn-hero-title" className="mn-hero__title">
                  <span className="mn-hero__lead">Income in freedom, before tax, in today's dollars</span>
                  <span className="sr-only">: </span>
                  <span className="mn-hero__figure num">{blank || sources.length === 0 ? "Nothing counted yet" : `${estimate(peak.amount)} a year`}</span>
                </h2>
                {sources.length > 1 && <p className="mn-hero__cover">At its highest, {peak.from <= freedom ? "at the start of freedom" : `in ${monthLabelLong(peak.from)}`}.{lastPay !== null && " Pay isn't counted."}</p>}
                {dry && <p className="mn-hero__cover">Nothing comes in from {monthLabelLong(dry.from)} to {monthLabelLong(dry.to)}: savings pay for everything until then.</p>}
                {!blank && share !== null && (
                  <p className="mn-hero__cover">
                    {begun ? "This year" : "In the first year of freedom"} {paidBy} {paidBy.includes(" and ") ? "cover" : "covers"} {share >= 1 ? <b>all</b> : <b>{percent(share)}</b>} of what you spend ({estimate(result.incomeAtFreedom)} of {estimate(spending)}{plan.goals.some((g) => g.frequency === "once") ? ", one-off purchases aside" : ""}).{stillSaved > 0 && ` Pay includes ${estimate(stillSaved)} that would have been saved.`}{lastPay !== null && ` Pay stops in ${monthLabelLong(lastPay)}.`}{"\u00a0"}
                    <DefineFigure term="Income at freedom" plan={plan} metric="income" today={today} onHero>
                      {DEFINITIONS.income}
                    </DefineFigure>
                  </p>
                )}
                {!blank && share === null && <p className="mn-hero__cover">Add goals to see how much of your spending income covers.</p>}
              </div>
              {sources.length > 0 && (
                <PhoneFold label="What makes it up">
                <ul className="mn-hero__in mn-hero__list" aria-label="Where it comes from">
                  {sources.map((x) => (
                    <li key={x.id}>
                      <span>
                        {x.label}
                        <small>
                          {startWords(x.start)}
                          {x.until !== null && ` until ${monthLabelLong(x.until)}`}
                          {shown(x) < x.annual - 0.5 && `; ${estimate(x.annual)} a year that buys less over time`}
                        </small>
                      </span>
                      <b className="num">{estimate(shown(x))}</b>
                    </li>
                  ))}
                </ul>
                </PhoneFold>
              )}
            </>
          )}

          {tab === "protection" && (
            <>
              <div className="mn-hero__text">
                <h2 id="mn-hero-title" className="mn-hero__title">
                  <span className="mn-hero__lead">Life insurance, death benefits</span>
                  <span className="sr-only">: </span>
                  <span className="mn-hero__figure num">{counted.length > 0 ? estimate(cover) : policies.length > 0 ? "Add a death benefit" : "None counted"}</span>
                </h2>
                {policies.length > 0 && (
                  <p className="mn-hero__cover">
                    {counted.length > 0 ? `${counted.length} ${counted.length === 1 ? "policy" : "policies"}, ` : "Enter a death benefit for it to count as cover. "}
                    <span className="num">{estimate(premiums)}</span> a year in premiums.{couple && uncovered.length > 0 && ` No cover on ${named(uncovered, 2)}.`}
                  </p>
                )}
              </div>
              {couple && (
                <div className="mn-hero__in">
                  <span className="mn-hero__lead">If one of you died early</span>
                  {hasPricedGoal(plan) ? (
                    <>
                      <p className="mn-hero__cover">See how the other would manage, and how much cover would close any gap.</p>
                      <a className="btn btn--line btn--sm mn-hero__btn" href={hrefTo("decide", decideAt.explore)}>
                        Try it in Explore
                      </a>
                    </>
                  ) : (
                    <p className="mn-hero__cover">Once a goal has a cost, you can see how the other would manage, and how much cover would close any gap.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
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
          <div className="person-cards">
            {people.map((person, i) => (
              <fieldset key={i} className="person-card">
                <legend className="sr-only">Person {i + 1}</legend>
                <div className="person-card__head">
                  <Avatar index={i} name={person.name} size={44} />
                  <div className="person-card__who">
                    <span className="person-card__name">{nameOf(person, i)}</span>
                    <span className="person-card__meta">
                      {standIn(person, i) ? "Birth date not entered yet" : `Born ${MONTHS[person.birthMonth - 1]} ${person.birthYear} · plans through ${person.lifeExpectancy}`}
                    </span>
                  </div>
                </div>
                <Field label="Name">
                  <input className="text-input" placeholder={`Person ${i + 1}`} value={blank && person.name === `Person ${i + 1}` ? "" : person.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
                </Field>
                <div className="mn-row">
                  <Field label="Born, month">
                    <select value={standIn(person, i) && person.birthMonth === 1 ? "" : person.birthMonth} onChange={(e) => setPerson(i, { birthMonth: Number(e.target.value) })}>
                      {standIn(person, i) && person.birthMonth === 1 && <option value="">Choose</option>}
                      {MONTHS.map((m, k) => (
                        <option key={m} value={k + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Born, year">
                    <NumberField label={`${nameOf(person, i)} birth year`} value={person.birthYear} empty={standIn(person, i)} onTyped={() => setTypedYear((all) => (all.includes(i) ? all : [...all, i]))} min={1900} max={today.getFullYear()} width="5.5rem" onChange={(birthYear) => setPerson(i, { birthYear })} />
                  </Field>
                </div>
                <Field label="Plan through age" hint="Most people use 90 to 95. Running out at 85 hurts far more than having money left.">
                  <PlanThroughField person={person} index={i} onChange={(lifeExpectancy) => setPerson(i, { lifeExpectancy })} />
                </Field>
                {(retireMonth(person) > nowMonth || person.workIncome > 0) && <AnnualField
                  label="Take-home pay"
                  amountLabel={`${nameOf(person, i)} take-home pay`}
                  hint={couple && anyWorking ? "After tax and what you save. Used to check life insurance, and if one of you works on after the other." : "After tax and what you save. Used to check life insurance."}
                  value={person.workIncome}
                  onChange={(workIncome) => setPerson(i, { workIncome })}
                />}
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
            {couple && <span className="note">Removing the second person also removes their own income and their votes on goals.</span>}
          </div>
        </section>

        <section className={`sec mn-span-12${blank ? " mn-blank" : ""}`} aria-labelledby="m-freedom">
          <div className="sec__head">
            <h2 className="sec__title" id="m-freedom">
              {!anyWorking ? "When you stopped working" : couple ? "When each of you stops working" : "When you stop working"}
            </h2>
          </div>
          <RetirementDates plan={plan} update={update} showSummary={false} showNote={false} />
          {retirementNote && <p className="note mn-after">{retirementNote}</p>}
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
          <SavingsEditor plan={plan} update={update} />
          <ImportExport plan={plan} update={update} />
        </section>

        <section className="sec mn-span-12" aria-labelledby="m-assets">
          <div className="sec__head">
            <h2 className="sec__title" id="m-assets">
              Home and other assets
            </h2>
          </div>
          {plan.assets.length > 0 && <p className="comment mn-note">Sales and rent feed your savings; upkeep and loan payments are costs in the plan. What's left at the end can count toward what you leave.</p>}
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
            {couple
              ? "The plan counts premiums once freedom starts. A payout joins your savings; one paid at the second death goes to your heirs and counts toward the amount you plan to leave."
              : "The plan counts premiums once freedom starts. A payout goes to your heirs and counts toward the amount you plan to leave."}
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
          </div>
          <p className="comment mn-note">From each Social Security statement (ssa.gov): the benefit at full retirement age, 67, in today's dollars. The plan takes off tax and Medicare premiums.</p>
          <div className="person-cards">
            {people.map((person, i) => {
              const s = plan.income.find((x): x is SocialSecurity => x.kind === "social-security" && x.person === i);
              if (!s) {
                return (
                  <div key={i} className="person-card" data-ss={i}>
                    <div className="person-card__head">
                      <Avatar index={i} name={person.name} size={44} />
                      <h3 className="person-card__name">{nameOf(person, i)}</h3>
                    </div>
                    <p className="comment">Not counted yet. Add it if {nameOf(person, i)} has worked long enough to qualify; your statement at ssa.gov shows the figure.</p>
                    <button type="button" className="btn btn--line btn--sm mn-ss-add" data-ctl="add" onClick={() => addSocialSecurity(i as PersonIndex)}>
                      <Plus size={14} strokeWidth={1.75} aria-hidden /> Add Social Security for {nameOf(person, i)}
                    </button>
                  </div>
                );
              }
              const factor = socialSecurityFactor(s.claimAge);
              const claimed = s.amount * factor;
              const tone = factor > 1.0005 ? "up" : factor < 0.9995 ? "down" : "same";
              // A benefit already being paid is shown as paid; the claim age only comes back on asking.
              const paying = incomeStart(s, people, freedom).start <= nowMonth;
              const changing = claimEdit.includes(i);
              return (
                <div key={i} className="person-card" data-ss={i}>
                  <div className="person-card__head">
                    <Avatar index={i} name={person.name} size={44} />
                    <h3 className="person-card__name">{nameOf(person, i)}</h3>
                    <button type="button" className="icon-btn mn-ss-remove" aria-label={`Remove Social Security for ${nameOf(person, i)}`} onClick={() => removeSocialSecurity(s)}>
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                    </button>
                  </div>
                  <Field label="Benefit at 67, before tax">
                    <AnnualAmount label={`${nameOf(person, i)} benefit at 67`} maxYearly={MOST_SOCIAL_SECURITY} value={s.amount} onChange={(amount) => setIncome(s.id, { amount })} />
                  </Field>
                  {paying && !changing ? (
                    <>
                      <p className="mn-claimed mn-claimed--paying">
                        <b className="num">{estimate(claimed)}</b>
                        <span>a year, in pay since {monthLabelLong(incomeStart(s, people, freedom).start)}</span>
                        <span className="tag mn-claimed__pill mn-claimed__pill--same">Claimed at {ageLabel(s.claimAge)}</span>
                      </p>
                      <button type="button" className="link" onClick={() => setClaimEdit((c) => [...c, i])}>
                        Change when it started
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="field">
                        <span className="field__label">
                          <span id={`claim-${i}`}>{paying ? "Claimed at" : "Start claiming at"}</span>
                        </span>
                        <Slider
                          label={`${nameOf(person, i)} claim age`}
                          value={s.claimAge}
                          min={62}
                          max={70}
                          step={0.25}
                          format={(n) => `age ${ageLabel(n)}`}
                          mark={67}
                          onChange={(claimAge) => setIncome(s.id, { claimAge })}
                        />
                        <DecidedNote plan={plan} decision="social-security" />
                      </div>
                      <p className="mn-claimed">
                        <b className="num">{estimate(claimed)}</b>
                        <span>a year</span>
                        {tone !== "same" && <span className={`tag mn-claimed__pill mn-claimed__pill--${tone}`}>{percent(factor)} of the age-67 benefit</span>}
                      </p>
                      <ClaimBars amount={s.amount} claimAge={s.claimAge} name={nameOf(person, i)} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {(ssWaiting || couple) && (
            <p className="comment mn-ss-note">
              {ssWaiting && (
                <>
                  Each year you wait past 67, up to 70, raises the benefit by about <b>8%</b> and it is adjusted for inflation for life. Claiming at 62 cuts it by about 30%.{" "}
                </>
              )}
              {couple && (
                <>
                  When one of you dies, the survivor keeps the <b>larger</b> of the two benefits
                  {ssWaiting ? ", so the higher earner waiting often protects the one who lives longer" : ""}.
                </>
              )}
            </p>
          )}
        </section>

        <section className="sec mn-span-12" aria-labelledby="m-other">
          <div className="sec__head">
            <h2 className="sec__title" id="m-other">
              Other income in freedom
            </h2>
            <span className="sec__aside">Pensions, part-time work, annuities. Add rent to the property, under Assets.</span>
          </div>
          {others.length === 0 && (
            <p className="comment mn-note">Nothing else is counted. {lastPay !== null ? `Once pay stops in ${monthLabelLong(lastPay)}, what` : "What"} Social Security doesn't cover comes from your savings.</p>
          )}
          <OtherIncomes plan={plan} update={update} />
        </section>
        </>
        )}
      </div>
    </div>
  );
}
