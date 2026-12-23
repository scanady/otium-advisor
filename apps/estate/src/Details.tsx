import { answered, startAsks, type StartAsk } from "@kumiren/engine/estateAfter";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Head } from "./parts";
import { cap, setPlan, type PlanProps } from "./view";

type Props = Pick<PlanProps, "view" | "doc">;
const saysOf = ({ view }: Props, a: StartAsk) => [view.plan.start[a.id]?.what, view.plan.start[a.id]?.phone].map((x) => x?.trim()).filter(Boolean).join(", ");
const ELSE = "else";

/** Who to call and where things are: one question open at a time, the rest a line or a button. */
export function Details(props: PlanProps) {
  const { view, doc, update } = props;
  const { s, plan, design } = view;
  const groups = startAsks(s, doc.estate, design);
  const [first, ...more] = groups;
  const unanswered = (but?: string) => first.asks.find((a) => a.id !== but && !answered(a, plan.start))?.id ?? null;
  const [open, setOpen] = useState<string | null>(() => unanswered());
  const set = (id: string, patch: { what?: string; phone?: string }) =>
    update((d) => {
      const { [id]: was, ...rest } = d.estate.plan.start;
      const now = { ...(was ?? { what: "", phone: "" }), ...patch };
      return { ...d, estate: { ...d.estate, plan: { ...d.estate.plan, start: now.what || now.phone ? { ...rest, [id]: now } : rest } } };
    });
  // One essential leads to the next; anything else just closes.
  const close = (id: string) => setOpen(first.asks.some((a) => a.id === id) ? unanswered(id) : null);
  const field = (a: StartAsk, part: "what" | "phone", focus: boolean) => (
    <input
      type={part === "phone" ? "tel" : "text"}
      className="text-input"
      autoComplete="off"
      autoFocus={focus}
      aria-label={`${a.label}${a.kind === "place" ? "" : part === "phone" ? ": phone" : ": name"}`}
      placeholder={part === "phone" ? "Phone" : a.kind === "place" ? `Such as: ${a.example}` : a.example}
      value={plan.start[a.id]?.[part] ?? ""}
      onChange={(e) => set(a.id, { [part]: e.target.value })}
    />
  );
  const question = (a: StartAsk) => (
    <form className="es-ask" onSubmit={(e) => { e.preventDefault(); close(a.id); }}>
      <b>{a.label}</b>
      <p className="es-note">{a.why}</p>
      <div className="es-ask__fields" data-kind={a.kind}>
        {a.kind !== "phone" && field(a, "what", true)}
        {a.kind !== "place" && field(a, "phone", a.kind === "phone")}
      </div>
      <button type="submit" className="btn btn--line btn--sm">
        Done
      </button>
    </form>
  );
  const line = (a: StartAsk) => (
    <li key={a.id}>
      {open === a.id ? (
        question(a)
      ) : (
        <button type="button" className="es-line" onClick={() => setOpen(a.id)}>
          <span>{a.short}</span>
          <b data-empty={!answered(a, plan.start)}>{saysOf(props, a) || "Add"}</b>
        </button>
      )}
    </li>
  );
  const other = plan.papers.trim() !== "";
  const chip = (id: string, label: string) => (
    <button key={id} type="button" className="es-chip" onClick={() => setOpen(id)}>
      <Plus size={14} strokeWidth={2.4} aria-hidden /> {label}
    </button>
  );
  return (
    <div className="stack">
      <Head title="Important details">Who to call and where things are, for the day someone has to manage without you. No passwords: this gets printed.</Head>
      <section className="sec es-details" aria-label={first.title}>
        <h2 className="sec__title">{first.title}</h2>
        <ul className="es-lines">{first.asks.map(line)}</ul>
      </section>
      <section className="sec es-details" aria-label="Add more when you can">
        <h2 className="sec__title">Add more when you can</h2>
        <p className="es-note">Any order, a few words each. Skip what you don't have.</p>
        {more.map((g) => {
          // An answer stays a line; a question not yet asked for is only a button.
          const shown = g.asks.filter((a) => open === a.id || saysOf(props, a) !== "");
          const last = g === more.at(-1);
          return (
            <div key={g.id} className="es-details__group">
              <h3 className="es-sub">{g.title}</h3>
              {(shown.length > 0 || (last && (other || open === ELSE))) && (
                <ul className="es-lines">
                  {shown.map(line)}
                  {last && open === ELSE && (
                    <li>
                      <form className="es-ask" onSubmit={(e) => { e.preventDefault(); setOpen(null); }}>
                        <label htmlFor="es-papers">
                          <b>Anything else they'd need to know?</b>
                        </label>
                        <p className="es-note">The alarm, a pet's vet, a bill nobody else knows about.</p>
                        <textarea id="es-papers" autoFocus className="text-input es-papers" rows={3} value={plan.papers} onChange={(e) => setPlan(update, { papers: e.target.value })} />
                        <button type="submit" className="btn btn--line btn--sm">
                          Done
                        </button>
                      </form>
                    </li>
                  )}
                  {last && other && open !== ELSE && (
                    <li>
                      <button type="button" className="es-line" onClick={() => setOpen(ELSE)}>
                        <span>Also</span>
                        <b>{plan.papers}</b>
                      </button>
                    </li>
                  )}
                </ul>
              )}
              <div className="es-chips">
                {g.asks.filter((a) => !shown.includes(a)).map((a) => chip(a.id, a.short))}
                {last && !other && open !== ELSE && chip(ELSE, "Something else")}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

/** The same answers beside the guide: the three that matter most on screen, and all of them on paper. */
export function DetailsCard(props: Props) {
  const { view, doc } = props;
  const { s, plan, design } = view;
  const groups = startAsks(s, doc.estate, design);
  return (
    <>
      <dl className="es-start-list">
        {groups.flatMap((g) =>
          g.asks
            // Paper leaves a line to write on for the three that matter most, and nothing for what wasn't answered.
            .filter((a) => g.id === "first" || answered(a, plan.start))
            .map((a) => (
              <div key={a.id} className={g.id === "first" ? undefined : "es-print-only"}>
                <dt>{a.short}{a.kind === "phone" && `. ${cap(a.why.replace(/\.$/, ""))}`}</dt>
                <dd data-empty={!answered(a, plan.start)}>{saysOf(props, a) || <span className="no-print">Not added yet</span>}</dd>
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
      <a className="link no-print" href="#/details">
        {groups[0].asks.every((a) => answered(a, plan.start)) ? "See or change them" : "Add them"}
      </a>
    </>
  );
}
