import { useEffect, useRef, useState } from "react";
import type { AdvisorSnapshot } from "./decisions";
import type { Plan } from "./plan";

/**
 * Every decision's options priced and every figure weighed for `plan`, in a worker so typing never
 * waits on dozens of projections. Returns the last finished snapshot while a newer one runs.
 */
export function useAdvisor(plan: Plan | null): AdvisorSnapshot | null {
  const [snapshot, setSnapshot] = useState<AdvisorSnapshot | null>(null);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const w = new Worker(new URL("./advisor.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ id: number; snapshot: AdvisorSnapshot }>) => {
      if (e.data.id === seq.current) setSnapshot(e.data.snapshot);
    };
    worker.current = w;
    return () => w.terminate();
  }, []);

  useEffect(() => {
    if (!plan || !worker.current) return;
    const id = ++seq.current;
    const timer = setTimeout(() => worker.current?.postMessage({ id, plan, today: Date.now() }), 300);
    return () => clearTimeout(timer);
  }, [plan]);

  return snapshot;
}
