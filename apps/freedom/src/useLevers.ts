import { useMemo } from "react";
import { availableLevers, type LeverImpact } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { usePlanJob } from "./usePlanJob";

type Posted = Omit<LeverImpact, "lever"> & { leverId: string };

const spawn = () => new Worker(new URL("./levers.worker.ts", import.meta.url), { type: "module" });

/**
 * Ranked levers for `plan`, computed in a worker so typing never waits on ~10 extra projections.
 * `impacts` is the last finished ranking while a newer one is in flight; `ready` is false until the
 * first ranking has landed, so nothing built on it is shown half-finished.
 */
export function useLevers(plan: Plan | null, today: Date): { impacts: LeverImpact[]; ready: boolean } {
  const done = usePlanJob<Posted[]>(spawn, plan, today, { delayMs: 150, interrupt: true, cache: { name: "levers", version: import.meta.env.PROD ? __BUILD_ID__ : null } });
  return useMemo(() => {
    if (!done) return { impacts: [], ready: false };
    const byId = new Map(availableLevers(done.plan, today).map((l) => [l.id, l]));
    const impacts = done.value.flatMap(({ leverId, ...rest }) => {
      const lever = byId.get(leverId);
      return lever ? [{ ...rest, lever }] : [];
    });
    return { impacts, ready: true };
  }, [done, today]);
}
