import { ChevronDown, Printer } from "lucide-react";
import { useState } from "react";
import { advisorTitle, ADVISOR_ORDER } from "../../guidance";
import type { Agenda } from "../../decide/agenda";
import { answerers, questionsBySubject } from "../../decide/questions";
import type { Advisor } from "@kumiren/engine";
import { usePhone } from "../../components/PhoneFold";
import { AdvisorChip } from "./shared";
import { useNotes, useTicks } from "./ticks";
import "./QuestionsPage.css";

const WHO: Record<Exclude<Advisor, "you">, string> = { planner: "Fee-only planner", tax: "Tax advisor", estate: "Estate attorney", insurance: "Insurance broker" };

/**
 * Every question to bring, grouped by what it is about. Each says who usually answers it, which is
 * only a tag: narrowing to one person doesn't regroup. Ticks and notes stay in this browser; Print
 * prints what is on screen.
 */
export function QuestionsPage({ agenda, household }: { agenda: Agenda; household: readonly unknown[] }) {
  const whoLabel = (a: Advisor) => (a === "you" ? advisorTitle(a, household) : WHO[a]);
  const [who, setWho] = useState<Advisor | null>(null);
  const [checked, toggle] = useTicks();
  const [notes, setNote] = useNotes();
  // A phone opens the first subject and lists the rest; a wide screen shows them all. A note's box waits until it is asked for.
  const phone = usePhone();
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [writing, setWriting] = useState<string | null>(null);
  const people = answerers(agenda, ADVISOR_ORDER);
  const total = people.reduce((n, p) => n + p.count, 0);
  const groups = questionsBySubject(agenda, who);
  const shown = groups.reduce((n, g) => n + g.asks.length, 0);

  return (
    <div className="qp">
      <div className="qp-controls no-print">
        {phone ? (
          <select className="qp-who" aria-label="Who's answering" value={who ?? ""} onChange={(e) => setWho((e.target.value || null) as Advisor | null)}>
            <option value="">Everyone's questions ({total})</option>
            {people.map((p) => (
              <option key={p.who} value={p.who}>
                {whoLabel(p.who)} ({p.count})
              </option>
            ))}
          </select>
        ) : (
        <div className="qp-filter" role="group" aria-label="Who's answering">
          <span className="qp-filter__label">Who's answering</span>
          <button type="button" className="qp-chip" aria-pressed={who === null} onClick={() => setWho(null)}>
            All <span>{total}</span>
          </button>
          {people.map((p) => (
            <button key={p.who} type="button" className="qp-chip" aria-pressed={who === p.who} onClick={() => setWho(p.who)}>
              <AdvisorChip who={p.who} size={24} people={household} />
              {whoLabel(p.who)}
              <span>{p.count}</span>
            </button>
          ))}
        </div>
        )}
        <button type="button" className="btn btn--line btn--sm" onClick={() => window.print()} disabled={shown === 0}>
          <Printer size={14} strokeWidth={1.75} aria-hidden /> Print
        </button>
      </div>

      <header className="qp-printhead">
        <h1>Questions to ask</h1>
        <p>
          {who ? `For ${whoLabel(who).toLowerCase()}` : "For everyone who can help"} · {shown} {shown === 1 ? "question" : "questions"}
        </p>
      </header>

      {groups.length === 0 ? (
        <p className="comment no-print">Nothing on the agenda has questions to bring{who ? " for them" : ""} yet.</p>
      ) : (
        groups.map((g, at) => {
          const isOpen = toggled[g.id] ?? (!phone || at === 0 || who !== null);
          const asked = g.asks.filter((a) => checked[a.key]).length;
          return (
            <section key={g.id} className="sec qp-subject" data-open={isOpen} aria-labelledby={`qp-${g.id}`}>
              <h2 className="qp-subject__h" id={`qp-${g.id}`}>
                <button type="button" className="qp-subject__head" aria-expanded={isOpen} aria-controls={`qp-list-${g.id}`} onClick={() => setToggled((t) => ({ ...t, [g.id]: !isOpen }))}>
                  <span className="sec__title">{g.title}</span>
                  <small>
                    {asked} of {g.asks.length} asked
                  </small>
                  <ChevronDown size={18} aria-hidden className="no-print" />
                </button>
              </h2>
              <ul className="qp-list" id={`qp-list-${g.id}`}>
                {g.asks.map((a) => (
                  <li key={a.key} className="qp-q">
                    <label className={`qp-q__main${checked[a.key] ? " is-done" : ""}`}>
                      <input type="checkbox" checked={!!checked[a.key]} onChange={() => toggle(a.key)} />
                      <span>{a.text}</span>
                    </label>
                    <p className="qp-q__meta">
                      <span>{whoLabel(a.who)}</span>
                      <a className="link" href={`#/decide/${a.item.id}`}>
                        In Decide: {a.item.label}
                      </a>
                      {!notes[a.key] && writing !== a.key && (
                        <button type="button" className="link no-print" aria-label={`Write what they said: ${a.text}`} onClick={() => setWriting(a.key)}>
                          Write the answer
                        </button>
                      )}
                    </p>
                    {(notes[a.key] || writing === a.key) && (
                      <input
                        type="text"
                        className="text-input qp-q__note no-print"
                        placeholder={a.who === "you" ? "What you said" : "What they said"}
                        aria-label={`What they said: ${a.text}`}
                        autoFocus={writing === a.key}
                        value={notes[a.key] ?? ""}
                        onChange={(e) => {
                          setWriting(a.key);
                          setNote(a.key, e.target.value);
                        }}
                      />
                    )}
                    {notes[a.key] && <p className="qp-q__said">{notes[a.key]}</p>}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      <p className="note qp-disclaimer">
        This is rule-based guidance drawn from your numbers, not personal financial, tax or legal advice. When you hire help, look for a fee-only fiduciary: someone legally bound to put your interests first and paid by you, not by the products they sell.
      </p>
    </div>
  );
}
