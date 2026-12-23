import { heirWords, placeOf, placesFor } from "@kumiren/engine/estateAdvice";
import type { Place, PlanThing, Sort } from "@kumiren/engine/estatePlan";
import { estimate, money } from "@kumiren/engine/format";
import { goesWords, namer } from "./model";
import { Head, NotYet } from "./parts";
import { agree, setPlan, type PlanProps } from "./view";

/** What is alike is decided alike, so it is shown together. */
const KINDS: { label: string; one: string; sorts: Sort[] }[] = [
  { label: "Homes and property", one: "Home or property", sorts: ["home", "property"] },
  { label: "Businesses and other things", one: "Business or other thing", sorts: ["business", "other"] },
  { label: "Investments", one: "Investments", sorts: ["investments"] },
  { label: "Retirement accounts and HSAs", one: "Retirement account or HSA", sorts: ["retirement"] },
  { label: "Life insurance", one: "Life insurance", sorts: ["policy"] },
  { label: "Cash and savings", one: "Cash and savings", sorts: ["cash", "lump"] },
];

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
  const groups = KINDS.map((k) => ({ ...k, things: things.filter((t) => k.sorts.includes(t.sort)) })).filter((g) => g.things.length > 0);
  if (trust && s.planned.length > 0) groups.push({ label: "What you plan to buy", one: "What you plan to buy", sorts: [], things: s.planned });
  const total = (of: PlanThing[]) => of.reduce((a, t) => a + t.value, 0);
  const placed = (t: PlanThing) => ({ all: placesFor(t, s), now: placeOf(t, s, doc.estate) });
  const sum = (...at: Place[]) => total(things.filter((t) => at.includes(placed(t).now.place)));
  const parts = [
    { id: "in", label: "Goes in now", value: sum("in") },
    { id: "form", label: "Arrives by form", value: sum("form") },
    { id: "out", label: "Outside for now", value: sum("out", "later") },
  ];
  const changed = trust && [...things, ...s.planned].some((t) => placed(t).now.place !== placed(t).all[0].place);
  const choose = (t: PlanThing, p: Place) => {
    const { [t.key]: _was, ...rest } = plan.places;
    setPlan(update, { places: p === placed(t).all[0].place ? rest : { ...rest, [t.key]: p } });
  };
  /** With wills: what happens to a thing, in one line. */
  const byWill = (t: PlanThing) => {
    if (t.route.by === "form") return `By its form, with no court. ${s.two ? "Name each other first, then a backup." : "Name someone, and a backup."}`;
    const bank = t.what === "account" && t.ways.includes("form") ? " You can usually name someone on it instead, and it skips the court." : "";
    return `${s.two ? (t.owners.length > 1 ? "To the other automatically. Once you've both died, it" : "By will to the other. After that, it") : "It"} goes through court.${bank}`;
  };
  return (
    <div className="stack">
      <Head title={title}>{trust ? "Only what's in the trust follows its rules. We've placed everything. Change what you'd do differently." : `A will covers only some of what you own. The rest goes by its own form, whatever the will says. In the end it all goes to ${heirWords(s)}.`}</Head>
      {trust && (
        <section className="sec" aria-label="In all">
          <div className="es-share" role="img" aria-label={parts.map((p) => `${p.label}: ${estimate(p.value)}`).join(", ")}>
            {parts.filter((p) => p.value > 0).map((p) => (
              <span key={p.id} className={`es-share__${p.id}`} style={{ flexGrow: p.value }} />
            ))}
          </div>
          <ul className="es-key es-key--last">
            {parts.map((p) => (
              <li key={p.id} className={`es-key__${p.id}`}>
                {p.label}: <b className="num">{estimate(p.value)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {groups.map((g) => {
        // Said once for the group when it is the same for everything in it.
        const whys = new Set(g.things.map((t) => (trust ? placed(t).all[0].why : byWill(t))));
        const shared = whys.size === 1 ? [...whys][0] : null;
        return (
          <section className="sec" key={g.label} aria-label={g.label}>
            <div className="es-place__head">
              <h2 className="sec__title">{g.things.length > 1 ? g.label : g.one}</h2>
              {g.things.length > 1 && <span className="num">{estimate(total(g.things))}</span>}
            </div>
            {shared && <p className="es-place__why">{shared}</p>}
            <div className="es-place" role="table" aria-label={g.label}>
              <div className="es-place__row es-place__cols" role="row">
                <span role="columnheader">What it is</span>
                <span role="columnheader">Worth</span>
                <span role="columnheader">Where it goes today</span>
                {trust && <span role="columnheader">In your plan</span>}
              </div>
              {g.things.map((t) => {
                const { all, now } = placed(t);
                const note = trust ? (now.place !== all[0].place || !shared ? now : null) : shared ? null : { why: byWill(t), warn: false };
                return (
                  <div className="es-place__row" role="row" key={t.key}>
                    <b role="cell">{t.label}</b>
                    <span role="cell" className="num es-place__worth">
                      {money(t.value)}
                    </span>
                    <span role="cell" data-name="Today: " className="es-place__today">
                      {s.planned.includes(t) ? "Not yours yet: it's in your freedom plan" : goesWords(t, doc, name).text}
                    </span>
                    {trust && (
                      <span role="cell">
                        {all.length > 1 ? (
                          <select aria-label={`${t.label}: where it goes in your plan`} value={now.place} onChange={(e) => choose(t, e.target.value as Place)}>
                            {all.map((o, i) => (
                              <option key={o.place} value={o.place}>
                                {o.label}
                                {i === 0 ? " (suggested)" : ""}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <a className="link" href="#/things">
                            List the accounts
                          </a>
                        )}
                      </span>
                    )}
                    {note && (
                      <p role="cell" className={`es-place__note${note.warn ? " es-warn" : ""}`}>
                        {note.why}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      <div className="es-foot-row es-foot-row--page">
        <button type="button" className="btn" onClick={next}>
          {!trust ? "That's clear" : changed ? "Keep these choices" : "This looks right"}
        </button>
        <a className="link" href="#/things">
          Add or change what you own
        </a>
      </div>
    </div>
  );
}
