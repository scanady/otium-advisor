import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";

const MAX_BODY_BYTES = 1_000_000;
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

function send(res: ServerResponse, status: number, body: string, type = "application/json") {
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("Plan is too large to save.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Serves GET/PUT /api/plan from a JSON file in the project folder.
 * Dev-server only; the file never leaves the machine.
 */
export function planStore(file: string): Plugin {
  const target = path.resolve(file);
  return {
    name: "haus-plan-store",
    configureServer(server) {
      server.middlewares.use("/api/plan", async (req, res) => {
        if (!isLocalRequest(req)) return send(res, 403, JSON.stringify({ error: "Local requests only." }));
        try {
          if (req.method === "GET") {
            try {
              return send(res, 200, await readFile(target, "utf8"));
            } catch (err) {
              if ((err as NodeJS.ErrnoException).code === "ENOENT") return send(res, 404, JSON.stringify({ error: "No saved plan yet." }));
              throw err;
            }
          }
          if (req.method === "PUT") {
            if (!req.headers["content-type"]?.startsWith("application/json")) {
              return send(res, 415, JSON.stringify({ error: "Expected JSON." }));
            }
            const parsed = JSON.parse(await readBody(req));
            if (typeof parsed !== "object" || parsed === null || ![2, 3].includes(parsed.version)) {
              return send(res, 400, JSON.stringify({ error: "Not a plan file." }));
            }
            await mkdir(path.dirname(target), { recursive: true });
            const tmp = `${target}.tmp`;
            await writeFile(tmp, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
            await rename(tmp, target);
            return send(res, 204, "");
          }
          res.setHeader("Allow", "GET, PUT");
          return send(res, 405, JSON.stringify({ error: "Method not allowed." }));
        } catch (err) {
          return send(res, 500, JSON.stringify({ error: (err as Error).message }));
        }
      });
    },
  };
}
