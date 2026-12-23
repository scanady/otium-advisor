import { METRIC, provenance, type Metric } from "../driverMetrics";
import { drivers } from "../drivers";
import { DEFINITIONS } from "../narrative";
import { PAGES } from "../pages/types";
import { hasPricedGoal, type Plan } from "@kumiren/engine/plan";

/*
 * What a headline figure rests on, for an assistant: the definition the info button shows, then the inputs it depends on and
 * how far it moves if each turns out worse, worked out on the same 1,000 market runs as the page ("What it rests on").
 */

export const FIGURES = {
  "core-funded": { name: "How much of the core your plan funds", metric: "coverage", means: DEFINITIONS.onYourPlan },
  "needs-last": { name: "How often needs last to the end", metric: "holds", means: DEFINITIONS.holds },
  "saving-needed": { name: "Saving needed a month", metric: "monthly", means: DEFINITIONS.monthly },
  "earliest-freedom": { name: "Earliest freedom at today's saving", metric: "earliest", means: DEFINITIONS.earliest },
  "nest-egg": { name: "The nest egg at freedom", metric: "nestEgg", means: DEFINITIONS.nestEgg },
  "money-runs-out": { name: "When the money runs out", metric: "runsOut", means: DEFINITIONS.runsOut },
} as const satisfies Record<string, { name: string; metric: Metric; means: string }>;

export type FigureId = keyof typeof FIGURES;
export const FIGURE_IDS = Object.keys(FIGURES) as [FigureId, ...FigureId[]];

/** The most inputs listed, as on the page's longer lists. */
const MOST = 8;

export interface Explained {
  figure: string;
  means: string;
  /** If one of these turns out worse, how far the figure moves, biggest first. */
  restsOn: { input: string; tried: string; where: string; source: string | null; moves: string }[];
  note: string | null;
}

/** Heavy: about fifty projections. */
export function explainFigure(plan: Plan, today: Date, id: FigureId): Explained {
  const f = FIGURES[id];
  const base = { figure: f.name, means: f.means };
  if (!hasPricedGoal(plan)) return { ...base, restsOn: [], note: "No goal has a price yet, so nothing is being asked of the money." };
  const m = METRIC[f.metric];
  const size = (n: number | "none" | null) => (n === "none" ? Infinity : n === null ? 0 : Math.abs(n));
  const rows = drivers(plan, today)
    .filter((d) => m.worth(m.of(d.effect)))
    .sort((a, b) => size(m.of(b.effect)) - size(m.of(a.effect)));
  return {
    ...base,
    restsOn: rows.slice(0, MOST).map((d) => ({
      input: d.label,
      tried: d.tried,
      where: PAGES.find((p) => p.id === d.where.page)?.label ?? d.where.page,
      source: provenance(plan, d, today),
      moves: m.text(m.of(d.effect) as number | "none", d.effect),
    })),
    note: rows.length === 0 ? "Nothing you entered moves it by much." : rows.length > MOST ? "Everything else moves it less." : null,
  };
}
