import { ClipboardCheck, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { moveOn, nextAfter, resolveItem, type Agenda as AgendaModel, type AgendaItem, type MovedOn } from "../../decide/agenda";
import type { Advisor } from "../../engine";
import { reviewState } from "../../review";
import { decideAt } from "../../routes";
import type { Plan } from "../../plan";
import type { ExploreProps } from "../types";
import { Agenda } from "./Agenda";
import { patchDraft } from "./checkin/draft";
import { Focus } from "./Focus";
import { useTicks } from "./ticks";
import { HowWeChoose } from "./HowWeChoose";
import "./Decide.css";

const hrefOf = (id: string) => `#/decide/${decideAt.item(id)}`;

/**
 * Decide as a working session with an advisor: it opens by saying where you stand and what to look
 * at first, and the agenda beside it shows everything else. Any item opens at any time; setting one
 * down (decided, not now, handed to someone who can help) moves on to the next with a line on why.
 */
export function Session(props: ExploreProps) {
  const { agenda, parking, progress, plan, result, update, go, openWhatIf, scenario, path, agendaReady } = props;
  const [checked, toggleChecked] = useTicks();
  const [choosing, setChoosing] = useState(false);
  const [lead, setLead] = useState<{ text: string; to: string | undefined } | null>(null);
  // Something just set down: moving on waits for the agenda to answer it, so "next" is the next of what the agenda has become.
  const [pending, setPending] = useState<{ from: AgendaItem; how: MovedOn; before: AgendaModel } | null>(null);

  const asked = resolveItem(agenda, path[0]);
  const item = asked ?? agenda.first;
  const next = item ? nextAfter(agenda, item.id) : null;
  const id = item?.id;

  // A line about why you're here stays only while you're where it sent you.
  useEffect(() => {
    setLead((l) => (l && l.to !== id ? null : l));
  }, [id]);

  const onMove = (how: MovedOn, who?: Advisor) => {
    if (!item || pending) return;
    if (how === "later") parking.later(item.id);
    else if (how === "asked") parking.ask(item.id, who!);
    else if (how === "handled") parking.handle(item.id);
    else if (how === "decided") parking.clear(item.id);
    if (how !== "later" && how !== "asked") progress.finish(item);
    setPending({ from: who ? { ...item, asked: who } : item, how, before: agenda });
  };

  useEffect(() => {
    if (!pending) return;
    const { from, how, before } = pending;
    const now = agenda.byId.get(from.id);
    const answered = { decided: !now || now.group === "decided", later: now?.state === "later", asked: now?.state === "asked", handled: !now || now.group === "decided", done: !now || now.group === "decided" || now.state === "done" }[how];
    const moveOnNow = () => {
      const { next: to, text } = moveOn(agenda, from, how, before);
      setLead({ text, to: to?.id ?? agenda.first?.id });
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

  return (
    <div className="gd" data-view={asked && path[0] ? "item" : "agenda"}>
      <header className="gd-top no-print">
        <div className="gd-top__lead">
          <h1>Decide</h1>
          <p className="gd-frame">{agenda.framing}</p>
          {!agendaReady && (
            <p className="note" role="status">
              Weighing your plan…
            </p>
          )}
        </div>
        <nav className="gd-links" aria-label="More ways to work">
          <button type="button" className="btn btn--line btn--sm" aria-expanded={choosing} aria-controls="gd-choose" onClick={() => setChoosing((v) => !v)}>
            <SlidersHorizontal size={14} aria-hidden /> How we'll choose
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

      {choosing && (
        <section className="sec gd-choose no-print" id="gd-choose" aria-label="How we'll choose">
          <p className="comment">Every suggestion follows these rules. Change them any time; the suggestions follow.</p>
          <HowWeChoose plan={plan} update={update} needsNow={result.odds.needsLast} />
        </section>
      )}

      <div className="gd-layout">
        <Agenda agenda={agenda} currentId={item?.id ?? null} hrefOf={hrefOf} done={progress.done} />
        {item ? (
          <Focus
            page={props}
            parking={parking}
            item={item}
            next={next}
            lead={lead && lead.to === item.id ? lead.text : null}
            checked={checked}
            onToggle={toggleChecked}
            hrefOf={hrefOf}
            onMove={onMove}
            onExplore={(change: (p: Plan) => Plan) => openWhatIf(change(scenario ?? plan), item.id)}
          />
        ) : (
          <section className="gd-focus sec">
            <p className="comment">Nothing on the agenda. The plan is in good shape as it stands; explore freely when you want to try something.</p>
          </section>
        )}
      </div>
    </div>
  );
}
