import type { AdvisorWork } from "./advisorWork";
import type { AdvisorSnapshot } from "./decisions";
import type { Free } from "./decisions/search";
import type { Searched } from "./decisions/types";
import type { PricedOptions } from "./decisions/view";
import type { Plan } from "@kumiren/engine/plan";
import type { JobWorker } from "./usePlanJob";

/** The most workers one advisor run uses, whatever the machine has. */
const MOST = 5;

/** How many workers to use: the cores the machine has, less two for the page and the other background work. */
export const poolSize = (cores: number): number => Math.max(2, Math.min(MOST, cores - 2));

/** Splits `keys` into `n` shares of about equal size, dealt out in turn so a run of dear decisions is spread. */
export function deal<T>(items: T[], n: number): T[][] {
  const shares: T[][] = Array.from({ length: Math.max(1, n) }, () => []);
  items.forEach((x, i) => shares[i % shares.length].push(x));
  return shares.filter((s) => s.length > 0);
}

type Send = <V>(worker: Worker, work: AdvisorWork) => Promise<V>;

/**
 * The advisor's answer for a plan, worked out by several workers at once: pricing every option of every decision is a
 * few dozen independent projections, so the decisions are dealt out between the workers while one weighs the figures;
 * then one worker finishes what depends on them all. It looks to the page like one worker (`usePlanJob` posts
 * `{ id, plan, today }` and gets `{ id, value }`), and ending it ends them all.
 */
export class AdvisorPool implements JobWorker {
  onmessage: ((e: MessageEvent<{ id: number; value: AdvisorSnapshot }>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: ((e: MessageEvent) => void) | null = null;
  private workers: Worker[] = [];
  private ended = false;

  constructor(
    private readonly spawn: () => Worker,
    private readonly size = poolSize(navigator.hardwareConcurrency || 4),
  ) {}

  postMessage(job: { id: number; plan: Plan; today: number }): void {
    this.run(job).then(
      (value) => {
        if (!this.ended) this.onmessage?.({ data: { id: job.id, value } } as MessageEvent<{ id: number; value: AdvisorSnapshot }>);
      },
      () => {
        if (!this.ended) this.onerror?.(new ErrorEvent("error"));
        this.terminate();
      },
    );
  }

  terminate(): void {
    this.ended = true;
    for (const w of this.workers) w.terminate();
    this.workers = [];
  }

  private worker(i: number): Worker {
    if (this.ended) throw new Error("ended");
    return (this.workers[i] ??= this.spawn());
  }

  private async run({ id, plan, today }: { id: number; plan: Plan; today: number }): Promise<AdvisorSnapshot> {
    const send: Send = (worker, work) =>
      new Promise((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<{ value: never }>) => resolve(e.data.value);
        worker.onerror = reject;
        worker.onmessageerror = reject;
        worker.postMessage({ ...work, id, plan, today });
      });

    const first = this.worker(0);
    const keys = await send<string[]>(first, { kind: "keys" });
    // One worker weighs the figures, then searches the choices that cost nothing; the rest share the decisions.
    const shares = deal(keys, this.size - 1);
    const [priced, { weighed: material, free }] = await Promise.all([
      Promise.all(shares.map((share, i) => send<PricedOptions>(this.worker(i + 1), { kind: "price", keys: share }))).then((parts) => Object.assign({}, ...parts) as PricedOptions),
      // One after the other on the same worker: it answers one request at a time.
      send<[string, number][]>(first, { kind: "material" }).then(async (weighed) => ({ weighed, free: await send<Free>(first, { kind: "free" }) })),
    ]);
    const done = await send<{ priced: PricedOptions; searched: Searched }>(first, { kind: "search", priced, free });
    return send<AdvisorSnapshot>(first, { kind: "finish", priced: done.priced, searched: done.searched, material });
  }
}
