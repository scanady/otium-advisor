import { deathsOf, dueOn, guideAfter, LAST, type AfterStage } from "@kumiren/engine/estateAfter";
import { dateLong, plural } from "@kumiren/engine/format";
import { Field } from "@kumiren/ui/fields";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { DetailsCard } from "./Details";
import { listed } from "./model";
import { Head, PrintIt } from "./parts";
import { setPlan, type PlanProps } from "./view";

const MONTH = 30.44 * 24 * 60 * 60 * 1000;

/** What to do after a death: there for anyone, with or without a plan, one stretch of time open at a time. */
export function After({ view, doc, update, today, at }: PlanProps & { at: string | null }) {
  const { s, plan, design } = view;
  const cases = deathsOf(s);
  const which = cases.find((c) => c === at) ?? cases.find((c) => plan.died[c]) ?? cases[0];
  const { reader, by, stages } = guideAfter(s, doc.estate, design, which);
  const person = s.people.find((p) => p.id === which);
  const label = (c: string) => (c === LAST ? "Once you've both died" : `If ${s.people.find((p) => p.id === c)?.name} dies first`);
  const title = person ? `For ${reader}, when ${person.name} has died` : `For ${reader || "whoever is in charge"}, once ${listed(s.people.map((p) => p.name))} ${s.two ? "have both" : "has"} died`;
  const died = plan.died[which] ?? "";
  const key = (id: string) => `after:${which}:${id}`;
  const done = (id: string) => plan.done.includes(key(id));
  const since = died ? (today.getTime() - new Date(`${died}T12:00`).getTime()) / MONTH : 0;
  /** The stretch of time they're in, from the date; the first until there is one. */
  const current = stages.filter((g) => g.id !== "wait" && g.from <= Math.max(0, since)).at(-1)!.id;
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const isOpen = (g: AfterStage) => opened[`${which}:${g.id}`] ?? g.id === current;
  const pad = (n: number) => String(n).padStart(2, "0");
  const setDied = (value: string) => {
    const { [which]: _was, ...rest } = plan.died;
    setPlan(update, { died: value ? { ...rest, [which]: value } : rest });
  };
  /** What a folded stretch holds: the first date in it, so nothing due is out of sight. */
  const holds = (g: AfterStage): { text: string; late?: true } => {
    const left = g.steps.filter((t) => !done(t.id));
    if (g.id === "wait") return { text: "Nothing here is urgent" };
    if (left.length === 0) return { text: "All done" };
    const days = died ? left.flatMap((t) => { const d = t.due && dueOn(t.due, died); return d ? [d] : []; }).sort((a, b) => a.getTime() - b.getTime()) : [];
    const past = days.filter((d) => d < today).length;
    if (past > 0) return { text: `${past} ${plural(past, "date has", "dates have")} passed`, late: true };
    return { text: `${left.length} ${plural(left.length, "thing", "things")}${days[0] ? `, the first by ${dateLong(days[0])}` : ""}` };
  };
  const dated = died ? stages.flatMap((g) => g.steps).filter((t) => !done(t.id)).flatMap((t) => { const day = t.due && dueOn(t.due, died); return day ? [{ t, day }] : []; }).sort((a, b) => a.day.getTime() - b.day.getTime()) : [];
  const late = dated.filter((x) => x.day < today);
  const soon = dated.find((x) => x.day >= today);
  // In the first two weeks the kinder line stands, unless something has been missed.
  const nudge = since > 0.5 || late.length > 0 ? dated : [];
  const say = (id: string) => [plan.start[id]?.what, plan.start[id]?.phone].map((x) => x?.trim()).filter(Boolean).join(", ");
  const attorney = say("attorney");
  return (
    <div className="stack">
      <div className="no-print">
        <Head title="After a death" action={<PrintIt />}>What to do and when, for whoever is left.</Head>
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
      <div className="es-split es-after">
        <section className="sec" aria-label={title}>
          <h2 className="es-paper__title">{title}</h2>
          {say("call") && (
            <p className="es-after__call no-print">
              Call first: <b>{say("call")}</b>
            </p>
          )}
          {nudge.length === 0 ? (
            <p>Almost nothing here has to be done today. Go one step at a time, and ask for help with any of it.</p>
          ) : (
            <div className="es-callout es-after__now">
              {late.length > 0 && (
                <p>
                  <b>{late.length === 1 ? "One date has passed:" : `${late.length} dates have passed:`}</b> {listed(late.map((x) => `${x.t.text.charAt(0).toLowerCase() + x.t.text.slice(1)} (${dateLong(x.day)})`))}. It can often still be put right. Ask {attorney || "the attorney"} first.
                </p>
              )}
              {soon && (
                <p>
                  <b>Next:</b> {soon.t.text.charAt(0).toLowerCase() + soon.t.text.slice(1)}, by {dateLong(soon.day)}.
                </p>
              )}
            </div>
          )}
          <ol className="es-stages">
            {stages.map((g) => {
              const open = isOpen(g);
              const inside = holds(g);
              return (
                <li key={g.id} className="es-stage" data-open={open}>
                  <h3>
                    <button type="button" className="es-stage__head" aria-expanded={open} onClick={() => setOpened((was) => ({ ...was, [`${which}:${g.id}`]: !open }))}>
                      <span>{g.title}</span>
                      <small className="no-print" data-late={inside.late}>{inside.text}</small>
                      <ChevronDown className="no-print" size={18} aria-hidden />
                    </button>
                  </h3>
                  <div className="es-stage__body">
                    {g.note && <p className="es-note">{g.note}</p>}
                    <ul className="es-rows">
                      {g.steps.map((t) => {
                        const day = t.due && died ? dueOn(t.due, died) : null;
                        // What can wait isn't something to tick off.
                        const Line = g.id === "wait" ? "div" : "label";
                        return (
                          <li key={t.id} className="es-row es-todo" data-done={done(t.id)}>
                            <Line>
                              {g.id !== "wait" && <input type="checkbox" checked={done(t.id)} onChange={() => setPlan(update, { done: done(t.id) ? plan.done.filter((x) => x !== key(t.id)) : [...plan.done, key(t.id)] })} />}
                              <span>
                                <b>{t.text}</b>
                                <small>{t.why}</small>
                                {t.due && !done(t.id) && (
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
                </li>
              );
            })}
          </ol>
          {which === LAST && view.trust && by === "plan" && (
            <p className="es-note no-print">
              After the first year, the{" "}
              <a className="link" href="#/handbook/year">
                handbook says how to run the trust each year
              </a>
            </p>
          )}
          <p className="es-note es-after__by">
            {by === "plan" ? (
              "This follows your signed plan."
            ) : (
              <>
                {by === null ? "You haven't said which papers are signed, so this covers either case." : by === "none" ? "This is for someone with nothing signed." : `This goes by the ${by} that's signed today.`} Your new plan counts here once it's signed.{" "}
                <a className="link no-print" href={by === null ? "#/things/wills" : "#/what-if"}>
                  {by === null ? "Say what's signed" : "See who gets what today"}
                </a>
              </>
            )}
          </p>
        </section>
        <div className="stack es-after__side">
          <section className="sec" aria-label="Who to call, and where things are">
            <h2 className="sec__title">Who to call, and where things are</h2>
            <DetailsCard view={view} doc={doc} />
          </section>
          <section className="sec no-print" aria-label="If this has happened">
            <h2 className="sec__title">If this has happened</h2>
            <p>We're sorry.{died ? "" : " Add the date, and we'll work out which steps have a deadline."}</p>
            <Field label="Date of the death">
              <input type="date" className="text-input" value={died} max={`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`} onChange={(e) => setDied(e.target.value)} />
            </Field>
            {died && <p className="es-note">Check each date with the attorney. This changes nothing else in your plan.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
