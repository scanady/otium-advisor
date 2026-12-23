import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { samplePlan } from "@kumiren/engine/plan";
import { revisionOf } from "@kumiren/local-server/http";
import { AssistantStore, MOST_PENDING } from "./store";
import { assistantServer } from "./tools";

let dir: string;
let store: AssistantStore;
let client: Client;

const planText = () => `${JSON.stringify(samplePlan(), null, 2)}\n`;
const readPlan = async () => ({ plan: samplePlan(), revision: revisionOf(planText()) });

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "kumiren-assistant-"));
  await writeFile(path.join(dir, "plan.json"), planText());
  store = new AssistantStore(path.join(dir, "plan.json"));
  const server = assistantServer({ store, readPlan, origin: "http://127.0.0.1:5317" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
});

afterEach(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { error: !!r.isError, text: r.content[0].text };
};

describe("access", () => {
  it("accepts a token only while access is on, and a new token replaces the old", async () => {
    expect(await store.accepts("x")).toBe(false);
    const on = await store.setSettings({ enabled: true });
    expect(on.token).toBeTruthy();
    expect(await store.accepts(on.token!)).toBe(true);
    expect(await store.accepts(`${on.token}x`)).toBe(false);
    const fresh = await store.setSettings({ newToken: true });
    expect(await store.accepts(on.token!)).toBe(false);
    expect(await store.accepts(fresh.token!)).toBe(true);
    await store.setSettings({ enabled: false });
    expect(await store.accepts(fresh.token!)).toBe(false);
  });
});

describe("proposals", () => {
  const make = () => ({ title: "t", rationale: "r", ops: [], text: [], saw: [], before: {} as never, after: {} as never, changes: [], basedOn: "x" });

  it("holds ten waiting at most, and an expired or settled one can't be settled again", async () => {
    for (let i = 0; i < MOST_PENDING; i++) expect(await store.add(make)).not.toBe("full");
    expect(await store.add(make)).toBe("full");
    const [first] = await store.proposals();
    expect((await store.resolve(first.id, "declined", { note: "no" }))?.status).toBe("declined");
    expect(await store.resolve(first.id, "approved")).toBeNull();
    const later = new Date(Date.now() + 8 * 86_400_000);
    expect(await store.resolve((await store.proposals())[1].id, "approved", {}, later)).toBeNull();
  });
});

describe("tools", () => {
  it("turns back words the household's glossary rules out, and stores nothing", async () => {
    const r = await call("propose_changes", { title: "Move your retirement date", rationale: "Because.", ops: [{ op: "setStopWorkingAge", person: 0, age: 64 }] });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/retirement date/);
    expect(await store.proposals()).toEqual([]);
  });

  it("prices a proposal on the engine, keeps it waiting, and reports what became of it", async () => {
    const made = await call("propose_changes", { title: "Work two years longer", rationale: "Two more years of saving closes some of the gap.", ops: [{ op: "setStopWorkingAge", person: 0, age: 64 }] });
    expect(made.error).toBe(false);
    const { id, review } = JSON.parse(made.text);
    expect(review).toBe("http://127.0.0.1:5317/#/decide/assistant");
    const [stored] = await store.proposals();
    expect(stored).toMatchObject({ id, status: "pending", text: ["Alex stops working at 64"] });
    expect(stored.before.freedom).not.toBe(stored.after.freedom);

    await store.resolve(id, "approved", { applied: [0], note: "good" });
    const status = JSON.parse((await call("get_proposal_status", { id })).text);
    expect(status[0]).toMatchObject({ status: "approved", note: "good", kept: ["Alex stops working at 64"] });
    expect((await call("withdraw_proposal", { id })).error).toBe(true);
  });

  it("keeps a layout that binds its figures, and turns back one that writes them by hand", async () => {
    const root = { id: "root", component: "Column", children: ["c"] };
    const bad = await call("propose_changes", { title: "Work longer", rationale: "More years of saving.", ops: [{ op: "setStopWorkingAge", person: 0, age: 64 }], surface: { components: [{ id: "root", component: "Text", text: "Freedom moves to 2038" }] } });
    expect(bad.error).toBe(true);
    expect(bad.text).toMatch(/bind the figure/);
    expect(await store.proposals()).toEqual([]);
    const good = await call("propose_changes", {
      title: "Work longer",
      rationale: "More years of saving.",
      ops: [{ op: "setStopWorkingAge", person: 0, age: 64 }],
      surface: { components: [root, { id: "c", component: "Compare", label: "Freedom date", before: { "@path": "/before/freedom" }, after: { "@path": "/after/freedom" } }] },
    });
    expect(good.error).toBe(false);
    expect((await store.proposals())[0].surface?.components).toHaveLength(2);
  });

  it("lists what is open on Decide, and prices every option of one decision", async () => {
    const open = JSON.parse((await call("list_decisions")).text);
    expect(open.length).toBeGreaterThan(0);
    expect(open[0]).toEqual(expect.objectContaining({ key: expect.any(String), question: expect.any(String), from: expect.any(String) }));
    const one = JSON.parse((await call("list_decisions", { key: "freedom-date" })).text);
    expect(one.options.length).toBeGreaterThan(1);
    expect(one.options.every((o: { figures: unknown }) => o.figures)).toBe(true);
    expect(one.options.filter((o: { suggested: boolean }) => o.suggested).length).toBeLessThanOrEqual(1);
    const missing = await call("list_decisions", { key: "nope" });
    expect(missing.error).toBe(true);
    expect(missing.text).toMatch(/list_decisions/);
  }, 60_000);

  it("explains what a figure rests on, biggest move first, in the page's words", async () => {
    const r = JSON.parse((await call("explain_figure", { figure: "needs-last" })).text);
    expect(r.means).toMatch(/market runs/);
    expect(r.restsOn.length).toBeGreaterThan(1);
    expect(r.restsOn[0]).toEqual(expect.objectContaining({ input: expect.any(String), tried: expect.any(String), where: expect.any(String), moves: expect.stringMatching(/points? (lower|higher)/) }));
    const size = (m: string) => Number(/^(\d+)/.exec(m)?.[1] ?? 0);
    expect(r.restsOn.map((x: { moves: string }) => size(x.moves))).toEqual([...r.restsOn.map((x: { moves: string }) => size(x.moves))].sort((a, b) => b - a));
  }, 60_000);

  it("says why changes don't fit instead of storing or pricing them", async () => {
    const r = await call("what_if", { ops: [{ op: "setGoal", id: "missing", amount: 10 }] });
    expect(r.error).toBe(true);
    expect(r.text).toMatch(/isn't in the plan/);
  });

  it("leaves names and what people wrote out of the plan when asked, and logs every call", async () => {
    await store.setSettings({ redact: true });
    const { text } = await call("get_plan", { detail: "full" });
    expect(text).not.toContain("Alex");
    expect(JSON.parse(text).redacted).toBe(true);
    const names = (await store.activity()).map((a) => a.tool);
    expect(names).toContain("get_plan");
  });
});
