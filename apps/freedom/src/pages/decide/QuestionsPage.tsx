import { ChevronRight, Printer } from "lucide-react";
import { useState } from "react";
import { advisorTitle, ADVISOR_ORDER } from "../../guidance";
import type { Agenda } from "../../decide/agenda";
import { answerers, questionsBySubject } from "../../decide/questions";
import type { Advisor } from "@kumiren/engine";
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
  const people = answerers(agenda, ADVISOR_ORDER);
  const total = people.reduce((n, p) => n + p.count, 0);
  const groups = questionsBySubject(agenda, who);
  const shown = groups.reduce((n, g) => n + g.asks.length, 0);

  return (
    <div className="qp">
      <div className="qp-controls no-print">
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
        groups.map((g) => {
          const asked = g.asks.filter((a) => checked[a.key]).length;
          return (
            <section key={g.id} className="sec qp-subject" aria-labelledby={`qp-${g.id}`}>
              <div className="sec__head">
                <h2 className="sec__title" id={`qp-${g.id}`}>
                  {g.title}
                </h2>
                <span className="sec__aside">
                  {asked} of {g.asks.length} asked
                </span>
              </div>
              <ul className="qp-list">
                {g.asks.map((a) => (
                  <li key={a.key} className="qp-q">
                    <label className={`qp-q__main${checked[a.key] ? " is-done" : ""}`}>
                      <input type="checkbox" checked={!!checked[a.key]} onChange={() => toggle(a.key)} />
                      <span>{a.text}</span>
                    </label>
                    <p className="qp-q__meta">
                      <AdvisorChip who={a.who} size={24} people={household} />
                      <span>{whoLabel(a.who)}</span>
                      <a className="link" href={`#/decide/${a.item.id}`}>
                        From: {a.item.label} <ChevronRight size={13} aria-hidden />
                      </a>
                    </p>
                    <input
                      type="text"
                      className="text-input qp-q__note no-print"
                      placeholder="What they said (optional)"
                      aria-label={`What they said: ${a.text}`}
                      value={notes[a.key] ?? ""}
                      onChange={(e) => setNote(a.key, e.target.value)}
                    />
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
