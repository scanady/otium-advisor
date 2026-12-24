import { useEffect } from "react";
import { Scene } from "@kumiren/ui/Scene";
import { Fold } from "@kumiren/ui/Fold";
import { CharCount } from "../../components/fields";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { AnswerRing, DefineFigure, Sentence } from "../../components/answer";
import { DifferentPaths } from "../../components/DifferentPaths";
import { decideAt, hrefTo } from "../../routes";
import { ageAt, firstRetiree, retireMonth } from "@kumiren/engine";
import { ageLabel, dateMonthLong, duration, estimate, monthLabelLong } from "@kumiren/engine/format";
import { whatYouCanDo } from "../../decisions";
import { firstSentence } from "../../decide/agenda";
import { realityLine } from "../../decisions/helpers";
import { assumptionsName, DEFINITIONS, onPlanSegments } from "../../narrative";
import { hasPricedGoal } from "@kumiren/engine/plan";
import type { PageProps } from "../types";

/** The most a setup note holds. */
const NOTES_MAX = 2000;
import { nameOf } from "@kumiren/engine/people";

const CADENCES: { months: 3 | 6 | 12; title: string; text: string }[] = [
  { months: 3, title: "Every 3 months", text: "Best when freedom is close or things are changing fast." },
  { months: 6, title: "Every 6 months", text: "Right for most households: a pair of short sittings a year." },
  { months: 12, title: "Once a year", text: "Fine when the plan is steady and freedom is a long way off." },
];


export function PlanStep({
  plan,
  result: r,
  agenda,
  agendaReady,
  update,
  advisor,
  today,
  openWhatIf,
  notes,
  setNotes,
}: Pick<PageProps, "plan" | "result" | "agenda" | "agendaReady" | "update" | "advisor" | "today" | "openWhatIf"> & { notes: string; setNotes: (s: string) => void }) {
  const t = r.timeline;
  const away = t.freedom - t.start;
  const soon = away <= 36;
  const recommended: 3 | 6 | 12 = soon ? 3 : 6;
  const priced = hasPricedGoal(plan);
  /** The one plain line on goals against pay: part of "Start here", not a callout of its own. */
  const reality = realityLine(plan);
  const first = agenda.first;
  /** A priced move on that first thing, when one has been worked out: something to try, not only a topic. */
  const move = first && advisor && !advisor.updating ? whatYouCanDo(plan, advisor.priced, today).find((m) => m.itemId === first.id || m.key === first.id) : undefined;
  const lead = firstRetiree(plan.people);
  const cadence = plan.reviews.cadenceMonths;
  // First setup: start on the recommended rhythm; the choice below still overrides it.
  const firstSetup = plan.reviews.history.length === 0;
  useEffect(() => {
    if (firstSetup) update((p) => (p.reviews.cadenceMonths === recommended ? p : { ...p, reviews: { ...p.reviews, cadenceMonths: recommended } }));
    // Once, when the reveal opens.
  }, []);
  const nextDate = new Date(today);
  nextDate.setMonth(nextDate.getMonth() + cadence);

  return (
    <>
      <section className="sky" aria-label="Your destination">
        <Scene />
        <div className="su-reveal__body">
          <div className="su-reveal__text">
            <h3 className="sky__title">{away > 0 ? `Freedom in ${monthLabelLong(t.freedom)}` : `Freedom since ${monthLabelLong(retireMonth(plan.people[lead]))}`}</h3>
            <p className="su-reveal__sub">
              {plan.people.map((p, i) => `${nameOf(p, i)} age ${ageLabel(ageAt(p, t.freedom))}`).join(" · ")}
              {away > 0 ? ` · ${duration(away)} away` : " today"}
            </p>
            {priced ? (
              <Sentence onHero segments={onPlanSegments(plan, r)} className="su-reveal__status">
                {"\u00a0"}
                <DefineFigure term="On your plan" plan={plan} metric="coverage" onHero>
                  {DEFINITIONS.onYourPlan} {DEFINITIONS.core} It rests on {assumptionsName(plan)}.
                </DefineFigure>
              </Sentence>
            ) : (
              <p className="su-reveal__status">Add a priced goal to see whether freedom is funded and what it takes.</p>
            )}
            {r.gap > 0 && first && <p className="su-reveal__status">Being short at the start is normal. The first thing to look at is below.</p>}
          </div>
          <AnswerRing plan={plan} result={r} size={150} stroke={13} className="su-ring" pctClass="su-ring__pct su-ring__pct--lg" labelClass="su-ring__label" />
        </div>
      </section>

      {!plan.tax.homeSaid && (
        <p className="note">
          Home state not chosen, so state income tax counts as nothing, which flatters the result.{" "}
          <a className="link" href="#/setup/about">
            Choose it
          </a>
        </p>
      )}

      <section className="su-start" aria-labelledby="su-start-title">
        <h3 className="su-h3" id="su-start-title">
          Start here
        </h3>
        {!agendaReady ? (
          <p className="note">Working out what to look at first…</p>
        ) : first ? (
          <>
            <p className="su-start__move">
              We suggest starting with <b>{first.title}</b>
            </p>
            <p className="note">{reality ?? firstSentence(first.why)}</p>
            {move && (
              <p>
                One move to look at: <b>{move.label}</b>
              </p>
            )}
            <div className="su-start__actions">
              <a className="btn btn--line btn--sm" href={hrefTo("decide", decideAt.item(first.id))}>
                Open it in Decide
              </a>
              {first.lever && (
                <button type="button" className="btn btn--line btn--sm" onClick={() => openWhatIf(first.lever!.lever.apply(plan))}>
                  Try it in Explore
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="note">{agenda.framing}</p>
        )}
      </section>

      <Fold className="su-more" label="The figures behind it">
      {priced && <DifferentPaths plan={plan} movePlan={plan} result={r} advisor={advisor} today={today} />}

      <div className="su-group">
          <h3 className="su-h3">What a year of freedom costs</h3>
          <dl className="su-stmt">
            <div>
              <dt>A year, on average</dt>
              <dd className="num">{estimate(r.averageAnnualCost)}</dd>
            </div>
            <div>
              <dt>Covered by income in the first year</dt>
              <dd className="num">{estimate(r.incomeAtFreedom)}</dd>
            </div>
            <div>
              <dt>Nest egg it takes</dt>
              <dd className="num">{estimate(r.requirement.nestEgg)}</dd>
            </div>
            <div>
              <dt>On today's path</dt>
              <dd className="num">{estimate(r.projectedAtFreedom)}</dd>
            </div>
          </dl>
          <p className="note">Goals, built-in costs and tax, in today's dollars, before income.</p>
      </div>

      </Fold>

      <div className="su-group">
        <h3 className="su-h3">How often will you check in?</h3>
        <p className="comment">
          Plans drift. A short sitting every few months keeps this one honest: update what you have, what changed, and whether you're still heading where you meant to.
        </p>
        <RadioGroup className="su-choices su-choices--3" label="How often to check in">
          {CADENCES.map((c) => (
            <RadioCard
              key={c.months}
              className="su-choice su-choice--stack"
              checked={cadence === c.months}
              onSelect={() => update((p) => ({ ...p, reviews: { ...p.reviews, cadenceMonths: c.months } }))}
            >
              <span className="su-choice__row">
                <b>{c.title}</b>
                {c.months === recommended && <span className="tag tag--need">Suggested</span>}
                <i className="choice__dot" aria-hidden />
              </span>
              <span className="su-choice__sub">{c.text}</span>
            </RadioCard>
          ))}
        </RadioGroup>
        <p className="note">
          {soon ? "Freedom is within three years, so we suggest every 3 months. " : "We suggest every 6 months. "}Your first check-in would be around{" "}
          <b>{dateMonthLong(nextDate)}</b>.
        </p>
      </div>

      <div className="su-group">
        <label className="su-h3" htmlFor="su-notes">
          Anything to remember?
        </label>
        <textarea id="su-notes" rows={3} maxLength={NOTES_MAX} value={notes} placeholder="Something you decided today, a question for a professional, what you'll look at next time." onChange={(e) => setNotes(e.target.value)} />
        <CharCount value={notes} max={NOTES_MAX} />
        <p className="note">Kept in this browser as you type, and saved with your plan when you finish, so you'll see it at your next check-in.</p>
      </div>
    </>
  );
}
