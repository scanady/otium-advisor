import { Check, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { reviewPlan, VERDICT_LABEL } from "../decide/review";
import { ADVISORS, advisorTitle } from "../guidance";
import { isBlankPlan } from "@kumiren/engine/plan";
import { decideAt, hrefTo } from "../routes";
import type { PageProps } from "./types";
import "./AdvicePage.css";

/**
 * The plan, reviewed by each role that can help, as one widget with a row per role: its verdict in a
 * column of its own, then the role, what is working, the one thing it would have you do first, and the
 * rest of what it has open as one line each. Deciding happens on Decide; every item opens there.
 */
export function AdvicePage({ plan, result, agenda, agendaReady }: PageProps) {
  const first = agendaReady ? agenda.first : null;
  const lenses = useMemo(() => reviewPlan(plan, result, agenda), [plan, result, agenda]);

  return (
    <div className="stack ad">
      <header className="page-head">
        <h1>Advice</h1>
        <p>What each person who can help makes of your plan, and what they would have you do first. Every finding comes from your own figures.</p>
        {first && !isBlankPlan(plan) && (
          <p>
            This is your Decide agenda grouped by who can help. Your next step is the same as there:{" "}
            <a className="link" href={hrefTo("decide", decideAt.item(first.id))}>
              {first.title}
            </a>
            .
          </p>
        )}
      </header>

      {isBlankPlan(plan) ? (
        <section className="sec" aria-labelledby="ad-blank">
          <h2 className="sec__title" id="ad-blank">
            Nothing to look at yet
          </h2>
          <p>
            Advice reads your savings and goals, so it needs both first.{" "}
            <a className="link" href="#/setup">
              Set up your plan
            </a>{" "}
            takes about 20 minutes and saves as you go.
          </p>
        </section>
      ) : !agendaReady ? (
        <p className="comment" role="status">
          Weighing your plan…
        </p>
      ) : (
        <section className="sec ad-review" aria-label="Your plan, by each person who can help">
          {lenses.map(({ who, verdict, lead, items, strength }) => {
            const rest = items.slice(1);
            const action = lead ? (lead.rec?.action ?? (lead.recommended ? `${lead.recommended}.` : null)) : null;
            return (
              <article key={who} className="ad-role" aria-labelledby={`ad-${who}`}>
                <span className={`tag tag--${verdict} ad-role__verdict`}>{VERDICT_LABEL[verdict]}</span>
                <div className="ad-role__body">
                  <div className="ad-role__main">
                  <h2 className="ad-role__name" id={`ad-${who}`}>
                    {advisorTitle(who, plan.people)}
                  </h2>

                  {strength && (
                    <p className="ad-strength">
                      <Check size={15} strokeWidth={2.4} aria-hidden /> {strength}
                    </p>
                  )}

                  {lead ? (
                    <div className="ad-lead">
                      <a className="ad-lead__title" href={hrefTo("decide", decideAt.item(lead.id))}>
                        {lead.label}
                        <ChevronRight size={15} aria-hidden />
                      </a>
                      <p className="ad-lead__finding">{lead.rec?.finding ?? lead.why}</p>
                      {lead.rec?.matters && <p className="note">{lead.rec.matters}</p>}
                      {action && (
                        <p className="ad-lead__action">
                          <b>Recommended:</b> {action}
                        </p>
                      )}
                    </div>
                  ) : (
                    !strength && <p className="comment">Nothing open for this role.</p>
                  )}
                  </div>

                  {rest.length > 0 && (
                    <div className="ad-rest">
                      <p className="ad-rest__h">Also open</p>
                      <ul>
                        {rest.map((item) => (
                          <li key={item.id}>
                            <a href={hrefTo("decide", decideAt.item(item.id))}>{item.label}</a>
                            <span className={`tag tag--${item.urgency}`}>{VERDICT_LABEL[item.urgency]}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <details className="ad-about">
                    <summary>
                      {who === "you"
                        ? "What only you can decide"
                        : `What ${/^[aeiou]/i.test(ADVISORS[who].title) ? "an" : "a"} ${ADVISORS[who].title.toLowerCase()} does, and how to find one`}
                    </summary>
                    <p className="note">{ADVISORS[who].role}</p>
                    {who !== "you" && <p className="note">{ADVISORS[who].find}</p>}
                  </details>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
