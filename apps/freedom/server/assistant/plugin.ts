import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";
import { normalizePlan, type Plan } from "@kumiren/engine/plan";
import type { AssistantState, Proposal } from "../../src/assistant/types";
import { fail, isLocalRequest, readBody, revisionOf, send } from "../planStore";
import { AssistantStore } from "./store";
import { assistantServer } from "./tools";

/**
 * Lets an assistant (any MCP client) read the plan, price changes and suggest them. Off until the household turns it on in
 * Settings, which makes a token; `/mcp` needs it. The assistant never writes the plan: the page does, when the household
 * approves a proposal. Same machine-and-tailnet rule as `/api/plan`.
 *
 * `folder` is the Kumiren folder on this computer, for the bridge script's path in the config the page shows.
 *
 *   /mcp                              the MCP endpoint (Streamable HTTP, one request at a time)
 *   /api/assistant                    the page: GET the state, PUT the switch and options
 *   /api/assistant/proposals          the page: GET them, POST /<id> to set one down
 */
export function assistant(planFile: string, folder: string): Plugin {
  const store = new AssistantStore(planFile);
  const target = path.resolve(planFile);

  const readPlan = async (): Promise<{ plan: Plan; revision: string } | null> => {
    let text: string;
    try {
      text = await readFile(target, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
    return { plan: normalizePlan(JSON.parse(text)), revision: revisionOf(text) };
  };

  const originOf = (req: IncomingMessage) => `http://${req.headers.host ?? "127.0.0.1:5317"}`;

  async function mcp(req: IncomingMessage, res: ServerResponse) {
    if (!isLocalRequest(req)) return fail(res, 403, "Local requests only.");
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    if (!(await store.accepts(bearer))) return fail(res, 401, "Assistant access is off, or the token is wrong. Turn it on in Kumiren's Settings.", { "WWW-Authenticate": 'Bearer realm="kumiren"' });
    // Each request stands alone: nothing to resume, so nothing is kept between calls.
    if (req.method !== "POST") return fail(res, 405, "Use POST.", { Allow: "POST" });
    const body = await readBody(req);
    if (body === null) return fail(res, 413, "Request is too large.");
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return fail(res, 400, "Not valid JSON.");
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    const server = assistantServer({ store, readPlan, origin: originOf(req) });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, parsed);
  }

  async function api(req: IncomingMessage, res: ServerResponse) {
    if (!isLocalRequest(req)) return fail(res, 403, "Local requests only.");
    const route = new URL(req.url ?? "/", "http://localhost").pathname;
    const json = async (): Promise<Record<string, unknown> | null> => {
      if (!req.headers["content-type"]?.startsWith("application/json")) return null;
      const body = await readBody(req);
      try {
        const v = body === null ? null : JSON.parse(body);
        return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };
    if (route === "/") {
      if (req.method === "GET" || req.method === "PUT") {
        if (req.method === "PUT") {
          const patch = await json();
          if (!patch) return fail(res, 400, "Expected a JSON object.");
          const flag = (k: string) => (typeof patch[k] === "boolean" ? (patch[k] as boolean) : undefined);
          await store.setSettings({ enabled: flag("enabled"), redact: flag("redact"), newToken: flag("newToken") });
        }
        const s = await store.settings();
        const state: AssistantState = { enabled: s.enabled, redact: s.redact, token: s.enabled ? s.token : null, url: `${originOf(req)}/mcp`, folder: process.env.KUMIREN_FOLDER || folder, activity: await store.activity() };
        return send(res, 200, JSON.stringify(state));
      }
      return fail(res, 405, "Method not allowed.", { Allow: "GET, PUT" });
    }
    if (route === "/proposals") {
      if (req.method !== "GET") return fail(res, 405, "Method not allowed.", { Allow: "GET" });
      const current = await readPlan();
      const all = await store.proposals();
      return send(res, 200, JSON.stringify({ revision: current?.revision ?? null, enabled: (await store.settings()).enabled, proposals: all satisfies Proposal[] }));
    }
    const one = /^\/proposals\/([\w-]+)$/.exec(route);
    if (one) {
      if (req.method !== "POST") return fail(res, 405, "Method not allowed.", { Allow: "POST" });
      const body = await json();
      const status = body?.status;
      if (status !== "approved" && status !== "declined") return fail(res, 400, "Status is approved or declined.");
      const applied = Array.isArray(body?.applied) && body.applied.every((n) => Number.isInteger(n)) ? (body.applied as number[]) : undefined;
      const done = await store.resolve(one[1], status, { note: typeof body?.note === "string" ? body.note : undefined, applied });
      return done ? send(res, 200, JSON.stringify(done)) : fail(res, 404, "That suggestion isn't waiting any more.");
    }
    return fail(res, 404, "Not found.");
  }

  const guarded = (handler: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>) => async (req: IncomingMessage, res: ServerResponse) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!res.headersSent) fail(res, 500, (err as Error).message);
      else res.end();
    }
  };

  const serve = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use("/mcp", guarded(mcp));
    server.middlewares.use("/api/assistant", guarded(api));
  };
  return { name: "kumiren-assistant", configureServer: serve, configurePreviewServer: serve };
}
