import { scoresOf } from "@kumiren/engine/scoreboard";
import { countWords } from "../components/Standing";
import { Fragment, useMemo } from "react";
import { Scene } from "@kumiren/ui/Scene";
import { firstSentence } from "../decide/agenda";
import { stepsOf } from "../decisions";
import { countOf, grouped } from "@kumiren/engine/todo";
import { ToDoLinks } from "@kumiren/ui/ToDo";
import { realityLine } from "../decisions/helpers";
import { AnswerRing, DefineFigure, Sentence, TierBar } from "../components/answer";
import { Fold } from "@kumiren/ui/Fold";
import { usePhone } from "../components/PhoneFold";
import { AdvisorAvatar } from "@kumiren/ui/Avatar";
import { NextStep, NextStepWait } from "@kumiren/ui/NextStep";
import { AssetWarnings } from "../components/AssetsEditor";
import { Slider } from "../components/fields";
import { ageAt, firstRetiree, monthAtAge, retireMonth, type Result } from "@kumiren/engine";
import { ageLabel, dateLong, dateMonthLong, duration, estimate, money, monthLabel, monthLabelLong, savingNeeded, plural } from "@kumiren/engine/format";
import { initial, nameOf, youAll } from "@kumiren/engine/people";
import { assumptionsName, changeSegments, DEFINITIONS, marketsLine, onPlanSegments, planHasRoomToSpare } from "../narrative";
import { confirmedSaving, confirmSaving, hasPricedGoal, isBlankPlan, unconfirmedSaving, type Plan } from "@kumiren/engine/plan";
import { lastReview, reviewState } from "@kumiren/engine/reviews";
import type { PageProps } from "./types";
import { patchDraft, readDraft } from "./decide/checkin/draft";
import { CHECKIN_SUMMARY } from "./decide/checkin/items";
import { inSentence } from "../decide/inSentence";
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
    <section className="sky ov-hero" aria-labelledby="ov-hero-title">
      <Scene />
      <div className="ov-hero__body">
        <div className="ov-hero__text">
          <p className="sky__kind">{dirty ? "Your destination, with your changes" : "Your destination"}</p>
          <h2 id="ov-hero-title" className="sky__title sky__title--short">
            {away > 0 ? `${priced && r.onPlan.coreCoverage < 0.995 ? "Aiming for" : "Freedom in"} ${monthLabelLong(t.freedom)}` : `Freedom since ${monthLabelLong(retireMonth(plan.people[first]))}`}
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
          {priced && (
            <p className="ov-hero__risk" data-markets>
              {marketsLine(r, basis)}{" "}
              <a className="ov-hero__link" href={hrefTo("years", "markets")}>
                If things go differently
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
  short,
}: {
  /** What needs lack a year at any date or saving within reach: moving either can't be the way out. */
  short: number | null;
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
  const phone = usePhone();
  // A saving beyond what take-home pay could add is no target.
  const pay = plan.people.reduce((n, p) => n + (retireMonth(p) > now ? p.workIncome : 0), 0) / 12;
  const target = draftResult.requiredMonthly ?? base.requiredMonthly;
  const beyondPay = target !== null && pay > 0 && target - plan.savings.monthlyContribution > pay;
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
      <section className="sec ov-plan ov-plan--begun" aria-labelledby="ov-plan-title">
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
  if (short !== null && !dirty) {
    return (
      <section className="sec ov-plan" aria-labelledby="ov-plan-title">
        <h2 className="sec__title" id="ov-plan-title">
          What could change this
        </h2>
        <p className="comment">No date or saving within reach pays for your needs. They would have to come to about {estimate(short)} a year less, or that much more would have to come in.</p>
        <ul className="ov-ways">
          <li>
            <a className="link" href={hrefTo("goals", "goals")}>
              What your needs cost
            </a>
          </li>
          <li>
            <a className="link" href="#/money/income">
              What else could come in
            </a>
          </li>
        </ul>
      </section>
    );
  }
  const body = (
    <>
      {phone && dirty && (
        <button type="button" className="link" onClick={onReset}>
          Reset
        </button>
      )}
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
            <span className="muted">{(target ?? 0) <= 0 ? "no saving needed" : beyondPay ? "saving alone won't close this" : `funded in full at ${savingNeeded(target!)}`}</span>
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
    </>
  );
  if (phone)
    return (
      <section className="sec ov-plan" aria-label="Try a different date or saving">
        <Fold label="Try a different date or saving" note={`${monthLabel(base.timeline.freedom)} · ${money(plan.savings.monthlyContribution)} a month`} open={dirty}>
          <div className="ov-plan__body">{body}</div>
        </Fold>
      </section>
    );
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

      {body}
    </section>
  );
}

/**
 * What to do next, from the one source every page uses: the agenda's first item (the item Decide opens on and Set up
 * hands over to), named once, with the page's one primary button. Then only the to-dos from what was decided, which happen
 * outside the app and so need a place on the page that opens first. Everything else waiting is Decide's, one press away.
 */
function Steps({
  plan,
  agenda,
  ready,
  update,
  today,
  todos,
  due,
  primary,
}: Pick<PageProps, "plan" | "agenda" | "update" | "today" | "todos"> & {
  ready: boolean;
  /** The check-in is due, not just begun early. */
  due: boolean;
  /** Whether this block carries the page's one blue button. */
  primary: boolean;
}) {
  const steps = agenda.checkin;
  const done = steps.filter((i) => i.state === "done").length;
  const lead = agenda.first;
  const carrying = stepsOf(plan, today, todos.estate);
  const near = grouped(todos.list, today);
  /** The first two to do, whichever plan they are from. */
  const first = [...near.now, ...near.undated, ...near.months.flatMap((m) => m.items)].slice(0, 2);
  const counting = carrying.filter((t) => t.counted).length;
  const inCheckin = !!lead?.checkin;
  /** Goals against pay: the plainest reason the date doesn't work yet, so it is the one given. */
  const reality = lead?.id === "freedom-date" ? realityLine(plan) : null;
  // When no date is enough, the step is the cost of needs, not a date. Otherwise what we suggest, not the gap again.
  const short = lead?.view?.decision.needsShort ?? null;
  const pick = lead?.view?.advice.recommended ? lead.view.decision.options.find((o) => o.id === lead.view!.advice.recommended) : undefined;
  const suggests = pick ? (pick.current ? "We suggest keeping what you have." : `We suggest: ${inSentence(pick.label, plan)}.`) : null;
  const says = short !== null ? `Needs are about ${estimate(short)} a year short at any date within reach. Decide shows what could change that.` : (suggests ?? reality ?? (lead?.why ? firstSentence(lead.why) : null));
  return (
    <section className={`sec ov-steps${inCheckin ? " ov-steps--checkin" : ""}`} aria-labelledby="ov-steps">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-steps">
          Next up
        </h2>
        {(!ready || agenda.count > 1) && (
          <a className="link" href={hrefTo("decide")}>
            {ready ? `All ${agenda.count}` : "See all"}
          </a>
        )}
      </div>
      {!ready ? (
        <NextStepWait>Working out what to look at first…</NextStepWait>
      ) : lead ? (
        <NextStep
          who={<AdvisorAvatar who={lead.advisor} size={34} />}
          kicker={inCheckin ? `Your check-in${due ? " is due" : ""}: ${done} of ${steps.length} done` : "Start with"}
          title={short !== null ? "Bring the cost of freedom down" : lead.checks?.length === 1 && lead.checks[0].severity === "fix" ? lead.checks[0].title : lead.title}
          says={inCheckin && done === 0 ? CHECKIN_SUMMARY : says}
          href={hrefTo("decide", decideAt.item(lead.id))}
          cta={inCheckin ? (done > 0 ? "Resume the check-in" : "Start the check-in") : "Open it in Decide"}
          quiet={!primary}
        />
      ) : (
        <p className="comment">{agenda.framing}</p>
      )}
      {ready && unconfirmedSaving(plan) >= 1 && !carrying.some((t) => t.kind === "saving" && t.state !== "done") && (
        <p className="note ov-saving" role="status">
          The plan assumes {money(plan.savings.monthlyContribution)} a month saved; {money(confirmedSaving(plan))} is what you've confirmed. Check the next statement, then confirm it or say what you save now on Money.{" "}
          <button type="button" className="btn btn--line btn--sm" onClick={() => update(confirmSaving, { undo: "Saving confirmed" })}>
            It's going in
          </button>
        </p>
      )}

      {first.length > 0 && (
        <>
          <h3 className="ov-steps__h">To do</h3>
          {counting > 0 && <p className="note">Your plan already counts on {counting} {plural(counting, "step that isn't", "steps that aren't")} done.</p>}
          <ToDoLinks list={first} people={plan.people} here="freedom" other={todos.estateUrl} />
          <a className="link" href={hrefTo("todo")}>
            See everything to do ({countOf(todos.list, today).near})
          </a>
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
        // The next step below is the page's one call to action: setting up or checking in early stays quiet beside it.
        className="btn btn--line"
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
  const scored = dirty ? (drafted.result ? draft : null) : plan;
  const scores = useMemo(() => (scored && hasPricedGoal(scored) ? scoresOf(scored, r, today) : null), [scored, r, today]);
  const needsAtRisk = !!scores && plan.goals.some((g) => g.priority === "need" && scores.get(g.id)?.why === "market");
  const review = reviewState(plan, today);
  // A due or half-done check-in is the next step, offered once, in Next up.
  const checkinOn = review.state === "due" || readDraft(plan) !== null;
  const next = { todos: props.todos, plan, agenda: props.agenda, ready: props.agendaReady, update, today, due: review.state === "due", primary: !dirty };

  const priced = hasPricedGoal(plan);
  // Freedom already begun: the nest egg is what there is now.
  const eggTitle = result.timeline.freedom <= result.timeline.start ? "Nest egg today" : "Nest egg at freedom";

  if (isBlankPlan(plan)) {
    return (
      <div className="stack ov">
        <h1 className="sr-only" tabIndex={-1}>Overview</h1>
        <section className="sky sky--start" aria-labelledby="ov-empty-title">
          <h2 className="sky__title" id="ov-empty-title">
            Nothing to plan yet
          </h2>
          <Scene />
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
      {!checkinOn && <SessionPrompt plan={plan} today={today} />}
      <div className="grid ov-top">
        <Destination plan={plan} basis={dirty ? draft : plan} r={r} dirty={dirty} today={today} />
        <div className="ov-side">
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
            short={props.agendaReady ? (props.agenda.byId.get("freedom-date")?.view?.decision.needsShort ?? null) : null}
          />
          <Steps {...next} />
        </div>
      </div>

      <div className="grid ov-stats">
        <section className="sec ov-stat ov-stat--egg" aria-labelledby="ov-egg">
          <h2 className="sec__title" id="ov-egg">
            {eggTitle}{" "}
            {priced && (
              <DefineFigure term={eggTitle} plan={dirty ? draft : plan} metric="nestEgg" today={today} also={{ metric: "needed", title: `What the ${estimate(r.requirement.nestEgg)} needed rests on` }}>
                {DEFINITIONS.nestEgg}
              </DefineFigure>
            )}
          </h2>
          {priced ? (
            <>
              <p className="ov-stat__big">
                {estimate(r.projectedAtFreedom)}
                <small>{r.projectedAtFreedom >= r.requirement.nestEgg ? ", against" : " of the"} {estimate(r.requirement.nestEgg)} needed on top of other income</small>
              </p>
              {planHasRoomToSpare(r) && <p className="ov-stat__sub">About {estimate(r.projectedAtFreedom - r.requirement.nestEgg)} to spare.</p>}
              <TierBar result={r} compact />
              {scores && (
                <p className="ov-stat__sub" data-markets>
                  {needsAtRisk ? "Needs are at risk in a worse market. " : ""}Goal by goal: {countWords(scores)}.{" "}
                  <a className="link" href={hrefTo("goals")}>
                    See each one
                  </a>
                </p>
              )}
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

    </div>
  );
}
