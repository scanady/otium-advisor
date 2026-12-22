import { useMemo } from "react";
import { advisorView, setActionDone, standingActions } from "../../../decisions";
import { isBlankPlan } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import { dateLong } from "@kumiren/engine/format";
import { LawNote } from "../../../components/LawNote";
import { type Ctx, NoFigures, Stats, ago, figsOf } from "./shared";

/** Open to-dos from recorded decisions, and decisions worth another look. */
export function DecisionsSince({ plan, update, today }: Pick<Ctx, "plan" | "update" | "today">) {
  const revisit = useMemo(() => advisorView(plan, null, null, today).items.filter((i) => i.status.record && i.status.revisit.length), [plan, today]);
  const open = standingActions(plan).filter((t) => !t.action.done);
  if (!open.length && !revisit.length) return null;
  return (
    <section className="ci-group" aria-label="Your decisions">
      <h3 className="ci-group__title">From your decisions</h3>
      {open.length > 0 && (
        <ul className="ci-todos">
          {open.map(({ action: a }) => (
            <li key={a.id}>
              <label>
                <input type="checkbox" checked={false} onChange={() => update((p) => setActionDone(p, a.id, true, today))} />
                <span>
                  {a.text}
                  {a.due && <small> · by {dateLong(new Date(`${a.due}T12:00:00`))}</small>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {revisit.length > 0 && (
        <>
          <p className="comment">Worth another look:</p>
          <ul className="ci-bullets">
            {revisit.map((v) => (
              <li key={v.decision.key}>
                <a className="link" href={`#/decide/${v.decision.key}`}>
                  {v.decision.question}
                </a>{" "}
                {v.status.revisit[0]}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function SinceStep({ plan, result, last, today, update }: Ctx) {
  const now = figsOf(result);
  const names = plan.people.map((p, i) => nameOf(p, i));
  const blank = isBlankPlan(plan);
  const when = last ? new Date(last.date) : null;
  return (
    <>
      {last && when ? (
        <section className="ci-group" aria-label="What you decided last time">
          <div className="ci-group__head">
            <h3 className="ci-group__title">What you decided last time</h3>
            <span className="ci-group__aside">
              <span className="tag">{last.kind === "setup" ? "Set up" : "Check-in"}</span> {dateLong(when)}, {ago(when, today)}
            </span>
          </div>
          {last.changes.length > 0 ? (
            <ul className="ci-bullets">
              {last.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="comment">No changes were recorded; you kept the plan as it was.</p>
          )}
          {last.notes.trim() && <blockquote className="ci-quote">{last.notes}</blockquote>}
        </section>
      ) : (
        <section className="ci-group" aria-label="First check-in">
          <h3 className="ci-group__title">This is your first check-in</h3>
          <p className="comment">
            There is nothing earlier to compare with, so the figures below become your starting point. Next time you'll see how each one moved.
          </p>
        </section>
      )}

      <LawNote plan={plan} today={today} quiet />

      <DecisionsSince plan={plan} update={update} today={today} />

      <section aria-label="Then and now">
        <h3 className="ci-sub">{last ? "Then and now" : "Where you stand"}</h3>
        {blank ? (
          <NoFigures />
        ) : (
          <>
            <Stats now={now} then={last ? last.snapshot : null} thenWord="Then" marketsKnown={result.odds.markets !== null} />
            <p className="note ci-stats__note">
              {last
                ? "Today's figures use the plan as it stands. They'll move as you update it in the other check-in items; the last one shows the final comparison."
                : "These use the plan as it stands now."}
            </p>
          </>
        )}
      </section>

      <section className="ci-group" aria-label="Have these handy">
        <h3 className="ci-group__title">Have these within reach</h3>
        <ul className="ci-bullets">
          <li>The latest statement for every invested account, for {names.length > 1 ? "each of you" : "you"}.</li>
          <li>Bank and credit-card totals for the last 12 months.</li>
          <li>Anything that changed since last time: work, health, family, home.</li>
        </ul>
        <p className="note">{names.length > 1 ? "Take turns holding the mouse; talk before you type." : "Take your time; you can stop and pick this up later."}</p>
      </section>
    </>
  );
}
