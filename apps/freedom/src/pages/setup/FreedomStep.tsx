import { useRef } from "react";
import { Avatar } from "@kumiren/ui/Avatar";
import { CharCount } from "../../components/fields";
import { RetirementDates } from "../../components/RetirementDates";
import { nameOf } from "@kumiren/engine/people";
import { type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";

const VISION_MAX = 2000;

const PROMPTS = [
  { label: "Where are you?", phrase: "I wake up in " },
  { label: "Who's there?", phrase: "The people around me are " },
  { label: "What does a Tuesday look like?", phrase: "A regular Tuesday looks like " },
];

export function FreedomStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const refs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const { people } = plan;
  const couple = people.length > 1;
  const setVision = (i: number, vision: string) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, vision } : q)) }));
  const insert = (i: number, phrase: string) => {
    const base = people[i].vision.trimEnd();
    const next = base ? `${base} ${phrase}` : phrase;
    setVision(i, next);
    requestAnimationFrame(() => {
      const el = refs.current[i];
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
    });
  };

  /** A starter left on its own isn't the household's words: leaving the box drops it. */
  const dropBareStarters = (i: number) => {
    const text = people[i].vision;
    if (!text) return;
    const rest = PROMPTS.reduce((t, pr) => t.split(pr.phrase.trim()).join(""), text);
    if (rest.trim() === "") setVision(i, "");
  };

  return (
    <>
      <div className="person-cards">
        {people.map((person, i) => (
          <div key={i} className="person-card su-vision">
            <label className="person-card__head" htmlFor={`su-vision-${i}`}>
              <Avatar index={i} name={person.name} size={40} />
              <span className="person-card__name">{couple ? `${nameOf(person, i)}'s freedom` : "Your freedom"}</span>
            </label>
            <textarea
              id={`su-vision-${i}`}
              className="own-words"
              ref={(el) => {
                refs.current[i] = el;
              }}
              rows={5}
              maxLength={VISION_MAX}
              value={person.vision}
              placeholder="Where are you? Who's there? What does an ordinary day feel like?"
              onChange={(e) => setVision(i, e.target.value)}
              onBlur={() => dropBareStarters(i)}
            />
            <CharCount value={person.vision} max={VISION_MAX} />
            <div className="su-chips" role="group" aria-label={`Prompts for ${nameOf(person, i)}`}>
              {PROMPTS.map((pr) => (
                <button key={pr.label} type="button" className="su-chip" onClick={() => insert(i, pr.phrase)}>
                  {pr.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {couple && <p className="note">Write these separately, then read them to each other. The differences are the useful part.</p>}

      <div className="su-group su-when">
        <h3 className="su-h3">{couple ? "When does each of you stop working?" : "When do you stop working?"}</h3>
        <RetirementDates plan={plan} update={update} />
      </div>
    </>
  );
}
