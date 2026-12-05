import { normalizePlanReporting, type Plan, type Repair } from "./plan";

/*
 * How the page gets the plan in and out of data/plan.json (served by server/planStore.ts):
 * opening it, and saving it as it changes.
 */

const FILE = "data/plan.json";

/** A request that outlives the page may carry at most 64 KB; stay under it. */
const KEEPALIVE_BYTES = 60_000;

/** A plan read from the file, and what had to be changed to make it usable (nothing, for a good file). */
export interface OpenedPlan {
  plan: Plan;
  repairs: Repair[];
}

/** Reads the file's text into a plan, or says why it can't be opened. The file is never changed by a failed read, or by a read at all. */
export function readPlanFile(text: string): OpenedPlan {
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new Error(`${FILE} isn't a readable plan file, so it wasn't opened or changed. Restore a backup, or move it aside to start fresh.`);
  }
  const version = typeof saved === "object" && saved !== null && "version" in saved ? saved.version : undefined;
  // Version 2 files are brought up to date by normalizePlan.
  if (version !== 2 && version !== 3) throw new Error(`${FILE} was saved by a different version of Otium, so it wasn't opened or changed. Move it aside to start fresh.`);
  try {
    return normalizePlanReporting(saved);
  } catch (err) {
    throw new Error(`${FILE} can't be opened: ${(err as Error).message} It wasn't changed.`);
  }
}

/** The message of a save that never reached the server, so the page can say the server isn't running rather than blame the folder. */
export const UNREACHABLE_SAVE = "Couldn't reach Otium to save. Is it still running?";

/** The revision of the file as this page last saw it; a save says it was based on that one. */
let revision: string | null = null;

/** The revision of the file as this page last saw it (opened or saved), or null when it has none to give. */
export const fileRevision = (): string | null => revision;

/** Opens the saved plan, or null when there isn't one yet. */
export async function openPlan(): Promise<OpenedPlan | null> {
  let res: Response;
  try {
    res = await fetch("/api/plan");
  } catch {
    throw new Error(`Couldn't reach Otium to open ${FILE}. Is it still running?`);
  }
  revision = res.headers.get("ETag");
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Couldn't open ${FILE}. Reload the page, and if it happens again check that the Otium folder can be read.`);
  return readPlanFile(await res.text());
}

/**
 * Saves the plan. Refused (409) when the file has changed since this page last saw it, so a
 * window left open can't overwrite a newer plan; reload the page to pick that one up.
 */
export async function putPlan(body: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) },
      body,
      keepalive: new TextEncoder().encode(body).length < KEEPALIVE_BYTES,
    });
  } catch {
    throw new Error(UNREACHABLE_SAVE);
  }
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Couldn't save ${FILE}. Check the Otium folder can be written to.`);
  revision = res.headers.get("ETag") ?? revision;
}

export type SaveReport = { state: "saving" | "saved" } | { state: "error"; message: string };

export interface Saver {
  /** Saves this plan shortly after the last change; a newer plan replaces one still waiting. */
  save(plan: Plan): void;
  /** Sends what is waiting now, for a page that is closing or hidden. */
  flush(): void;
  /** True when the last attempt failed, so the latest changes are only on this page. */
  readonly failed: boolean;
}

/** Sends plans one at a time, never a stale one after a newer one, and reports how it went. */
export function createSaver(send: (body: string, plan: Plan) => Promise<void>, report: (r: SaveReport) => void, delay = 500): Saver {
  let waiting: Plan | null = null;
  let sending = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const drain = async () => {
    // The request in flight sends what came in meanwhile when it ends.
    if (sending) return;
    sending = true;
    while (waiting) {
      const plan = waiting;
      waiting = null;
      try {
        await send(JSON.stringify(plan), plan);
        failed = false;
        if (!waiting) report({ state: "saved" });
      } catch (err) {
        failed = true;
        // Kept, unless something newer came in, so closing the page tries again.
        waiting ??= plan;
        report({ state: "error", message: (err as Error).message });
        break;
      }
    }
    sending = false;
  };

  return {
    save(plan) {
      waiting = plan;
      report({ state: "saving" });
      clearTimeout(timer);
      timer = setTimeout(drain, delay);
    },
    flush() {
      clearTimeout(timer);
      void drain();
    },
    get failed() {
      return failed;
    },
  };
}
