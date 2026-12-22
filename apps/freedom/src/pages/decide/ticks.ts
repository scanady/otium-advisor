import { useCallback, useEffect, useState } from "react";

/** A small map kept in this browser (and only there), like the ticks beside a question: it is how the household works through its questions, not part of the plan. */
export function useStored<T>(key: string, empty: T): [T, (update: (v: T) => T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      return parsed && typeof parsed === "object" ? (parsed as T) : empty;
    } catch {
      return empty;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable: it lasts until the page closes */
    }
  }, [key, value]);
  return [value, useCallback((update) => setValue(update), [])];
}

export const CHECKED_KEY = "kumiren-next-checked";
export const NOTES_KEY = "kumiren-question-notes";

/** Which questions have been asked and answered, by `<item>:<n>`. */
export function useTicks(): [Record<string, boolean>, (key: string) => void] {
  const [checked, set] = useStored<Record<string, boolean>>(CHECKED_KEY, {});
  return [checked, (key) => set((c) => ({ ...c, [key]: !c[key] }))];
}

/** What they said, per question. */
export function useNotes(): [Record<string, string>, (key: string, text: string) => void] {
  const [notes, set] = useStored<Record<string, string>>(NOTES_KEY, {});
  return [notes, (key, text) => set((n) => ({ ...n, [key]: text }))];
}
