import { costOf, roleOf, termOf, type RoleInfo } from "@kumiren/engine/estateAdvice";
import { COMPANY, type Role } from "@kumiren/engine/estatePlan";
import { usualLife } from "@kumiren/engine/estateLife";
import { rate } from "@kumiren/engine/format";
import { listed, RELATION } from "./model";
import { Head, NextPage, NotYet, Warn } from "./parts";
import { cap, setPlan, type PlanProps } from "./view";

function Job({ info, props }: { info: RoleInfo; props: PlanProps }) {
  const { view, doc, update } = props;
  const { s, plan, name } = view;
  const chosen = roleOf(info, doc.estate);
  const gets = new Set(s.heirs.map((h) => h.id));
  const about = (id: string) => {
    if (id === COMPANY) return "About 1% a year";
    const r = doc.estate.relatives.find((x) => x.id === id)!;
    return [r.birthYear === null ? null : `${s.year - r.birthYear}`, RELATION[r.relation].toLowerCase(), gets.has(id) ? (s.heirs.length > 1 ? "also gets a share" : "gets it all") : null].filter(Boolean).join(", ");
  };
  return (
    <fieldset className="es-side es-job">
      <legend>{info.title}</legend>
      <p className="es-note">{info.why}</p>
      {info.who.length === 0 ? (
        <p className="es-empty">
          Nobody listed is old enough.{" "}
          <a className="link" href="#/people">
            Add someone
          </a>
        </p>
      ) : (
        <div className="es-chips">
          {info.who.map((id) => (
            <label key={id} className="es-chip es-chip--who" data-checked={chosen === id}>
              <input type="radio" className="sr-only" name={info.role} checked={chosen === id} onChange={() => setPlan(update, { roles: { ...plan.roles, [info.role]: id } })} />
              <span>
                {cap(name(id))}
                <small>{about(id)}</small>
              </span>
              {id === info.suggested && <span className="es-tag">Suggested</span>}
            </label>
          ))}
        </div>
      )}
      {info.because && (
        <p className="es-note">
          {info.suggested === null || chosen === info.suggested ? info.because : `We suggest ${name(info.suggested)}. ${info.because}`}
        </p>
      )}
    </fieldset>
  );
}

/** Who is in charge of what, and whether that would hold up. */
export function Runs(props: PlanProps) {
  const { view, doc } = props;
  const { s, trust, roles, design, terms } = view;
  const title = trust ? "Who runs it" : "Who is in charge";
  if (view.blocked) return <NotYet title="Who runs it" holds="Who takes over from you, who backs them up, and who decides if you can't." view={view} />;
  const life = usualLife(s);
  const chosen = (role: Role) => { const info = roles.find((r) => r.role === role); return info ? roleOf(info, doc.estate) : null; };
  const age = (id: string | null) => { const b = doc.estate.relatives.find((r) => r.id === id)?.birthYear; return b ? s.year - b : null; };
  const first = chosen("first");
  const next = chosen("next");
  const firstAge = age(first);
  const old = firstAge !== null && firstAge + life.y2 > 80;
  const joins = design === "long" && terms.some((t) => t.id === "invest" && termOf(t, doc.estate).value === "them");
  const grown = s.heirs.filter((h) => !h.charity && !h.benefits && h.age !== null);
  const missing = roles.filter((r) => r.who.length > 0 && roleOf(r, doc.estate) === null);
  const people = roles.filter((r) => !r.role.startsWith("guardian") && (r.role === "ill" || r.role === "health"));
  const guards = roles.filter((r) => r.role.startsWith("guardian"));
  return (
    <div className="stack">
      <Head title={title}>{design === "long" ? "This could run for 60 years or more. Plan for a line of people, not one person." : trust ? "You run it for as long as you can. Then it needs someone, and a backup." : "Someone settles things after you, and someone steps in if you can't decide for yourself."}</Head>
      <div className="es-split">
        <div className="sec es-blocks">
          <section className="es-block" aria-label="After you">
            {roles.filter((r) => r.role === "first" || r.role === "next").map((r) => <Job key={r.role} info={r} props={props} />)}
          </section>
          <section className="es-block" aria-label="While you're alive">
            <h2 className="es-block__title">If you can't decide for yourself</h2>
            {people.map((r) => <Job key={r.role} info={r} props={props} />)}
          </section>
          {guards.length > 0 && (
            <section className="es-block" aria-label="Your children">
              <h2 className="es-block__title">Your children</h2>
              {guards.map((r) => <Job key={r.role} info={r} props={props} />)}
            </section>
          )}
        </div>
        <div className="stack">
          <section className="sec" aria-label="Would that hold up?">
            <h2 className="sec__title">Would that hold up?</h2>
            <div className="es-holds">
              <div>
                <b>If it's needed soon</b>
                <p>
                  {first === null ? "Nobody is chosen yet." : first === COMPANY ? "A trust company can start at once." : `${view.name(first)}${firstAge ? `, ${firstAge},` : ""} takes over at once.`}
                  {joins && grown.some((h) => h.age! < 30) && ` ${listed(grown.filter((h) => h.age! < 30).map((h) => `${h.name} can choose how their own share is invested in ${30 - h.age!} years`))}.`}
                </p>
              </div>
              <div>
                <b>If you live into your {Math.floor((s.people.at(-1)!.age + life.y2) / 10) * 10}s</b>
                <p>
                  {first === COMPANY ? "A company doesn't age, so nothing changes." : firstAge === null ? `Add ${first ? `${view.name(first)}'s` : "their"} birth year to see how old they'd be.` : old ? <Warn>{`${view.name(first!)} would be about ${firstAge + life.y2}. ${next ? `${cap(view.name(next))} would probably be doing this from the start.` : "You'd need a younger backup."}`}</Warn> : `${view.name(first!)} would be about ${firstAge + life.y2}.`}
                </p>
                {joins && grown.length > 0 && <p>{listed(grown.map((h) => `${h.name} would be ${h.age! + life.y2}`))}, choosing how their own is invested.</p>}
              </div>
            </div>
          </section>
          {trust && (
            <section className="sec" aria-label="What running it means">
              <h2 className="sec__title">What running it means</h2>
              <ul className="es-bullets">
                <li>Invest it sensibly: broad, low-cost funds and a written plan.</li>
                <li>Pay what the terms allow, and say no when they don't.</li>
                <li>File its tax return, and show everyone the accounts each year.</li>
              </ul>
              <p className="es-note">We've assumed it costs {rate(costOf(first))} a year. A trust that keeps its income pays the top federal rate above about $16,000 a year, so income is usually paid out.</p>
            </section>
          )}
        </div>
      </div>
      <NextPage {...props} from="who" open={missing.length ? `${missing.length} still to choose. You can come back to ${missing.length > 1 ? "them" : "it"} later.` : undefined}>
        <a className="link" href="#/people">
          Add someone to choose from
        </a>
      </NextPage>
    </div>
  );
}
