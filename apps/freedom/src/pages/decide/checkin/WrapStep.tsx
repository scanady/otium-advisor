import { useMemo } from "react";
import { Segmented } from "../../../components/fields";
import { describeChanges } from "../../../changes";
import { type Result } from "@kumiren/engine";
import { type LifeState } from "./draft";
import { dateLong } from "@kumiren/engine/format";
import { type Ctx, NoFigures, Stats, addMonths, figsOf } from "./shared";
import { isBlankPlan } from "@kumiren/engine/plan";
import { LIFE, saidLine } from "./LifeStep";

export function WrapStep({
  ctx,
  start,
  life,
  notes,
  setNotes,
}: {
  ctx: Ctx;
  start: Result | null;
  life: LifeState;
  notes: string;
  setNotes: (s: string) => void;
}) {
  const { plan, before, result, update, today } = ctx;
  const changes = useMemo(() => describeChanges(before, plan), [before, plan]);
  const noted = LIFE.filter((l) => life[l.id]?.on);
  const cadence = plan.reviews.cadenceMonths;
  const next = addMonths(today, cadence);
  return (
    <>
      <section className="ci-group" aria-label="What changed">
        <h3 className="ci-group__title">What changed in this check-in</h3>
        {changes.length > 0 ? (
          <ul className="ci-bullets">
            {changes.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        ) : (
          <p className="comment">No changes to the plan so far. That's a perfectly good result if the plan still fits your life.</p>
        )}
        {noted.length > 0 && (
          <ul className="ci-bullets ci-noted">
            {noted.map((l) => (
              <li key={l.id}>{saidLine(l, life[l.id]?.note)}</li>
            ))}
          </ul>
        )}
      </section>

      {isBlankPlan(plan) ? (
        <NoFigures />
      ) : (
        <section className="ci-wrapstats" aria-label="Outcome now against the start">
          <h3 className="ci-group__title">What moved since this check-in began</h3>
          {start ? <Stats now={figsOf(result)} then={figsOf(start)} thenWord="Started at" marketsKnown={result.odds.markets !== null} /> : <p className="note">Working out where you started…</p>}
        </section>
      )}

      <section className="ci-group" aria-label="Next check-in">
        <div className="ci-ask">
          <span className="ci-ask__label">
            How often would you like to check in?
            <small>
              Next check-in around <b>{dateLong(next)}</b>.
            </small>
          </span>
          <Segmented
            label="Check-in cadence"
            value={String(cadence) as "3" | "6" | "12"}
            options={[
              { value: "3", label: "Every 3 months" },
              { value: "6", label: "Every 6 months" },
              { value: "12", label: "Every year" },
            ]}
            onChange={(v) => update((p) => ({ ...p, reviews: { ...p.reviews, cadenceMonths: Number(v) as 3 | 6 | 12 } }))}
          />
        </div>
      </section>

      <section className="ci-group" aria-label="Notes">
        <label className="ci-group__title" htmlFor="ci-notes">
          Notes for next time
        </label>
        <textarea id="ci-notes" rows={4} placeholder="Anything you decided, or want to remember to raise with a professional." value={notes} onChange={(e) => setNotes(e.target.value)} />
      </section>
    </>
  );
}
