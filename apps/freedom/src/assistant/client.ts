import { useCallback, useEffect, useState } from "react";
import type { AssistantState, Proposal } from "./types";

/* The page's side of assistant access (served by server/assistant/plugin.ts). Nothing here leaves this machine. */

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Couldn't reach Kumiren Freedom. Is it still running?");
  }
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Kumiren answered ${res.status}.`);
  return (await res.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const getAssistant = () => request<AssistantState>("/api/assistant");
export const setAssistant = (patch: { enabled?: boolean; redact?: boolean; newToken?: boolean }) => request<AssistantState>("/api/assistant", json("PUT", patch));
export const setDown = (id: string, status: "approved" | "declined", note: string, applied?: number[]) => request<Proposal>(`/api/assistant/proposals/${id}`, json("POST", { status, note, applied }));

export interface Suggestions {
  /** Waiting for the household, newest first. */
  pending: Proposal[];
  /** Whether assistant access is on. */
  enabled: boolean;
  /** The plan file's revision as the server has it. */
  revision: string | null;
  /** Asks again now (after setting one down). */
  reload: () => void;
}

const POLL_MS = 8000;

/** What an assistant has suggested, asked for again every few seconds while the page is in view. Quiet when there is nothing or the server can't be reached. */
export function useSuggestions(): Suggestions {
  const [state, setState] = useState<{ pending: Proposal[]; revision: string | null; enabled: boolean }>({ pending: [], revision: null, enabled: false });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let current = true;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      request<{ revision: string | null; enabled: boolean; proposals: Proposal[] }>("/api/assistant/proposals").then(
        (r) => current && setState({ revision: r.revision, enabled: r.enabled, pending: r.proposals.filter((p) => p.status === "pending") }),
        () => undefined,
      );
    };
    ask();
    const timer = setInterval(ask, POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [tick]);
  return { ...state, reload };
}
