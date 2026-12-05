import { useEffect, useRef } from "react";
import { dateLong, fundedPercent, monthLabel } from "../../../format";
import { lastReview, reviewState } from "../../../review";
import type { Plan, Snapshot } from "../../../plan";
import { fundedPct } from "./shared";

export type SaveState = "loading" | "saved" | "saving" | "error";

/** The one-line answer: is freedom still funded, and did this check-in move it. Worse is said plainly, with figures. */
function answer(now: Snapshot, then: Snapshot | undefined): string {
  const funded = now.coreCoverage === null ? null : fundedPercent(now.coreCoverage);
  const date = monthLabel(now.freedomMonth);
  if (!then) return funded ? `Freedom is funded in ${date}: ${funded} of the core.` : `Freedom is in ${date}.`;
  const same = now.freedomMonth === then.freedomMonth;
  const thenFunded = then.coreCoverage === null ? null : fundedPercent(then.coreCoverage);
  const unchanged = same && (funded === null || thenFunded === null || funded === thenFunded);
  // "Last time" is the last check-in, not the start of this one: the years in between move the figures even when nothing was changed today.
  if (unchanged) return funded ? `Same as at your last check-in: ${funded} of the core funded, freedom in ${date}.` : `Same as at your last check-in: freedom in ${date}.`;
  const when = same ? `Freedom is still ${date}` : `Freedom is now ${date} (${monthLabel(then.freedomMonth)} at your last check-in)`;
  if (!funded || !thenFunded || funded === thenFunded || now.coreCoverage === null || then.coreCoverage === null) return same ? `${when}, as at your last check-in.` : `${when}.`;
  const up = fundedPct(now.coreCoverage) > fundedPct(then.coreCoverage);
  return `${when}: ${funded} of the core funded, ${up ? "up" : "down"} from ${thenFunded}${same ? " at your last check-in" : ""}.`;
}

/**
 * The moment after a check-in is recorded: the answer, what it changed, when the next one is, and two ways on.
 * It reads the record just made, so it says exactly what the plan now holds.
 */
export function Recorded({ plan, today, hasNow, save, onGoOn, onDone }: { plan: Plan; today: Date; hasNow: boolean; save: SaveState; onGoOn: () => void; onDone: () => void }) {
  const record = lastReview(plan);
  const before = plan.reviews.history.at(-2)?.snapshot;
  const state = reviewState(plan, today);
  const next = state.state === "setup" ? null : state.due;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const lead = save === "saved" ? "Saved. Next time starts from today's figures." : save === "error" ? "Not saved yet. Next time starts from today's figures once it is." : "Saving… Next time starts from today's figures.";
  return (
    <div className="ci ci-pane ci-recorded">
      <header className="ci-pane__head">
        <h2 className="ci-pane__title" ref={heading} tabIndex={-1}>
          Check-in recorded
        </h2>
        <p className="ci-pane__lead" role="status" aria-live="polite">
          {lead}
        </p>
      </header>
      {record && (
        <>
          <p className="ci-recorded__answer">{answer(record.snapshot, before)}</p>
          <ul className="ci-stats">
            {record.snapshot.coreCoverage !== null && (
              <li className="ci-stat">
                <span className="ci-stat__label">Core funded on your plan</span>
                <b className="ci-stat__big num">{fundedPercent(record.snapshot.coreCoverage)}</b>
                {before?.coreCoverage != null && <span className="ci-stat__then">Last time {fundedPercent(before.coreCoverage)}</span>}
              </li>
            )}
            <li className="ci-stat">
              <span className="ci-stat__label">Freedom date</span>
              <b className="ci-stat__big num">{monthLabel(record.snapshot.freedomMonth)}</b>
              {before && <span className="ci-stat__then">Last time {monthLabel(before.freedomMonth)}</span>}
            </li>
          </ul>
        </>
      )}
      <section className="ci-group" aria-label="What changed">
        <h3 className="ci-group__title">What changed in this check-in</h3>
        {record && record.changes.length > 0 ? (
          <ul className="ci-bullets">
            {record.changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        ) : (
          <p className="comment">Nothing changed in the plan. That's a perfectly good result: the plan still fits your life.</p>
        )}
        {record && record.notes.trim() && (
          <>
            <h3 className="ci-group__title">Your note for next time</h3>
            <blockquote className="ci-quote">{record.notes}</blockquote>
          </>
        )}
      </section>
      {next && (
        <p className="ci-recorded__next">
          Next check-in around <b>{dateLong(next)}</b>.
        </p>
      )}
      <div className="ci-pane__foot ci-recorded__foot">
        {hasNow && (
          <button type="button" className="btn btn--quiet" onClick={onDone}>
            We're done for today
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={hasNow ? onGoOn : onDone}>
          {hasNow ? "Go on to what matters most" : "See today's summary"}
        </button>
      </div>
    </div>
  );
}
