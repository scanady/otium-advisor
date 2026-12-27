import path from "node:path";
import { backUpEstate, backUpPlan } from "@kumiren/local-server/backups";
import { fail, isLocalRequest, readBody, revisionOf, send } from "@kumiren/local-server/http";
import { InUse, type PlanFiles } from "@kumiren/local-server/planFiles";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

/** Facts every Kumiren app can open: someone in the household, each with an id and a birth year. */
const isHousehold = (v: unknown): v is Raw =>
  isRaw(v) && v.version === 1 && Array.isArray(v.people) && v.people.length > 0 && v.people.every((p) => isRaw(p) && typeof p.id === "string" && p.id !== "" && Number.isInteger(p.birthYear)) && isRaw(v.savings) && Array.isArray(v.assets) && Array.isArray(v.policies);

const isEstate = (v: unknown): v is Raw => isRaw(v) && v.version === 1 && Array.isArray(v.relatives) && isRaw(v.wills) && isRaw(v.routes);

/**
 * Serves /api/estate from the Kumiren folder: GET and PUT the estate together with the household's facts it rests on,
 * which it shares with the freedom app. GET adds the freedom plan itself, to read and never to save. A save says which revision of the two it was based on (If-Match) and is refused
 * with 409 when either has changed since, in this app or the other. `folder` is what the reply names the files from.
 */
export function estateStore(files: PlanFiles, folder: string): Plugin {
  const named = [files.household, files.estate].map((file) => path.relative(folder, file).split(path.sep).join("/"));

  const read = async () => {
    const [{ household, freedom, planned }, text] = await Promise.all([files.readHousehold(), files.readEstate()]);
    let estate: unknown = null;
    try {
      estate = text === null ? null : JSON.parse(text);
    } catch {
      throw new Error("estate.json can't be read, so it wasn't opened or changed. Put one of the copies in the backups folder in its place, named estate.json.");
    }
    if (isRaw(estate) && estate.version !== 1) throw new Error("estate.json was saved by a different version of Kumiren, so it wasn't opened or changed.");
    return { household, freedom, planned, estate };
  };
  const revision = ({ household, estate }: { household: unknown; estate: unknown }) => revisionOf(household === null && estate === null ? null : JSON.stringify([household, estate]));

  const serve = (server: ViteDevServer | PreviewServer) => {
    // What the last session left, before anything can replace it. Saves queue behind it; a failure is logged, never fatal.
    void files
      .queued(async () => {
        await backUpEstate(files);
        await backUpPlan(files);
      })
      .catch((err) => server.config.logger.warn(`Backup failed: ${(err as Error).message}`));

    server.middlewares.use("/api/estate", async (req, res) => {
      if (!isLocalRequest(req)) return fail(res, 403, "Local requests only.");
      try {
        if (req.method === "GET") {
          const now = await files.queued(read);
          return send(res, 200, JSON.stringify({ ...now, files: named, port: Number(process.env.KUMIREN_FREEDOM_PORT ?? 5317) }), { ETag: revision(now) });
        }
        if (req.method !== "PUT") return fail(res, 405, "Method not allowed.", { Allow: "GET, PUT" });
        if (!req.headers["content-type"]?.startsWith("application/json")) return fail(res, 415, "Expected JSON.");
        const body = await readBody(req);
        if (body === null) return fail(res, 413, "This is too large to save.");
        let sent: unknown;
        try {
          sent = JSON.parse(body);
        } catch {
          return fail(res, 400, "Not valid JSON.");
        }
        if (!isRaw(sent) || !isHousehold(sent.household) || !isEstate(sent.estate)) return fail(res, 400, "Not an estate Kumiren can save.");
        const { household, estate } = sent as { household: Raw; estate: Raw };
        const basedOn = req.headers["if-match"];
        return await files.queued(async () => {
          const now = await read();
          if (basedOn !== undefined && basedOn !== revision(now)) return fail(res, 409, "This has changed since the page opened (in another window, or in your freedom plan). Reload to see it; saving here would overwrite it.", { ETag: revision(now) });
          await files.saveEstate(household, estate);
          return send(res, 204, "", { ETag: revision(await read()) });
        });
      } catch (err) {
        return err instanceof InUse ? fail(res, 422, err.message) : fail(res, 500, (err as Error).message);
      }
    });
  };
  return { name: "kumiren-estate-store", configureServer: serve, configurePreviewServer: serve };
}
