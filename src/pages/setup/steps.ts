/** The steps of first-time setup, in order. The id is the last part of the address (`#/setup/about`). */
export const SETUP_STEPS = [
  { id: "welcome", title: "Welcome" },
  { id: "about", title: "About you" },
  { id: "freedom", title: "Your freedom" },
  { id: "goals", title: "What freedom holds" },
  { id: "money", title: "Assets" },
  { id: "income", title: "Income" },
  { id: "costs", title: "Costs you might not list" },
  { id: "caution", title: "How cautious to be" },
  { id: "plan", title: "Your plan" },
] as const;

export type SetupStepId = (typeof SETUP_STEPS)[number]["id"];

/** Position of a step by its address segment, or -1. */
export const setupStepIndex = (id: string | null | undefined): number => SETUP_STEPS.findIndex((s) => s.id === id);

const STEP_KEY = "otium-setup-step";

/** Where the household left off, for a link to Set up that names no step. A convenience: the plan itself is saved by every edit. */
export function resumeStep(): number {
  try {
    const n = Number(localStorage.getItem(STEP_KEY));
    return Number.isInteger(n) && n >= 0 && n < SETUP_STEPS.length ? n : 0;
  } catch {
    return 0;
  }
}

export function rememberStep(step: number | null): void {
  try {
    if (step === null) localStorage.removeItem(STEP_KEY);
    else localStorage.setItem(STEP_KEY, String(step));
  } catch {
    /* progress is a convenience */
  }
}
