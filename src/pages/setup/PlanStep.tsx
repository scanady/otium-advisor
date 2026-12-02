import { useEffect } from "react";
import { RadioCard, RadioGroup } from "../../components/RadioGroup";
import { Gauge, Ring } from "../../components/viz";
import { URGENCY_LABEL } from "../../decide/agenda";
import { decideAt } from "../../routes";
import { nextDecision } from "../../decisions";
import { ageAt } from "../../engine";
import { ageLabel, duration, estimate, monthLabelLong, percent, points } from "../../format";
import { oddsSentence } from "../../narrative";
import type { PageProps } from "../types";
import { nameOf } from "../../people";
import { HomeStateField } from "../../components/TaxBasics";

const CADENCES: { months: 3 | 6 | 12; title: string; text: string }[] = [
  { months: 3, title: "Every 3 months", text: "Best when freedom is close or things are changing fast." },
  { months: 6, title: "Every 6 months", text: "Right for most households: a pair of short sittings a year." },
  { months: 12, title: "Once a year", text: "Fine when the plan is steady and freedom is a long way off." },
];


export function PlanStep({
  plan,
  result: r,
  levers,
  recs,
  update,
  go,
  advisor,
  today,
  notes,
  setNotes,
}: Pick<PageProps, "plan" | "result" | "levers" | "recs" | "update" | "go" | "advisor" | "today"> & { notes: string; setNotes: (s: string) => void }) {
  const next = nextDecision(advisor);
  const t = r.timeline;
  const away = t.freedom - t.start;
  const soon = away <= 36;
  const recommended: 3 | 6 | 12 = soon ? 3 : 6;
  const lasts = Number.isFinite(r.odds.lasts) ? r.odds.lasts : null;
  const topLevers = levers.slice(0, 3);
  const topRecs = recs.slice(0, 3);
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
      <section className="su-reveal" aria-label="Your destination">
        <svg className="su-reveal__ridges" viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden>
          <path d="M0 150 L90 98 L160 130 L250 62 L340 120 L420 84 L520 140 L610 70 L700 112 L800 80 L800 220 L0 220Z" fill="var(--hero-ridge-1)" />
          <path d="M0 178 L70 140 L150 168 L240 118 L330 160 L430 126 L540 172 L640 128 L730 156 L800 136 L800 220 L0 220Z" fill="var(--hero-ridge-2)" />
          <path d="M0 204 L110 176 L210 196 L320 168 L440 198 L560 172 L680 196 L800 178 L800 220 L0 220Z" fill="var(--hero-ridge-3)" />
        </svg>
        <div className="su-reveal__body">
          <div className="su-reveal__text">
            <h3 className="su-reveal__title">Freedom in {monthLabelLong(t.freedom)}</h3>
            <p className="su-reveal__sub">
              {plan.people.map((p, i) => `${nameOf(p, i)} ${ageLabel(ageAt(p, t.freedom))}`).join(" · ")} · {away > 0 ? `${duration(away)} away` : "already here"}
            </p>
            <p className="su-reveal__status">
              {r.gap <= 0 ? (
                <>
                  Everything funded, with <b>{estimate(-r.gap)}</b> to spare.
                </>
              ) : (
                <>
                  You're <b>{estimate(r.gap)}</b> short of the {estimate(r.requirement.nestEgg)} it takes. That's normal at the start; the moves below show how to close it.
                </>
              )}
            </p>
          </div>
          <Ring value={Math.max(0, r.fundedRatio)} size={150} stroke={13} className="su-ring">
            <span className="su-ring__pct su-ring__pct--lg">{percent(Math.max(0, Math.min(r.fundedRatio, 9.99)))}</span>
            <span className="su-ring__label">funded</span>
          </Ring>
        </div>
      </section>

      {!plan.tax.homeSaid && (
        <div className="su-group">
          <h3 className="su-h3">One thing left: where do you live?</h3>
          <p className="comment">Until you say, the plan counts state income tax as nothing, which flatters the result.</p>
          <HomeStateField plan={plan} update={update} />
        </div>
      )}

      <div className="su-two">
        <div className="su-group">
          <h3 className="su-h3">Everything funded in markets</h3>
          {lasts !== null ? (
            <>
              <div className="su-lasts" data-markets>
                <Gauge value={lasts} label={`Everything funded in ${percent(lasts)} of simulated markets`} />
                <p>
                  <b className="su-big">{percent(lasts)}</b>
                  <span>of simulated markets</span>
                </p>
              </div>
              <p className="note" data-markets>{oddsSentence(r)}</p>
            </>
          ) : (
            <p className="note">The odds are still being worked out.</p>
          )}
        </div>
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
      </div>

      {topLevers.length > 0 && (
        <div className="su-group">
          <h3 className="su-h3">The three moves that matter most</h3>
          <ol className="su-list">
            {topLevers.map((l) => (
              <li key={l.lever.id}>
                <div>
                  <b>{l.lever.label}</b>
                  <span>{l.lever.detail}</span>
                </div>
                {Math.abs(l.dFunded) >= 0.5 && <span className={`delta ${l.dFunded > 0 ? "delta--good" : "delta--bad"}`}>{points(l.dFunded)} funded</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {topRecs.length > 0 && (
        <div className="su-group">
          <h3 className="su-h3">Worth talking over</h3>
          <ol className="su-list">
            {topRecs.map((rec) => (
              <li key={rec.id}>
                <div>
                  <b>{rec.title}</b>
                  <span>{rec.why}</span>
                </div>
                <span className={`tag tag--${rec.urgency}`}>{URGENCY_LABEL[rec.urgency]}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {next && (
        <p className="note">
          Next decision:{" "}
          <button type="button" className="link" onClick={() => go("decide", decideAt.item(next.key))}>
            {next.question}
          </button>
        </p>
      )}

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
                {c.months === recommended && <span className="tag tag--need">Recommended</span>}
                <i className="su-dot" aria-hidden />
              </span>
              <span className="su-choice__sub">{c.text}</span>
            </RadioCard>
          ))}
        </RadioGroup>
        <p className="note">
          {soon ? "Freedom is within three years, so every 3 months is recommended. " : "Every 6 months is recommended. "}Your first check-in would be around{" "}
          <b>{nextDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b>.
        </p>
      </div>

      <div className="su-group">
        <label className="su-h3" htmlFor="su-notes">
          Anything to remember?
        </label>
        <textarea id="su-notes" rows={3} value={notes} placeholder="Something you decided today, a question for an advisor, what you'll look at next time." onChange={(e) => setNotes(e.target.value)} />
        <p className="note">Saved with this session so you'll see it at your next check-in.</p>
      </div>
    </>
  );
}
