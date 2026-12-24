import type { AgendaItem } from "../../decide/agenda";
import { Fold } from "@kumiren/ui/Fold";
import { ADVISORS } from "../../guidance";
import { AdvisorChip } from "./shared";

/**
 * Who can help with an item and what to bring them: the questions to tick off as the answers come
 * (kept on this machine), and how to find the right person. Marked for someone, it says so.
 */
export function Questions({ item, checked, onToggle, people }: { item: AgendaItem; checked: Record<string, boolean>; onToggle: (key: string) => void; people?: readonly unknown[] }) {
  const who = item.asked ?? item.advisor;
  const info = ADVISORS[who];
  const together = who === "you";
  if (!item.questions.length && together) return null;
  const done = item.questions.filter((_, i) => checked[`${item.id}:${i}`]).length;
  return (
    <section className="gd-help" aria-label="Who can help">
      <div className="gd-help__who">
        <AdvisorChip who={who} people={people} />
        <span>
          <b>{item.asked ? `Marked for your ${info.title.toLowerCase()}` : together ? "Talk it over" : `Who can help: ${info.title}`}</b>
          <small>{info.role}</small>
        </span>
      </div>
      {item.questions.length > 0 && (
        <fieldset className="gd-questions">
          <legend className="gd-h">
            {together ? "To ask each other" : "Questions to bring"}
            <small>
              {done}/{item.questions.length}
            </small>
          </legend>
          {item.questions.map((q, i) => {
            const key = `${item.id}:${i}`;
            return (
              <label key={key} className={`gd-q${checked[key] ? " is-done" : ""}`}>
                <input type="checkbox" checked={!!checked[key]} onChange={() => onToggle(key)} />
                <span>{q}</span>
              </label>
            );
          })}
        </fieldset>
      )}
      {item.questions.length > 0 && (
        <a className="link gd-help__all" href="#/decide/questions">
          See all questions
        </a>
      )}
      {!together && (
        <Fold className="gd-find" small label="How to find one">
          <p className="note">{info.find}</p>
        </Fold>
      )}
    </section>
  );
}
