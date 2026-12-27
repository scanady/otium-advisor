import { readFile } from "node:fs/promises";
import path from "node:path";
import { BACKUP_NAME, backUpPlan, listBackups } from "@kumiren/local-server/backups";
import { fail, isLocalRequest, readBody, revisionOf, send } from "@kumiren/local-server/http";
import type { PlanFiles } from "@kumiren/local-server/planFiles";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";

/** Whether this is a plan file the app can open: JSON with a known version and someone in the household. */
function isPlan(value: unknown): boolean {
  const plan = value as { version?: unknown; people?: unknown } | null;
  return typeof plan === "object" && plan !== null && [2, 3].includes(plan.version as number) && Array.isArray(plan.people) && plan.people.length > 0;
}

/**
 * Serves /api/plan/estate too: the estate plan, to read and never to save, and the port Kumiren Estate is on.
 * Serves /api/plan from the plan's files (see PlanFiles), always as one whole plan: GET and PUT the plan, GET /info
 * (where its files are and its backups) and POST /restore (put a backup back as the plan).
 * Runs in the dev server and in `vite preview` (what the Docker image serves); they never leave the machine.
 *
 * Every response carries the plan's revision (ETag). A save says which revision it was based on
 * (If-Match); if it has changed since (another window, a restored backup), the save is
 * refused with 409 instead of overwriting what's there. Saves are handled one at a time.
 * `folder` is the Kumiren folder, which /info names the files from.
 */
export function planStore(files: PlanFiles, folder: string): Plugin {
  const named = (file: string) => path.relative(folder, file).split(path.sep).join("/");
  const serve = (server: ViteDevServer | PreviewServer) => {
    // Snapshot what the last session left, before anything can replace it. A failure is logged, never fatal;
    // saves queue behind it so the backup always sees the file as it was at start.
    void files.queued(() => backUpPlan(files)).catch((err) => {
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
          return send(res, 200, JSON.stringify({ files: (await files.names()).map(named), backups: await listBackups(files.plan) }));
        }
        if (route === "/estate") {
          if (req.method !== "GET") return allow("GET");
          const text = await files.queued(() => files.readEstate());
          return send(res, 200, JSON.stringify({ estate: text === null ? null : JSON.parse(text), port: Number(process.env.KUMIREN_ESTATE_PORT ?? 5321) }));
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
          return await files.queued(async () => {
            let text: string;
            try {
              text = await readFile(path.join(path.dirname(files.plan), "backups", name), "utf8");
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
            const current = await files.read();
            if (basedOn !== undefined && basedOn !== revisionOf(current)) {
              return fail(res, 409, "The saved plan has changed since this page opened (another window, or a restored backup). Reload to see it; restoring from here would overwrite it.", { ETag: revisionOf(current) });
            }
            // What is there now is kept first, so a restore can itself be undone by restoring that.
            await backUpPlan(files);
            await files.replace(text);
            return send(res, 204, "", { ETag: revisionOf(text) });
          });
        }
        if (route !== "/") return fail(res, 404, "Not found.");
        if (req.method === "GET") {
          const text = await files.queued(() => files.read());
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
          const plan = parsed as Record<string, unknown>;
          const basedOn = req.headers["if-match"];
          return await files.queued(async () => {
            const current = await files.read();
            if (basedOn !== undefined && basedOn !== revisionOf(current)) {
              return fail(res, 409, "The saved plan has changed since this page opened (another window, or a restored backup). Reload to see it; saving here would overwrite it.", { ETag: revisionOf(current) });
            }
            await files.save(plan);
            return send(res, 204, "", { ETag: revisionOf(await files.read()) });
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
