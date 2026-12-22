import type { Driver } from "./drivers";
import { figureStatus } from "./figures";
import { chanceChange, duration, estimate, monthLabel, points, signed } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import type { Sensitivity } from "./sensitivities";

/* How a driver's effect on each answer reads, shared by the page's "What it rests on" and the assistant's explain_figure. */

/** The answers a driver can move, each with how a move reads and how big a move is worth a row. */
export type Metric = "coverage" | "holds" | "nestEgg" | "monthly" | "earliest" | "runsOut" | "annualCost" | "needed" | "income";

/** How far a driver moves when the money runs out: the months it comes sooner, or a very large number when it starts to run out at all. */
const runsOutSize = (e: Sensitivity) => (e.runsOut.was === e.runsOut.now ? null : e.runsOut.was === null ? "none" : e.runsOut.now === null ? 0 : e.runsOut.now - e.runsOut.was);

export const METRIC: Record<Metric, { moves: string; of: (e: Sensitivity) => number | "none" | null; worth: (n: number | "none" | null) => boolean; text: (n: number | "none", e: Sensitivity) => string }> = {
  coverage: { moves: "how much of the core is funded", of: (e) => e.coreCoverage, worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => `${points(n as number)} funded` },
  holds: { moves: "the chance needs last to the end", of: (e) => (Number.isFinite(e.needsHold) ? e.needsHold : null), worth: (n) => typeof n === "number" && Math.abs(n) >= 0.5, text: (n) => chanceChange(n as number) },
  nestEgg: { moves: "the nest egg at freedom", of: (e) => e.nestEgg, worth: (n) => typeof n === "number" && Math.abs(n) >= 1000, text: (n) => signed(n as number, estimate) },
  monthly: { moves: "the saving needed", of: (e) => e.monthly, worth: (n) => typeof n === "number" && Math.abs(n) >= 50, text: (n) => `${signed(n as number, estimate)} a month` },
  earliest: {
    moves: "the earliest freedom",
    of: (e) => e.earliest,
    worth: (n) => n === "none" || (typeof n === "number" && Math.abs(n) >= 1),
    text: (n) => (n === "none" ? "not before 80" : `${duration(n)} ${n > 0 ? "later" : "sooner"}`),
  },
  runsOut: {
    moves: "when the money runs out",
    of: runsOutSize,
    worth: (n) => n !== null,
    text: (_, e) => (e.runsOut.now === null ? "lasts to the end" : `runs out ${monthLabel(e.runsOut.now)}`),
  },
  needed: { moves: "the nest egg needed", of: (e) => e.needed, worth: (n) => typeof n === "number" && Math.abs(n) >= 1000, text: (n) => signed(n as number, estimate) },
  income: { moves: "the income at freedom", of: (e) => e.income, worth: (n) => typeof n === "number" && Math.abs(n) >= 500, text: (n) => `${signed(n as number, estimate)} a year` },
  annualCost: { moves: "what a year of freedom costs", of: (e) => e.annualCost, worth: (n) => typeof n === "number" && Math.abs(n) >= 500, text: (n) => `${signed(n as number, estimate)} a year` },
};

/** Where an input came from, in a few words: the figure's own source, not the model's. */
export function provenance(plan: Plan, d: Driver, today: Date): string | null {
  if (d.kind !== "figure") return null;
  const source = plan.sources[d.key];
  const status = figureStatus(source, today);
  if (!source) return "Not checked";
  if (source.kind === "statement") return status === "stale" ? "Statement over a year old" : "From a statement";
  return "Your estimate";
}
