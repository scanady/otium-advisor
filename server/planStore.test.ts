import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { samplePlan } from "../src/plan";
import { BACKUPS_KEPT, MAX_BODY_BYTES, backUpPlan, planStore } from "./planStore";

let dir: string;
let server: Server;
let url: string;

/** The plugin's middleware on a real HTTP server, serving a plan file in a temporary folder. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "otium-plan-"));
  let handler!: (req: IncomingMessage, res: ServerResponse) => void;
  const plugin = planStore(path.join(dir, "plan.json"));
  (plugin.configureServer as (s: unknown) => void)({ middlewares: { use: (_path: string, fn: typeof handler) => (handler = fn) } });
  server = createServer((req, res) => handler(req, res));
  // The project targets ES2022, which has no Promise.withResolvers.
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  url = `http://127.0.0.1:${port}/api/plan`;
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
    const saved = JSON.parse(await readFile(path.join(dir, "plan.json"), "utf8"));
    expect(sent.map((b) => JSON.stringify(JSON.parse(b)))).toContain(JSON.stringify(saved));
    expect(await readdir(dir)).toEqual(["plan.json"]);
  });

  it("says why a body can't be saved, and leaves the saved plan alone", async () => {
    await put(planWithVision("first"));
    const before = await readFile(path.join(dir, "plan.json"), "utf8");
    expect((await put("{oops")).status).toBe(400);
    expect((await put(JSON.stringify({ version: 3 }))).status).toBe(400);
    expect((await put(JSON.stringify({ ...samplePlan(), people: [] }))).status).toBe(400);
    expect((await put(planWithVision("x".repeat(MAX_BODY_BYTES)))).status).toBe(413);
    expect(await readFile(path.join(dir, "plan.json"), "utf8")).toBe(before);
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
    expect(JSON.parse(await readFile(path.join(dir, "plan.json"), "utf8")).people[0].vision).toBe("from another window");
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
    const made = await backUpPlan(file(), at(5));
    expect(made).toBe(path.join(dir, "backups", "plan-2026-12-01-093005.json"));
    expect(await readFile(made!, "utf8")).toBe(planWithVision("a"));
  });

  it("does nothing without a plan file, and skips a copy identical to the newest backup", async () => {
    expect(await backUpPlan(file(), at(1))).toBeNull();
    await expect(backups()).rejects.toThrow();
    await writeFile(file(), planWithVision("a"));
    await backUpPlan(file(), at(1));
    expect(await backUpPlan(file(), at(2))).toBeNull();
    expect(await backups()).toHaveLength(1);
    await writeFile(file(), planWithVision("b"));
    expect(await backUpPlan(file(), at(3))).not.toBeNull();
    expect(await backups()).toHaveLength(2);
  });

  it("keeps the newest 20 and deletes the older ones", async () => {
    for (let i = 0; i < BACKUPS_KEPT + 5; i++) {
      await writeFile(file(), planWithVision(`v${i}`));
      await backUpPlan(file(), new Date(2026, 0, 1, 0, 0, i));
    }
    const kept = await backups();
    expect(kept).toHaveLength(BACKUPS_KEPT);
    expect(await readFile(path.join(dir, "backups", kept[0]), "utf8")).toBe(planWithVision("v5"));
    expect(await readFile(path.join(dir, "backups", kept[kept.length - 1]), "utf8")).toBe(planWithVision("v24"));
  });

  /** Starts a plugin on the plan file, serving it on its own port; its start-up backup runs ahead of any save. */
  const start = async () => {
    let handler!: (req: IncomingMessage, res: ServerResponse) => void;
    const plugin = planStore(file());
    (plugin.configureServer as (s: unknown) => void)({ config: { logger: { warn: () => undefined } }, middlewares: { use: (_path: string, fn: typeof handler) => (handler = fn) } });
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
    expect(await readFile(file(), "utf8")).toContain("this session");
  });

  it("a backup failure stops neither the start nor a save", async () => {
    await writeFile(file(), planWithVision("last session"));
    // A file where the backups folder should be.
    await writeFile(path.join(dir, "backups"), "not a folder");
    const { address, stop } = await start();
    expect((await save(address, planWithVision("after failure"))).status).toBe(204);
    await stop();
    expect(await readFile(file(), "utf8")).toContain("after failure");
  });
});
