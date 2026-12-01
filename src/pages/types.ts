import type { LeverImpact, Result } from "../engine";
import type { Recommendation } from "../guidance";
import type { Plan } from "../plan";

export type UpdatePlan = (fn: (p: Plan) => Plan) => void;

export const PAGES = [
  { id: "overview", label: "Overview" },
  { id: "goals", label: "Goals" },
  { id: "money", label: "Money" },
  { id: "whatif", label: "What if" },
  { id: "next", label: "Next steps" },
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
  /** Navigate to another page, optionally to one of its sections (e.g. a Money tab). */
  go: (page: PageId, section?: string) => void;
  /** Open What if with this draft already applied (e.g. moves picked on Overview). */
  openWhatIf: (draft: Plan) => void;
  /** The section of the page in the address (`#/money/have`), if any. */
  section: string | null;
}

export interface WhatIfProps extends PageProps {
  /** Draft copy of the plan being explored; null = not started. Survives page changes. */
  scenario: Plan | null;
  setScenario: (p: Plan | null) => void;
}
