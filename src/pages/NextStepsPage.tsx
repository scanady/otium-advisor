import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import type { Advisor, LeverImpact } from "../engine";
import { ADVISORS, ADVISOR_ORDER, type Recommendation } from "../guidance";
import { money, monthLabelLong, percent, points } from "../format";
import type { PageProps } from "./types";
import "./NextStepsPage.css";

const STORAGE_KEY = "haus-next-checked";

const URGENCY_LABEL: Record<Recommendation["urgency"], string> = { now: "Now", soon: "Before freedom", later: "Worth doing" };

const START_COUNT = 3;

/** The first sentence, enough to say why without the whole case. */
const firstSentence = (text: string) => text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text;

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const word = (n: number) => WORDS[n] ?? String(n);

function loadChecked(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function NextStepsPage({ plan, result, recs, levers, go }: PageProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>(loadChecked);
  const [printing, setPrinting] = useState<Advisor | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
    } catch {
      /* storage unavailable: checks last until the page closes */
    }
  }, [checked]);

  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrinting(null);
  }, [printing]);

  const toggle = (key: string) => setChecked((c) => ({ ...c, [key]: !c[key] }));

  const groups = ADVISOR_ORDER.map((advisor) => ({ advisor, items: recs.filter((r) => r.advisor === advisor) })).filter((g) => g.items.length > 0);
  const yours = recs.filter((r) => r.advisor === "you").length;
  const pros = recs.length - yours;

  const headline =
    recs.length === 0
      ? "Nothing stands out right now. The plan is in good shape as it stands."
      : `${word(recs.length)} ${recs.length === 1 ? "thing" : "things"} would make this plan stronger. ${
          pros === 0
            ? recs.length === 1
              ? "It is yours to decide."
              : "All of them are yours to decide."
            : yours === 0
              ? recs.length === 1
                ? "It is worth paying a professional for."
                : "All of them are worth paying a professional for."
              : `${word(yours)} ${yours === 1 ? "is" : "are"} yours to decide; the rest ${pros === 1 ? "is" : "are"} worth paying a professional for.`
        }`;

  const freedom = monthLabelLong(result.timeline.freedom);
  const facts: [string, string][] = [
    ["Freedom starts", freedom],
    ["Nest egg needed", money(result.requirement.nestEgg)],
    ["Projected at freedom", money(result.projectedAtFreedom)],
    ["Saving now", `${money(plan.savings.monthlyContribution)} a month`],
    ["Chance the money lasts", percent(result.odds.lasts)],
  ];

  const printable = groups.filter((g) => g.advisor !== "you" || g.items.some((r) => r.questions.length > 0));
  const printGroup = printing ? groups.find((g) => g.advisor === printing) : undefined;

  const start = recs.slice(0, START_COUNT);
  const startIds = new Set(start.map((r) => r.id));
  const rest = groups.map((g) => ({ advisor: g.advisor, items: g.items.filter((r) => !startIds.has(r.id)) })).filter((g) => g.items.length > 0);

  const impactOf = (rec: Recommendation) => (rec.leverId ? levers.find((l) => l.lever.id === rec.leverId) : undefined);

  const questionsOf = (rec: Recommendation) =>
    rec.questions.length > 0 && (
      <details className="next__more">
        <summary>
          {rec.advisor === "you" ? "Talk it over" : "Questions to ask"} ({rec.questions.length})
        </summary>
        <fieldset className="next__questions">
          <legend className="sr-only">{rec.advisor === "you" ? "Talk it over" : "Questions to ask"}</legend>
          {rec.questions.map((q, i) => {
            const key = `${rec.id}:${i}`;
            return (
              <label key={key} className={`next__q${checked[key] ? " is-done" : ""}`}>
                <input type="checkbox" checked={!!checked[key]} onChange={() => toggle(key)} />
                <span>{q}</span>
              </label>
            );
          })}
        </fieldset>
      </details>
    );

  const impactLine = (impact: LeverImpact) => (
    <>
      <span className={impact.dFunded > 0.5 ? "em--green" : impact.dFunded < -0.5 ? "em--red" : undefined}>{points(impact.dFunded)} funded</span>
      {Math.abs(impact.dLasts) >= 0.5 && (
        <>
          , <span className={impact.dLasts > 0 ? "em--green" : "em--red"}>{points(impact.dLasts)} chance it lasts</span>
        </>
      )}
    </>
  );

  return (
    <div className={`next${printing ? " next--printing" : ""}`}>
      <header className="next__head no-print">
        <h1 className="answer">{headline}</h1>
        {recs.length > 0 && <p>Each item comes from your own numbers. Tick off the questions as you get answers; the ticks stay on this machine.</p>}
      </header>

      {start.length > 0 && (
        <section className="next__start no-print" aria-labelledby="start">
          <h2 className="sec__title" id="start">
            Start here
          </h2>
          <ol className="next__start-list">
            {start.map((rec) => {
              const impact = impactOf(rec);
              return (
                <li key={rec.id} className="next__card">
                  <span className={`tag tag--${rec.urgency}`}>{URGENCY_LABEL[rec.urgency]}</span>
                  <h3 className="next__card-title">{rec.title}</h3>
                  <p className="next__card-why">{firstSentence(rec.why)}</p>
                  <p className="note next__card-who">
                    <b>Who helps:</b> {ADVISORS[rec.advisor].title}
                  </p>
                  {impact && (
                    <div className="next__try">
                      <p className="comment">
                        <b>Trying this:</b> {impactLine(impact)}.
                      </p>
                      <button type="button" className="btn btn--line btn--sm" onClick={() => go("whatif")}>
                        See it in What if
                      </button>
                    </div>
                  )}
                  {questionsOf(rec)}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {rest.length > 0 && (
        <section className="next__rest no-print" aria-labelledby="rest">
          <h2 className="sec__title" id="rest">
            {start.length > 0 ? "Everything else, by who can help" : "By who can help"}
          </h2>
          <div className="next__groups">
            {rest.map(({ advisor, items }) => {
              const info = ADVISORS[advisor];
              const top = items[0].urgency;
              return (
                <details key={advisor} className="next__group" open={advisor === "you" ? true : undefined}>
                  <summary className="next__group-sum">
                    <span className="next__group-title">{info.title}</span>
                    <span className="next__group-meta">
                      {items.length} {items.length === 1 ? "item" : "items"}
                      <span className={`tag tag--${top}`}>{URGENCY_LABEL[top]}</span>
                    </span>
                  </summary>
                  <div className="next__group-body">
                    <p className="comment">{info.role}</p>
                    <p className="note">
                      <b>How to find one.</b> {info.find}
                    </p>
                    <ol className="next__recs">
                      {items.map((rec) => {
                        const impact = impactOf(rec);
                        return (
                          <li key={rec.id} className="next__rec">
                            <div className="next__rec-head">
                              <span className={`tag tag--${rec.urgency}`}>{URGENCY_LABEL[rec.urgency]}</span>
                              <h3 className="next__title">{rec.title}</h3>
                            </div>
                            <p className="comment">{firstSentence(rec.why)}</p>
                            {impact && (
                              <p className="comment">
                                <b>Trying this:</b> {impactLine(impact)}.{" "}
                                <button type="button" className="btn btn--line btn--sm" onClick={() => go("whatif")}>
                                  See it in What if
                                </button>
                              </p>
                            )}
                            {(rec.questions.length > 0 || firstSentence(rec.why) !== rec.why) && (
                              <details className="next__more">
                                <summary>{rec.questions.length > 0 ? `${advisor === "you" ? "Talk it over" : "Questions to ask"} (${rec.questions.length})` : "Why this matters"}</summary>
                                {firstSentence(rec.why) !== rec.why && <p className="comment">{rec.why}</p>}
                                {rec.questions.length > 0 && (
                                  <fieldset className="next__questions">
                                    <legend className="sr-only">{advisor === "you" ? "Talk it over" : "Questions to ask"}</legend>
                                    {rec.questions.map((q, i) => {
                                      const key = `${rec.id}:${i}`;
                                      return (
                                        <label key={key} className={`next__q${checked[key] ? " is-done" : ""}`}>
                                          <input type="checkbox" checked={!!checked[key]} onChange={() => toggle(key)} />
                                          <span>{q}</span>
                                        </label>
                                      );
                                    })}
                                  </fieldset>
                                )}
                              </details>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      {printable.length > 0 && (
        <section className="sec next__prep no-print" aria-labelledby="prep">
          <div className="sec__head">
            <h2 className="sec__title" id="prep">
              Prepare for a meeting
            </h2>
          </div>
          <p className="comment">Print one page per conversation: your plan's key figures on top, then only the questions for that person, with room to write answers.</p>
          <ul className="next__prep-list">
            {printable.map(({ advisor, items }) => (
              <li key={advisor} className="next__prep-item">
                <span>
                  {ADVISORS[advisor].title} <span className="muted">({items.reduce((n, r) => n + r.questions.length, 0)} questions)</span>
                </span>
                <button type="button" className="btn btn--line btn--sm" onClick={() => setPrinting(advisor)}>
                  <Printer size={14} strokeWidth={1.75} aria-hidden /> Print questions
                </button>
              </li>
            ))}
          </ul>
          <p className="note">Printing happens on this machine, through your own browser. Nothing is sent anywhere.</p>
        </section>
      )}

      <p className="note next__disclaimer no-print">
        This is rule-based guidance drawn from your numbers, not personal financial, tax or legal advice. When you hire help, look for a fee-only fiduciary: someone legally bound to put your interests first and paid by you, not by the products they sell.
      </p>

      {printGroup && (
        <section className="next__print" aria-hidden>
          <h1 className="next__print-title">{ADVISORS[printGroup.advisor].title}: questions</h1>
          <dl className="next__facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {printGroup.items.map((rec) => (
            <div key={rec.id} className="next__print-rec">
              <h2>{rec.title}</h2>
              <p>{rec.why}</p>
              <ul>
                {rec.questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          ))}
          <p className="next__print-foot">Notes</p>
        </section>
      )}
    </div>
  );
}
