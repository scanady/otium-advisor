import { percent } from "@kumiren/engine/format";
import { listFigures, type FigureKind, type Where } from "./figures";
import type { Plan } from "@kumiren/engine/plan";
import { ASSUMPTION_LABEL, WORSE, difference, sensitivities, snap, type AssumptionKey, type Sensitivity } from "./sensitivities";

/*
 * What the answers rest on, and how far each answer moves when one of those inputs turns out worse: a figure you
 * entered 10% off, an assumption a point off. The same 1,000 market histories as the headline, so "7 points lower"
 * is a difference in the number the page shows. Worked out in a worker (about fifty projections); never in a render.
 */

/** The 10% a figure is moved by, in the direction that hurts: costs up, everything else down. */
export const FIGURE_MISS = 0.1;

export interface Driver {
  /** A figure's key (see figures.ts) or an assumption's key. */
  key: string;
  kind: "figure" | "assumption";
  label: string;
  /** What was tried, in words after the label: "10% lower", "1 point lower". */
  tried: string;
  /** Where it is changed: a page and tab for a figure; the Assumptions page for an assumption. */
  where: Where | { page: "assumptions" };
  figureKind?: FigureKind;
  /** How far each answer moves. */
  effect: Sensitivity;
}

/** The size of the biggest move, in points: the order drivers are listed in. */
export const reach = (e: Sensitivity): number => Math.max(Math.abs(e.coreCoverage), Math.abs(e.needsHold) || 0);

const runsOutMoves = (e: Sensitivity) => e.runsOut.was !== e.runsOut.now;

/** A driver that moves no answer by a whole point or a month is not worth a row. */
export const moves = (e: Sensitivity): boolean =>
  reach(e) >= 0.5 || (e.earliest !== null && (e.earliest === "none" || Math.abs(e.earliest) >= 1)) || (e.monthly !== null && Math.abs(e.monthly) >= 50) || runsOutMoves(e) || Math.abs(e.annualCost) >= 500 || Math.abs(e.needed) >= 1000 || Math.abs(e.income) >= 500;

export function drivers(plan: Plan, today: Date): Driver[] {
  const base = snap(plan, today, true);
  const out: Driver[] = [];
  for (const fig of listFigures(plan)) {
    // What a life policy pays out changes the early-death check, not these answers; last year's tax return feeds nothing in the plan.
    if (fig.kind === "policy" || fig.kind === "tax" || fig.value <= 0) continue;
    const costs = fig.kind === "spending";
    const scaled = fig.scale(plan, costs ? 1 + FIGURE_MISS : 1 - FIGURE_MISS);
    out.push({
      key: fig.key,
      kind: "figure",
      label: fig.label,
      tried: `${percent(FIGURE_MISS)} ${costs ? "higher" : "lower"}`,
      where: fig.where,
      figureKind: fig.kind,
      effect: difference(base, snap(scaled, today, true)),
    });
  }
  const sens = sensitivities(plan, today, true);
  for (const key of Object.keys(WORSE) as AssumptionKey[]) {
    const effect = sens[key];
    if (!effect) continue;
    const size = Math.round(Math.abs(WORSE[key]) * 10000) / 100;
    out.push({ key, kind: "assumption", label: ASSUMPTION_LABEL[key], tried: `${size} ${size === 1 ? "point" : "points"} ${WORSE[key] > 0 ? "higher" : "lower"}`, where: { page: "assumptions" }, effect });
  }
  return out.filter((d) => moves(d.effect)).sort((a, b) => reach(b.effect) - reach(a.effect));
}
