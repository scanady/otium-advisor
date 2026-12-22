import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";

export const MAX_BODY_BYTES = 1_000_000;
const LOCAL_HOSTS: Record<string, true> = { localhost: true, "127.0.0.1": true, "[::1]": true };

/**
 * This machine, or its name on a Tailscale tailnet (`<machine>.<tailnet>.ts.net`, reached through `tailscale serve`).
 * Only Tailscale controls DNS under ts.net, so no other site can point such a name at this machine (DNS rebinding).
 */
const isTrustedHost = (host: string) => LOCAL_HOSTS[host] === true || /^[a-z0-9-]+(\.[a-z0-9-]+)+\.ts\.net$/.test(host);

function hostname(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Reject anything not addressed to this machine or its tailnet name (blocks DNS-rebinding and cross-site writes),
 * and anything Tailscale Funnel brought in from the public internet.
 */
export function isLocalRequest(req: IncomingMessage): boolean {
  if (req.headers["tailscale-funnel-request"] !== undefined) return false;
  const host = hostname(req.headers.host);
  if (!host || !isTrustedHost(host)) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (!isTrustedHost(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function send(res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(body);
}

export const fail = (res: ServerResponse, status: number, error: string, headers?: Record<string, string>) => send(res, status, JSON.stringify({ error }), headers);

/** The plan file as it stands: its revision names the exact text, so a save can say what it was based on. */
export const revisionOf = (text: string | null) => `"${text === null ? "absent" : createHash("sha1").update(text).digest("hex")}"`;

/** Reads the body, or null when it is larger than a plan could be (the rest is read and dropped, so the reply gets through). */
export async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk as Buffer);
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString("utf8");
}

/** Writes the whole file or nothing: to a file of its own, flushed to disk, then renamed over the plan. */
export async function writeAtomically(target: string, text: string) {
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${randomUUID()}.tmp`;
  try {
    const file = await open(tmp, "w");
    try {
      await file.writeFile(text, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(tmp, target);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

export const BACKUPS_KEPT = 20;
const BACKUP_NAME = /^plan-\d{4}-\d{2}-\d{2}-\d{6}\.json$/;

function stamp(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

/**
 * Copies the plan file to `backups/plan-<date-time>.json` beside it, unless it matches the newest
 * backup, and keeps only the newest BACKUPS_KEPT. Does nothing when there is no plan file. Returns the
 * backup's path, or null when none was made.
 */
export async function backUpPlan(target: string, now: Date = new Date()): Promise<string | null> {
  let text: string;
  try {
    text = await readFile(target, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const dir = path.join(path.dirname(target), "backups");
  await mkdir(dir, { recursive: true });
  const names = (await readdir(dir)).filter((n) => BACKUP_NAME.test(n)).sort();
  let made: string | null = null;
  const newest = names[names.length - 1];
  if (newest === undefined || (await readFile(path.join(dir, newest), "utf8")) !== text) {
    // "wx": never replace an existing backup. One made in the same second (a restore and its undo) takes the next free second.
    for (let second = 0; made === null; second++) {
      const candidate = path.join(dir, `plan-${stamp(new Date(now.getTime() + second * 1000))}.json`);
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

/** Whether this is a plan file the app can open: JSON with a known version and someone in the household. */
function isPlan(value: unknown): boolean {
  const plan = value as { version?: unknown; people?: unknown } | null;
  return typeof plan === "object" && plan !== null && [2, 3].includes(plan.version as number) && Array.isArray(plan.people) && plan.people.length > 0;
}

/**
 * Serves /api/plan from a JSON file in the project folder: GET and PUT the plan, GET /info (where the file is and
 * its backups) and POST /restore (put a backup back as the plan).
 * Runs in the dev server and in `vite preview` (what the Docker image serves); the file never leaves the machine.
 *
 * Every response carries the file's revision (ETag). A save says which revision it was based on
 * (If-Match); if the file has changed since (another window, a restored backup), the save is
 * refused with 409 instead of overwriting what's there. Saves are handled one at a time.
 * `folder` is the Kumiren folder, which /info names the file from.
 */
export function planStore(file: string, folder: string): Plugin {
  const target = path.resolve(file);
  const read = async (): Promise<string | null> => {
    try {
      return await readFile(target, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  };
  let saving: Promise<unknown> = Promise.resolve();
  /** Runs one change to the file after the ones before it; a failed one must not hold up the next. */
  const queued = <T>(job: () => Promise<T>): Promise<T> => {
    const run = saving.then(job);
    saving = run.catch(() => undefined);
    return run;
  };
  const serve = (server: ViteDevServer | PreviewServer) => {
    // Snapshot what the last session left, before anything can replace it. A failure is logged, never fatal;
    // saves queue behind it so the backup always sees the file as it was at start.
    saving = backUpPlan(target).catch((err) => {
      const message = `Plan backup failed: ${(err as Error).message}`;
      if (server.config?.logger) server.config.logger.warn(message);
      else console.warn(message);
    });
    server.middlewares.use("/api/plan", async (req, res) => {
      if (!isLocalRequest(req)) return fail(res, 403, "Local requests only.");
      try {
        const route = new URL(req.url ?? "/", "http://localhost").pathname;
        const allow = (methods: string) => {
          res.setHeader("Allow", methods);
          return fail(res, 405, "Method not allowed.");
        };
        if (route === "/info") {
          if (req.method !== "GET") return allow("GET");
          return send(res, 200, JSON.stringify({ file: path.relative(folder, target).split(path.sep).join("/"), backups: await listBackups(target) }));
        }
        if (route === "/restore") {
          if (req.method !== "POST") return allow("POST");
          if (!req.headers["content-type"]?.startsWith("application/json")) return fail(res, 415, "Expected JSON.");
          const body = await readBody(req);
          if (body === null) return fail(res, 413, "Request is too large.");
          let name: unknown;
          try {
            name = (JSON.parse(body) as { name?: unknown }).name;
          } catch {
            return fail(res, 400, "Not valid JSON.");
          }
          // Only a backup's own name: no folders, no other file.
          if (typeof name !== "string" || !BACKUP_NAME.test(name)) return fail(res, 400, "Not the name of a backup.");
          const basedOn = req.headers["if-match"];
          return await queued(async () => {
            let text: string;
            try {
              text = await readFile(path.join(path.dirname(target), "backups", name), "utf8");
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code === "ENOENT") return fail(res, 404, "That backup is gone.");
              throw err;
            }
            let parsed: unknown = null;
            try {
              parsed = JSON.parse(text);
            } catch {
              // Falls through to the same refusal as a file that isn't a plan.
            }
            if (!isPlan(parsed)) return fail(res, 422, "That backup isn't a plan Kumiren can open.");
            const current = await read();
            if (basedOn !== undefined && basedOn !== revisionOf(current)) {
              return fail(res, 409, "The saved plan has changed since this page opened (another window, or a restored backup). Reload to see it; restoring from here would overwrite it.", { ETag: revisionOf(current) });
            }
            // What is there now is kept first, so a restore can itself be undone by restoring that.
            await backUpPlan(target);
            await writeAtomically(target, text);
            return send(res, 204, "", { ETag: revisionOf(text) });
          });
        }
        if (route !== "/") return fail(res, 404, "Not found.");
        if (req.method === "GET") {
          const text = await read();
          if (text === null) return fail(res, 404, "No saved plan yet.", { ETag: revisionOf(null) });
          return send(res, 200, text, { ETag: revisionOf(text) });
        }
        if (req.method === "PUT") {
          if (!req.headers["content-type"]?.startsWith("application/json")) return fail(res, 415, "Expected JSON.");
          const body = await readBody(req);
          if (body === null) return fail(res, 413, "Plan is too large to save.");
          let parsed: unknown;
          try {
            parsed = JSON.parse(body);
          } catch {
            return fail(res, 400, "Not valid JSON.");
          }
          if (!isPlan(parsed)) return fail(res, 400, "Not a plan file.");
          const text = `${JSON.stringify(parsed, null, 2)}\n`;
          const basedOn = req.headers["if-match"];
          return await queued(async () => {
            const current = await read();
            if (basedOn !== undefined && basedOn !== revisionOf(current)) {
              return fail(res, 409, "The saved plan has changed since this page opened (another window, or a restored backup). Reload to see it; saving here would overwrite it.", { ETag: revisionOf(current) });
            }
            await writeAtomically(target, text);
            return send(res, 204, "", { ETag: revisionOf(text) });
          });
        }
        return allow("GET, PUT");
      } catch (err) {
        return fail(res, 500, (err as Error).message);
      }
    });
  };
  return { name: "kumiren-plan-store", configureServer: serve, configurePreviewServer: serve };
}
