import { dayDate, isoDay } from "@kumiren/engine/days";
import { and, dateMonthLong, dateShort, plural } from "@kumiren/engine/format";
import { calendarFile, countOf, grouped, type App, type Todo, type Todos } from "@kumiren/engine/todo";
import { CalendarPlus, ChevronRight, Landmark, Mountain } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Segmented } from "./fields";
import { Fold } from "./Fold";
import { StepHow, StepRow } from "./Step";
import "./ToDo.css";

const APP: Record<App, string> = { freedom: "Freedom", estate: "Estate" };

export interface ToDoProps {
  todos: Todos;
  people: Someone[];
  /** The app this is shown in. */
  here: App;
  /** Where the other app is, to go to what is done there. */
  other: string;
  calendar: boolean;
  /** The job the address names, opened. */
  open: string | null;
  today: Date;
  /** Marks a yearly job done on a day, or open again. */
  onJob: (todo: Todo, day: string | null) => void;
  /** What to say about the other app, when its plan isn't part of the list. */
  missing?: ReactNode;
}

const link = (x: Todo, here: App, other: string) => (x.app === null || x.app === here ? x.at : `${other}/${x.at}`);

function Tag({ x }: { x: Todo }) {
  if (x.done !== undefined) return <span className="tag tag--ok">Done</span>;
  if (x.state === "check") return <span className="tag tag--now">Look again</span>;
  if (x.state === "asked") return x.late ? <span className="tag tag--now">Late, no answer</span> : <span className="tag">Waiting to hear</span>;
  return x.late ? <span className="tag tag--now">Late</span> : null;
}

type Someone = { id: string; name: string };
const namesOf = (x: Todo, people: Someone[]) => (people.length < 2 ? "" : x.who.length === people.length ? "Both of you" : and(x.who.map((id) => people.find((p) => p.id === id)?.name || "Someone")));
const whenOf = (x: Todo) => (x.done !== undefined ? (x.done ? dateShort(dayDate(x.done)) : "") : x.state === "wait" ? "" : x.due ? `By ${dateShort(dayDate(x.due))}${x.yearly ? ", then every year" : ""}` : "No day yet");
/** The app a thing is done in, by its symbol and its name: said on every row, so nobody has to work out which. */
const In = ({ app }: { app: App }) => {
  const Icon = app === "freedom" ? Mountain : Landmark;
  return (
    <span className="todo__app">
      <Icon size={15} strokeWidth={1.9} aria-hidden />
      <span className="sr-only">In Kumiren </span>
      {APP[app]}
    </span>
  );
};

function LinkRow({ x, who, here, other, undated }: { x: Todo; who: string; here: App; other: string; /** Its heading says it has no day. */ undated?: boolean }) {
  const when = undated ? "" : whenOf(x);
  return (
    <a className="item__head step__link" href={link(x, here, other)}>
      <span className="item__name">
        <b>
          {x.title} <Tag x={x} />
        </b>
        {x.note && <small>{x.note}</small>}
      </span>
      <span className="item__value step__when">
        {who && <span>{who}</span>}
        {when && <small className={x.late ? "todo__late" : undefined}>{when}</small>}
      </span>
      <span className="todo__go">
        {x.app && <In app={x.app} />}
        <ChevronRight size={16} aria-hidden />
      </span>
    </a>
  );
}

/** A few of them, where they come up on another page. */
export const ToDoLinks = ({ list, people, here, other }: { list: Todo[]; people: Someone[]; here: App; other: string }) => (
  <div className="items step__links">
    {list.map((x) => (
      <LinkRow key={x.id} x={x} who={namesOf(x, people)} here={here} other={other} />
    ))}
  </div>
);

/** Everything to do, from both plans and the calendar: a list by when, or the year ahead by month. Each opens where it is done. */
export function ToDo({ todos, people, here, other, calendar, open, today, onJob, missing }: ToDoProps) {
  const [whose, setWhose] = useState("all");
  const [at, setAt] = useState<string | null>(open);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setAt(open);
    root.current?.querySelector(`[data-step="${CSS.escape(open)}"]`)?.scrollIntoView({ block: "center" });
  }, [open]);
  const list = useMemo(() => (whose === "all" ? todos.list : todos.list.filter((x) => x.who.includes(whose))), [todos, whose]);
  const { now, undated, months, later } = useMemo(() => grouped(list, today), [list, today]);
  const { near, late } = countOf(list, today);
  const noDay = list.filter((x) => x.due === null).length;
  const done = whose === "all" ? todos.done : todos.done.filter((x) => x.who.includes(whose));
  const who = (x: Todo) => namesOf(x, people);

  const row = (x: Todo) => {
    const { job } = x;
    if (job)
      return (
        <StepRow key={x.id} id={x.id} text={x.title} tag={<Tag x={x} />} who={who(x)} when={whenOf(x)} open={at === x.id} onToggle={() => setAt(at === x.id ? null : x.id)}>
          {x.note && <p className="step__proof"><b>{x.note}.</b></p>}
          {job.opens > isoDay(today) && x.done === undefined && (
            <p className="step__proof">
              <b>Nothing to do until {dateShort(dayDate(job.opens))}.</b>
            </p>
          )}
          <p className="step__proof">{job.why}</p>
          <StepHow how={job.how} proof={job.proof} />
          <div className="step__acts">
            {job.opens <= isoDay(today) && (job.yearly || !job.done) && (
              <button type="button" className="btn btn--line" onClick={() => onJob(x, isoDay(today))}>
                {job.did}: mark it done
              </button>
            )}
            {job.done && (
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => onJob(x, null)}>
                {job.yearly ? "Last done" : "Done"} {dateShort(dayDate(job.done))}: open it again
              </button>
            )}
            <a className="link" href={job.source.url} target="_blank" rel="noreferrer">
              {job.source.label}
            </a>
          </div>
        </StepRow>
      );
    return <LinkRow key={x.id} x={x} who={who(x)} here={here} other={other} undated={x.due === null && x.state === "open" && x.done === undefined} />;
  };

  const save = () => {
    const url = URL.createObjectURL(new Blob([calendarFile(list, today)], { type: "text/calendar" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "kumiren-to-do.ics" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return (
    <div className="stack todo" ref={root}>
      <nav className="page-tabs no-print" aria-label="To do">
        <a className="page-tab" href="#/todo" aria-current={calendar ? undefined : "page"}>
          List
        </a>
        <a className="page-tab" href="#/todo/calendar" aria-current={calendar ? "page" : undefined}>
          Calendar
        </a>
      </nav>
      {todos.list.length + todos.done.length === 0 ? (
        <section className="sec sec--start">
          <h2 className="sec__title">{todos.done.length > 0 ? "Nothing left to do" : "Nothing to do yet"}</h2>
          <p>{todos.done.length > 0 ? "Everything is done. What comes round again will show here in time." : "When you decide something in either app, what it takes to make it happen is listed here."}</p>
          {missing}
        </section>
      ) : (
        <section className="sec" aria-label={calendar ? "The year ahead" : "What there is to do"}>
          <div className="todo__head">
            <p>
              <b>{near > 0 ? `${near} to do in the next year.` : "Nothing to do in the next year."}</b>
              {late > 0 && ` ${late} late.`}
              {noDay > 0 && ` ${noDay} with no day yet.`}
              {done.length > 0 && ` ${done.length} done.`}
            </p>
            {people.length > 1 && <Segmented label="Whose" size="sm" value={whose} onChange={setWhose} options={[{ value: "all", label: "Everyone" }, ...people.map((p) => ({ value: p.id, label: p.name || "Someone" }))]} />}
          </div>
          {calendar ? (
            <Year list={list} undated={noDay} later={later.length} today={today} row={{ here, other, who }} save={save} />
          ) : (
            <>
              {now.length > 0 && (
                <div>
                  <h2 className="todo__when">Now</h2>
                  <div className="items step__links">{now.map(row)}</div>
                </div>
              )}
              {undated.length > 0 && (
                <div>
                  <h2 className="todo__when">No day yet</h2>
                  <p className="note">In the order to do them. Open one to give it a day, and it joins the calendar.</p>
                  <div className="items step__links">{undated.slice(0, 5).map(row)}</div>
                  {undated.length > 5 && (
                    <Fold label={`${undated.length - 5} more after ${undated.length - 5 === 1 ? "that" : "those"}`}>
                      <div className="items step__links">{undated.slice(5).map(row)}</div>
                    </Fold>
                  )}
                </div>
              )}
              {months.map((m) => (
                <div key={m.month}>
                  <h2 className="todo__when">{dateMonthLong(dayDate(`${m.month}-01`))}</h2>
                  <div className="items step__links">{m.items.map(row)}</div>
                </div>
              ))}
              {later.length > 0 && (
                <Fold label="After the next year" note={`${later.length}, next by ${dateShort(dayDate(later[0].due!))}`} open={later.some((x) => x.id === open)}>
                  <div className="items step__links">{later.map(row)}</div>
                </Fold>
              )}
              {done.length > 0 && (
                <Fold label="Done" note={String(done.length)}>
                  <div className="items step__links">{done.map(row)}</div>
                </Fold>
              )}
            </>
          )}
          {missing}
        </section>
      )}
    </div>
  );
}

/** Twelve months from this one, each with what falls in it. */
function Year({ list, undated, later, today, row, save }: { list: Todo[]; undated: number; later: number; today: Date; row: { here: App; other: string; who: (x: Todo) => string }; save: () => void }) {
  const dated = list.filter((x) => x.due !== null);
  const months = Array.from({ length: 12 }, (_, i) => isoDay(new Date(today.getFullYear(), today.getMonth() + i, 1, 12)).slice(0, 7));
  // What is late belongs to now, whichever month it was due in.
  const month = (x: Todo) => (x.late ? months[0] : x.due!.slice(0, 7));
  const outside = [undated > 0 && `${undated} ${plural(undated, "has", "have")} no day yet`, later > 0 && `${later} ${plural(later, "comes", "come")} after this`].filter(Boolean).join(", and ");
  return (
    <>
      <ol className="todo__year">
        {months.map((m) => {
          const items = dated.filter((x) => month(x) === m);
          return (
            <li key={m} data-empty={items.length === 0 || undefined}>
              <h2 className="todo__when">{dateMonthLong(dayDate(`${m}-01`))}</h2>
              {items.length === 0 ? (
                <p className="note">Nothing</p>
              ) : (
                <ul>
                  {items.map((x) => (
                    <li key={x.id}>
                      <a href={link(x, row.here, row.other)}>
                        <span className="num" aria-hidden>
                          {x.due!.startsWith(m) ? Number(x.due!.slice(8)) : ""}
                        </span>
                        <span>
                          <span className="todo__title">{x.title}</span> <Tag x={x} />
                          <small>
                            {row.who(x)}
                            <span className={x.due!.startsWith(m) ? "sr-only" : undefined}>
                              {row.who(x) && ", "}by {dateShort(dayDate(x.due!))}
                            </span>
                            {x.app && <In app={x.app} />}
                          </small>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      {outside && (
        <p>
          {outside}.{" "}
          <a className="link" href="#/todo">
            See the list
          </a>
        </p>
      )}
      <div className="todo__save no-print">
        <button type="button" className="btn btn--line" disabled={dated.length === 0} onClick={save}>
          <CalendarPlus size={16} aria-hidden /> Save as a calendar file
        </button>
        <p className="note">Open it in the calendar you use, with a reminder a week before each. It's a copy: save it again when days change. If your calendar is online, the company that runs it can read the titles.</p>
      </div>
    </>
  );
}
