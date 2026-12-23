import { deathsOf, dueOn, guideAfter, LAST } from "@kumiren/engine/estateAfter";
import { dateLong } from "@kumiren/engine/format";
import { listed } from "./model";
import { Head, NotYet } from "./parts";
import { PrintIt } from "./Real";
import { setPlan, type PlanProps } from "./view";

/** What to do after a death: written to whoever will be doing it, to print now or tick off then. */
export function After({ view, doc, update, today, at }: PlanProps & { at: string | null }) {
  if (view.blocked) return <NotYet title="After a death" view={view} />;
  const { s, plan, design, trust } = view;
  const cases = deathsOf(s);
  const which = cases.find((c) => c === at) ?? cases.find((c) => plan.died[c]) ?? cases[0];
  const { reader, stages } = guideAfter(s, doc.estate, design, which);
  const both = listed(s.people.map((p) => p.name));
  const person = s.people.find((p) => p.id === which);
  const label = (c: string) => (c === LAST ? "Once you've both died" : `If ${s.people.find((p) => p.id === c)?.name} dies first`);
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
        <Head title="After a death">What to do and when, for whoever is left to do it. Print it now and keep it with your papers.</Head>
      </div>
      {cases.length > 1 && (
        <nav className="page-tabs no-print" aria-label="Which death">
          {cases.map((c) => (
            <a key={c} className="page-tab" href={`#/after/${c}`} aria-current={c === which ? "page" : undefined}>
              {label(c)}
            </a>
          ))}
        </nav>
      )}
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
          <section className="sec" aria-label="Where to start">
            <h2 className="sec__title">
              <label htmlFor="es-papers">Where the papers are, and who to call</label>
            </h2>
            <p className="es-note no-print">The one part only you can write. The attorney, the accountant, a friend, where the originals are kept, who has a key. No passwords: it will be printed.</p>
            <textarea id="es-papers" className="text-input es-papers" rows={7} value={plan.papers} placeholder={"Originals: the grey box in the study\nAttorney: name, phone\nCall first: name, phone"} onChange={(e) => setPlan(update, { papers: e.target.value })} />
            <p className="es-letter__print">{plan.papers || "\n\n\n\n"}</p>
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
    </div>
  );
}
