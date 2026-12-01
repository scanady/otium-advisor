
import type { Plan } from "../../plan";

export const STEP_KEY = "haus-checkin-step";
export const DRAFT_KEY = "haus-checkin-draft";
/** A half-finished check-in older than this (since it was last touched) starts over. */
export const STALE_MS = 30 * 86_400_000;
export const STEP_COUNT = 7;
export const LAST_STEP = STEP_COUNT - 1;

export type LifeId = "income" | "health" | "family" | "home" | "windfall" | "date" | "dream";
export type LifeState = Partial<Record<LifeId, { on: boolean; note: string }>>;

/** Everything a half-finished check-in needs to come back to, kept in this browser only. */
export interface Draft {
  at: number;
  historyLength: number;
  step: number;
  /** The plan as it was when this check-in began, so "what changed" survives leaving and returning. */
  before: Plan;
  life: LifeState;
  notes: string;
  sameOk: boolean;
}

export function loadDraft(plan: Plan): Draft {
  try {
    const step = Number(localStorage.getItem(STEP_KEY));
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw && localStorage.getItem(STEP_KEY) !== null) {
      const d = JSON.parse(raw) as Partial<Draft>;
      const fresh = typeof d.at === "number" && Date.now() - d.at < STALE_MS;
      if (d.before && fresh && d.historyLength === plan.reviews.history.length && Number.isInteger(step) && step >= 0 && step < STEP_COUNT) {
        return { at: d.at ?? 0, historyLength: d.historyLength, step, before: d.before, life: d.life ?? {}, notes: d.notes ?? "", sameOk: d.sameOk ?? false };
      }
    }
  } catch {
    /* unreadable draft: start fresh */
  }
  return { at: 0, historyLength: plan.reviews.history.length, step: 0, before: plan, life: {}, notes: "", sameOk: false };
}

export function clearDraft() {
  try {
    localStorage.removeItem(STEP_KEY);
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}
