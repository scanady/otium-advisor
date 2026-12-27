import type { LeverImpact, Result } from "@kumiren/engine";
import type { Agenda } from "../decide/agenda";
import type { Parking } from "../decide/parking";
import type { Progress } from "../decide/useAgenda";
import type { Recommendation } from "../guidance";
import type { Plan } from "@kumiren/engine/plan";
import type { Suggestions } from "../assistant/client";
import type { SaveState } from "./decide/checkin/Recorded";
import type { TodoState } from "../useTodos";
import type { AdvisorState } from "../useAdvisor";

export interface UpdateOptions {
  /** What was done, in plain words ("Removed Big trips"). Shown as a toast with Undo, which puts the plan back as it was before this update. */
  undo?: string;
  /** Runs when Undo is pressed, for state kept outside the plan (what the Decide session has counted, what it set aside). */
  onUndo?: () => void;
}

export type UpdatePlan = (fn: (p: Plan) => Plan, options?: UpdateOptions) => void;

export const PAGES = [
  { id: "overview", label: "Overview" },
  { id: "goals", label: "Goals" },
  { id: "money", label: "Money" },
  { id: "advice", label: "Advice" },
  { id: "decide", label: "Decide" },
  { id: "todo", label: "To do" },
  { id: "years", label: "Year by year" },
  { id: "assumptions", label: "Assumptions" },
  { id: "setup", label: "Set up" },
] as const;

export type PageId = (typeof PAGES)[number]["id"];

export interface PageProps {
  plan: Plan;
  /** Projection of `plan` (deferred: may lag a keystroke behind while typing). */
  result: Result;
  update: UpdatePlan;
  /** Open decisions ranked by impact on funding. */
  levers: LeverImpact[];
  recs: Recommendation[];
  /** Every decision priced and every figure weighed, from a worker; null until the first run. */
  advisor: AdvisorState | null;
  /** Navigate to another page, optionally to a section of it, as the rest of the address (`money/assets`, `decide/freedom-date`). */
  go: (page: PageId, section?: string) => void;
  /** Open Explore (on Decide) with this draft already applied (e.g. slider changes on Overview), and the decision it came from, to offer the way back. */
  openWhatIf: (draft: Plan, from?: string) => void;
  /** The section of the page in the address (`#/money/have`), if any. */
  section: string | null;
  /** Every segment of the address after the page (`#/decide/explore/freedom-date` → explore, freedom-date). */
  path: string[];
  /** Everything on the table, in the order to take it: Now, Later and Decided. Its Now is the one count shown for Decide. */
  agenda: Agenda;
  /** False until every worker behind the agenda has answered once: it is not yet the whole of it. */
  agendaReady: boolean;
  /** What the household has set aside, handed to someone who can help, or dealt with. */
  parking: Parking;
  /** What was decided, handled or finished since the page opened. */
  progress: Progress;
  /** Everything to do, from this plan and the estate plan. */
  todos: TodoState;
  /** The date the model works from: one value for the whole app, refreshed when the day changes. */
  today: Date;
  /** Whether the plan file is saved, so a moment that says "saved" tells the truth. */
  save: SaveState;
  /** What an assistant has suggested and is waiting on the household. */
  suggestions: Suggestions;
}

export interface ExploreProps extends PageProps {
  /** Draft copy of the plan being explored; null = not started. Survives page changes. */
  scenario: Plan | null;
  /** The plan as it was when the draft began; adopting copies only what the draft changed from it. */
  scenarioBase: Plan | null;
  setScenario: (p: Plan | null) => void;
}
