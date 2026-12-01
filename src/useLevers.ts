import { useEffect, useRef, useState } from "react";
import { availableLevers, type LeverImpact } from "./engine";
import type { Plan } from "./plan";

type Posted = Omit<LeverImpact, "lever"> & { leverId: string };

/**
 * Ranked levers for `plan`, computed in a worker so typing never waits on ~10 extra
 * projections. Returns the last finished ranking while a newer one is in flight.
 */
export function useLevers(plan: Plan | null, today: Date): LeverImpact[] {
  const [impacts, setImpacts] = useState<LeverImpact[]>([]);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const latestPlan = useRef<Plan | null>(null);
  const latestToday = useRef(today);

  useEffect(() => {
    const w = new Worker(new URL("./levers.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ id: number; impacts: Posted[] }>) => {
      if (e.data.id !== seq.current || !latestPlan.current) return;
      const byId = new Map(availableLevers(latestPlan.current, latestToday.current).map((l) => [l.id, l]));
      setImpacts(
        e.data.impacts.flatMap(({ leverId, ...rest }) => {
          const lever = byId.get(leverId);
          return lever ? [{ ...rest, lever }] : [];
        }),
      );
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  useEffect(() => {
    if (!plan || !worker.current) return;
    latestPlan.current = plan;
    latestToday.current = today;
    const id = ++seq.current;
    const timer = setTimeout(() => worker.current?.postMessage({ id, plan, today: today.getTime() }), 150);
    return () => clearTimeout(timer);
  }, [plan, today]);

  return impacts;
}
