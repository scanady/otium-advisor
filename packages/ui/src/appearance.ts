import { useSyncExternalStore } from "react";

/**
 * How the app looks: a UI preference kept in this browser only (never in the plan file).
 * `data-theme` ("light" | "dark", already resolved) goes on <html>;
 * theme.css does the rest. Each app's index.html repeats the first-paint half of this in a tiny inline
 * script so there is no flash; keep the keys and rules in step with it.
 */
export type Theme = "system" | "light" | "dark";

const THEME_KEY = "kumiren-theme";
const EVENT = "kumiren-appearance";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export const parseTheme = (v: string | null): Theme => (v === "light" || v === "dark" ? v : "system");

/** System follows the device. */
export const resolveTheme = (theme: Theme, systemDark: boolean): "light" | "dark" => (theme === "system" ? (systemDark ? "dark" : "light") : theme);

// Storage can be blocked; the choice then lasts until the page closes.
const memory = new Map<string, string>();
const read = (key: string) => {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
};
const write = (key: string, value: string) => {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked: kept in memory only.
  }
  dispatchEvent(new Event(EVENT));
};

const systemDark = () => matchMedia(DARK_QUERY).matches;

/** Puts the resolved theme on <html>. */
export function applyAppearance(root: HTMLElement = document.documentElement) {
  root.dataset.theme = resolveTheme(parseTheme(read(THEME_KEY)), systemDark());
}

/** Applies now, then again whenever the choice changes (here or in another tab) or the device flips. */
export function startAppearance() {
  applyAppearance();
  addEventListener(EVENT, () => applyAppearance());
  addEventListener("storage", () => applyAppearance());
  matchMedia(DARK_QUERY).addEventListener("change", () => applyAppearance());
}

const subscribe = (onChange: () => void) => {
  const query = matchMedia(DARK_QUERY);
  addEventListener(EVENT, onChange);
  addEventListener("storage", onChange);
  query.addEventListener("change", onChange);
  return () => {
    removeEventListener(EVENT, onChange);
    removeEventListener("storage", onChange);
    query.removeEventListener("change", onChange);
  };
};

export function useAppearance() {
  const theme = parseTheme(useSyncExternalStore(subscribe, () => read(THEME_KEY)));
  const prefersDark = useSyncExternalStore(subscribe, systemDark);
  return {
    theme,
    resolved: resolveTheme(theme, prefersDark),
    setTheme: (t: Theme) => write(THEME_KEY, t),
  };
}
