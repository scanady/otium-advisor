import { Fold } from "@kumiren/ui/Fold";
import { ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { inSentence } from "../decide/inSentence";
import { reviewPlan, VERDICT_LABEL } from "../decide/review";
import { ADVISORS, advisorTitle } from "../guidance";
import { isBlankPlan } from "@kumiren/engine/plan";
import { decideAt, hrefTo } from "../routes";
import type { PageProps } from "./types";
import "./AdvicePage.css";

/** The first sentence of a finding, and whatever follows it. */
const split = (text: string): [string, string] => {
  const [, first, rest] = text.match(/^(.+?[.?!])\s+(?=[A-Z$])(.+)$/s) ?? [null, text, ""];
  return [first, rest];
};

/**
 * The plan, reviewed by each role that can help, a row each: what they would have you do first in one bold line, why in
 * one sentence, and the way to it on Decide. Everything else they have open is folded under it.
 */
export function AdvicePage({ plan, result, agenda, agendaReady }: PageProps) {
  const lenses = useMemo(() => reviewPlan(plan, result, agenda), [plan, result, agenda]);

  return (
    <div className="stack ad">
      <header className="page-head">
        <h1>Advice</h1>
        <p>What each person who can help would have you do first, from your own figures.</p>
      </header>

      {isBlankPlan(plan) ? (
        <section className="sec sec--start" aria-labelledby="ad-blank">
          <h2 className="sec__title" id="ad-blank">
            Nothing to advise on yet
          </h2>
          <p>Advice reads your savings and goals, so it needs both first.</p>
          <a className="btn" href="#/setup">
            Set up your plan
          </a>
          <p className="note">About 20 minutes, saved as you go.</p>
        </section>
      ) : !agendaReady ? (
        <p className="comment" role="status">
          Weighing your plan…
        </p>
      ) : (
        <section className="sec ad-review" aria-label="Your plan, by each person who can help">
          {lenses.map(({ who, verdict, lead, items, strength }) => {
            const rest = items.slice(1);
            const action = lead ? (lead.rec?.action ?? (lead.recommended ? `${lead.asks ?? lead.recommended}.` : null)) : null;
            const [why, more] = lead ? split(lead.rec?.finding ?? lead.because ?? lead.why ?? "") : ["", ""];
            const does = who === "you" ? "what only you can decide" : `what ${/^[aeiou]/i.test(ADVISORS[who].title) ? "an" : "a"} ${ADVISORS[who].title.toLowerCase()} does`;
            return (
              <article key={who} className="ad-role" aria-labelledby={`ad-${who}`}>
                <header className="ad-role__who">
                  <h2 id={`ad-${who}`}>{advisorTitle(who, plan.people)}</h2>
                  <span className={`tag tag--${verdict}`}>{VERDICT_LABEL[verdict]}</span>
                </header>
                <div className="ad-role__says">
                  <p className="ad-role__do">{!lead ? "Nothing to do now." : action ? `We suggest: ${inSentence(action, plan)}` : `Yours to settle: ${inSentence(lead.label, plan)}.`}</p>
                  {(lead ? why : strength) && <p>{lead ? why : strength}</p>}
                  {lead && (
                    <a className="ad-role__go" href={hrefTo("decide", decideAt.item(lead.id))}>
                      {action ? lead.label : "Settle it on Decide"}
                      <ChevronRight size={15} aria-hidden />
                    </a>
                  )}
                  <Fold label={rest.length > 0 ? (who === "you" ? "What else is yours to settle" : "What else they would look at") : `${does.charAt(0).toUpperCase()}${does.slice(1)}`} note={rest.length > 0 ? `${rest.length} more` : undefined}>
                    <div className="ad-role__more">
                      {(more || lead?.rec?.matters) && <p>{[more, lead?.rec?.matters].filter(Boolean).join(" ")}</p>}
                      {lead && strength && <p>{strength}</p>}
                      {rest.length > 0 && (
                        <ul>
                          {rest.map((item) => (
                            <li key={item.id}>
                              <a href={hrefTo("decide", decideAt.item(item.id))}>
                                {item.label}
                                <ChevronRight size={15} aria-hidden />
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p>
                        {ADVISORS[who].role}
                        {who !== "you" && ` ${ADVISORS[who].find}`}
                      </p>
                    </div>
                  </Fold>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
