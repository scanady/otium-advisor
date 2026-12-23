import { heirWords, placeOf, placesFor } from "@kumiren/engine/estateAdvice";
import type { Place } from "@kumiren/engine/estatePlan";
import { estimate, money } from "@kumiren/engine/format";
import { Segmented } from "@kumiren/ui/fields";
import { goesWords, namer } from "./model";
import { Head, NotYet, SoFar } from "./parts";
import { agree, setPlan, type PlanProps } from "./view";

/** What goes in the trust, one row a thing; or, with wills, how each thing passes. */
export function GoesIn(props: PlanProps) {
  const { view, doc, update } = props;
  const { s, plan, trust } = view;
  const name = namer(doc);
  const title = trust ? "What goes in the trust" : "How each thing passes";
  if (view.blocked) return <NotYet title={title} view={view} />;
  const things = [...s.things].filter((t) => t.value > 0).sort((a, b) => b.value - a.value);
  const next = () => agree(props, "in", "#/who");
  if (things.length === 0)
    return (
      <section className="sec es-start">
        <h1 className="es-start__title">{title}</h1>
        <p>Nothing is listed yet, so there's nothing to place.</p>
        <a className="btn" href="#/things">
          Add what you own
        </a>
      </section>
    );
  if (!trust)
    return (
      <div className="stack">
        <Head title={title}>A will covers only some of what you own. The rest goes by its own form, whatever the will says.</Head>
        <section className="sec" aria-label="Each thing">
          <ul className="es-rows">
            {things.map((t) => {
              const form = t.route.by === "form";
              const other = s.two && t.owners.length === 1 ? s.people.find((p) => !t.owners.includes(p.id))?.name : null;
              return (
                <li key={t.key} className="es-row">
                  <div className="es-row__name">
                    <b>{t.label}</b>
                    <small className="num">{money(t.value)}</small>
                  </div>
                  <p>
                    {form ? `By its form: ${other ? `name ${other}, then ` : "name "}${heirWords(s)}. No court.` : `${s.two ? (t.owners.length > 1 ? "To the other automatically. Once you've both died, " : `By will to ${other}. After that, `) : ""}${s.two ? "it" : "It"} goes through court, then to ${heirWords(s)}.`}
                    {!form && t.what === "account" && t.ways.includes("form") && " You can usually name someone on it instead, and it skips the court."}
                    <span className="es-dim"> Today: {goesWords(t, doc, name).text}.</span>
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="es-foot-row">
            <button type="button" className="btn" onClick={next}>
              That's clear
            </button>
          </div>
        </section>
      </div>
    );
  const placed = things.map((t) => ({ t, all: placesFor(t, s), now: placeOf(t, s, doc.estate) }));
  const sum = (...at: Place[]) => placed.filter((x) => at.includes(x.now.place)).reduce((a, x) => a + x.t.value, 0);
  const parts = [
    { id: "in", label: "In now", value: sum("in") },
    { id: "form", label: "Arrives by form", value: sum("form") },
    { id: "out", label: "Outside for now", value: sum("out", "later") },
  ];
  return (
    <div className="stack">
      <Head title={title}>Only what's in the trust follows its rules. Some things go in now, some arrive later, and some should never go in.</Head>
      <div className="es-split">
        <section className="sec" aria-label="Each thing">
          <div className="es-share" role="img" aria-label={parts.map((p) => `${p.label}: ${estimate(p.value)}`).join(", ")}>
            {parts.filter((p) => p.value > 0).map((p) => (
              <span key={p.id} className={`es-share__${p.id}`} style={{ flexGrow: p.value }} />
            ))}
          </div>
          <ul className="es-key">
            {parts.map((p) => (
              <li key={p.id} className={`es-key__${p.id}`}>
                {p.label}: <b className="num">{estimate(p.value)}</b>
              </li>
            ))}
          </ul>
          <ul className="es-rows">
            {placed.map(({ t, all, now }) => (
              <li key={t.key} className="es-row">
                <div className="es-row__name">
                  <b>{t.label}</b>
                  <small className="num">{money(t.value)}</small>
                </div>
                {all.length > 1 && (
                  <Segmented<Place>
                    size="sm"
                    label={`Where ${t.label} goes`}
                    value={now.place}
                    options={all.map((o) => ({ value: o.place, label: o.label }))}
                    onChange={(p) => {
                      const { [t.key]: _was, ...rest } = plan.places;
                      setPlan(update, { places: p === all[0].place ? rest : { ...rest, [t.key]: p } });
                    }}
                  />
                )}
                <p className={now.warn ? "es-warn" : undefined}>
                  {now.place === all[0].place && all.length > 1 && <span className="es-tag">Suggested</span>} {now.why} <span className="es-dim">Today: {goesWords(t, doc, name).text}.</span>
                  {t.sort === "lump" && (
                    <>
                      {" "}
                      <a className="link" href="#/things">
                        List them
                      </a>
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <div className="es-foot-row">
            <button type="button" className="btn" onClick={next}>
              {placed.some((x) => x.now.place !== x.all[0].place) ? "Keep these choices" : "This looks right"}
            </button>
            <a className="link" href="#/things">
              Add or change what you own
            </a>
          </div>
        </section>
        <SoFar {...props} />
      </div>
    </div>
  );
}
