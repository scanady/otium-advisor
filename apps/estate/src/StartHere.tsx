import { answered, startAsks, type StartAsk } from "@kumiren/engine/estateAfter";
import { cap, setPlan, type PlanProps } from "./view";

/** Who to call and where things are, asked one thing at a time from what their plan holds. */
export function StartHere({ view, doc, update, next }: PlanProps & { next: string }) {
  const { s, plan, design } = view;
  const set = (id: string, patch: { what?: string; phone?: string }) =>
    update((d) => {
      const { [id]: was, ...rest } = d.estate.plan.start;
      const now = { ...(was ?? { what: "", phone: "" }), ...patch };
      return { ...d, estate: { ...d.estate, plan: { ...d.estate.plan, start: now.what || now.phone ? { ...rest, [id]: now } : rest } } };
    });
  const field = (a: StartAsk, part: "what" | "phone") => (
    <input
      type={part === "phone" ? "tel" : "text"}
      className="text-input"
      autoComplete="off"
      aria-label={`${a.label}${a.kind === "place" ? "" : part === "phone" ? ": phone" : ": name"}`}
      placeholder={part === "phone" ? "Phone" : a.kind === "place" ? `Such as: ${a.example}` : a.example}
      value={plan.start[a.id]?.[part] ?? ""}
      onChange={(e) => set(a.id, { [part]: e.target.value })}
    />
  );
  return (
    <>
      {startAsks(s, doc.estate, design).map((g) => (
        <section key={g.id} className="sec" aria-label={g.title}>
          <h2 className="sec__title">{g.title}</h2>
          <p className="es-note">{g.note}</p>
          <ul className="es-rows">
            {g.asks.map((a) => (
              <li key={a.id} className="es-ask">
                <div>
                  <b>{a.label}</b>
                  <p className="es-note">{a.why}</p>
                </div>
                <div className="es-ask__fields" data-kind={a.kind}>
                  {a.kind !== "phone" && field(a, "what")}
                  {a.kind !== "place" && field(a, "phone")}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="sec" aria-label="Anything else">
        <h2 className="sec__title">
          <label htmlFor="es-papers">Anything else they'd need to know?</label>
        </h2>
        <p className="es-note">The alarm, a pet's vet, a bill nobody else knows about. No passwords: this gets printed.</p>
        <textarea id="es-papers" className="text-input es-papers" rows={3} value={plan.papers} onChange={(e) => setPlan(update, { papers: e.target.value })} />
        <a className="btn" href={next}>
          Go on to the guide
        </a>
      </section>
    </>
  );
}

/** The same answers, to read: the three that matter most on screen, and all of them on paper. */
export function StartCard({ view, doc }: Pick<PlanProps, "view" | "doc">) {
  const { s, plan, design } = view;
  const groups = startAsks(s, doc.estate, design);
  const says = (a: StartAsk) => [plan.start[a.id]?.what, plan.start[a.id]?.phone].map((x) => x?.trim()).filter(Boolean).join(", ");
  const short: Record<string, string> = { call: "Call first", attorney: "Estate attorney", originals: view.trust ? "Original wills and trust" : "Original will" };
  const ready = groups[0].asks.every((a) => answered(a, plan.start));
  return (
    <>
      <dl className="es-start-list">
        {groups.flatMap((g) =>
          g.asks
            // Paper leaves a line to write on for the three that matter most, and nothing for what wasn't answered.
            .filter((a) => g.id === "first" || answered(a, plan.start))
            .map((a) => (
              <div key={a.id} className={g.id === "first" ? undefined : "es-print-only"}>
                <dt>{short[a.id] ?? cap(a.label)}{a.kind === "phone" && `. ${a.why.replace(/\.$/, "")}`}</dt>
                <dd data-empty={!answered(a, plan.start)}>{says(a) || <span className="no-print">Not filled in yet</span>}</dd>
              </div>
            )),
        )}
        {plan.papers.trim() && (
          <div className="es-print-only">
            <dt>Also</dt>
            <dd>{plan.papers}</dd>
          </div>
        )}
      </dl>
      <a className="link no-print" href="#/after/start">
        {ready ? "See all, or change them" : "Fill these in"}
      </a>
    </>
  );
}
