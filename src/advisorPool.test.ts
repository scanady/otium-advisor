import { describe, expect, it } from "vitest";
import { AdvisorPool, deal, poolSize } from "./advisorPool";
import { doAdvisorWork, type AdvisorRequest } from "./advisorWork";
import { advisorSnapshot } from "./decisions";
import { HOUSEHOLDS } from "./fixtures/households";

/** A worker that does the work where it stands, a tick later, and counts what it was asked. */
class InlineWorker {
  static all: InlineWorker[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  asked: string[] = [];
  ended = false;
  constructor() {
    InlineWorker.all.push(this);
  }
  postMessage(req: AdvisorRequest) {
    this.asked.push(req.kind);
    setTimeout(() => this.onmessage?.({ data: { id: req.id, value: doAdvisorWork(req) } } as MessageEvent), 0);
  }
  terminate() {
    this.ended = true;
  }
}

describe("sharing out the advisor's work", () => {
  it("deals decisions out in turn, never an empty share", () => {
    expect(deal([1, 2, 3, 4, 5], 2)).toEqual([[1, 3, 5], [2, 4]]);
    expect(deal([1, 2], 5)).toEqual([[1], [2]]);
    expect(deal([], 3)).toEqual([]);
  });

  it("uses the cores there are, less two for the page, between two and five", () => {
    expect([1, 4, 8, 16].map(poolSize)).toEqual([2, 2, 5, 5]);
  });

  it("gives exactly the snapshot one worker gives, from several, and ends them all when ended", async () => {
    InlineWorker.all = [];
    const now = new Date();
    const plan = HOUSEHOLDS.find((h) => h.id === "single")!.plan(now);
    const pool = new AdvisorPool(() => new InlineWorker() as unknown as Worker, 4);
    const answer = await new Promise<unknown>((resolve) => {
      pool.onmessage = (e) => resolve(e.data.value);
      pool.postMessage({ id: 7, plan, today: now.getTime() });
    });
    expect(answer).toEqual(JSON.parse(JSON.stringify(advisorSnapshot(plan, now))));
    // Pricing was shared: more than one worker priced, and one worker weighed the figures.
    expect(InlineWorker.all.filter((w) => w.asked.includes("price")).length).toBeGreaterThan(1);
    pool.terminate();
    expect(InlineWorker.all.every((w) => w.ended)).toBe(true);
  }, 30_000);
});
