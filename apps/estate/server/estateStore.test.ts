import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyEstate } from "@kumiren/engine/estate";
import type { Household, Raw } from "@kumiren/engine/household";
import { normalizePlan, samplePlan } from "@kumiren/engine/plan";
import { PlanFiles } from "@kumiren/local-server/planFiles";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { estateStore } from "./estateStore";

let dir: string;
let server: Server;
let url: string;
const at = (name: string) => path.join(dir, name);
/** The freedom app's own hold on the same folder: another process, as far as either knows. */
let kumiren: PlanFiles;
const plan = () => JSON.parse(JSON.stringify({ ...samplePlan(), synthetic: false })) as Raw;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "kumiren-estate-"));
  kumiren = new PlanFiles(at("plan.json"));
  let handler!: (req: IncomingMessage, res: ServerResponse) => void;
  (estateStore(new PlanFiles(at("plan.json")), dir).configureServer as (s: unknown) => void)({ config: { logger: { warn: () => undefined } }, middlewares: { use: (_: string, fn: typeof handler) => (handler = fn) } });
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/estate`;
  await fetch(url);
});
afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(dir, { recursive: true, force: true });
});

const get = async () => {
  const res = await fetch(url);
  return { ...((await res.json()) as { household: Household | null; estate: unknown; planned: string[]; files: string[] }), tag: res.headers.get("ETag")! };
};
const put = (household: unknown, estate: unknown = emptyEstate(), tag?: string) => fetch(url, { method: "PUT", headers: { "Content-Type": "application/json", ...(tag ? { "If-Match": tag } : {}) }, body: JSON.stringify({ household, estate }) });
const household = (): Household => ({ version: 1, synthetic: false, people: [{ id: "a", name: "Ana", birthYear: 1970, birthMonth: 1 }], state: "FL", savings: { detail: "accounts", balance: 10, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [{ id: "k", name: "", provider: "", kind: "401k", owner: "a", balance: 10 }] }, assets: [], policies: [], sources: {} });
const whole = async () => JSON.parse((await kumiren.queued(() => kumiren.read()))!) as Raw;

describe("an estate on its own", () => {
  it("starts empty, saves two files and no freedom plan, and the freedom app can pick the facts up", async () => {
    expect(await get()).toMatchObject({ household: null, estate: null, planned: [], files: ["household.json", "estate.json"] });
    expect((await put(household())).status).toBe(204);
    expect((await readdir(dir)).filter((f) => !f.startsWith(".")).sort()).toEqual(["estate.json", "household.json"]);
    expect(await get()).toMatchObject({ household: household(), estate: emptyEstate(), planned: [] });
    expect(normalizePlan(await whole())).toMatchObject({ setupDone: false, people: [{ name: "Ana" }], savings: { balance: 10 } });
  });

  it("refuses what another app couldn't open, and keeps what was there", async () => {
    await put(household());
    for (const bad of [{ ...household(), people: [] }, { ...household(), people: [{ id: "a", name: "Ana", birthYear: null }] }, null]) expect((await put(bad)).status).toBe(400);
    expect((await put(household(), { version: 2 })).status).toBe(400);
    expect((await get()).household).toEqual(household());
  });
});

describe("an estate beside a freedom plan", () => {
  for (const [how, seed] of [
    ["in two files", () => kumiren.save(plan())],
    ["in one older file", () => writeFile(at("plan.json"), JSON.stringify({ ...plan(), version: 2 }))],
  ] as const) {
    it(`shares its facts and changes nothing of its own: ${how}`, async () => {
      await seed();
      const before = normalizePlan(await whole());
      const { household: facts, planned, tag } = await get();
      expect(facts!.people.map((p) => p.name)).toEqual(["Alex", "Jordan"]);
      expect(planned).toContain(facts!.people[1].id);
      const people = facts!.people.map((p, i) => (i === 1 ? { ...p, name: "Jo" } : p));
      const assets = [...facts!.assets, { id: "new", name: "", kind: "property" as const, owner: people[0].id, state: "NC", value: 9, basis: 0, loan: null }];
      expect((await put({ ...facts, people, assets }, emptyEstate(), tag)).status).toBe(204);
      const after = normalizePlan(await whole());
      expect(after.people[1]).toEqual({ ...before.people[1], name: "Jo" });
      expect(after.assets.find((a) => a.id === "new")).toMatchObject({ value: 9, owner: 0 });
      expect({ ...after, people: null, assets: null }).toEqual({ ...before, people: null, assets: null });
      expect(after.assets.filter((a) => a.id !== "new")).toEqual(before.assets);
      expect(await readdir(dir)).not.toContain("plan.json");
    });
  }

  it("gives the freedom plan to read, and never takes one back", async () => {
    await kumiren.save(plan());
    const { household: facts, freedom } = (await (await fetch(url)).json()) as { household: Household; freedom: Raw };
    expect(freedom.goals).toEqual(plan().goals);
    const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ household: facts, estate: emptyEstate(), freedom: { ...freedom, goals: [] } }) });
    expect(res.status).toBe(204);
    expect(await whole()).toEqual(plan());
  });

  it("refuses to take away someone or something the freedom plan uses", async () => {
    await kumiren.save(plan());
    const { household: facts } = await get();
    const res = await put({ ...facts, people: facts!.people.slice(0, 1) });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/freedom plan uses/);
    expect((await put({ ...facts, assets: [] })).status).toBe(422);
    expect(await whole()).toEqual(plan());
  });

  it("is told when the other app has saved since, whichever saves second", async () => {
    await kumiren.save(plan());
    const { household: facts, tag } = await get();
    await kumiren.queued(() => kumiren.save({ ...plan(), people: (plan().people as Raw[]).map((p) => ({ ...p, name: "Changed" })) }));
    expect((await put(facts, emptyEstate(), tag)).status).toBe(409);
    expect((await get()).household!.people[0].name).toBe("Changed");
  });

  it("treats the made-up sample as nobody's: starts empty, and leaves none of it behind", async () => {
    await kumiren.save({ ...plan(), synthetic: true });
    expect((await get()).household).toBeNull();
    expect((await put(household())).status).toBe(204);
    expect(await readdir(dir)).not.toContain("freedom.json");
    expect(normalizePlan(await whole()).people.map((p) => p.name)).toEqual(["Ana"]);
  });

  it("never loses or mixes saves when both apps save at once", async () => {
    await kumiren.save(plan());
    const { household: facts } = await get();
    await Promise.all(
      Array.from({ length: 24 }, (_, i) =>
        i % 2 ? kumiren.queued(async () => kumiren.save({ ...JSON.parse((await kumiren.read())!), setupDone: i % 4 === 1 })) : put({ ...facts, people: facts!.people.map((p) => ({ ...p, name: `E${i}` })) }),
      ),
    );
    const end = await whole();
    expect(new Set((end.people as Raw[]).map((p) => p.name)).size).toBe(1);
    expect((end.goals as unknown[]).length).toBe((plan().goals as unknown[]).length);
    expect((await readdir(dir)).filter((f) => f.startsWith(".") || f.endsWith(".tmp"))).toEqual([]);
  });

  it("isn't held up for good by an app that stopped in the middle of a save", async () => {
    await kumiren.save(plan());
    await writeFile(at(".plan.lock"), "");
    const { utimes } = await import("node:fs/promises");
    await utimes(at(".plan.lock"), new Date(0), new Date(0));
    expect((await get()).household!.people).toHaveLength(2);
    expect(await readFile(at("freedom.json"), "utf8")).toContain("goals");
  });
});
