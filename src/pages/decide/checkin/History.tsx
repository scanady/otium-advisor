import { chancePercent, dateShort, plural } from "../../../format";
import { type ReviewRecord } from "../../../plan";
import { fundedText } from "./shared";

export function CheckinHistory({ history }: { history: ReviewRecord[] }) {
  if (history.length === 0) return null;
  const rows = [...history].reverse();
  return (
    <section className="sec ci-hist" aria-labelledby="ci-hist-title">
      <div className="sec__head">
        <h2 className="sec__title" id="ci-hist-title">
          Your check-ins so far
        </h2>
        <span className="sec__aside">
          {history.length} {plural(history.length, "check-in", "check-ins")}
        </span>
      </div>
      <ol className="ci-timeline">
        {rows.map((r) => {
          const n = r.changes.length;
          return (
            <li key={r.id} className="ci-timeline__item">
              <span className="ci-timeline__dot" aria-hidden />
              <div className="ci-timeline__row">
                <b>{dateShort(new Date(r.date))}</b>
                <span className="tag">{r.kind === "setup" ? "Set up" : "Check-in"}</span>
                {r.snapshot.coreCoverage !== null && (
                  <span className="ci-timeline__fig">
                    core <b className="num">{fundedText(r.snapshot.coreCoverage)}</b> funded
                  </span>
                )}
                {r.snapshot.coreHolds !== null && (
                  <span className="ci-timeline__fig">
                    core lasts to the end in <b className="num">{chancePercent(r.snapshot.coreHolds)}</b> of market runs
                  </span>
                )}
                <span className="ci-timeline__fig">
                  <b className="num">{n}</b> {plural(n, "change", "changes")}
                </span>
              </div>
              {(n > 0 || r.notes.trim()) && (
                <details className="ci-timeline__more">
                  <summary>Details</summary>
                  {n > 0 && (
                    <ul className="ci-bullets">
                      {r.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {r.notes.trim() && <blockquote className="ci-quote">{r.notes}</blockquote>}
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
