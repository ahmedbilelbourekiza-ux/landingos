/* =============================================================================
 * MCP.1 — the Model Context Protocol, the part LandingOS speaks.
 *
 * WHY HAND-WRITTEN, NOT THE SDK. The server side of MCP that a read-only tool
 * server needs is four JSON-RPC methods (initialize, ping, tools/list,
 * tools/call) plus ignoring notifications. The official SDK would bring an
 * HTTP framework and a dozen transitive packages into a workspace whose
 * `node_modules/@landingos/*` junctions already broke the build once when an
 * install rewrote them (the 17 Oct incident). Forty lines of dispatch is the
 * smaller risk.
 *
 * TRANSPORT-FREE, deliberately: this module turns ONE parsed JSON-RPC message
 * into ONE response object (or null for a notification). The stdio script and
 * the HTTP route are thin shells around `handleMcpMessage`, so the local
 * connection and the claude.ai connection cannot answer differently.
 *
 * NO IMPORTS beyond types — directly importable by the suite (the calc.ts rule).
 * ========================================================================== */

/** Versions this server implements, newest first. The tool surface used here
 * (tools/list, tools/call, text content) is identical across all of them. */
export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export const MCP_SERVER_INFO = { name: "landingos", version: "1.0.0" } as const;

export interface McpTool<Ctx> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  /** JSON Schema for the arguments object. */
  readonly inputSchema: Record<string, unknown>;
  readonly run: (args: Record<string, unknown>, ctx: Ctx) => Promise<unknown>;
}

/** A failure the CALLER caused (bad argument, unknown page). Reported to the
 * model as a tool error it can read and correct, never as a protocol error. */
export class ToolInputError extends Error {}

type JsonRpcId = string | number | null;

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string };
}

const INSTRUCTIONS =
  "LandingOS stores sell cash-on-delivery products through landing pages, mostly in Algeria. " +
  "Prices and order totals are in the store currency (usually DZD). Ad spend is in the ad " +
  "account's currency (usually USD) exactly as Meta reported it: never add it to DZD figures " +
  "without asking the user for an exchange rate. 'Meta-reported' purchases are Meta's own " +
  "attribution and will not match the store's recorded orders. Raw page views are kept for " +
  "30 days, so traffic windows cannot reach further back. Order times are given in the " +
  "store's own time zone (createdAtLocal); show those to the user, not UTC. Customer phone " +
  "numbers are masked and names and addresses are withheld by design; to tell whether two " +
  "orders came from the same phone or device, compare phoneId/deviceId, never the masked " +
  "phone. All tools are read-only.";

/** Normalizer for tool output: Prisma Decimals and bigints become plain
 * numbers, Dates ISO strings. A walk, not a JSON.stringify replacer: a
 * replacer only sees a Decimal AFTER its own toJSON turned it into a string.
 * Applied once, here, so no tool forgets. */
export function toJsonSafe(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toJsonSafe);
  if (typeof value === "object") {
    const v = value as any;
    if (typeof v.toNumber === "function" && typeof v.toFixed === "function") return v.toNumber();
    const out: Record<string, unknown> = {};
    for (const [k, inner] of Object.entries(v)) {
      if (inner !== undefined) out[k] = toJsonSafe(inner);
    }
    return out;
  }
  return value;
}

export async function handleMcpMessage<Ctx>(
  message: unknown,
  tools: ReadonlyArray<McpTool<Ctx>>,
  ctx: Ctx,
  log: (line: string) => void = () => {},
): Promise<JsonRpcResponse | null> {
  const msg = message as { jsonrpc?: string; id?: JsonRpcId; method?: unknown; params?: any };
  const isRequest = msg && typeof msg === "object" && "id" in msg && msg.id !== undefined;
  const id: JsonRpcId = isRequest ? (msg.id as JsonRpcId) : null;
  const fail = (code: number, text: string): JsonRpcResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message: text },
  });

  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    // A response or garbage. Responses to us never happen (we send no
    // requests); garbage with an id gets an answer, without one it is dropped.
    return isRequest ? fail(-32600, "Invalid request") : null;
  }

  // Notifications (initialized, cancelled, roots changed…) need no answer.
  if (!isRequest) return null;

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked)
        ? asked
        : MCP_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: MCP_SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map((t) => ({
            name: t.name,
            title: t.title,
            description: t.description,
            inputSchema: t.inputSchema,
            annotations: { readOnlyHint: true, openWorldHint: false },
          })),
        },
      };
    case "tools/call": {
      const name = msg.params?.name;
      const tool = tools.find((t) => t.name === name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(name)}`);
      const args =
        msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {};
      try {
        const out = toJsonSafe(await tool.run(args, ctx));
        return {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], isError: false },
        };
      } catch (err) {
        // Input mistakes go back verbatim so the model can fix its call.
        // Anything else is ours: logged in full, reported without internals
        // (a Prisma error message can carry SQL and connection details).
        const text =
          err instanceof ToolInputError
            ? err.message
            : "The tool failed on the server. The error was logged; try again or try another tool.";
        if (!(err instanceof ToolInputError)) {
          log(`[mcp] ${tool.name} failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
        }
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } };
      }
    }
    // Capabilities we do not declare: answer "not found" rather than hang.
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
