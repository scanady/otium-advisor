import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";

export const MAX_BODY_BYTES = 1_000_000;
const LOCAL_HOSTS: Record<string, true> = { localhost: true, "127.0.0.1": true, "[::1]": true };

function hostname(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

/** Reject anything not addressed to this machine (blocks DNS-rebinding and cross-site writes). */
function isLocalRequest(req: IncomingMessage): boolean {
  const host = hostname(req.headers.host);
  if (!host || LOCAL_HOSTS[host] !== true) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (LOCAL_HOSTS[new URL(origin).hostname] !== true) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function send(res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(body);
}

const fail = (res: ServerResponse, status: number, error: string, headers?: Record<string, string>) => send(res, status, JSON.stringify({ error }), headers);

/** The plan file as it stands: its revision names the exact text, so a save can say what it was based on. */
const revisionOf = (text: string | null) => `"${text === null ? "absent" : createHash("sha1").update(text).digest("hex")}"`;

/** Reads the body, or null when it is larger than a plan could be (the rest is read and dropped, so the reply gets through). */
async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk as Buffer);
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString("utf8");
}

/** Writes the whole file or nothing: to a file of its own, flushed to disk, then renamed over the plan. */
async function writeAtomically(target: string, text: string) {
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
    made = path.join(dir, `plan-${stamp(now)}.json`);
    // "wx": never replace an existing backup, even one made in the same second.
    await writeFile(made, text, { encoding: "utf8", flag: "wx" });
    names.push(path.basename(made));
    names.sort();
  }
  for (const old of names.slice(0, Math.max(0, names.length - BACKUPS_KEPT))) await rm(path.join(dir, old), { force: true });
  return made;
}

/**
 * Serves GET/PUT /api/plan from a JSON file in the project folder.
 * Dev-server only; the file never leaves the machine.
 *
 * Every response carries the file's revision (ETag). A save says which revision it was based on
 * (If-Match); if the file has changed since (another window, a restored backup), the save is
 * refused with 409 instead of overwriting what's there. Saves are handled one at a time.
 */
export function planStore(file: string): Plugin {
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
  return {
    name: "otium-plan-store",
    configureServer(server) {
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
          if (req.method === "GET") {
            const text = await read();
            if (text === null) return fail(res, 404, "No saved plan yet.", { ETag: revisionOf(null) });
            return send(res, 200, text, { ETag: revisionOf(text) });
          }
          if (req.method === "PUT") {
            if (!req.headers["content-type"]?.startsWith("application/json")) return fail(res, 415, "Expected JSON.");
            const body = await readBody(req);
            if (body === null) return fail(res, 413, "Plan is too large to save.");
            let parsed: { version?: unknown; people?: unknown };
            try {
              parsed = JSON.parse(body);
            } catch {
              return fail(res, 400, "Not valid JSON.");
            }
            if (typeof parsed !== "object" || parsed === null || ![2, 3].includes(parsed.version as number) || !Array.isArray(parsed.people) || parsed.people.length === 0) {
              return fail(res, 400, "Not a plan file.");
            }
            const text = `${JSON.stringify(parsed, null, 2)}\n`;
            const basedOn = req.headers["if-match"];
            const run = saving.then(async () => {
              const current = await read();
              if (basedOn !== undefined && basedOn !== revisionOf(current)) {
                return fail(res, 409, "The saved plan has changed since this page opened (another window, or a restored backup). Reload to see it; saving here would overwrite it.", { ETag: revisionOf(current) });
              }
              await writeAtomically(target, text);
              return send(res, 204, "", { ETag: revisionOf(text) });
            });
            // A failed save must not hold up the next one.
            saving = run.catch(() => undefined);
            return await run;
          }
          res.setHeader("Allow", "GET, PUT");
          return fail(res, 405, "Method not allowed.");
        } catch (err) {
          return fail(res, 500, (err as Error).message);
        }
      });
    },
  };
}
