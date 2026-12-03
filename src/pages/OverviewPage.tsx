import { useMemo } from "react";
import { AnswerRing, DefineFigure, Sentence, TierBar } from "../components/answer";
import { AdvisorAvatar } from "../components/Avatar";
import { AssetWarnings } from "../components/AssetsEditor";
import { Slider } from "../components/fields";
import { Futures } from "../components/PlanFlow";
import { ageAt, firstRetiree, monthAtAge, retireMonth, type Result } from "../engine";
import { ageLabel, dateMonthLong, duration, estimate, money, monthLabel, monthLabelLong } from "../format";
import { ADVISORS } from "../guidance";
import { initial, nameOf } from "../people";
import { changeSegments, DEFINITIONS, futuresSegments, steadyPathSegments, tierSentence } from "../narrative";
import { hasPricedGoal, isBlankPlan, type Plan } from "../plan";
import { reviewState } from "../review";
import type { PageProps } from "./types";
import { URGENCY_LABEL } from "../decide/agenda";
import { patchDraft } from "./decide/checkin/draft";
import { decideAt, hrefTo } from "../routes";
import { useDraft } from "../drafts";
import { useDrivers } from "../useDrivers";
import { useProjection } from "../useProjection";
import "./OverviewPage.css";

/** The destination: where you're heading, how far along you are. Reflects the draft. */
function Destination({ plan, basis, r, dirty, today }: { plan: Plan; basis: Plan; r: Result; dirty: boolean; today: Date }) {
  const t = r.timeline;
  const away = t.freedom - t.start;
  const first = firstRetiree(plan.people);
  const ages = plan.people.map((p, i) => `${nameOf(p, i)} age ${ageLabel(ageAt(p, t.freedom))}`).join(" · ");
  // The date rests on when the first of you stops working: say whose age sets it.
  const lead = plan.people[first];
  const setBy = [`${nameOf(lead, first)} stops working at ${ageLabel(ageAt(lead, t.freedom))}`, ...plan.people.flatMap((p, i) => (i === first ? [] : [`${nameOf(p, i)} ${ageLabel(ageAt(p, t.freedom))}`])), `${duration(away)} away`].join(" · ");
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
            <>
              <Sentence onHero segments={futuresSegments(r)} className="ov-hero__status">
                {"\u00a0"}
                <DefineFigure term="Needs safe" plan={basis} metric="needsSafe" today={today} onHero>
                  {DEFINITIONS.needsSafe} {DEFINITIONS.everything}
                </DefineFigure>
              </Sentence>
              <Sentence onHero segments={steadyPathSegments(r, true)} className="ov-hero__steady">
                {"\u00a0"}
                <DefineFigure term="Steady path" plan={basis} metric="funded" today={today} onHero>
                  {DEFINITIONS.steady}
                </DefineFigure>
              </Sentence>
            </>
          ) : (
            <p className="ov-hero__status">
              Price a goal to see whether needs are safe and what it takes.{" "}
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

/** Sliders on a draft; nothing changes until "Keep these changes". */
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
  onKeep,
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
  onKeep: () => void;
  onReset: () => void;
  openWhatIf: (p: Plan) => void;
}) {
  // A date already passed can't be moved, and with everyone stopped there is no saving to change.
  const now = base.timeline.start;
  const working = plan.people.map((person, i) => ({ person, i })).filter(({ person }) => retireMonth(person) > now);
  if (working.length === 0) {
    return (
      <section className="sec ov-plan" aria-labelledby="ov-plan-title">
        <h2 className="sec__title" id="ov-plan-title">
          Freedom has begun
        </h2>
        <p className="comment">What still moves the answer is how much you spend, when Social Security starts and what you leave.</p>
        <div className="ov-plan__actions">
          <a className="btn" href={hrefTo("decide")}>
            Decide what changes next
          </a>
        </div>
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
            <span className="muted">{(draftResult.requiredMonthly ?? base.requiredMonthly) > 0 ? `funded in full at ${estimate(draftResult.requiredMonthly ?? base.requiredMonthly)}` : "no saving needed"}</span>
          )}
        </div>
        <Slider label="Saving a month" value={saving} min={0} max={Math.max(40_000, Math.ceil((base.requiredMonthly ?? 0) / 5000) * 5000)} step={250} mark={plan.savings.monthlyContribution} onChange={setSaving} format={money} />
      </div>

      <div className={`ov-plan__result${dirty ? " is-dirty" : ""}`} aria-live="polite">
        {dirty ? (
          <>
            <Sentence segments={changeSegments(base, draftResult)} />
            <div className="ov-plan__actions">
              <button type="button" className="btn" onClick={onKeep}>
                Keep these changes
              </button>
              <button type="button" className="btn btn--line" onClick={() => openWhatIf(draft)}>
                Try more in Explore
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Drag a slider to see what it does; nothing changes until you keep it.</p>
        )}
      </div>
    </section>
  );
}

function Steps({ agenda, ready }: Pick<PageProps, "agenda"> & { ready: boolean }) {
  // What the session would take up first: a due check-in as one row (its steps live on Decide), then Now.
  const steps = agenda.checkin;
  const left = steps.filter((i) => i.state !== "done");
  const rows = [
    ...(left.length > 0 ? [{ id: left[0].id, advisor: left[0].advisor, title: "Your check-in", sub: `${left.length} of ${steps.length} steps left`, tag: "Due", tone: "soon" }] : []),
    ...agenda.now.map((r) => ({ id: r.id, advisor: r.advisor, title: r.title, sub: ADVISORS[r.advisor].title, tag: URGENCY_LABEL[r.urgency], tone: r.urgency })),
  ].slice(0, 4);
  return (
    <section className="sec ov-steps" aria-labelledby="ov-steps-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ov-steps-title">
          Next up
        </h2>
        <a className="link" href={hrefTo("decide")}>
          {ready ? `All ${agenda.count}` : "See all"}
        </a>
      </div>
      <ul className="ov-steps__list">
        {rows.map((r) => (
          <li key={r.id}>
            <a className="ov-steps__row" href={hrefTo("decide", decideAt.item(r.id))}>
              <AdvisorAvatar who={r.advisor} size={34} />
              <span className="ov-steps__text">
                <b>{r.title}</b>
                <small>{r.sub}</small>
              </span>
              <span className={`tag tag--${r.tone}`}>{r.tag}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The next facilitated session: setup if never done, otherwise the periodic check-in. */
function SessionPrompt({ plan, today }: { plan: Plan; today: Date }) {
  const s = reviewState(plan, today);
  // A check-in that is due is the first row of "Next up", so it is not offered twice.
  if (s.state === "ok" || s.state === "due") return null;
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
        className="btn"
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
  const keep = () => {
    update(() => draft);
    sliders.commit();
  };
  const explore = (p: Plan) => {
    openWhatIf(p);
    sliders.discard();
  };

  const o = r.odds;
  const priced = hasPricedGoal(plan);

  if (isBlankPlan(plan)) {
    return (
      <div className="stack ov">
        <h1 className="sr-only">Overview</h1>
        <section className="sec ov-empty" aria-labelledby="ov-empty-title">
          <h2 className="sec__title" id="ov-empty-title">
            Nothing to plan yet
          </h2>
          <p>Start with what you want freedom to hold: a home, trips, time with family. Add what you have saved, and the plan works out the date, the saving it takes and whether needs are safe.</p>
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
      <h1 className="sr-only">Overview</h1>
      <SessionPrompt plan={plan} today={today} />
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
          onKeep={keep}
          onReset={reset}
          openWhatIf={explore}
        />
      </div>

      <div className="grid ov-stats">
        {priced && (
          <section className="sec ov-stat ov-stat--futures" aria-labelledby="ov-odds">
            <h2 className="sec__title" id="ov-odds">
              Across 100 possible futures
            </h2>
            <Futures lasts={o.lasts} needsLast={o.needsLast} />
          </section>
        )}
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
              <p className="ov-stat__sub">{tierSentence(r)}</p>
            </>
          ) : (
            <>
              <p className="ov-stat__big">{estimate(r.projectedAtFreedom)}</p>
              <p className="ov-stat__sub">Projected on the steady path. Price a goal to see what it has to cover.</p>
            </>
          )}
          {r.assets.length > 0 && (
            <p className="ov-stat__sub">
              You also own {money(r.assets.reduce((sum, a) => sum + a.equityToday, 0))} in your home and other assets, after loans.
              {draft.legacy.mode === "target" && draft.legacy.countAssets && r.assetsLeft > 0
                ? ` They leave about ${estimate(r.assetsLeft)}, so savings need to leave ${estimate(r.savingsLegacyTarget)}.`
                : ""}
            </p>
          )}
          <AssetWarnings plan={draft} assets={r.assets} toHeirs={r.toHeirs} />
        </section>
      </div>

      <Steps agenda={props.agenda} ready={props.agendaReady} />

      <p className="note ov-more">
        Where the money comes from and how the nest egg grows: <a href="#/years/picture">the picture, year by year</a>
      </p>
    </div>
  );
}
