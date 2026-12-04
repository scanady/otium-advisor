import { ClipboardCheck, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { moveOn, nextAfter, resolveItem, type Agenda as AgendaModel, type AgendaItem, type MovedOn } from "../../decide/agenda";
import type { Advisor } from "../../engine";
import { ADVISORS } from "../../guidance";
import { isBlankPlan, type Plan } from "../../plan";
import { reviewState } from "../../review";
import { decideAt } from "../../routes";
import { shelved } from "../../decide/parking";
import { nowIsEmpty, SUMMARY_ID } from "../../decide/summary";
import type { ExploreProps, UpdatePlan } from "../types";
import { Agenda } from "./Agenda";
import { patchDraft } from "./checkin/draft";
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
  }, [path[0]]);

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

  // A check-in is on the agenda when one is due; otherwise one can be started early from here.
  const review = reviewState(plan, props.today);
  const checkInEarly = (review.state === "soon" || review.state === "ok") && agenda.checkin.length === 0;

  // Nothing entered yet: any advice would be built from nothing, so there is none to give.
  if (isBlankPlan(plan)) {
    return (
      <div className="gd">
        <header className="gd-top">
          <div className="gd-top__lead">
            <h1>Decide</h1>
          </div>
        </header>
        <section className="sec gd-blank" aria-labelledby="gd-blank-title">
          <h2 className="sec__title" id="gd-blank-title">
            Nothing to decide yet
          </h2>
          <p>
            Decide weighs what you want freedom to hold against what you have, so it needs your savings and at least one goal with a price first. Until then anything it said would be made up.
          </p>
          <p>
            <a className="link" href="#/setup">
              Set up your plan
            </a>{" "}
            takes about 20 minutes and saves as you go. The first things to decide appear here once it does.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="gd" data-view={(asked || summaryAsked) && path[0] ? "item" : "agenda"}>
      <header className="gd-top no-print">
        <div className="gd-top__lead">
          <h1>Decide</h1>
          {!summing && !agendaReady && (
            <p className="gd-frame gd-frame--wait" role="status">
              Weighing your plan…
            </p>
          )}
          {/* The review below says where things stand; a due check-in still says so here, because it comes before everything. */}
          {!summing && agendaReady && agenda.checkin.some((i) => i.state !== "done") && <p className="gd-frame">{agenda.framing}</p>}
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
        </nav>
      </header>

      <div className="gd-layout">
        <Agenda agenda={agenda} currentId={item?.id ?? null} hrefOf={hrefOf} done={progress.done} loading={!agendaReady} summary={{ href: hrefOf(SUMMARY_ID), current: summing, last: nowIsEmpty(agenda) }} />
        {choosing ? (
          <section className="sec gd-choose no-print" id="gd-choose" aria-labelledby="gd-choose-title">
            <div className="sec__head">
              <h2 className="sec__title" id="gd-choose-title">
                What matters to us
              </h2>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setChoosing(false)}>
                Back to the agenda
              </button>
            </div>
            <p className="comment">Every suggestion follows these. Change them any time; the suggestions follow.</p>
            <WhatMatters plan={plan} update={update} result={result} />
          </section>
        ) : item ? (
          <Focus
            page={{ ...props, update }}
            parking={parking}
            item={item}
            next={next}
            lead={lead && lead.to === item.id ? lead.text : null}
            checked={checked}
            onToggle={toggleChecked}
            hrefOf={hrefOf}
            onMove={onMove}
            onUndone={progress.unfinish}
            onRedone={progress.finish}
            onExplore={(change: (p: Plan) => Plan) => openWhatIf(change(scenario ?? plan), item.id)}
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
