import { answered, startAsks, type StartAsk } from "@kumiren/engine/estateAfter";
import { dateLong } from "@kumiren/engine/format";
import { Field } from "@kumiren/ui/fields";
import { useEffect, useRef, useState } from "react";
import { listed } from "./model";
import { Entry, PrintIt, Warn } from "./parts";
import { cap, setPlan, type PlanProps } from "./view";

type Props = Pick<PlanProps, "view" | "doc">;
/** The open question at the end of the list, kept apart from the rest. */
const NOTE: StartAsk = { id: "else", short: "Anything else", label: "Anything else they'd need to know?", why: "The alarm, a pet's vet, a bill nobody else knows about.", kind: "place", example: "", first: false };
const saidOf = ({ view: { plan } }: Props, a: StartAsk) => {
  const at = plan.start[a.id];
  return a.id === NOTE.id ? { what: plan.papers.trim(), phone: "" } : { what: at?.what.trim() ?? "", phone: at?.phone.trim() ?? "" };
};

/** The page their family would work from, filled in where it stands: every line keeps its place, and one opens at a time. */
export function Details(props: PlanProps & { at: string | null }) {
  const { view, doc, update, today, at } = props;
  const { s, plan, design } = view;
  const list = useRef<HTMLDivElement>(null);
  const groups = startAsks(s, doc.estate, design).map((g) => (g.id === "papers" ? { ...g, asks: [...g.asks, NOTE] } : g));
  const all = groups.flatMap((g) => g.asks);
  const has = (a: StartAsk) => (a.id === NOTE.id ? plan.papers.trim() !== "" : answered(a, plan.start));
  const [open, setOpen] = useState<string | null>(() => all.find((a) => a.id === at)?.id ?? null);
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(".es-entry__body :is(input, textarea)")?.focus();
  }, [open]);
  // An address that names one opens it, from wherever they are.
  useEffect(() => {
    if (at !== null) setOpen(at);
  }, [at]);
  const missing = all.find((a) => a.first && !has(a));
  /** What to ask after this one: the rest of what matters most, then down the page. */
  const after = (a: StartAsk) => all.find((x) => x.first && x.id !== a.id && !has(x)) ?? all.slice(all.indexOf(a) + 1).find((x) => !has(x));
  const close = (id: string) => {
    setOpen(null);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-ask="${CSS.escape(id)}"] .es-entry__head`)?.focus());
  };
  const set = (id: string, patch: { what?: string; phone?: string }) =>
    update((d) => {
      const { [id]: was, ...rest } = d.estate.plan.start;
      const now = { ...(was ?? { what: "", phone: "" }), ...patch };
      return { ...d, estate: { ...d.estate, plan: { ...d.estate.plan, start: now.what || now.phone ? { ...rest, [id]: now } : rest } } };
    });
  const input = (a: StartAsk, part: "what" | "phone") => (
    <input type={part === "phone" ? "tel" : "text"} className="text-input" autoComplete="off" placeholder={part === "what" ? a.example : undefined} value={plan.start[a.id]?.[part] ?? ""} onChange={(e) => set(a.id, { [part]: e.target.value })} />
  );
  return (
    <div className="stack">
      <header className="page-head es-head">
        <div>
          <h1>Important details</h1>
          <p className="no-print">One page your family can work from. No passwords: it gets printed.</p>
          <p className="es-print-only">
            {listed(s.people.map((p) => p.name))}. Printed {dateLong(today)}.
          </p>
        </div>
        <div className="es-head__do">
          {open === null && missing && (
            <button type="button" className="btn no-print" onClick={() => setOpen(missing.id)}>
              Add {missing.short.charAt(0).toLowerCase() + missing.short.slice(1)}
            </button>
          )}
          <PrintIt />
        </div>
      </header>
      <div className="es-sheet" ref={list}>
        {groups.map((g) => (
          <section key={g.id} className="sec" aria-label={g.title}>
            <h2 className="sec__title">{g.title}</h2>
            <ul className="es-entries">
              {g.asks.map((a) => {
                const isOpen = open === a.id;
                const said = saidOf(props, a);
                const next = isOpen ? after(a) : undefined;
                return (
                  <Entry
                    key={a.id}
                    id={a.id}
                    label={a.short}
                    title={a.label}
                    has={has(a)}
                    first={a.first}
                    open={isOpen}
                    next={next && { short: next.short, go: () => setOpen(next.id) }}
                    onOpen={() => setOpen(a.id)}
                    onClose={() => close(a.id)}
                    said={
                      <>
                        {said.what && <b>{said.what}</b>}
                        {said.phone && <span>{said.phone}</span>}
                        {a.kind === "phone" && said.phone && <span className="es-print-only">{a.why}</span>}
                      </>
                    }
                  >
                    <p className="es-note">{a.why}</p>
                    <div className="es-entry__fields">
                      {a.id === NOTE.id ? (
                        <Field label="What they should know">
                          <textarea className="text-input es-papers" rows={3} value={plan.papers} onChange={(e) => setPlan(update, { papers: e.target.value })} />
                        </Field>
                      ) : (
                        <>
                          {a.kind !== "phone" && <Field label={a.kind === "place" ? "Where" : "Name"}>{input(a, "what")}</Field>}
                          {a.kind !== "place" && <Field label="Phone">{input(a, "phone")}</Field>}
                        </>
                      )}
                    </div>
                  </Entry>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** The same answers beside the guide: what matters most on screen, and all of them on paper. */
export function DetailsCard({ also = [], ...props }: Props & { /** Others this guide sends them for, shown on screen too. */ also?: string[] }) {
  const { view, doc } = props;
  const { plan, s, design } = view;
  const all = startAsks(s, doc.estate, design).flatMap((g) => g.asks);
  const text = (a: StartAsk) => Object.values(saidOf(props, a)).filter(Boolean).join(", ");
  const shown = all.filter((a) => a.first || also.includes(a.id));
  const blank = shown.filter((a) => !answered(a, plan.start));
  return (
    <>
      {blank.length > 0 && (
        <p className="no-print">
          <Warn>{blank.length === 1 ? "One of these is blank." : `${blank.length} of these are blank.`}</Warn>
        </p>
      )}
      <dl className="es-start-list">
        {[...shown, ...all.filter((a) => !shown.includes(a) && answered(a, plan.start)), ...(plan.papers.trim() ? [NOTE] : [])].map((a) => (
          // Paper leaves a line to write on for what matters most, and nothing for what wasn't answered.
          <div key={a.id} className={shown.includes(a) ? undefined : "es-print-only"}>
            <dt>
              {a.short}
              {a.kind === "phone" && `. ${cap(a.why.replace(/\.$/, ""))}`}
            </dt>
            <dd data-empty={!text(a)}>{text(a) || <span className="no-print">Not added yet</span>}</dd>
          </div>
        ))}
      </dl>
      <a className="link no-print" href={blank[0] ? `#/details/${blank[0].id}` : "#/details"}>
        {blank[0] ? `Add ${blank[0].kind === "phone" ? `${blank[0].short}'s number` : blank[0].short.charAt(0).toLowerCase() + blank[0].short.slice(1)}` : "See or change them"}
      </a>
    </>
  );
}
