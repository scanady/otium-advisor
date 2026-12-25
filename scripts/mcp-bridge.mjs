#!/usr/bin/env node
// Lets a client that only speaks MCP over stdio (Claude Desktop) reach Kumiren's /mcp endpoint on this machine.
// Usage: node scripts/mcp-bridge.mjs <url> <token>   (Settings > Assistant access shows both, and the config to paste.)
import { createInterface } from "node:readline";

const [url, token] = process.argv.slice(2);
if (!url || !token) {
  console.error("Usage: node scripts/mcp-bridge.mjs <url> <token>");
  process.exit(2);
}

const reply = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

async function forward(line) {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return reply({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` },
      body: line,
    });
    // A notification gets no reply.
    if (res.status === 202) return;
    const body = await res.text();
    if (!res.ok) {
      let why = body;
      try {
        why = JSON.parse(body).error ?? body;
      } catch {}
      throw new Error(why || `Kumiren answered ${res.status}.`);
    }
    reply(JSON.parse(body));
  } catch (err) {
    if (message.id !== undefined) reply({ jsonrpc: "2.0", id: message.id, error: { code: -32000, message: `Couldn't reach Kumiren Freedom at ${url}: ${err.message}` } });
  }
}

const pending = new Set();
createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const job = forward(line).finally(() => pending.delete(job));
  pending.add(job);
}).on("close", async () => {
  await Promise.all(pending);
});
