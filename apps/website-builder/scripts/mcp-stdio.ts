/* =============================================================================
 * MCP.1 — LandingOS as a LOCAL MCP server (stdio), for the Claude desktop app
 * and Claude Code on the operator's own machine.
 *
 * Run (the client starts it; you do not run it by hand):
 *
 *   node --env-file=<repo>/apps/website-builder/.env --experimental-strip-types \
 *        <repo>/apps/website-builder/scripts/mcp-stdio.ts
 *
 * Environment:
 *   PLATFORM_DATABASE_URL / DATABASE_URL — which database (the .env decides;
 *     on this machine that is DEV). Prod needs its own connection string.
 *   LANDINGOS_MCP_STORES — comma-separated store slugs this connection may
 *     read, or "*" for every active store. Required: there is no default,
 *     so a misconfigured client cannot silently see every tenant.
 *
 * STDOUT IS THE PROTOCOL CHANNEL. One stray console.log from any imported
 * module would corrupt the stream, so console.log/info are pointed at stderr
 * BEFORE anything else loads (hence the dynamic imports below).
 * ========================================================================== */

import type { JsonRpcResponse } from "../src/lib/mcp/protocol.ts";

console.log = console.error;
console.info = console.error;
console.debug = console.error;

const { handleMcpMessage } = await import("../src/lib/mcp/protocol.ts");
const { LANDINGOS_TOOLS } = await import("../src/lib/mcp/tools.ts");
const { loadStores, mcpContext } = await import("../src/lib/mcp/context.ts");
const { disconnect } = await import("@landingos/db");

const log = (line: string) => process.stderr.write(`${line}\n`);

const raw = process.env.LANDINGOS_MCP_STORES?.trim();
if (!raw) {
  log("[landingos-mcp] LANDINGOS_MCP_STORES is not set: give store slugs (comma-separated) or *.");
  process.exit(1);
}
const slugs = raw === "*" ? "*" : raw.split(",").map((s) => s.trim()).filter(Boolean);
const stores = await loadStores(slugs);
if (stores.length === 0) {
  log(`[landingos-mcp] No active store matches LANDINGOS_MCP_STORES=${raw}.`);
  process.exit(1);
}
log(`[landingos-mcp] serving ${stores.length} store(s): ${stores.map((s) => s.slug).join(", ")}`);
const ctx = mcpContext(stores);

const send = (obj: unknown) => process.stdout.write(`${JSON.stringify(obj)}\n`);

async function handleLine(line: string): Promise<void> {
  if (!line.trim()) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  const batch = Array.isArray(parsed) ? parsed : [parsed];
  const answers: JsonRpcResponse[] = [];
  for (const m of batch) {
    const a = await handleMcpMessage(m, LANDINGOS_TOOLS, ctx, log);
    if (a) answers.push(a);
  }
  if (answers.length) send(Array.isArray(parsed) ? answers : answers[0]);
}

// Requests are handled concurrently (a slow report must not block a ping),
// each on its own read-only transaction.
let buffer = "";
const pending = new Set<Promise<void>>();
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let nl: number;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    const p = handleLine(line).finally(() => pending.delete(p));
    pending.add(p);
  }
});
process.stdin.on("end", async () => {
  await Promise.allSettled([...pending]);
  await disconnect();
  process.exit(0);
});
