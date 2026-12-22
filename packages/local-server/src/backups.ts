import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PlanFiles } from "./planFiles.ts";

export const BACKUPS_KEPT = 20;
/** The name of a copy of the whole plan. */
export const BACKUP_NAME = /^plan-\d{4}-\d{2}-\d{2}-\d{6}\.json$/;

function stamp(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

/**
 * Copies `text` to `backups/<what>-<date-time>.json` in `folder`, unless it matches the newest copy of the same kind, and
 * keeps only the newest BACKUPS_KEPT of them. Returns the copy's path, or null when none was made.
 */
async function backUp(folder: string, what: "plan" | "estate", text: string, now: Date): Promise<string | null> {
  const dir = path.join(folder, "backups");
  await mkdir(dir, { recursive: true });
  const names = (await readdir(dir)).filter((n) => BACKUP_NAME.test(n.replace(what, "plan")) && n.startsWith(`${what}-`)).sort();
  let made: string | null = null;
  const newest = names[names.length - 1];
  if (newest === undefined || (await readFile(path.join(dir, newest), "utf8")) !== text) {
    // "wx": never replace an existing backup. One made in the same second (a restore and its undo) takes the next free second.
    for (let second = 0; made === null; second++) {
      const candidate = path.join(dir, `${what}-${stamp(new Date(now.getTime() + second * 1000))}.json`);
      try {
        await writeFile(candidate, text, { encoding: "utf8", flag: "wx" });
        made = candidate;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      }
    }
    names.push(path.basename(made));
    names.sort();
  }
  for (const old of names.slice(0, Math.max(0, names.length - BACKUPS_KEPT))) await rm(path.join(dir, old), { force: true });
  return made;
}

/** Keeps a copy of the whole plan, in one file. Does nothing when there is no plan. */
export async function backUpPlan(files: PlanFiles, now: Date = new Date()): Promise<string | null> {
  const text = await files.read();
  return text === null ? null : backUp(path.dirname(files.plan), "plan", text, now);
}

/** Keeps a copy of the estate file. Does nothing when there is none. */
export async function backUpEstate(files: PlanFiles, now: Date = new Date()): Promise<string | null> {
  const text = await files.readEstate();
  return text === null ? null : backUp(path.dirname(files.plan), "estate", text, now);
}

/** The date and time a backup's name records (local time, as `stamp` wrote it). */
function backupDate(name: string): Date {
  const [y, mo, d, hms] = name.slice("plan-".length, -".json".length).split("-");
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(hms.slice(0, 2)), Number(hms.slice(2, 4)), Number(hms.slice(4, 6)));
}

export interface BackupInfo {
  name: string;
  /** When it was taken, ISO. */
  date: string;
  bytes: number;
}

/** The backups beside the plan file, newest first. */
export async function listBackups(target: string): Promise<BackupInfo[]> {
  const dir = path.join(path.dirname(target), "backups");
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const out: BackupInfo[] = [];
  for (const name of names.filter((n) => BACKUP_NAME.test(n)).sort().reverse()) {
    out.push({ name, date: backupDate(name).toISOString(), bytes: (await stat(path.join(dir, name))).size });
  }
  return out;
}
