import { Check, ChevronDown, ChevronRight, Circle, Clock, RotateCcw, UserRound } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Agenda as AgendaModel, AgendaItem } from "../../decide/agenda";
import { ADVISORS } from "../../guidance";
import { dateLong, dateMonth } from "@kumiren/engine/format";
import { dateText } from "./shared";

const monthYear = (iso: string) => dateMonth(new Date(iso));

/** The small second line under a title: what is worth knowing about it before opening it. */
function meta(i: AgendaItem, first: boolean): string {
  if (i.checkin) return i.state === "done" ? "Done" : "To do";
  if (i.state === "done") return "Done this session";
  if (i.state === "decided") {
    const bits = [i.kind === "reminder" ? `Handled ${dateText(i.decidedOn!)}` : `Decided ${dateText(i.decidedOn!)}`];
    if (i.todos > 0) bits.push(`${i.todos} to do`);
    if (i.revisitOn) bits.push(`look again ${monthYear(i.revisitOn)}`);
    return bits.join(" · ");
  }
  if (i.state === "revisit") return "Worth another look";
  if (i.state === "asked" && i.asked) return `With your ${ADVISORS[i.asked].title.toLowerCase()}`;
  if (i.state === "later") return "Not now";
  // What heads the list is there to be taken first: it doesn't send them further down it.
  if (i.bestAfter.length && !first) return `Best after: ${i.bestAfter[0].title}`;
  if (i.kind === "figure") return "Quick: one click each";
  return i.who;
}

const MARK = { done: Check, decided: Check, revisit: RotateCcw, later: Clock, asked: UserRound, open: Circle } as const;

function Row({ item, current, href, first }: { item: AgendaItem; current: boolean; href: string; first: boolean }) {
  const Mark = MARK[item.state];
  return (
    <li>
      <a className={`gd-row gd-row--${item.state}`} href={href} aria-current={current ? "true" : undefined}>
        <span className="gd-row__mark" aria-hidden>
          <Mark size={item.state === "open" ? 14 : 13} strokeWidth={item.state === "open" ? 2 : 2.6} />
        </span>
        <span className="gd-row__body">
          <b>{item.title}</b>
          <small>{meta(item, first)}</small>
        </span>
        <ChevronRight className="gd-row__go" size={15} aria-hidden />
      </a>
    </li>
  );
}

function Fold({ title, count, note, open, onToggle, children }: { title: string; count: number; note?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="gd-group">
      <h2 className="gd-group__h">
        <button type="button" aria-expanded={open} onClick={onToggle}>
          {open ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
          {title}
          <span className="gd-group__n">{count}</span>
          {note && <small>{note}</small>}
        </button>
      </h2>
      {open && children}
    </section>
  );
}

/**
 * Everything on the table, in the order to take it: a check-in's steps when one is due, then Now, then
 * Later and Decided, folded away. Any item opens at any time; the one in focus is marked.
 */
export function Agenda({
  agenda,
  currentId,
  hrefOf,
  done,
  loading,
  summary,
  recorded,
}: {
  agenda: AgendaModel;
  currentId: string | null;
  hrefOf: (id: string) => string;
  done: number;
  loading: boolean;
  /** The way to the end of the session: where it is, whether it is showing, and whether Now is already empty. */
  summary: { href: string; current: boolean; last: boolean; onGo: () => void; hidden: boolean };
  /** A check-in recorded today: a row in Decided that opens the summary. */
  recorded: Date | null;
}) {
  const [later, setLater] = useState(false);
  const [now, setNow] = useState(false);
  const [decided, setDecided] = useState(false);
  const row = (i: AgendaItem) => <Row key={i.id} item={i} current={i.id === currentId} href={hrefOf(i.id)} first={i.id === agenda.first?.id} />;
  const holds = (list: AgendaItem[]) => currentId !== null && list.some((i) => i.id === currentId);
  const todos = agenda.decided.reduce((n, i) => n + i.todos, 0);

  // Every worker behind the agenda answers before it is drawn, so it never changes under the first thing you read.
  if (loading) {
    return (
      <nav className="gd-agenda sec no-print" aria-label="Agenda" aria-busy="true">
        <section className="gd-group">
          <h2 className="gd-group__h gd-group__h--plain">Now</h2>
          <ul className="gd-rows" aria-hidden>
            {[0, 1, 2].map((n) => (
              <li key={n} className="gd-row gd-row--wait">
                <span className="gd-row__body">
                  <b />
                  <small />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </nav>
    );
  }

  return (
    <nav className="gd-agenda sec no-print" aria-label="Agenda">
      {done > 0 && (
        <p className="gd-progress" role="status">
          {done} done this session
        </p>
      )}
      {agenda.checkin.length > 0 && (
        <section className="gd-group">
          <h2 className="gd-group__h gd-group__h--plain">
            Check-in due
            <small>
              {agenda.checkin.filter((i) => i.state === "done").length} of {agenda.checkin.length} done
            </small>
          </h2>
          <ul className="gd-rows">{agenda.checkin.map(row)}</ul>
        </section>
      )}
      {agenda.checkin.length > 0 && agenda.now.length > 0 ? (
        // While a check-in is due it comes first; Now waits folded, so the agenda stays one screen tall.
        <Fold title="Now" count={agenda.now.length} note="after the check-in" open={now || holds(agenda.now)} onToggle={() => setNow((v) => !v)}>
          <ul className="gd-rows">{agenda.now.map(row)}</ul>
        </Fold>
      ) : (
        <section className="gd-group">
          <h2 className="gd-group__h gd-group__h--plain">
            Now
            <span className="gd-group__n">
              <span className="sr-only">, </span>
              {agenda.now.length}
            </span>
          </h2>
          {agenda.now.length > 0 ? <ul className="gd-rows">{agenda.now.map(row)}</ul> : <p className="note gd-empty">Nothing is pressing.</p>}
        </section>
      )}
      {agenda.later.length > 0 && (
        <Fold title="Later" count={agenda.later.length} open={later || holds(agenda.later)} onToggle={() => setLater((v) => !v)}>
          <ul className="gd-rows">{agenda.later.map(row)}</ul>
        </Fold>
      )}
      {(agenda.decided.length > 0 || recorded) && (
        <Fold title="Decided" count={agenda.decided.length + (recorded ? 1 : 0)} note={todos > 0 ? `${todos} to do` : undefined} open={decided || holds(agenda.decided)} onToggle={() => setDecided((v) => !v)}>
          <ul className="gd-rows">
            {recorded && (
              <li>
                <a className="gd-row gd-row--done" href={summary.href}>
                  <span className="gd-row__mark" aria-hidden>
                    <Check size={13} strokeWidth={2.6} />
                  </span>
                  <span className="gd-row__body">
                    <b>Check-in · {dateLong(recorded)}</b>
                    <small>Recorded</small>
                  </span>
                  <ChevronRight className="gd-row__go" size={15} aria-hidden />
                </a>
              </li>
            )}
            {agenda.decided.map(row)}
          </ul>
        </Fold>
      )}
      {!summary.hidden && (
        <a className="btn btn--line btn--sm gd-agenda__done" href={summary.href} aria-current={summary.current ? "true" : undefined} onClick={summary.onGo}>
          {summary.last ? "Today's summary" : "We're done for today"}
        </a>
      )}
    </nav>
  );
}
