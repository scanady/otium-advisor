import { normalizePlanReporting, type Plan } from "./plan";

/*
 * A copy of the plan that could not be saved (the server stopped, the folder isn't writable, the file changed
 * underneath), kept in this browser so a reload or a closed tab does not lose what was typed. It is written while
 * saving is failing and removed as soon as a save goes through; the next time the plan opens it is offered back.
 */

const KEY = "otium-unsaved-plan";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const safe = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

export interface Unsaved {
  plan: Plan;
  /** When the copy was last written. */
  time: number;
}

export function stashUnsaved(plan: Plan, now = Date.now(), storage: Store | null = safe()): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ time: now, plan }));
  } catch {
    // Storage full or blocked: nothing more can be kept.
  }
}

/** The kept copy, brought up to date like any opened plan; null when there is none or it can't be read. */
export function readUnsaved(storage: Store | null = safe()): Unsaved | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { time?: unknown; plan?: unknown };
    if (typeof saved.time !== "number" || !saved.plan) throw new Error("unreadable");
    return { plan: normalizePlanReporting(saved.plan).plan, time: saved.time };
  } catch {
    clearUnsaved(storage);
    return null;
  }
}

export function clearUnsaved(storage: Store | null = safe()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
