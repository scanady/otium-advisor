import { useMemo, useSyncExternalStore } from "react";
import { normalizePlan, type Plan } from "@kumiren/engine/plan";

export const DRAFT_KEY = "kumiren-checkin-draft";
/** A half-finished check-in older than this (since it was last touched) starts over. */
export const STALE_MS = 30 * 86_400_000;

export type LifeId = "income" | "health" | "family" | "home" | "windfall" | "date" | "dream";
export type LifeState = Partial<Record<LifeId, { on: boolean; note: string }>>;

/** Everything a half-finished check-in needs to come back to, kept in this browser only. */
export interface Draft {
  at: number;
  historyLength: number;
  /** The check-in items already marked done, by id. */
  done: string[];
  /** The plan as it was when this check-in began, so "what changed" survives leaving and returning. */
  before: Plan;
  life: LifeState;
  notes: string;
  sameOk: boolean;
}

const fresh = (plan: Plan): Draft => ({ at: 0, historyLength: plan.reviews.history.length, done: [], before: plan, life: {}, notes: "", sameOk: false });

/** The stored draft if it belongs to this plan's current history and is recent enough; null when no check-in is in progress. */
export function readDraft(plan: Plan): Draft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    if (d.before && typeof d.at === "number" && Date.now() - d.at < STALE_MS && d.historyLength === plan.reviews.history.length) {
      // The snapshot may predate fields added since; bring it up to the current shape like a saved plan.
      return { at: d.at, historyLength: d.historyLength, done: Array.isArray(d.done) ? d.done : [], before: normalizePlan(d.before), life: d.life ?? {}, notes: d.notes ?? "", sameOk: d.sameOk ?? false };
    }
  } catch {
    /* unreadable draft: start fresh */
  }
  return null;
}

export const loadDraft = (plan: Plan): Draft => readDraft(plan) ?? fresh(plan);

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Writes the draft (stamping it as touched now) and tells every open pane. */
export function saveDraft(d: Draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, at: Date.now() }));
  } catch {
    /* storage unavailable: the check-in still works, it just won't resume */
  }
  notify();
}

/** Starts the draft (capturing `plan` as "before") if none is in progress. Call it when the household first acts, not while rendering. */
export function ensureDraft(plan: Plan): Draft {
  const d = readDraft(plan);
  if (d) return d;
  const f = fresh(plan);
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...f, at: Date.now() }));
  } catch {
    /* storage unavailable */
  }
  return f;
}

export function patchDraft(plan: Plan, patch: (d: Draft) => Partial<Draft>) {
  const d = ensureDraft(plan);
  saveDraft({ ...d, ...patch(d) });
}

export const markDone = (plan: Plan, id: string) => patchDraft(plan, (d) => ({ done: d.done.includes(id) ? d.done : [...d.done, id] }));

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
  notify();
}

const rawNow = () => {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The draft, live: panes re-render when any pane changes it. */
export function useDraft(plan: Plan): Draft {
  const raw = useSyncExternalStore(subscribe, rawNow, () => null);
  // Until the first act pins the draft, `before` is the plan as it stands.
  return useMemo(() => loadDraft(plan), [raw, plan.reviews.history.length]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Changes whenever the check-in's draft does, for anything that lists the check-in's steps and needs to know when one is marked done. */
export const useDraftVersion = (): string | null => useSyncExternalStore(subscribe, rawNow, () => null);
