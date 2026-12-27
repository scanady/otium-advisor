import { ChevronLeft, ClipboardCheck, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { moveOn, nextAfter, resolveItem, whyNext, type Agenda as AgendaModel, type AgendaItem, type MovedOn } from "../../decide/agenda";
import type { Advisor } from "@kumiren/engine";
import { plural } from "@kumiren/engine/format";
import { stepsOf } from "../../decisions";
import { ADVISORS } from "../../guidance";
import { isBlankPlan, type Plan } from "@kumiren/engine/plan";
import { checkedInToday } from "../../review";
import { lastReview, reviewState } from "@kumiren/engine/reviews";
import { decideAt } from "../../routes";
import { shelved } from "../../decide/parking";
import { nowIsEmpty, SUMMARY_ID } from "../../decide/summary";
import type { ExploreProps, UpdatePlan } from "../types";
import { Agenda } from "./Agenda";
import { patchDraft } from "./checkin/draft";
import { CHECKIN_FINISH, CHECKIN_SUMMARY } from "./checkin/items";
import { Recorded } from "./checkin/Recorded";
import { Focus } from "./Focus";
import { Summary } from "./Summary";
import { useTicks } from "./ticks";
import { WhatMatters } from "./WhatMatters";
import "./Decide.css";

const hrefOf = (id: string) => `#/decide/${decideAt.item(id)}`;

/**
 * Decide as a working session with an advisor: it opens by saying where you stand and what to look
 * at first, and the agenda beside it shows everything else. Any item opens at any time; setting one
 * down (decided, not now, handed to someone who can help) moves on to the next with a line on why.
 */
export function Session(props: ExploreProps) {
  const { agenda, parking, progress, plan, result, go, openWhatIf, scenario, path, agendaReady } = props;
  const [checked, toggleChecked] = useTicks();
  const [choosing, setChoosing] = useState(false);
  const [lead, setLead] = useState<{ text: string; to: string | undefined } | null>(null);
  // Something just set down: moving on waits for the agenda to answer it, so "next" is the next of what the agenda has become.
  const [pending, setPending] = useState<{ from: AgendaItem; how: MovedOn; before: AgendaModel; chose?: string } | null>(null);

  // A check-in just recorded: its steps are gone from the agenda, so the moment that follows is held here until you choose where to go.
  const [recorded, setRecorded] = useState<{ from: AgendaItem; before: AgendaModel } | null>(null);

  // Set when "We're done for today" is chosen: the summary's heading takes focus when it appears.
  const focusSummary = useRef(false);
  const doneToday = () => {
    focusSummary.current = true;
  };

  const asked = resolveItem(agenda, path[0]);
  // Until every worker has answered, Now is not the whole of it: it is shown as loading rather than built and then rearranged.
  const waiting = !agendaReady && !asked;
  // The session ends when Now is empty, or when you say you're done: then it is summed up rather than sent to the next thing.
  const summaryAsked = path[0] === SUMMARY_ID;
  const summing = !waiting && !asked && (summaryAsked || nowIsEmpty(agenda));
  const item = waiting || summing ? null : (asked ?? agenda.first);
  const id = item?.id;
  // Where finishing this item moves on to, the same walk moveOn takes: a check-in step names it on Done.
  const next = item ? nextAfter(agenda, item.id) : null;

  // A line about why you're here stays only while you're where it sent you.
  useEffect(() => {
    setLead((l) => (l && l.to !== id ? null : l));
  }, [id]);

  // What matters to us takes the place of the item; opening an item from the agenda puts the item back.
  useEffect(() => {
    setChoosing(false);
    setRecorded(null);
  }, [path[0]]);

  // The finish step's address names a step that is gone once the check-in is recorded (and after a reload): the address says where you are.
  const staleFinish = path[0] === CHECKIN_FINISH && !asked && !recorded && agendaReady;
  useEffect(() => {
    if (staleFinish) location.replace("#/decide");
  }, [staleFinish]);

  // The tab names the moment, as it names every place.
  useEffect(() => {
    if (recorded) document.title = "Check-in recorded · Kumiren Freedom";
  }, [recorded]);

  // Undo puts the session back as it was: the count, the shelf, the banner, and the view returns to the item.
  const slot = useRef<{ restore: (() => void) | null } | null>(null);
  const { update: planUpdate } = props;
  const update: UpdatePlan = useCallback(
    (fn, options) => {
      if (!options?.undo) return planUpdate(fn, options);
      const mine: { restore: (() => void) | null } = { restore: null };
      slot.current = mine;
      // The move that follows in the same handler fills in what to restore.
      queueMicrotask(() => {
        if (slot.current === mine) slot.current = null;
      });
      planUpdate(fn, { ...options, onUndo: () => mine.restore?.() });
    },
    [planUpdate],
  );

  const onMove = (how: MovedOn, who?: Advisor, chose?: string) => {
    if (!item || pending) return;
    if (item.id === CHECKIN_FINISH && how === "done") {
      setRecorded({ from: item, before: agenda });
      return;
    }
    const was = shelved(parking.parked, item.id);
    const nowWas = progress.nowHeld();
    const moved = item;
    const restore = () => {
      parking.restore(moved.id, was);
      progress.restoreNow(nowWas);
      if (how !== "later" && how !== "asked") progress.unfinish(moved);
      setPending(null);
      setLead(null);
      go("decide", decideAt.item(moved.id));
    };
    if (slot.current) slot.current.restore = restore;
    else if (how !== "done" && how !== "decided") {
      const text = { later: `Moved to Later: ${item.label}`, asked: `Marked for your ${(who ? ADVISORS[who].title : "professional").toLowerCase()}: ${item.label}`, handled: `Handled: ${item.label}` }[how];
      planUpdate((p) => p, { undo: text, onUndo: restore });
    }
    if (how === "later") parking.later(item.id);
    else if (how === "asked") parking.ask(item.id, who!);
    else if (how === "handled") parking.handle(item.id);
    else if (how === "decided") parking.clear(item.id);
    if (how !== "later" && how !== "asked") progress.finish(item);
    setPending({ from: who ? { ...item, asked: who } : item, how, before: agenda, chose });
  };

  useEffect(() => {
    if (!pending) return;
    const { from, how, before, chose } = pending;
    const now = agenda.byId.get(from.id);
    const answered = { decided: !now || now.group === "decided", later: now?.state === "later", asked: now?.state === "asked", handled: !now || now.group === "decided", done: !now || now.group === "decided" || now.state === "done" }[how];
    const moveOnNow = () => {
      const { next: to, text } = moveOn(agenda, from, how, before, chose);
      setLead({ text, to: to?.id ?? (nowIsEmpty(agenda) ? undefined : agenda.first?.id) });
      setPending(null);
      go("decide", to ? decideAt.item(to.id) : undefined);
    };
    if (answered) return moveOnNow();
    const t = setTimeout(moveOnNow, 1500);
    return () => clearTimeout(t);
  }, [pending, agenda, go]);

  // After the recorded moment: on to the next thing as moving on always goes, or to the end of the session.
  const goOn = () => {
    if (!recorded) return;
    const next = nextAfter(agenda, recorded.from.id, recorded.before);
    setRecorded(null);
    if (next) setLead({ text: whyNext(recorded.from, next), to: next.id });
    go("decide", next ? decideAt.item(next.id) : decideAt.item(SUMMARY_ID));
  };

  // Moving on with the dock leaves focus on the new item's heading, not on a button that is gone.
  const arrived = lead && lead.to === id ? lead.text : null;
  useEffect(() => {
    // The recorded moment shows in place of the summary until it is cleared; the heading exists only after that.
    if (!summing || recorded) return;
    if (focusSummary.current || (lead && lead.to === undefined)) {
      focusSummary.current = false;
      document.getElementById("gd-sum-h")?.focus();
    }
  }, [summing, lead, recorded]);

  const steps = useMemo(() => stepsOf(plan, props.today, props.todos.estate), [plan, props.today, props.todos]);
  const left = steps.filter((x) => x.state !== "done").length;
  const checkinLeft = agenda.checkin.filter((i) => i.state !== "done");
  // A check-in is on the agenda when one is due; otherwise one can be started early from here.
  const review = reviewState(plan, props.today);
  const recordedToday = checkedInToday(plan, props.today);
  const checkInEarly = (review.state === "soon" || review.state === "ok") && agenda.checkin.length === 0 && !recordedToday;
  // While the recorded moment or the summary shows, the agenda marks nothing and offers one way out, not two.
  const closing = !!recorded || summing;

  // Nothing entered yet: any advice would be built from nothing, so there is none to give.
  if (isBlankPlan(plan)) {
    return (
      <div className="gd">
        <header className="gd-top">
          <div className="gd-top__lead">
            <h1>Decide</h1>
          </div>
        </header>
        <section className="sec sec--start" aria-labelledby="gd-blank-title">
          <h2 className="sec__title" id="gd-blank-title">
            Nothing to decide yet
          </h2>
          <p>
            Decide weighs what you want freedom to hold against what you have, so it needs your savings and at least one goal with a price first. Until then anything it said would be made up.
          </p>
          <a className="btn" href="#/setup">
            Set up your plan
          </a>
          <p className="note">About 20 minutes, saved as you go.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="gd" data-view={(asked || summaryAsked || recorded) && path[0] ? "item" : "agenda"}>
      <header className="gd-top no-print">
        <div className="gd-top__lead">
          <h1>Decide</h1>
          {!summing && !agendaReady && (
            <p className="gd-frame gd-frame--wait" role="status">
              Weighing your plan…
            </p>
          )}
          {/* The review below says where things stand; a due check-in still says so here, because it comes before everything. */}
          {!summing && agendaReady && checkinLeft.length > 0 && (
            <>
              <p className="gd-frame">
                Your check-in is due. {CHECKIN_SUMMARY}
                {agenda.now.length > 0 && ` After it, ${agenda.now.length} ${plural(agenda.now.length, "thing", "things")} matter most.`}
              </p>
              {/* On a phone the step list is the whole first screen with nothing open: say where to begin. */}
              <a className="btn btn--primary gd-start" href={hrefOf(checkinLeft[0].id)}>
                {checkinLeft.length < agenda.checkin.length ? "Resume" : "Start"}: {checkinLeft[0].label}
              </a>
            </>
          )}
        </div>
        <nav className="gd-links" aria-label="More ways to work">
          <button type="button" className="btn btn--line btn--sm" aria-expanded={choosing} aria-controls="gd-choose" onClick={() => setChoosing((v) => !v)}>
            <SlidersHorizontal size={14} aria-hidden /> What matters to us
          </button>
          {checkInEarly && (
            <button
              type="button"
              className="btn btn--line btn--sm"
              onClick={() => {
                // Starting one early is the same as one being due: its steps appear at the top of Now.
                patchDraft(plan, () => ({}));
                go("decide");
              }}
            >
              <ClipboardCheck size={14} aria-hidden /> Check in early
            </button>
          )}
          <a className="btn btn--line btn--sm" href={`#/decide/${decideAt.explore}`}>
            Explore freely
          </a>
          <a className="btn btn--line btn--sm" href={`#/decide/${decideAt.questions}`}>
            Questions to ask
          </a>
          {steps.length > 0 && (
            <a className="btn btn--line btn--sm" href={`#/decide/${decideAt.todo}`}>
              Your steps{left > 0 ? ` (${left} left)` : ""}
            </a>
          )}
          {props.suggestions.pending.length > 0 && (
            <a className="btn btn--line btn--sm" href={`#/decide/${decideAt.assistant}`}>
              From your assistant ({props.suggestions.pending.length})
            </a>
          )}
        </nav>
      </header>

      <div className="gd-layout">
        <Agenda agenda={agenda} currentId={closing ? null : (item?.id ?? null)} hrefOf={hrefOf} done={progress.done} loading={!agendaReady} summary={{ href: hrefOf(SUMMARY_ID), current: summing, last: nowIsEmpty(agenda), onGo: doneToday, hidden: closing }} recorded={recordedToday && lastReview(plan) ? new Date(lastReview(plan)!.date) : null} />
        {choosing ? (
          <section className="sec gd-choose no-print" id="gd-choose" aria-labelledby="gd-choose-title">
            <div className="sec__head">
              <h2 className="sec__title" id="gd-choose-title" tabIndex={-1}>
                What matters to us
              </h2>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setChoosing(false)}>
                Back to the agenda
              </button>
            </div>
            <p className="comment">Every suggestion follows these. Change them any time; the suggestions follow.</p>
            <WhatMatters plan={plan} update={update} result={result} onClose={() => setChoosing(false)} />
          </section>
        ) : recorded ? (
          <section className="gd-focus sec" aria-label="Check-in recorded">
            <a className="gd-back no-print" href="#/decide">
              <ChevronLeft size={16} aria-hidden /> Agenda
            </a>
            <Recorded plan={plan} today={props.today} hasNow={agenda.now.length > 0} save={props.save} onGoOn={goOn} onDone={() => {
              doneToday();
              go("decide", decideAt.item(SUMMARY_ID));
            }} />
          </section>
        ) : item ? (
          <Focus
            page={{ ...props, update }}
            parking={parking}
            item={item}
            next={next}
            lead={arrived}
            checked={checked}
            onToggle={toggleChecked}
            hrefOf={hrefOf}
            onMove={onMove}
            onUndone={progress.unfinish}
            onRedone={progress.finish}
            onExplore={(change: (p: Plan) => Plan) => openWhatIf(change(scenario ?? plan), item.id)}
            onMatters={() => setChoosing(true)}
            scenario={scenario}
            onDraftUsed={() => props.setScenario(null)}
          />
        ) : waiting ? (
          <section className="gd-focus sec" aria-busy="true" data-settling="">
            <p className="comment">Weighing your plan. The first thing to look at appears here in a moment.</p>
          </section>
        ) : (
          <Summary plan={plan} result={result} agenda={agenda} parking={parking} progress={progress} update={update} today={props.today} checked={checked} hrefOf={hrefOf} lead={lead && lead.to === undefined ? lead.text : null} />
        )}
      </div>
    </div>
  );
}
