import { useMemo } from "react";
import type { AdvisorSnapshot } from "./decisions";
import type { Plan } from "@kumiren/engine/plan";
import { AdvisorPool } from "./advisorPool";
import { usePlanJob } from "./usePlanJob";

/** A snapshot, and whether it still describes the plan on the page. */
export interface AdvisorState extends AdvisorSnapshot {
  /** The plan the snapshot was worked out for. */
  plan: Plan;
  /**
   * True while the figures are being worked out again for a plan edited since. The prices in a
   * snapshot belong to the plan it was made for, so pages must not read them as the current plan's;
   * `open` stays as it was, so counts don't flicker.
   */
  updating: boolean;
}

/** Names the build that works the answer out, so a kept answer never outlives its code. Null when running from source, where the code changes under a running page. */
const CODE = import.meta.env.PROD ? __BUILD_ID__ : null;

const spawn = () => new AdvisorPool(() => new Worker(new URL("./advisor.worker.ts", import.meta.url), { type: "module" }));

/**
 * Every decision's options priced and every figure weighed for `plan`, in a worker so typing never
 * waits on dozens of projections. An edit while a run is going ends that worker and starts another
 * once the plan has sat still for a moment, so stale runs never queue. Returns the last finished
 * snapshot, marked `updating`, until the new one lands.
 */
export function useAdvisor(plan: Plan | null, today: Date): AdvisorState | null {
  const done = usePlanJob<AdvisorSnapshot>(spawn, plan, today, { delayMs: 300, interrupt: true, cache: { name: "advisor", version: CODE } });
  return useMemo(() => (done ? { ...done.value, plan: done.plan, updating: done.plan !== plan } : null), [done, plan]);
}
