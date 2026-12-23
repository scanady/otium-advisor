import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { samplePlan } from "@kumiren/engine/plan";
import { BACKUPS_KEPT, backUpPlan } from "@kumiren/local-server/backups";
import { MAX_BODY_BYTES } from "@kumiren/local-server/http";
import { PlanFiles } from "@kumiren/local-server/planFiles";
import { planStore } from "./planStore";

let dir: string;
let server: Server;
let url: string;

/** Mounted the way connect does: the handler sees the address without the mount path ("/info", "" for the plan itself). */
const mounted = (mount: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => (req: IncomingMessage, res: ServerResponse) => {
  req.url = (req.url ?? "").slice(mount.length);
  fn(req, res);
};

/** The plugin's middleware on a real HTTP server, serving a plan file in a temporary folder. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "kumiren-plan-"));
  let handler!: (req: IncomingMessage, res: ServerResponse) => void;
  const plugin = planStore(new PlanFiles(path.join(dir, "plan.json")), dir);
  (plugin.configureServer as (s: unknown) => void)({ middlewares: { use: (mount: string, fn: typeof handler) => (handler = mounted(mount, fn)) } });
  server = createServer((req, res) => handler(req, res));
  // The project targets ES2022, which has no Promise.withResolvers.
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  url = `http://127.0.0.1:${port}/api/plan`;
  // Answered once the start-up backup is done, so it can't pick up what a test is about to write.
  await fetch(url);
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(dir, { recursive: true, force: true });
});

const put = (body: string, headers: Record<string, string> = {}) => fetch(url, { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body });
const planWithVision = (vision: string) => JSON.stringify({ ...samplePlan(), people: samplePlan().people.map((p) => ({ ...p, vision })) });

describe("saving the plan file", () => {
  it("keeps the file whole when several saves arrive together", async () => {
    const sent = Array.from({ length: 30 }, (_, i) => planWithVision("x".repeat(1 + ((i * 7919) % 40_000))));
    const replies = await Promise.all(sent.map((body) => put(body)));
    expect(replies.map((r) => r.status)).toEqual(sent.map(() => 204));
    const saved = await (await fetch(url)).json();
    expect(sent.map((b) => JSON.parse(b))).toContainEqual(saved);
    expect((await readdir(dir)).filter((f) => !f.startsWith(".")).sort()).toEqual(["freedom.json", "household.json"]);
  });

  it("says why a body can't be saved, and leaves the saved plan alone", async () => {
    await put(planWithVision("first"));
    const before = await (await fetch(url)).text();
    expect((await put("{oops")).status).toBe(400);
    expect((await put(JSON.stringify({ version: 3 }))).status).toBe(400);
    expect((await put(JSON.stringify({ ...samplePlan(), people: [] }))).status).toBe(400);
    expect((await put(planWithVision("x".repeat(MAX_BODY_BYTES)))).status).toBe(413);
    expect(await (await fetch(url)).text()).toBe(before);
  });

  it("refuses a save based on a plan that has since changed", async () => {
    expect((await fetch(url)).status).toBe(404);
    const first = await put(planWithVision("a"), { "If-Match": '"absent"' });
    expect(first.status).toBe(204);
    const opened = (await fetch(url)).headers.get("ETag")!;
    const other = await put(planWithVision("from another window"), { "If-Match": opened });
    expect(other.status).toBe(204);
    const stale = await put(planWithVision("from the page that was left open"), { "If-Match": opened });
    expect(stale.status).toBe(409);
    expect((await (await fetch(url)).json()).people[0].vision).toBe("from another window");
    const next = await put(planWithVision("after reloading"), { "If-Match": stale.headers.get("ETag")! });
    expect(next.status).toBe(204);
  });

  it("notices a plan file replaced behind its back", async () => {
    await put(planWithVision("a"));
    const opened = (await fetch(url)).headers.get("ETag")!;
    await writeFile(path.join(dir, "plan.json"), planWithVision("restored backup"));
    expect((await put(planWithVision("b"), { "If-Match": opened })).status).toBe(409);
  });
});

describe("plan backups", () => {
  const file = () => path.join(dir, "plan.json");
  const backups = () => readdir(path.join(dir, "backups"));
  const at = (s: number) => new Date(2026, 11, 1, 9, 30, s);

  it("copies the plan beside it, named by local date and time", async () => {
    await writeFile(file(), planWithVision("a"));
    const made = await backUpPlan(new PlanFiles(file()), at(5));
    expect(made).toBe(path.join(dir, "backups", "plan-2026-12-01-093005.json"));
    expect(await readFile(made!, "utf8")).toBe(planWithVision("a"));
  });

  it("does nothing without a plan file, and skips a copy identical to the newest backup", async () => {
    expect(await backUpPlan(new PlanFiles(file()), at(1))).toBeNull();
    await expect(backups()).rejects.toThrow();
    await writeFile(file(), planWithVision("a"));
    await backUpPlan(new PlanFiles(file()), at(1));
    expect(await backUpPlan(new PlanFiles(file()), at(2))).toBeNull();
    expect(await backups()).toHaveLength(1);
    await writeFile(file(), planWithVision("b"));
    expect(await backUpPlan(new PlanFiles(file()), at(3))).not.toBeNull();
    expect(await backups()).toHaveLength(2);
  });

  it("keeps the newest 20 and deletes the older ones", async () => {
    for (let i = 0; i < BACKUPS_KEPT + 5; i++) {
      await writeFile(file(), planWithVision(`v${i}`));
      await backUpPlan(new PlanFiles(file()), new Date(2026, 0, 1, 0, 0, i));
    }
    const kept = await backups();
    expect(kept).toHaveLength(BACKUPS_KEPT);
    expect(await readFile(path.join(dir, "backups", kept[0]), "utf8")).toBe(planWithVision("v5"));
    expect(await readFile(path.join(dir, "backups", kept[kept.length - 1]), "utf8")).toBe(planWithVision("v24"));
  });

  /** Starts a plugin on the plan file, serving it on its own port; its start-up backup runs ahead of any save. */
  const start = async () => {
    let handler!: (req: IncomingMessage, res: ServerResponse) => void;
    const plugin = planStore(new PlanFiles(file()), dir);
    (plugin.configureServer as (s: unknown) => void)({ config: { logger: { warn: () => undefined } }, middlewares: { use: (mount: string, fn: typeof handler) => (handler = mounted(mount, fn)) } });
    const second = createServer((req, res) => handler(req, res));
    await new Promise<void>((resolve) => second.listen(0, "127.0.0.1", resolve));
    return { address: `http://127.0.0.1:${(second.address() as AddressInfo).port}/api/plan`, stop: () => new Promise<void>((resolve) => second.close(() => resolve())) };
  };
  const save = (address: string, body: string) => fetch(address, { method: "PUT", headers: { "Content-Type": "application/json" }, body });

  it("is taken when the server starts, before the first save replaces the file", async () => {
    await writeFile(file(), planWithVision("last session"));
    const { address, stop } = await start();
    expect((await save(address, planWithVision("this session"))).status).toBe(204);
    await stop();
    const [name] = await backups();
    expect(await readFile(path.join(dir, "backups", name), "utf8")).toBe(planWithVision("last session"));
    expect(await new PlanFiles(file()).read()).toContain("this session");
  });

  it("a backup failure stops neither the start nor a save", async () => {
    await writeFile(file(), planWithVision("last session"));
    // A file where the backups folder should be.
    await writeFile(path.join(dir, "backups"), "not a folder");
    const { address, stop } = await start();
    expect((await save(address, planWithVision("after failure"))).status).toBe(204);
    await stop();
    expect(await new PlanFiles(file()).read()).toContain("after failure");
  });
});

describe("the plan file's backups over HTTP", () => {
  const file = () => path.join(dir, "plan.json");
  const backupsDir = () => path.join(dir, "backups");
  const info = () => fetch(`${url}/info`);
  const restore = (body: unknown, headers: Record<string, string> = {}) => fetch(`${url}/restore`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  /** Three backups, oldest first, then a plan file that is none of them. */
  const seed = async () => {
    for (let i = 0; i < 3; i++) {
      await writeFile(file(), planWithVision(`v${i}`));
      await backUpPlan(new PlanFiles(file()), new Date(2026, 11, 1, 9, 30, i));
    }
    await writeFile(file(), planWithVision("now"));
  };

  it("says where the files are, from the Kumiren folder, and lists the backups newest first", async () => {
    expect(await (await info()).json()).toEqual({ files: ["household.json", "freedom.json"], backups: [] });
    await seed();
    const body = await (await info()).json();
    expect(body.backups.map((b: { name: string }) => b.name)).toEqual(["plan-2026-12-01-093002.json", "plan-2026-12-01-093001.json", "plan-2026-12-01-093000.json"]);
    expect(new Date(body.backups[0].date).getTime()).toBe(new Date(2026, 11, 1, 9, 30, 2).getTime());
    expect(body.backups[0].bytes).toBe(Buffer.byteLength(planWithVision("v2")));
  });

  it("puts a backup back as the plan after keeping what was there, and hands out the new revision", async () => {
    await seed();
    const res = await restore({ name: "plan-2026-12-01-093001.json" });
    expect(res.status).toBe(204);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("v1"));
    const kept = await Promise.all((await readdir(backupsDir())).map((n) => readFile(path.join(backupsDir(), n), "utf8")));
    expect(kept).toContain(planWithVision("now"));
    expect(res.headers.get("ETag")).toBe((await fetch(url)).headers.get("ETag"));
  });

  it("can be undone straight away by restoring what it kept, even within the same second", async () => {
    await seed();
    await restore({ name: "plan-2026-12-01-093000.json" });
    const [made] = (await (await info()).json()).backups.filter((b: { name: string }) => !b.name.startsWith("plan-2026-12-01-0930"));
    expect(made).toBeDefined();
    expect((await restore({ name: made.name })).status).toBe(204);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("now"));
  });

  it("restores the oldest backup even when making the new one would push it out", async () => {
    for (let i = 0; i < BACKUPS_KEPT; i++) {
      await writeFile(file(), planWithVision(`v${i}`));
      await backUpPlan(new PlanFiles(file()), new Date(2026, 0, 1, 0, 0, i));
    }
    await writeFile(file(), planWithVision("now"));
    const [oldest] = await readdir(backupsDir());
    expect((await restore({ name: oldest })).status).toBe(204);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("v0"));
  });

  it("takes only a backup's own name: nothing outside the backups folder, nothing missing, nothing that isn't a plan", async () => {
    await seed();
    await writeFile(path.join(dir, "secret.json"), planWithVision("secret"));
    await writeFile(path.join(backupsDir(), "plan-2026-12-01-093009.json"), "{oops");
    for (const name of ["../secret.json", "..\\secret.json", "plan-2026-12-01-093000.json/../../secret.json", "secret.json", "", 5, null]) {
      expect((await restore({ name })).status).toBe(400);
    }
    expect((await restore({ name: "plan-2030-01-01-000000.json" })).status).toBe(404);
    expect((await restore({ name: "plan-2026-12-01-093009.json" })).status).toBe(422);
    expect((await fetch(`${url}/restore`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" })).status).toBe(400);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("now"));
  });

  it("refuses to restore over a plan that has changed since the page saw it", async () => {
    await seed();
    const stale = (await fetch(url)).headers.get("ETag")!;
    await writeFile(file(), planWithVision("changed elsewhere"));
    expect((await restore({ name: "plan-2026-12-01-093000.json" }, { "If-Match": stale })).status).toBe(409);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("changed elsewhere"));
  });

  it("answers this machine and its tailnet name only, and only the methods each address takes", async () => {
    await seed();
    // fetch won't send another Host, so the request is made by hand.
    const as = (headers: Record<string, string>, route: string, method: string, body?: string) =>
      new Promise<number>((resolve, reject) => {
        const req = request(`${url}${route}`, { method, headers: { "Content-Type": "application/json", ...headers } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on("error", reject);
        req.end(body);
      });
    const asHost = (host: string, route: string, method: string, body?: string) => as({ Host: host }, route, method, body);
    expect(await asHost("example.com", "/info", "GET")).toBe(403);
    expect(await asHost("example.com", "/restore", "POST", JSON.stringify({ name: "plan-2026-12-01-093000.json" }))).toBe(403);
    // Look-alikes of a tailnet name are someone else's domain.
    expect(await asHost("box.tail1234.ts.net.example.com", "", "GET")).toBe(403);
    expect(await asHost("ts.net", "", "GET")).toBe(403);
    expect(await as({ Host: "box.tail1234.ts.net", Origin: "https://example.com" }, "", "PUT", planWithVision("cross-site"))).toBe(403);
    // Through Tailscale Funnel the request came from the public internet, whatever the name.
    expect(await as({ Host: "box.tail1234.ts.net", "Tailscale-Funnel-Request": "?1" }, "", "GET")).toBe(403);
    expect(await readFile(file(), "utf8")).toBe(planWithVision("now"));
    // The machine's tailnet name, as `tailscale serve` passes it on.
    expect(await asHost("box.tail1234.ts.net:5317", "", "GET")).toBe(200);
    expect(await as({ Host: "box.tail1234.ts.net", Origin: "https://box.tail1234.ts.net:5317" }, "", "PUT", planWithVision("from the tablet"))).toBe(204);
    expect((await fetch(`${url}/info`, { method: "POST" })).status).toBe(405);
    expect((await fetch(`${url}/restore`)).status).toBe(405);
    expect((await fetch(`${url}/nothing`)).status).toBe(404);
  });
});
