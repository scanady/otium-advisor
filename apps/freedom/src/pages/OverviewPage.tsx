import { Fragment, useMemo } from "react";
import { firstSentence, URGENCY_LABEL } from "../decide/agenda";
import { setActionDone, standingActions } from "../decisions";
import { isoDay } from "../figures";
import { dateText } from "./decide/shared";
import { AnswerRing, DefineFigure, Sentence, TierBar } from "../components/answer";
import { AdvisorAvatar } from "../components/Avatar";
import { AssetWarnings } from "../components/AssetsEditor";
import { Slider } from "../components/fields";
import { DifferentPaths } from "../components/DifferentPaths";
import { ageAt, firstRetiree, monthAtAge, retireMonth, type Result } from "@kumiren/engine";
import { ageLabel, dateLong, dateMonthLong, duration, estimate, money, monthLabel, monthLabelLong, savingNeeded } from "@kumiren/engine/format";
import { initial, nameOf, youAll } from "@kumiren/engine/people";
import { assumptionsName, changeSegments, DEFINITIONS, onPlanSegments } from "../narrative";
import { confirmedSaving, confirmSaving, hasPricedGoal, isBlankPlan, unconfirmedSaving, type Plan } from "@kumiren/engine/plan";
import { lastReview, reviewState } from "../review";
import type { PageProps } from "./types";
import { patchDraft, readDraft } from "./decide/checkin/draft";
import { CHECKIN_SUMMARY } from "./decide/checkin/items";
import { decideAt, hrefTo } from "../routes";
import { useDraft } from "../drafts";
import { useDrivers } from "../useDrivers";
import { useProjection } from "../useProjection";
import "./OverviewPage.css";

/** The destination: where you're heading, how far along you are. Reflects the draft. */
function Destination({ plan, basis, r, dirty, today }: { plan: Plan; basis: Plan; r: Result; dirty: boolean; today: Date }) {
  const t = r.timeline;
  const away = t.freedom - t.start;
  const first = firstRetiree(basis.people);
  const ppl = basis.people;
  const ages = ppl.map((p, i) => `${nameOf(p, i)} age ${ageLabel(ageAt(p, t.freedom))}`).join(" · ");
  // The date rests on when the first of you stops working. Say who stops when, and how old the other is then and until when they work: never one name beside someone else's age.
  const lead = ppl[first];
  const leadName = nameOf(lead, first);
  const other = ppl.length > 1 ? (first === 0 ? 1 : 0) : null;
  const startsWhen =
    other === null
      ? `It starts when ${leadName} stops working at ${ageLabel(ageAt(lead, t.freedom))}.`
      : retireMonth(ppl[other]) === retireMonth(lead)
        ? `It starts when both of you stop working, ${leadName} at ${ageLabel(ageAt(lead, t.freedom))} and ${nameOf(ppl[other], other)} at ${ageLabel(ageAt(ppl[other], t.freedom))}.`
        : `It starts when ${leadName} stops working at ${ageLabel(ageAt(lead, t.freedom))}; ${nameOf(ppl[other], other)} is ${ageLabel(ageAt(ppl[other], t.freedom))} then and works until ${ageLabel(ppl[other].retireAge)}.`;
  const setBy = `${duration(away)} away. ${startsWhen}`;
  const visions = plan.people.map((p, i) => ({ p, i })).filter(({ p }) => p.vision.trim());
  const priced = hasPricedGoal(plan);
  return (
    <section className="ov-hero" aria-labelledby="ov-hero-title">
      <svg className="ov-hero__ridges" viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden>
        <path d="M0 150 L90 98 L160 130 L250 62 L340 120 L420 84 L520 140 L610 70 L700 112 L800 80 L800 220 L0 220Z" fill="var(--hero-ridge-1)" />
        <path d="M0 178 L70 140 L150 168 L240 118 L330 160 L430 126 L540 172 L640 128 L730 156 L800 136 L800 220 L0 220Z" fill="var(--hero-ridge-2)" />
        <path d="M0 204 L110 176 L210 196 L320 168 L440 198 L560 172 L680 196 L800 178 L800 220 L0 220Z" fill="var(--hero-ridge-3)" />
      </svg>
      <div className="ov-hero__body">
        <div className="ov-hero__text">
          <p className="ov-hero__kind">{dirty ? "Your destination, with your changes" : "Your destination"}</p>
          <h2 id="ov-hero-title" className="ov-hero__title">
            {away > 0 ? `Freedom in ${monthLabelLong(t.freedom)}` : `Freedom since ${monthLabelLong(retireMonth(plan.people[first]))}`}
          </h2>
          <p className="ov-hero__sub">{away > 0 ? setBy : `${ages} today`}</p>
          {priced ? (
            <Sentence onHero segments={onPlanSegments(basis, r)} className="ov-hero__status">
              {"\u00a0"}
              <DefineFigure term="On your plan" plan={basis} metric="coverage" today={today} onHero>
                {DEFINITIONS.onYourPlan} {DEFINITIONS.core} It rests on {assumptionsName(basis)}.
              </DefineFigure>
            </Sentence>
          ) : (
            <p className="ov-hero__status">
              Price a goal to see whether freedom is funded and what it takes.{" "}
              <a className="ov-hero__link" href="#/goals/goals">
                Add a goal
              </a>
            </p>
          )}
          {visions.length > 0 && (
            <ul className="ov-hero__visions">
              {visions.map(({ p, i }) => (
                <li key={i}>
                  <span className="ov-hero__avatar" aria-hidden>
                    {initial(p.name, i)}
                  </span>
                  <q>{p.vision}</q>
                </li>
              ))}
            </ul>
          )}
        </div>
        <AnswerRing plan={plan} result={r} size={168} stroke={14} className="ov-hero__ring" pctClass="ov-hero__pct" labelClass="ov-hero__pct-label" />
      </div>
    </section>
  );
}

/** Sliders on a draft. The date and saving are committed only by both of you in Decide: the draft is handed over there. */
function PlanIt({
  plan,
  base,
  ages,
  setAge,
  saving,
  setSaving,
  draft,
  draftResult,
  dirty,
  onDecide,
  onReset,
  openWhatIf,
}: {
  plan: Plan;
  base: Result;
  ages: number[];
  setAge: (person: number, age: number) => void;
  saving: number;
  setSaving: (n: number) => void;
  draft: Plan;
  draftResult: Result;
  dirty: boolean;
  onDecide: () => void;
  onReset: () => void;
  openWhatIf: (p: Plan) => void;
}) {
  // A date already passed can't be moved, and with everyone stopped there is no saving to change.
  const now = base.timeline.start;
  const working = plan.people.map((person, i) => ({ person, i })).filter(({ person }) => retireMonth(person) > now);
  if (working.length === 0) {
    // What is still open: spending always, Social Security only while someone has yet to claim, and what you leave.
    const ssOpen = plan.income.some((i) => i.kind === "social-security" && monthAtAge(plan.people[i.person], i.claimAge) > now);
    const open = [
      <a key="spend" className="link" href={hrefTo("goals", "goals")}>
        how much you spend
      </a>,
      ...(ssOpen
        ? [
            <a key="ss" className="link" href={hrefTo("decide", decideAt.item("social-security"))}>
              when Social Security starts
            </a>,
          ]
        : []),
      <a key="leave" className="link" href={hrefTo("decide", decideAt.item("legacy"))}>
        what you leave
      </a>,
    ];
    return (
      <section className="sec ov-plan" aria-labelledby="ov-plan-title">
        <h2 className="sec__title" id="ov-plan-title">
          Freedom has begun
        </h2>
        <p className="comment">
          What still moves the answer is{" "}
          {open.map((x, i) => (
            <Fragment key={i}>
              {i > 0 && (i === open.length - 1 ? " and " : ", ")}
              {x}
            </Fragment>
          ))}
          .
        </p>
      </section>
    );
  }
  return (
    <section className="sec ov-plan" aria-labelledby="ov-plan-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-plan-title">
          Try a different date or saving
        </h2>
        {dirty && (
          <button type="button" className="link" onClick={onReset}>
            Reset
          </button>
        )}
      </div>

      {working.map(({ person, i }) => (
        <div key={i} className="ov-plan__control">
          <div className="ov-plan__label">
            <span>When {nameOf(person, i)} stops working</span>
            <b>{monthLabel(monthAtAge(person, ages[i]))}</b>
          </div>
          <Slider
            label={`${nameOf(person, i)}'s age when they stop working`}
            value={ages[i]}
            min={Math.min(50, Math.floor(person.retireAge))}
            max={Math.max(75, Math.ceil(person.retireAge))}
            step={0.25}
            mark={person.retireAge}
            onChange={(n) => setAge(i, n)}
            format={(n) => `age ${ageLabel(n)}`}
          />
        </div>
      ))}
      <div className="ov-plan__control">
        <div className="ov-plan__label">
          <span>Saving a month</span>
          {base.requiredMonthly !== null && (
            <span className="muted">{(draftResult.requiredMonthly ?? base.requiredMonthly) > 0 ? `funded in full at ${savingNeeded(draftResult.requiredMonthly ?? base.requiredMonthly)}` : "no saving needed"}</span>
          )}
        </div>
        <Slider label="Saving a month" value={saving} min={0} max={Math.max(40_000, Math.ceil((base.requiredMonthly ?? 0) / 5000) * 5000)} step={250} mark={plan.savings.monthlyContribution} onChange={setSaving} format={money} />
      </div>

      <div className={`ov-plan__result${dirty ? " is-dirty" : ""}`} aria-live="polite">
        {dirty ? (
          <>
            <Sentence segments={changeSegments(base, draftResult)} />
            <p className="note">Nothing changes until {youAll(plan.people)} agree in Decide.</p>
            <div className="ov-plan__actions">
              <button type="button" className="btn" onClick={onDecide}>
                Decide this{plan.people.length > 1 ? " together" : ""}
              </button>
              <button type="button" className="btn btn--line" onClick={() => openWhatIf(draft)}>
                Try more in Explore
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Drag a slider to see what it does; nothing changes until {youAll(plan.people)} agree in Decide.</p>
        )}
      </div>
    </section>
  );
}

/**
 * What to do next, from the one source every page uses: the agenda's first item (the item Decide opens on and Set up
 * hands over to), named once, with the page's one primary button. Then the to-dos from what was decided, which happen
 * outside the app and so need a place on the page that opens first, then the rest of Now.
 *
 * While a check-in is due or half done the next step is the check-in's: it is offered here and nowhere else, so this
 * block goes at the top (`part="lead"`) and the rest of the agenda stays below (`part="rest"`).
 */
function Steps({
  plan,
  agenda,
  ready,
  update,
  today,
  part,
  due,
  primary,
}: Pick<PageProps, "plan" | "agenda" | "update" | "today"> & {
  ready: boolean;
  part: "all" | "lead" | "rest";
  /** The check-in is due, not just begun early. */
  due: boolean;
  /** Whether this block carries the page's one blue button. */
  primary: boolean;
}) {
  const steps = agenda.checkin;
  const done = steps.filter((i) => i.state === "done").length;
  const lead = agenda.first;
  const day = isoDay(today);
  const todos = part === "lead" ? [] : standingActions(plan).filter((t) => !t.action.done);
  const rest = part === "lead" ? [] : agenda.now.filter((r) => r.id !== lead?.id).slice(0, 3);
  if (part === "rest" && todos.length === 0 && rest.length === 0) return null;
  const inCheckin = !!lead?.checkin;
  return (
    <section className="sec ov-steps" aria-labelledby={`ov-steps-${part}`}>
      <div className="sec__head">
        <h2 className="sec__title" id={`ov-steps-${part}`}>
          {part === "rest" ? "On the agenda" : "Next up"}
        </h2>
        {part !== "rest" && (
          <a className="link" href={hrefTo("decide")}>
            {ready ? `All ${agenda.count}` : "See all"}
          </a>
        )}
      </div>
      {part === "rest" ? null : !ready ? (
        <p className="note" role="status">
          Working out what to look at first…
        </p>
      ) : lead ? (
        <div className="ov-next">
          <AdvisorAvatar who={lead.advisor} size={34} />
          <div className="ov-next__text">
            <small>{inCheckin ? `Your check-in${due ? " is due" : ""}: ${done} of ${steps.length} done` : "Start with"}</small>
            <b>{lead.title}</b>
            {inCheckin && done === 0 ? <span>{CHECKIN_SUMMARY}</span> : lead.why && <span>{firstSentence(lead.why)}</span>}
          </div>
          <a className={primary ? "btn" : "btn btn--line"} href={hrefTo("decide", decideAt.item(lead.id))}>
            {inCheckin ? (done > 0 ? "Resume the check-in" : "Start the check-in") : "Open it in Decide"}
          </a>
        </div>
      ) : (
        <p className="comment">{agenda.framing}</p>
      )}
      {part !== "rest" && ready && unconfirmedSaving(plan) >= 1 && (
        <p className="note ov-saving" role="status">
          The plan assumes {money(plan.savings.monthlyContribution)} a month saved; {money(confirmedSaving(plan))} is what you've confirmed. Check the next statement, then confirm it or say what you save now on Money.{" "}
          <button type="button" className="btn btn--line btn--sm" onClick={() => update(confirmSaving, { undo: "Saving confirmed" })}>
            It's going in
          </button>
        </p>
      )}

      {todos.length > 0 && (
        <>
          <h3 className="ov-steps__h">To do</h3>
          <ul className="ov-todos">
            {todos.map(({ action: a, record }) => (
              <li key={a.id} className={a.due && a.due < day ? "is-late" : undefined}>
                <input type="checkbox" checked={false} aria-label={`Done: ${a.text}`} onChange={() => update((p) => setActionDone(p, a.id, true, today), { undo: `Done: ${a.text}` })} />
                <AdvisorAvatar who={a.who} size={30} />
                <a className="ov-todos__text" href={hrefTo("decide", decideAt.item(record.key))}>
                  <b>{a.text}</b>
                  <small>{a.due ? `${a.due < day ? "Was due" : "By"} ${dateText(a.due)}` : "No deadline"}</small>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      {rest.length > 0 && (
        <>
          <h3 className="ov-steps__h">{part === "rest" ? "Waiting in Decide" : "Also on the agenda"}</h3>
          <ul className="ov-steps__list">
            {rest.map((r) => (
              <li key={r.id}>
                <a className="ov-steps__row" href={hrefTo("decide", decideAt.item(r.id))}>
                  <AdvisorAvatar who={r.advisor} size={34} />
                  <span className="ov-steps__text">
                    <b>{r.title}</b>
                    <small>{r.who}</small>
                  </span>
                  <span className={`tag tag--${r.urgency}`}>{URGENCY_LABEL[r.urgency]}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The next facilitated session: setup if never done, otherwise a quiet trace of the last check-in, or the way to check in early. A due check-in is offered in Next up. */
function SessionPrompt({ plan, today }: { plan: Plan; today: Date }) {
  const s = reviewState(plan, today);
  // Nothing due: a quiet trace of the last check-in, which is also what a phone shows (the sidebar card is hidden there).
  if (s.state === "ok") {
    const last = lastReview(plan);
    return (
      <p className="ov-last">
        <a className="link" href="#/decide">
          {last!.kind === "setup" ? `Set up ${dateLong(new Date(last!.date))}` : `Last check-in ${dateLong(new Date(last!.date))}: ${last!.changes[0] ?? "nothing changed"}`}. Next check-in around {dateLong(s.due)}.
        </a>
      </p>
    );
  }
  if (s.state === "due") return null;
  // On the sample plan the banner above every page already offers setup: one call to action per screen.
  if (s.state === "setup" && plan.synthetic) return null;
  const copy =
    s.state === "setup"
      ? { title: "Make this plan yours", body: "A 20-minute guided session for the two of you: your picture of freedom, your goals, your money and the costs most people forget.", cta: "Set up your plan", href: "#/setup" }
      : { title: `Check-in coming up in ${dateMonthLong(s.due)}`, body: "Gather your latest balances and a rough total of the last year's spending before you sit down together.", cta: "Check in early", href: "#/decide" };
  return (
    <section className={`ov-session ov-session--${s.state}`} aria-labelledby="ov-session-title">
      <div>
        <h2 id="ov-session-title">{copy.title}</h2>
        <p>{copy.body}</p>
      </div>
      <a
        // Setting up is the page's one call to action; checking in early is only an option, so it stays quiet.
        className={s.state === "setup" ? "btn" : "btn btn--line"}
        href={copy.href}
        // Checking in early is the same as one being due: its steps appear on the agenda.
        onClick={s.state === "soon" ? () => patchDraft(plan, () => ({})) : undefined}
      >
        {copy.cta}
      </a>
    </section>
  );
}

/** The sliders' draft: the ages each of you stops working and the monthly saving, kept until it is kept or thrown away. */
interface PlanItDraft {
  ages: number[];
  saving: number;
}

export function OverviewPage(props: PageProps) {
  const { plan, result, update, openWhatIf, today } = props;
  // What each answer rests on is worked out in the background from the moment the page opens.
  useDrivers(plan, today);

  // A draft driven by the sliders. It is kept across pages and reloads until "Keep these changes" or Reset.
  const planAges = plan.people.map((p) => p.retireAge);
  const initial = useMemo<PlanItDraft>(() => ({ ages: planAges, saving: plan.savings.monthlyContribution }), [plan]);
  const sliders = useDraft<PlanItDraft>("overview-plan-it", initial, {
    place: "Overview",
    at: "overview",
    same: (v, i) => v.saving === i.saving && v.ages.length === i.ages.length && v.ages.every((a, k) => a === i.ages[k]),
  });
  // A draft from before someone was added or removed no longer fits the people in the plan.
  const fits = (d: PlanItDraft) => (d.ages.length === planAges.length ? d : initial);
  const { ages, saving } = fits(sliders.value);
  const dirty = sliders.dirty && sliders.value === fits(sliders.value);
  const setAge = (person: number, age: number) => sliders.set((d) => ({ ...fits(d), ages: fits(d).ages.map((x, i) => (i === person ? age : x)) }));
  const setSaving = (n: number) => sliders.set((d) => ({ ...fits(d), saving: n }));
  const draft = useMemo<Plan>(
    () => ({
      ...plan,
      people: plan.people.map((q, i) => ({ ...q, retireAge: ages[i] ?? q.retireAge })),
      savings: { ...plan.savings, monthlyContribution: saving },
    }),
    [plan, ages, saving],
  );
  // The same 1,000 histories as the plan's own result, so the comparison is like for like.
  // The steady path follows the slider at once; the histories catch up a moment later (dimmed meanwhile), starting from the plan's own.
  const drafted = useProjection(dirty ? draft : null, today, result);
  const settling = dirty && drafted.settling;
  const r = (dirty && drafted.result) || result;
  const reset = () => sliders.discard();
  // The date and saving are agreed in Decide by both of you, never made the plan from here: the draft goes with you to the freedom-date item.
  const explore = (p: Plan, from?: string) => {
    openWhatIf(p, from);
    sliders.discard();
  };
  const decide = () => {
    openWhatIf(draft, "freedom-date");
    props.go("decide", decideAt.item("freedom-date"));
    sliders.discard();
  };
  const review = reviewState(plan, today);
  // A due or half-done check-in is the next step, offered once at the top; otherwise Next up sits where the agenda goes.
  const checkinOn = review.state === "due" || readDraft(plan) !== null;
  const next = { plan, agenda: props.agenda, ready: props.agendaReady, update, today, due: review.state === "due", primary: !dirty && !(review.state === "setup" && !plan.synthetic) };

  const priced = hasPricedGoal(plan);

  if (isBlankPlan(plan)) {
    return (
      <div className="stack ov">
        <h1 className="sr-only" tabIndex={-1}>Overview</h1>
        <section className="sec ov-empty" aria-labelledby="ov-empty-title">
          <h2 className="sec__title" id="ov-empty-title">
            Nothing to plan yet
          </h2>
          <p>Start with what you want freedom to hold: a home, trips, time with family. Add what you have saved, and the plan works out the date, the saving it takes and whether freedom is funded.</p>
          <div className="ov-empty__actions">
            <a className="btn" href={hrefTo("setup")}>
              Set up your plan
            </a>
            <a className="btn btn--line" href={hrefTo("goals")}>
              Add a goal
            </a>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="stack ov" data-settling={settling ? "" : undefined}>
      <h1 className="sr-only" tabIndex={-1}>Overview</h1>
      {checkinOn ? <Steps {...next} part="lead" /> : <SessionPrompt plan={plan} today={today} />}
      <div className="grid ov-top">
        <Destination plan={plan} basis={dirty ? draft : plan} r={r} dirty={dirty} today={today} />
        <PlanIt
          plan={plan}
          base={result}
          ages={ages}
          setAge={setAge}
          saving={saving}
          setSaving={setSaving}
          draft={draft}
          draftResult={r}
          dirty={dirty}
          onDecide={decide}
          onReset={reset}
          openWhatIf={explore}
        />
      </div>
      {!checkinOn && <Steps {...next} part="lead" />}

      <div className="grid ov-stats">
        <section className="sec ov-stat ov-stat--egg" aria-labelledby="ov-egg">
          <h2 className="sec__title" id="ov-egg">
            Nest egg at freedom{" "}
            {priced && (
              <DefineFigure term="Nest egg at freedom" plan={dirty ? draft : plan} metric="nestEgg" today={today} also={{ metric: "needed", title: `What the ${estimate(r.requirement.nestEgg)} needed rests on` }}>
                {DEFINITIONS.nestEgg}
              </DefineFigure>
            )}
          </h2>
          {priced ? (
            <>
              <p className="ov-stat__big">
                {estimate(r.projectedAtFreedom)}
                <small> of {estimate(r.requirement.nestEgg)} needed after income</small>
              </p>
              <TierBar result={r} compact />
            </>
          ) : (
            <>
              <p className="ov-stat__big">{estimate(r.projectedAtFreedom)}</p>
              <p className="ov-stat__sub">Projected on the steady path. Price a goal to see what it has to cover.</p>
            </>
          )}
          {/* "Already cover what you want to leave" is good news about the core: said only once the core is funded. */}
          {draft.legacy.mode === "target" && draft.legacy.countAssets && r.assetsLeft > 0 && (r.savingsLegacyTarget > 0 || r.onPlan.coreCoverage >= 1 - 1e-9) && (
            <p className="ov-stat__sub">
              {r.savingsLegacyTarget <= 0
                ? `Your home and other assets already cover the ${estimate(draft.legacy.target)} you want to leave.`
                : `Your home and other assets leave about ${estimate(r.assetsLeft)}, so savings need to leave ${estimate(r.savingsLegacyTarget)}.`}
            </p>
          )}
          <AssetWarnings plan={draft} assets={r.assets} toHeirs={r.toHeirs} />
        </section>
      </div>

      {priced && <DifferentPaths plan={dirty ? draft : plan} movePlan={plan} result={r} advisor={props.advisor} today={today} />}

      <Steps {...next} part="rest" />

      <p className="note ov-more">
        Where the money comes from and how the nest egg grows: <a href="#/years/picture">the picture, year by year</a>
      </p>
    </div>
  );
}
