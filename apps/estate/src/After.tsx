import { deathsOf, dueOn, guideAfter, LAST } from "@kumiren/engine/estateAfter";
import { dateLong } from "@kumiren/engine/format";
import { listed } from "./model";
import { Head, NotYet } from "./parts";
import { PrintIt } from "./Real";
import { StartCard, StartHere } from "./StartHere";
import { setPlan, type PlanProps } from "./view";

/** The first tab: what only they can say, before the guide that uses it. */
const START = "start";

/** What to do after a death: written to whoever will be doing it, to print now or tick off then. */
export function After(props: PlanProps & { at: string | null }) {
  const { view, doc, update, today, at } = props;
  if (view.blocked) return <NotYet title="After a death" view={view} />;
  const { s, plan, design, trust } = view;
  const cases = deathsOf(s);
  const asked = cases.find((c) => c === at) ?? (at === START ? undefined : cases.find((c) => plan.died[c]));
  const which = asked ?? cases[0];
  const { reader, stages } = guideAfter(s, doc.estate, design, which);
  const both = listed(s.people.map((p) => p.name));
  const person = s.people.find((p) => p.id === which);
  const label = (c: string) => (c === LAST ? (s.two ? "Once you've both died" : "What to do") : `If ${s.people.find((p) => p.id === c)?.name} dies first`);
  const title = person ? `For ${reader}, when ${person.name} has died` : `For ${reader || "whoever is in charge"}, once ${both} ${s.two ? "have both" : "has"} died`;
  const died = plan.died[which] ?? "";
  const signed = plan.done.includes(trust ? "trust" : "wills");
  const key = (id: string) => `after:${which}:${id}`;
  const pad = (n: number) => String(n).padStart(2, "0");
  const setDied = (value: string) => {
    const { [which]: _was, ...rest } = plan.died;
    setPlan(update, { died: value ? { ...rest, [which]: value } : rest });
  };
  return (
    <div className="stack">
      <div className="no-print">
        <Head title="After a death">What to do and when, for whoever is left to do it. Fill in what only you know, then print it and keep it with your papers.</Head>
      </div>
      <nav className="page-tabs no-print" aria-label="After a death">
        {[START, ...cases].map((c) => (
          <a key={c} className="page-tab" href={`#/after/${c}`} aria-current={c === (asked ?? START) ? "page" : undefined}>
            {c === START ? "Fill this in first" : label(c)}
          </a>
        ))}
      </nav>
      {asked === undefined ? (
        <StartHere {...props} next={`#/after/${cases[0]}`} />
      ) : (
      <div className="es-split">
        <section className="sec es-after" aria-label={title}>
          <h2 className="es-paper__title">{title}</h2>
          <p>Almost nothing here has to be done today. Go one step at a time, and ask for help with any of it.</p>
          {!signed && (
            <p className="es-warn">
              This follows the plan you're making. Until it's signed, <a className="link" href="#/what-if">what's signed today</a> decides who gets what.
            </p>
          )}
          {stages.map((g) => (
            <div key={g.id} className="es-todos">
              <h3 className="es-block__title">{g.title}</h3>
              {g.note && <p className="es-note">{g.note}</p>}
              <ul className="es-rows">
                {g.steps.map((t) => {
                  const done = plan.done.includes(key(t.id));
                  const day = t.due && died ? dueOn(t.due, died) : null;
                  // What can wait isn't something to tick off.
                  const Line = g.id === "wait" ? "div" : "label";
                  return (
                    <li key={t.id} className="es-row es-todo" data-done={done}>
                      <Line>
                        {g.id !== "wait" && <input type="checkbox" checked={done} onChange={() => setPlan(update, { done: done ? plan.done.filter((x) => x !== key(t.id)) : [...plan.done, key(t.id)] })} />}
                        <span>
                          <b>{t.text}</b>
                          <small>{t.why}</small>
                          {t.due && !done && (
                            <small className="es-due" data-late={day !== null && day < today}>
                              {t.due.words}
                              {day && `: ${dateLong(day)}`}
                            </small>
                          )}
                        </span>
                      </Line>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
        <div className="stack es-after__side">
          <section className="sec" aria-label="Who to call, and where things are">
            <h2 className="sec__title">Who to call, and where things are</h2>
            <StartCard view={view} doc={doc} />
            <PrintIt />
          </section>
          <section className="sec no-print" aria-label="If this has happened">
            <h2 className="sec__title">If this has happened</h2>
            <p>We're sorry. Start with the first few days, and leave the rest until you're ready.</p>
            <label className="es-field">
              <span>Date of the death</span>
              <input type="date" className="text-input" value={died} max={`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`} onChange={(e) => setDied(e.target.value)} />
            </label>
            <p className="es-note">{died ? "The dates in the list are worked out from this. Check each one with the attorney." : "We'll work out the dates that matter."} It changes nothing else in your plan.</p>
          </section>
        </div>
      </div>
      )}
    </div>
  );
}
