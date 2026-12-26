import { LETTER_ADVICE, letterTopics, type LetterTopic } from "@kumiren/engine/estateNext";
import { dayOf } from "@kumiren/engine/estateSteps";
import { Check, Plus } from "lucide-react";
import { useRef } from "react";
import { listed } from "./model";
import { Head, NextPage, PrintIt } from "./parts";
import { setPlan, setStep, type PlanProps } from "./view";

/** The letter, all of it in their own words, beside what to think about while writing it. */
export function Letter(props: PlanProps) {
  const { view, update, doc } = props;
  const { s, plan, design, blocked } = view;
  const box = useRef<HTMLTextAreaElement>(null);
  const people = s.heirs.filter((h) => !h.charity).map((h) => h.name);
  const topics = letterTopics(s, doc.estate, blocked ? null : design);
  const finished = plan.steps.letter?.seen !== undefined;
  const add = (t: LetterTopic) => {
    const letter = `${plan.letter.trimEnd()}${plan.letter.trim() ? "\n\n" : ""}${t.start}`;
    setPlan(update, { letter }, "Added a first line to your letter");
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(letter.length, letter.length);
    });
  };
  return (
    <div className="stack">
      <div className="no-print">
        <Head title="Family letter" action={plan.letter.trim() ? <PrintIt /> : undefined}>The part they'll keep. Nobody else can write it, and it doesn't have to be long.</Head>
      </div>
      <div className="es-split">
        <section className="sec es-letter" aria-label="Your letter">
          <label className="es-letter__to" htmlFor="es-letter">
            To {people.length ? listed(people) : "our family"},
          </label>
          <textarea id="es-letter" ref={box} className="text-input own-words es-letter__box" rows={16} value={plan.letter} placeholder={"Begin anywhere. If the first line is hard, choose something to write about and we'll give you one to change."} onChange={(e) => setPlan(update, { letter: e.target.value })} />
          <p className="es-letter__print">{plan.letter}</p>
          <p className="es-letter__from">{listed(s.people.map((p) => p.name))}</p>
          <div className="es-foot-row no-print">
            {plan.letter.trim() !== "" && (
              <button type="button" className={finished ? "btn btn--line" : "btn"} onClick={() => setStep(update, "letter", { seen: finished ? undefined : dayOf(props.today) })}>
                {finished ? "Keep working on it" : "It's finished for now"}
              </button>
            )}
          </div>
        </section>
        <div className="stack no-print">
          <section className="sec" aria-label="Why it matters">
            <h2 className="sec__title">Why it matters</h2>
            <p>{LETTER_ADVICE.why}</p>
          </section>
          <section className="sec" aria-label="Things to write about">
            <h2 className="sec__title">Things to write about</h2>
            <p className="es-note">From your own plan. Choose the ones that matter to you. Each gives you a first line to change.</p>
            <ul className="es-rows">
              {topics.map((t) => {
                const used = plan.letter.includes(t.start.trim());
                return (
                  <li key={t.id} className="es-topic">
                    <div>
                      <b>{t.title}</b>
                      <p>{t.think}</p>
                    </div>
                    {used ? (
                      <span className="es-topic__in">
                        <Check size={15} strokeWidth={2.6} aria-hidden /> Added
                      </span>
                    ) : (
                      <button type="button" className="btn btn--line btn--sm" aria-label={`Add a first line: ${t.title}`} onClick={() => add(t)}>
                        <Plus size={15} strokeWidth={2.2} aria-hidden /> Add
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="sec" aria-label="How to write it">
            <h2 className="sec__title">How to write it</h2>
            <ul className="es-bullets">
              {LETTER_ADVICE.how.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <h3 className="es-sub">Leave out</h3>
            <ul className="es-bullets">
              {LETTER_ADVICE.avoid.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {finished && <NextPage {...props} from="letter" />}
    </div>
  );
}
