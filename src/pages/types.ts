import type { LeverImpact, Result } from "../engine";
import type { Recommendation } from "../guidance";
import type { Plan } from "../plan";
import type { AdvisorState } from "../useAdvisor";

export type UpdatePlan = (fn: (p: Plan) => Plan) => void;

export const PAGES = [
  { id: "overview", label: "Overview" },
  { id: "goals", label: "Goals" },
  { id: "money", label: "Money" },
  { id: "whatif", label: "What if" },
  { id: "next", label: "Next steps" },
  { id: "decide", label: "Decisions" },
  { id: "years", label: "Year by year" },
  { id: "assumptions", label: "Assumptions" },
  { id: "checkin", label: "Check-in" },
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
  /** Navigate to another page, optionally to one of its sections (e.g. a Money tab). */
  go: (page: PageId, section?: string) => void;
  /** Open What if with this draft already applied (e.g. moves picked on Overview). */
  openWhatIf: (draft: Plan) => void;
  /** The section of the page in the address (`#/money/have`), if any. */
  section: string | null;
  /** The date the model works from: one value for the whole app, refreshed when the day changes. */
  today: Date;
}

export interface WhatIfProps extends PageProps {
  /** Draft copy of the plan being explored; null = not started. Survives page changes. */
  scenario: Plan | null;
  /** The plan as it was when the draft began; adopting copies only what the draft changed from it. */
  scenarioBase: Plan | null;
  setScenario: (p: Plan | null) => void;
}
