import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export const MAX_BODY_BYTES = 1_000_000;
const LOCAL_HOSTS: Record<string, true> = { localhost: true, "127.0.0.1": true, "[::1]": true };

/**
 * This machine, or its name on a Tailscale tailnet (`<machine>.<tailnet>.ts.net`, reached through `tailscale serve`).
 * Only Tailscale controls DNS under ts.net, so no other site can point such a name at this machine (DNS rebinding).
 */
const isTrustedHost = (host: string) => LOCAL_HOSTS[host] === true || /^[a-z0-9-]+(\.[a-z0-9-]+)+\.ts\.net$/.test(host);

function hostname(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(`http://${value}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Reject anything not addressed to this machine or its tailnet name (blocks DNS-rebinding and cross-site writes),
 * and anything Tailscale Funnel brought in from the public internet.
 */
export function isLocalRequest(req: IncomingMessage): boolean {
  if (req.headers["tailscale-funnel-request"] !== undefined) return false;
  const host = hostname(req.headers.host);
  if (!host || !isTrustedHost(host)) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (!isTrustedHost(new URL(origin).hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

export function send(res: ServerResponse, status: number, body: string, headers: Record<string, string> = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.end(body);
}

export const fail = (res: ServerResponse, status: number, error: string, headers?: Record<string, string>) => send(res, status, JSON.stringify({ error }), headers);

/** The plan file as it stands: its revision names the exact text, so a save can say what it was based on. */
export const revisionOf = (text: string | null) => `"${text === null ? "absent" : createHash("sha1").update(text).digest("hex")}"`;

/** Reads the body, or null when it is larger than a plan could be (the rest is read and dropped, so the reply gets through). */
export async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk as Buffer);
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString("utf8");
}
