import { normalizePlanReporting, type Plan, type Repair } from "@kumiren/engine/plan";

/*
 * How the page gets the plan in and out of the Kumiren folder (served whole by server/planStore.ts, whatever files it is kept in):
 * opening it, and saving it as it changes.
 */

const FILE = "Your saved plan";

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
  if (version !== 2 && version !== 3) throw new Error(`${FILE} was saved by a different version of Kumiren, so it wasn't opened or changed. Move it aside to start fresh.`);
  try {
    return normalizePlanReporting(saved);
  } catch (err) {
    throw new Error(`${FILE} can't be opened: ${(err as Error).message} It wasn't changed.`);
  }
}

/** The message of a save that never reached the server, so the page can say the server isn't running rather than blame the folder. */
export const UNREACHABLE_SAVE = "Couldn't reach Kumiren Freedom to save. Is it still running?";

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
    throw new Error(`Couldn't reach Kumiren Freedom to open your saved plan. Is it still running?`);
  }
  revision = res.headers.get("ETag");
  if (res.status === 404) return null;
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't open your saved plan. Reload the page, and if it happens again check that the Kumiren folder can be read.");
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
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't save your plan. Check the Kumiren folder can be written to.");
  revision = res.headers.get("ETag") ?? revision;
}

/** The estate plan as Kumiren Estate saved it, and where that app is. Read here, and only ever changed there. */
export async function readEstate(): Promise<{ estate: unknown; port: number }> {
  const res = await fetch("/api/plan/estate");
  if (!res.ok) throw new Error("Couldn't read your estate plan.");
  return res.json();
}

/** Whether the file has changed since this page last saw it: Kumiren Estate changes the household's facts too. */
export async function planChangedElsewhere(): Promise<boolean> {
  const res = await fetch("/api/plan").catch(() => null);
  return res !== null && (res.ok || res.status === 404) && res.headers.get("ETag") !== revision;
}

/** One of the copies the server keeps of the plan file beside it. */
export interface PlanBackup {
  name: string;
  /** When it was taken, ISO. */
  date: string;
  bytes: number;
}

export interface PlanInfo {
  /** The files the plan is in, from the Kumiren folder. */
  files: string[];
  /** Newest first. */
  backups: PlanBackup[];
}

/** Where the plan file is and the copies kept of it. */
export async function getPlanInfo(): Promise<PlanInfo> {
  let res: Response;
  try {
    res = await fetch("/api/plan/info");
  } catch {
    throw new Error("Couldn't reach Kumiren Freedom. Is it still running?");
  }
  if (!res.ok) throw new Error("Couldn't read the list of copies. Reload the page and try again.");
  return res.json();
}

/**
 * Puts a kept copy back as the plan file (the server keeps what is there first) and opens it. Refused when the file
 * has changed since this page last saw it. Whatever this page was still waiting to save should be sent first.
 */
export async function restoreBackup(name: string): Promise<OpenedPlan> {
  let res: Response;
  try {
    res = await fetch("/api/plan/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) },
      body: JSON.stringify({ name }),
    });
  } catch {
    throw new Error("Couldn't reach Kumiren Freedom. Is it still running?");
  }
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't restore that copy. Check the Kumiren folder can be written to.");
  revision = res.headers.get("ETag") ?? revision;
  const opened = await openPlan();
  if (!opened) throw new Error("Couldn't open your saved plan after restoring it.");
  return opened;
}

/** The name a downloaded copy of the plan gets: kumiren-plan-2026-12-01.json (the local date). */
export function planCopyName(day: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `kumiren-plan-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.json`;
}
