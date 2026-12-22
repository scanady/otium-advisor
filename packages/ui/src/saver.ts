export type SaveReport = { state: "saving" | "saved" } | { state: "error"; message: string };

export interface Saver<T> {
  /** Saves this shortly after the last change; something newer replaces one still waiting. */
  save(value: T): void;
  /** Sends what is waiting now, for a page that is closing or hidden; resolves when nothing is waiting or in flight any more (a failed send stays waiting). */
  flush(): Promise<void>;
  /** True when the last attempt failed, so the latest changes are only on this page. */
  readonly failed: boolean;
}

/** Sends one at a time, never a stale one after a newer one, and reports how it went. */
export function createSaver<T>(send: (body: string, value: T) => Promise<void>, report: (r: SaveReport) => void, delay = 500): Saver<T> {
  let waiting: T | null = null;
  let running: Promise<void> | null = null;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // The request in flight sends what came in meanwhile when it ends.
  const drain = (): Promise<void> =>
    (running ??= (async () => {
      while (waiting !== null) {
        const value = waiting;
        waiting = null;
        try {
          await send(JSON.stringify(value), value);
          failed = false;
          if (!waiting) report({ state: "saved" });
        } catch (err) {
          failed = true;
          // Kept, unless something newer came in, so closing the page tries again.
          waiting ??= value;
          report({ state: "error", message: (err as Error).message });
          break;
        }
      }
    })().finally(() => {
      running = null;
    }));

  return {
    save(value) {
      waiting = value;
      report({ state: "saving" });
      clearTimeout(timer);
      timer = setTimeout(drain, delay);
    },
    flush() {
      clearTimeout(timer);
      return drain();
    },
    get failed() {
      return failed;
    },
  };
}
