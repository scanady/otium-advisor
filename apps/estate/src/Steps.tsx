import { confirmed, dated, dayOf, isLate, stepsFor, type Step } from "@kumiren/engine/estateSteps";
import { dateShort } from "@kumiren/engine/format";
import { Field } from "@kumiren/ui/fields";
import { Fold } from "@kumiren/ui/Fold";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { named, PAGES } from "./pages";
import { Warn } from "./parts";
import { setStep, type PlanProps } from "./view";

const day = (iso: string) => dateShort(new Date(`${iso}T12:00`));

/** A link says where it goes: the page's name in the menu. */
const opens = (at: string, trust: boolean) => {
  const page = PAGES.find((p) => p.id === at.replace(/^#\//, "").split("/")[0]);
  return page ? `Go to ${named(page, trust)}` : "Open it";
};

/** Where a step stands, in a word or two; nothing while it is simply next. */
function Standing({ step, today }: { step: Step; today: string }) {
  if (step.state === "done") return <span className="tag tag--ok">Done</span>;
  if (step.state === "check") return <span className="tag tag--now">Look again</span>;
  if (step.state === "asked") return isLate(step, today) ? <span className="tag tag--now">No answer yet</span> : <span className="tag">Waiting to hear</span>;
  if (isLate(step, today)) return <span className="tag tag--now">Late</span>;
  return null;
}

/** What to do, in order, and what shows it is done. */
const How = ({ step }: { step: Step }) => (
  <>
    <ol className="es-step__how">
      {step.how.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ol>
    <p className="es-step__proof">
      <b>Done when:</b> {step.proof}
    </p>
  </>
);

function Body({ step, props, today, next }: { step: Step; props: PlanProps; today: string; next: () => void }) {
  const { view, doc, update } = props;
  const { s, design, trust } = view;
  const { people } = doc.household;
  /** Nothing on record yet for a form whose wording only the attorney can give. */
  const unread = step.id.startsWith("move-") && step.facts !== undefined && !step.record && !(doc.estate.routes[step.id.slice(5)]?.first.length);
  /** It has to be sent before anything can come back: that is the button to press now. */
  const first = step.sent !== undefined && step.state === "open";
  return (
    <div className="item__body es-step">
      {step.note && step.state === "check" && (
        <p>
          <Warn>{step.note}</Warn>
        </p>
      )}
      <p className="es-step__why">{step.why}</p>
      <How step={step} />
      {step.state !== "done" && (
        <div className="es-facts">
          {people.length > 1 && (
            <Field label="Who does it">
              <select value={step.who} onChange={(e) => setStep(update, step.id, { who: e.target.value })}>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {view.name(p.id)}
                  </option>
                ))}
                <option value="both">Both of you</option>
              </select>
            </Field>
          )}
          <Field label="By when">
            <input type="date" className="text-input" value={step.by ?? ""} onChange={(e) => setStep(update, step.id, { by: e.target.value || undefined })} />
          </Field>
        </div>
      )}
      {step.state === "wait" ? (
        <p className="es-note">{step.note}, you can finish this one.</p>
      ) : step.state === "done" ? (
        step.seen !== null && !step.record ? (
          <div className="es-foot-row">
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => setStep(update, step.id, { seen: undefined })}>
              Open it again
            </button>
          </div>
        ) : (
          (step.facts ?? step.at) && (
            <p>
              <a className="link" href={step.facts ?? step.at}>
                See what's on record
              </a>
            </p>
          )
        )
      ) : (
        <div className="es-foot-row">
          {step.there || unread ? (
            <a className="btn" href={unread ? step.facts : step.at}>
              {unread ? "Say what the form names" : opens(step.at!, trust)}
            </a>
          ) : (
            <>
              {first && (
                <button type="button" className="btn" onClick={() => setStep(update, step.id, { asked: today, seen: undefined }, `Waiting to hear: ${step.text}`)}>
                  {step.sent}
                </button>
              )}
              <button
                type="button"
                className={first ? "btn btn--line" : "btn"}
                onClick={() => {
                  update((d) => ({ ...d, estate: confirmed(d.estate, step, today, s, design) }), { undo: `Done, and on record: ${step.text}` });
                  next();
                }}
              >
                {step.did}: mark it done
              </button>
            </>
          )}
          {!step.there && step.at && (
            <a className="link" href={step.at}>
              {opens(step.at, trust)}
            </a>
          )}
          {step.facts && step.record && (
            <a className="link" href={step.facts}>
              It says something else
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** Everything to do, each with who, by when, how, and what proves it. Confirming one puts it on record. */
export function Steps(props: PlanProps & { open: string | null }) {
  const { view, doc, update, open } = props;
  const { s, design } = view;
  const today = dayOf(props.today);
  const groups = stepsFor(s, doc.household, doc.estate, design, props.today);
  const all = groups.flatMap((g) => g.steps);
  const ready = (list: Step[]) => list.find((x) => x.state === "open" || x.state === "check")?.id ?? null;
  const [at, setAt] = useState<string | null>(() => open ?? ready(all));
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    setAt(open);
    list.current?.querySelector(`[data-step="${CSS.escape(open)}"]`)?.scrollIntoView({ block: "center" });
  }, [open]);
  const count = (state: Step["state"]) => all.filter((x) => x.state === state).length;
  const done = count("done");
  const who = (x: Step) => (x.who === "both" ? "Both of you" : doc.household.people.length > 1 ? view.name(x.who) : "");
  const late = all.filter((x) => isLate(x, today) && x.state !== "asked").length;
  const undated = all.some((x) => x.by === null && x.state !== "done");
  /** After one is confirmed the next one that can be done opens, and takes the focus. */
  const goOn = (from: string) => {
    const i = all.findIndex((x) => x.id === from);
    const id = ready([...all.slice(i + 1), ...all.slice(0, i)]);
    setAt(id);
    if (id) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"] .item__head`)?.focus());
  };
  const row = (x: Step) => {
              const isOpen = at === x.id;
              const when = x.state === "done" ? (x.seen ? day(x.seen) : "") : x.state === "wait" ? x.note! : x.state === "asked" ? `Sent ${day(x.asked!)}` : x.by ? `By ${day(x.by)}` : `Suggested: by ${day(x.suggested)}`;
              return (
                <div key={x.id} data-step={x.id}>
                  <button type="button" className="item__head" aria-expanded={isOpen} onClick={() => setAt(isOpen ? null : x.id)}>
                    <span className="item__name">
                      <b>
                        {x.text} <Standing step={x} today={today} />
                      </b>
                    </span>
                    <span className="item__value es-step__when">
                      {x.state !== "done" && who(x) && <span>{who(x)}</span>}
                      {when && <small>{when}</small>}
                    </span>
                    <ChevronDown size={18} aria-hidden />
                  </button>
                  {isOpen && <Body step={x} props={props} today={today} next={() => goOn(x.id)} />}
                  {!isOpen && x.state !== "done" && (
                    <div className="es-step es-step--print">
                      <How step={x} />
                    </div>
                  )}
                </div>
              );
  };
  return (
    <section className="sec" aria-label="What to do" ref={list}>
      <p>
        <b>{done === all.length ? "All done, and on record." : `${done} of ${all.length} done.`}</b>
        {count("asked") > 0 && ` ${count("asked")} waiting to hear back.`}
        {late > 0 && ` ${late} late.`}
        {count("check") > 0 && ` ${count("check")} to look at again.`}
        {done < all.length && " A step is done when you've seen the proof, not when it's sent."}
      </p>
      {undated && (
        <p className="es-offer no-print">
          <button type="button" className="btn btn--line btn--sm" onClick={() => update((d) => ({ ...d, estate: dated(d.estate, groups) }), { undo: "Kept the suggested days" })}>
            Keep the suggested days
          </button>
          <span>About four months in all. You can change any of them, and days you've set stay.</span>
        </p>
      )}
      {groups.map((g) => (
        <div key={g.title} className="es-todos">
          <h2 className="es-block__title">{g.title}</h2>
          {g.note && g.steps.some((x) => x.state !== "done") && (
            <p>
              <Warn>{g.note}</Warn>
            </p>
          )}
          <div className="items">
            {g.steps.filter((x) => x.state !== "done").map(row)}
            {g.steps.some((x) => x.state === "done") && (
              <Fold label="Done" note={String(g.steps.filter((x) => x.state === "done").length)} open={g.steps.some((x) => x.id === open && x.state === "done")}>
                <div className="items">{g.steps.filter((x) => x.state === "done").map(row)}</div>
              </Fold>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
