import { useCallback, useRef, useSyncExternalStore } from "react";

/*
 * Drafts: work that is not yet the plan (slider what-ifs, an unsent note). Edits to the plan itself are saved by
 * themselves and are not drafts. A draft lives in memory, is written to this browser's storage a moment after the
 * last change (and when the page is hidden or closed), so it survives a reload, and is removed when it is kept
 * (`commit`) or thrown away (`discard`). Drafts never go into the plan file.
 *
 * `useDraft` is for the page that owns the draft. `useLeftDrafts` is for the app: the drafts whose place is no longer
 * on screen, so it can say so and offer "Keep editing" or "Discard".
 */

const PREFIX = "kumiren-draft-";
/** A draft untouched for this long is let go, the way a half-finished check-in is. */
const MAX_AGE_MS = 30 * 86_400_000;
const WRITE_DELAY_MS = 300;

export interface DraftPlace {
  /** What the household calls the place, for "You haven't kept your changes in <place>": "Overview", "Explore". */
  place: string;
  /** The address (without `#/`) the draft lives at, and where "Keep editing" returns to when the draft was last touched: `overview`, `decide/explore`. The draft is "left" once the address is not this or under it. */
  at: string;
}

export interface StoredDraft extends DraftPlace {
  key: string;
  value: unknown;
  /** The address it was last edited at, exactly (`decide/explore/freedom`), for returning to. */
  from: string;
  time: number;
}

export interface DraftStore {
  get(key: string): StoredDraft | undefined;
  set(key: string, value: unknown, where: DraftPlace & { from: string }): void;
  remove(key: string): void;
  /** Every draft kept, as of now (loads the browser's copies on first call). */
  all(): StoredDraft[];
  /** Writes what is waiting to storage now. */
  flush(): void;
  subscribe(listener: () => void): () => void;
  /** Changes whenever any draft does. */
  version(): number;
  /** Tells listeners something outside the drafts (which are set aside) changed. */
  bump(): void;
}

/** The addresses a draft's place covers: `decide/explore` covers `decide/explore/freedom`, not `decide/explorer`. */
export const isAt = (path: string, at: string): boolean => path === at || path.startsWith(`${at}/`);

/** The drafts whose place is not where the household is now. */
export const leftBehind = (drafts: StoredDraft[], path: string): StoredDraft[] => drafts.filter((d) => !isAt(path, d.at));

export function createDraftStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length"> | null, now: () => number = Date.now): DraftStore {
  const drafts = new Map<string, StoredDraft>();
  const waiting = new Set<string>();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let version = 0;
  let loaded = false;

  const notify = () => {
    version++;
    listeners.forEach((l) => l());
  };

  const write = (key: string) => {
    const d = drafts.get(key);
    try {
      if (d) storage?.setItem(PREFIX + key, JSON.stringify({ v: 1, value: d.value, place: d.place, at: d.at, from: d.from, time: d.time }));
      else storage?.removeItem(PREFIX + key);
    } catch {
      // Storage full or blocked: the draft stays in memory for this visit.
    }
  };

  const flush = () => {
    clearTimeout(timer);
    for (const key of waiting) write(key);
    waiting.clear();
  };

  const load = () => {
    if (loaded) return;
    loaded = true;
    if (!storage) return;
    try {
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k?.startsWith(PREFIX)) keys.push(k);
      }
      for (const full of keys) {
        const key = full.slice(PREFIX.length);
        let parsed: unknown;
        try {
          parsed = JSON.parse(storage.getItem(full) ?? "null");
        } catch {
          parsed = null;
        }
        const p = parsed as Partial<StoredDraft> & { v?: number };
        const ok = p && p.v === 1 && "value" in p && typeof p.place === "string" && typeof p.at === "string" && typeof p.from === "string" && typeof p.time === "number" && now() - p.time < MAX_AGE_MS;
        if (ok) drafts.set(key, { key, value: p.value, place: p.place!, at: p.at!, from: p.from!, time: p.time! });
        else storage.removeItem(full);
      }
    } catch {
      // Storage blocked: no drafts to carry over.
    }
  };

  return {
    get(key) {
      load();
      return drafts.get(key);
    },
    set(key, value, where) {
      load();
      drafts.set(key, { key, value, place: where.place, at: where.at, from: where.from, time: now() });
      waiting.add(key);
      clearTimeout(timer);
      timer = setTimeout(flush, WRITE_DELAY_MS);
      notify();
    },
    remove(key) {
      load();
      if (!drafts.delete(key)) return;
      waiting.delete(key);
      write(key);
      notify();
    },
    all() {
      load();
      return [...drafts.values()];
    },
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    bump: notify,
  };
}

const safeStorage = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

const store = createDraftStore(safeStorage());

if (typeof window !== "undefined") {
  addEventListener("pagehide", () => store.flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && store.flush());
}

/** Drafts the household chose to leave for later (by key and last-touched time): not offered again until they change. */
const dismissed = new Set<string>();

const here = () => location.hash.replace(/^#\/?/, "");

export interface DraftOptions<T> extends DraftPlace {
  /** True when a value is the same as the starting one (a slider put back where it began): the draft is then dropped rather than kept as a change. */
  same?: (value: T, initial: T) => boolean;
}

export interface Draft<T> {
  /** The kept draft, or `initial` when there is none. */
  value: T;
  /** True while a draft is kept: the household has changed something and not yet kept or thrown it away. */
  dirty: boolean;
  /** Changes the draft. Accepts a function of the current value. */
  set: (next: T | ((current: T) => T)) => void;
  /** The change is now part of the plan (or no longer wanted to be a draft): forget the draft. Call after applying `value`. */
  commit: () => void;
  /** Throw the draft away; `value` goes back to `initial`. Same effect as `commit`, named for the household's intent. */
  discard: () => void;
}

/**
 * A draft kept across pages and reloads. `key` names it ("overview-plan-it"; stored as `kumiren-draft-<key>`); `initial` is
 * what there is when nothing is kept (read fresh each render, so it may follow the plan); `place` and `at` say where it lives
 * for the leave notice (see `useLeftDrafts`). Setting a draft is cheap enough for every frame of a slider drag: storage is
 * written a moment after the last change.
 */
export function useDraft<T>(key: string, initial: T, options: DraftOptions<T>): Draft<T> {
  const kept = useSyncExternalStore(
    store.subscribe,
    () => store.get(key),
    () => undefined,
  );
  const latest = useRef({ initial, options });
  latest.current = { initial, options };

  const set = useCallback(
    (next: T | ((current: T) => T)) => {
      const { initial, options } = latest.current;
      const current = (store.get(key) ? store.get(key)!.value : initial) as T;
      const value = typeof next === "function" ? (next as (c: T) => T)(current) : next;
      if (options.same?.(value, initial)) store.remove(key);
      else store.set(key, value, { place: options.place, at: options.at, from: here() });
    },
    [key],
  );
  const drop = useCallback(() => store.remove(key), [key]);

  return { value: kept ? (kept.value as T) : initial, dirty: kept !== undefined, set, commit: drop, discard: drop };
}

/** The drafts kept for a place the household is not at, as of the address `path` (`decide/explore`, no `#/`). For the app's leave notice. */
export function useLeftDrafts(path: string): StoredDraft[] {
  const version = useSyncExternalStore(store.subscribe, store.version, () => 0);
  const cache = useRef<{ version: number; path: string; list: StoredDraft[] } | null>(null);
  if (cache.current?.version !== version || cache.current.path !== path) {
    const list = leftBehind(store.all(), path).filter((d) => !dismissed.has(d.key + d.time));
    const same = cache.current && cache.current.list.length === list.length && cache.current.list.every((d, i) => d === list[i]);
    cache.current = { version, path, list: same ? cache.current!.list : list };
  }
  return cache.current.list;
}

/** Throws away every draft in `drafts`. */
export const discardDrafts = (drafts: StoredDraft[]) => drafts.forEach((d) => store.remove(d.key));

/** Stops offering these drafts (they stay kept, and are still there when their page is opened). */
export const setAsideDrafts = (drafts: StoredDraft[]) => {
  drafts.forEach((d) => dismissed.add(d.key + d.time));
  store.bump();
};
