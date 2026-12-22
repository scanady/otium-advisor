import { useCallback } from "react";
import { useStored } from "./ticks";

/**
 * What you had got to on one decision when the page closed: the option picked, who had
 * ticked to agree to it, and the note. Kept in this browser only (it is how the household is working
 * through the item, not part of the plan), and cleared once the decision is recorded.
 */
export interface ItemDraft {
  /** The option picked, when the household picked one. */
  choice: string | null;
  /** What the ticks were given to, by name: they count only while the option on the table still reads the same. */
  agreedTo: string | null;
  agreed: boolean[];
  note: string;
}

const EMPTY: ItemDraft = { choice: null, agreedTo: null, agreed: [], note: "" };

export const DRAFTS_KEY = "kumiren-decision-drafts";

export function useItemDraft(key: string): [ItemDraft, (patch: Partial<ItemDraft>) => void, () => void] {
  const [drafts, set] = useStored<Record<string, ItemDraft>>(DRAFTS_KEY, {});
  const patch = useCallback((p: Partial<ItemDraft>) => set((all) => ({ ...all, [key]: { ...EMPTY, ...all[key], ...p } })), [set, key]);
  const clear = useCallback(() => set((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key))), [set, key]);
  return [{ ...EMPTY, ...drafts[key] }, patch, clear];
}

/** Forgets what was kept for items that are not on screen (a decision taken back from the summary), straight in storage. */
export function dropStoredDrafts(...keys: string[]) {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "null");
    if (!all || typeof all !== "object") return;
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).filter(([k]) => !keys.includes(k)))));
  } catch {
    /* storage unavailable: nothing was kept */
  }
}
