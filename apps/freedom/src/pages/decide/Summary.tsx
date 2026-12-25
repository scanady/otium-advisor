import { ArrowRight, ChevronLeft, Printer, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { resolveItem, type Agenda } from "../../decide/agenda";
import { buildSummary, isQuiet, nowIsEmpty } from "../../decide/summary";
import { setActionDone, undoDecision } from "../../decisions";
import { project, type Result } from "@kumiren/engine";
import { OutcomeBar } from "../../components/answer";
import { isoDay } from "../../figures";
import { dateLong, plural } from "@kumiren/engine/format";
import { ADVISORS } from "../../guidance";
import type { Parking } from "../../decide/parking";
import type { Progress } from "../../decide/useAgenda";
import { nameOf } from "@kumiren/engine/people";
import type { Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";
import { AdvisorChip, dateText } from "./shared";
import { dropStoredDrafts } from "./itemDraft";

interface Props {
  plan: Plan;
  agenda: Agenda;
  parking: Parking;
  progress: Progress;
  update: UpdatePlan;
  today: Date;
  /** The plan's answer now, to set beside what it was before today's decisions. */
  result: Result;
  checked: Record<string, boolean>;
  hrefOf: (id: string) => string;
  /** Why you are here, when you got here by finishing the last thing. */
  lead: string | null;
}

/**
 * What the session came to, to keep or to print: what was decided today (each can be taken back),
 * what to do next and by when, what is with a professional and the questions to bring, and when
 * to look again.
 */
export function Summary({ plan, result, agenda, parking, progress, update, today, checked, hrefOf, lead }: Props) {
  const summary = useMemo(() => buildSummary(plan, agenda, parking.parked, today, checked), [plan, agenda, parking.parked, today, checked]);
  const { checkin, decided, handled, todos, waiting, lookAgain } = summary;
  const day = isoDay(today);
  const made = decided.length + handled.length;
  const open = agenda.items.length;
  // The plan as it stood before today's decisions: each one taken back, then worked out on the steady path.
  const before = useMemo(() => {
    const taken = decided.filter((d) => d.undoable);
    if (!taken.length) return null;
    const was = taken.reduce((p, d) => undoDecision(p, d.record.id).plan, plan);
    return project(was, { today, runs: 0, skipEarliest: true });
  }, [decided, plan, today]);

  const undo = (recordId: string, label: string, key: string, decisionKey: string) => {
    const { kept } = undoDecision(plan, recordId);
    const item = resolveItem(agenda, key);
    update((p) => undoDecision(p, recordId).plan, { undo: `Undid: ${label}${kept ? ` (${kept} later ${plural(kept, "edit", "edits")} kept)` : ""}`, onUndo: () => item && progress.finish(item) });
    if (item) progress.unfinish(item);
    // What the two of you had ticked to agree to it goes with it: undone means asked afresh.
    dropStoredDrafts(decisionKey, key);
  };

  return (
    <section className="gd-focus sec gd-sum" aria-labelledby="gd-sum-h">
      <a className="gd-back no-print" href="#/decide">
        <ChevronLeft size={16} aria-hidden /> Agenda
      </a>
      <div className="gd-live" role="status" aria-live="polite">
        {lead && (
          <p className="gd-lead">
            <ArrowRight size={16} aria-hidden /> {lead}
          </p>
        )}
      </div>

      <header className="gd-sum__head">
        <div>
          <h2 id="gd-sum-h" tabIndex={-1}>Today's session</h2>
          <p className="comment">
            {checkin
              ? made > 0
                ? `You checked in today and decided ${made === 1 ? "one thing" : `${made} things`}. Each decision can be undone here.`
                : `You checked in today.${checkin.next ? ` Next one around ${dateLong(checkin.next)}.` : ""}`
              : made > 0
                ? `You decided ${made === 1 ? "one thing" : `${made} things`} today. Each can be undone here.`
                : isQuiet(summary)
                  ? nowIsEmpty(agenda)
                    ? "Nothing was decided today, and nothing is waiting. Explore freely when you want to try something."
                    : "Nothing was decided today. Open anything on the agenda when you're ready."
                  : `Nothing was decided today. ${open === 1 ? "1 thing is" : `${open} things are`} still on the agenda.`}
          </p>
        </div>
        <button type="button" className="btn btn--line btn--sm gd-sum__print no-print" onClick={() => window.print()}>
          <Printer size={15} aria-hidden /> Print this summary
        </button>
      </header>
      <p className="gd-sum__stamp">
        Kumiren Freedom · decisions made {dateText(day)}
        {plan.people.length > 1 ? ` by ${plan.people.map((p, i) => nameOf(p, i)).join(" and ")}` : ""}
        {checkin ? ` · Check-in recorded ${dateLong(today)}` : ""}
      </p>

      {checkin && (
        <section className="gd-sum__sec" aria-labelledby="gd-sum-checkin">
          <h3 id="gd-sum-checkin" className="gd-h">
            Check-in recorded
          </h3>
          {checkin.changes.length > 0 ? (
            <ul className="ci-bullets">
              {checkin.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="comment">Nothing changed in the plan.</p>
          )}
          {checkin.notes.trim() && (
            <>
              <span className="note">Your note for next time</span>
              <blockquote className="ci-quote">{checkin.notes}</blockquote>
            </>
          )}
        </section>
      )}

      {/* The outcome strip above is the one place the four answers show on screen; it does not print, so on paper they are here. */}
      {before && (
        <section className="gd-sum__sec gd-sum__print-only" aria-labelledby="gd-sum-now">
          <h3 id="gd-sum-now" className="gd-h">
            Where you stand now
          </h3>
          <p className="note">Each figure beside what it was before today's decisions.</p>
          <OutcomeBar plan={plan} result={result} baseline={before} today={today} label="Where you stand now, against before today" />
        </section>
      )}

      {made > 0 && (
        <section className="gd-sum__sec" aria-labelledby="gd-sum-decided">
          <h3 id="gd-sum-decided" className="gd-h">
            Decided today
          </h3>
          <ul className="gd-sum__rows">
            {decided.map(({ record, item, changes, undoable }) => (
              <li key={record.id} className="gd-sum__row">
                <div>
                  <b>{item ? <a href={hrefOf(item.id)}>{item.label}</a> : record.question}</b>
                  <span className="note">Decided: {record.choiceLabel}</span>
                  {changes.length > 0 && (
                    <ul className="gd-sum__changes">
                      {changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {undoable && (
                  <button type="button" className="btn btn--line btn--sm no-print" onClick={() => undo(record.id, record.choiceLabel, item?.id ?? record.key, record.key)}>
                    <RotateCcw size={13} aria-hidden /> Undo
                  </button>
                )}
              </li>
            ))}
            {handled.map((item) => (
              <li key={item.id} className="gd-sum__row">
                <div>
                  <b>
                    <a href={hrefOf(item.id)}>{item.title}</a>
                  </b>
                  <span className="note">Handled</span>
                </div>
                <button type="button" className="btn btn--line btn--sm no-print" onClick={() => parking.clear(item.id)}>
                  <RotateCcw size={13} aria-hidden /> Open it again
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {todos.length > 0 && (
        <section className="gd-sum__sec" aria-labelledby="gd-sum-todo">
          <h3 id="gd-sum-todo" className="gd-h">
            To do next
          </h3>
          <ul className="dc-todos">
            {todos.map(({ action: a }) => (
              <li key={a.id} className={a.done ? "is-done" : a.due && a.due < day ? "is-late" : undefined}>
                <input type="checkbox" checked={!!a.done} aria-label={a.text} onChange={(e) => update((p) => setActionDone(p, a.id, e.target.checked, today))} />
                <AdvisorChip who={a.who} />
                <span className="dc-todos__text">
                  <b>{a.text}</b>
                  <small>{a.done ? `Done ${dateText(a.done)}` : a.due ? `By ${dateText(a.due)}${a.due < day ? ", overdue" : ""}` : "No date"}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {waiting.length > 0 && (
        <section className="gd-sum__sec" aria-labelledby="gd-sum-wait">
          <h3 id="gd-sum-wait" className="gd-h">
            Waiting on a professional
          </h3>
          <ul className="gd-sum__rows">
            {waiting.map(({ who, item, questions }) => (
              <li key={item.id} className="gd-sum__row gd-sum__row--pro">
                <AdvisorChip who={who} />
                <div>
                  <b>
                    <a href={hrefOf(item.id)}>{item.label}</a>
                  </b>
                  <span className="note">With your {ADVISORS[who].title.toLowerCase()}</span>
                  {questions.length > 0 && (
                    <ul className="gd-sum__qs">
                      {questions.map((q) => (
                        <li key={q.text} className={q.answered ? "is-done" : undefined}>
                          {q.text}
                          {q.answered && <span className="note"> Answered</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {lookAgain.length > 0 && (
        <p className="gd-sum__again">
          <b>Look again:</b> {lookAgain.map((l) => `${l.what}, ${dateText(l.on)}`).join(" · ")}.
        </p>
      )}
      <footer className="gd-sum__foot no-print">
        <a className="btn btn--quiet" href="#/overview">
          Back to Overview
        </a>
      </footer>
    </section>
  );
}
