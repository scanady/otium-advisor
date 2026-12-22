import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ActivityEntry, Proposal } from "../../src/assistant/types";
import { writeAtomically } from "@kumiren/local-server/files";

/*
 * What the assistant feature keeps on disk, beside the plan file and never inside it: the switch and token
 * (`assistant.json`), the proposals (`assistant-proposals.json`) and every call an assistant made (`assistant-log.jsonl`).
 * All of it stays on this machine, like the plan.
 */

export interface Settings {
  enabled: boolean;
  redact: boolean;
  token: string | null;
}

const OFF: Settings = { enabled: false, redact: false, token: null };

export const MOST_PENDING = 10;
const PROPOSAL_DAYS = 7;
const LOG_KEPT = 500;

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw err;
  }
}

export class AssistantStore {
  private readonly settingsFile: string;
  private readonly proposalsFile: string;
  private readonly logFile: string;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(planFile: string) {
    const dir = path.dirname(path.resolve(planFile));
    this.settingsFile = path.join(dir, "assistant.json");
    this.proposalsFile = path.join(dir, "assistant-proposals.json");
    this.logFile = path.join(dir, "assistant-log.jsonl");
  }

  /** One change to these files after the ones before it; a failed one must not hold up the next. */
  private queued<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job);
    this.chain = run.catch(() => undefined);
    return run;
  }

  settings = async (): Promise<Settings> => ({ ...OFF, ...(await readJson<Partial<Settings>>(this.settingsFile, {})) });

  /** Turning it on makes a token if there is none; asking for a new one replaces it, so a connection made before stops working. */
  setSettings = (patch: { enabled?: boolean; redact?: boolean; newToken?: boolean }): Promise<Settings> =>
    this.queued(async () => {
      const now = await this.settings();
      const next: Settings = { enabled: patch.enabled ?? now.enabled, redact: patch.redact ?? now.redact, token: now.token };
      if (next.enabled && (!next.token || patch.newToken)) next.token = randomBytes(24).toString("base64url");
      await writeAtomically(this.settingsFile, `${JSON.stringify(next, null, 2)}\n`);
      return next;
    });

  /** Whether `presented` is the token, compared in constant time. */
  async accepts(presented: string | undefined): Promise<boolean> {
    const { enabled, token } = await this.settings();
    if (!enabled || !token || !presented) return false;
    const a = Buffer.from(presented);
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  log = (tool: string, summary: string): Promise<void> =>
    this.queued(async () => {
      await mkdir(path.dirname(this.logFile), { recursive: true });
      await appendFile(this.logFile, `${JSON.stringify({ at: new Date().toISOString(), tool, summary } satisfies ActivityEntry)}\n`, "utf8");
    });

  async activity(n = 20): Promise<ActivityEntry[]> {
    let text = "";
    try {
      text = await readFile(this.logFile, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    return text
      .split("\n")
      .filter(Boolean)
      .slice(-Math.min(n, LOG_KEPT))
      .reverse()
      .map((l) => JSON.parse(l) as ActivityEntry);
  }

  /** Every proposal, newest first; one past its time and still waiting reads as withdrawn. */
  async proposals(now = new Date()): Promise<Proposal[]> {
    const all = await readJson<Proposal[]>(this.proposalsFile, []);
    return all
      .map((p) => (p.status === "pending" && new Date(p.expires) <= now ? { ...p, status: "withdrawn" as const, note: "Expired before anyone looked." } : p))
      .sort((a, b) => b.created.localeCompare(a.created));
  }

  add = (make: () => Omit<Proposal, "id" | "created" | "expires" | "status">, now = new Date()): Promise<Proposal | "full"> =>
    this.queued(async () => {
      const all = await readJson<Proposal[]>(this.proposalsFile, []);
      if (all.filter((p) => p.status === "pending" && new Date(p.expires) > now).length >= MOST_PENDING) return "full";
      const id = randomUUID().slice(0, 8);
      const proposal: Proposal = { ...make(), id, created: now.toISOString(), expires: new Date(now.getTime() + PROPOSAL_DAYS * 86_400_000).toISOString(), status: "pending" };
      await writeAtomically(this.proposalsFile, `${JSON.stringify([...all, proposal], null, 2)}\n`);
      return proposal;
    });

  /** Sets a pending proposal down. Null when there is no such proposal or it is no longer pending. */
  resolve = (id: string, to: Exclude<Proposal["status"], "pending">, extra: { note?: string; applied?: number[] } = {}, now = new Date()): Promise<Proposal | null> =>
    this.queued(async () => {
      const all = await readJson<Proposal[]>(this.proposalsFile, []);
      const at = all.findIndex((p) => p.id === id && p.status === "pending" && new Date(p.expires) > now);
      if (at < 0) return null;
      const next: Proposal = { ...all[at], status: to, resolved: now.toISOString(), ...(extra.note ? { note: extra.note.slice(0, 500) } : {}), ...(extra.applied ? { applied: extra.applied } : {}) };
      all[at] = next;
      await writeAtomically(this.proposalsFile, `${JSON.stringify(all, null, 2)}\n`);
      return next;
    });
}
