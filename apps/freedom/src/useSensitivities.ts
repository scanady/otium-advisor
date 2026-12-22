import type { Plan } from "@kumiren/engine/plan";
import type { AssumptionKey, Sensitivity } from "./sensitivities";
import { usePlanJob } from "./usePlanJob";

const spawn = () => new Worker(new URL("./sensitivities.worker.ts", import.meta.url), { type: "module" });

/**
 * What a point worse on each assumption would do, worked out in a worker so the page opens at once.
 * Empty until the first answer; `stale` is true while the last answer is for an earlier plan.
 */
export function useSensitivities(plan: Plan, today: Date): { sens: Partial<Record<AssumptionKey, Sensitivity>>; stale: boolean } {
  const done = usePlanJob<Partial<Record<AssumptionKey, Sensitivity>>>(spawn, plan, today, { delayMs: 250, interrupt: true });
  return { sens: done?.value ?? {}, stale: done !== null && done.plan !== plan };
}
