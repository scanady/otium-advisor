import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaver, type SaveReport } from "@kumiren/ui/saver";
import { planCopyName, readPlanFile } from "./persist";
import { samplePlan, type Plan } from "@kumiren/engine/plan";

const named = (name: string): Plan => ({ ...samplePlan(), people: samplePlan().people.map((p) => ({ ...p, name })) });
const nameIn = (body: string) => (JSON.parse(body) as Plan).people[0].name;

describe("the saver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A transport whose requests finish when the test says so. */
  function transport() {
    const sent: string[] = [];
    const open: { ok: () => void; fail: (message: string) => void }[] = [];
    const send = (body: string) => {
      sent.push(nameIn(body));
      return new Promise<void>((resolve, reject) => open.push({ ok: resolve, fail: (m) => reject(new Error(m)) }));
    };
    return { sent, open, send };
  }

  it("never has two requests out at once, and the newest plan is the last one sent", async () => {
    const t = transport();
    const saver = createSaver(t.send, () => {});
    saver.save(named("a"));
    await vi.advanceTimersByTimeAsync(500);
    saver.save(named("b"));
    await vi.advanceTimersByTimeAsync(500);
    saver.save(named("c"));
    await vi.advanceTimersByTimeAsync(500);
    expect(t.sent).toEqual(["a"]);
    t.open[0].ok();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent).toEqual(["a", "c"]);
  });

  it("sends at once when the page is closing, and keeps a failed plan for another try", async () => {
    const t = transport();
    const reports: SaveReport[] = [];
    const saver = createSaver(t.send, (r) => reports.push(r));
    saver.save(named("a"));
    saver.flush();
    expect(t.sent).toEqual(["a"]);
    t.open[0].fail("Couldn't reach Kumiren Freedom to save.");
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.failed).toBe(true);
    expect(reports.at(-1)).toEqual({ state: "error", message: "Couldn't reach Kumiren Freedom to save." });
    saver.flush();
    expect(t.sent).toEqual(["a", "a"]);
    t.open[1].ok();
    await vi.advanceTimersByTimeAsync(0);
    expect(saver.failed).toBe(false);
    expect(reports.at(-1)).toEqual({ state: "saved" });
  });
});

describe("flushing the saver", () => {
  it("resolves only once what was waiting, and what came in while it was sent, has gone", async () => {
    const sent: string[] = [];
    const open: (() => void)[] = [];
    const saver = createSaver(
      (body) => {
        sent.push(nameIn(body));
        return new Promise<void>((resolve) => open.push(resolve));
      },
      () => {},
    );
    saver.save(named("a"));
    let done = false;
    const flushed = saver.flush().then(() => (done = true));
    saver.save(named("b"));
    open[0]();
    await vi.waitFor(() => expect(sent).toEqual(["a", "b"]));
    expect(done).toBe(false);
    open[1]();
    await flushed;
    expect(done).toBe(true);
  });

  it("resolves at once with nothing to send", async () => {
    await createSaver(() => Promise.reject(new Error("never sent")), () => {}).flush();
  });
});

describe("a downloaded copy of the plan", () => {
  it("is named by the local date", () => {
    expect(planCopyName(new Date(2026, 0, 5, 23, 59))).toBe("kumiren-plan-2026-01-05.json");
    expect(planCopyName(new Date(2026, 11, 25))).toBe("kumiren-plan-2026-12-25.json");
  });
});

describe("opening the plan file", () => {
  it("says what is wrong with a file it can't open", () => {
    expect(() => readPlanFile("{oops")).toThrow(/isn't a readable plan file/);
    expect(() => readPlanFile("null")).toThrow(/different version/);
    expect(() => readPlanFile(JSON.stringify({ ...samplePlan(), version: 4 }))).toThrow(/different version/);
    expect(() => readPlanFile(JSON.stringify({ ...samplePlan(), people: [] }))).toThrow(/no one in it/);
  });

  it("opens an older file, and the same plan comes back from what it saves", () => {
    const old = JSON.stringify({ ...samplePlan(), version: 2 });
    const { plan, repairs } = readPlanFile(old);
    expect(plan.version).toBe(3);
    expect(repairs).toEqual([]);
    expect(readPlanFile(JSON.stringify(plan)).plan).toEqual(plan);
  });

  // The sample file is only there on a dev machine, until its server first saves.
  it.skipIf(!existsSync(".sample/plan.json"))("reports nothing for the sample file", () => {
    expect(readPlanFile(readFileSync(".sample/plan.json", "utf8")).repairs).toEqual([]);
  });
});
