/* =============================================================================
 * OPS.1 — server errors reach the operator, not only the log.
 *
 * Before this, a 500 was one `console.error` line in Render's log, read only
 * when a merchant telephoned. Now every server failure goes through
 * `reportError`, which:
 *
 *   1. writes ONE searchable line, `[alert] {json}`, to stderr — always;
 *   2. when `ALERT_WEBHOOK_URL` is set, posts a short message to it: a
 *      Telegram bot URL (`…/sendMessage?chat_id=…`), or a Slack or Discord
 *      incoming webhook. The JSON body carries the text as both `text` and
 *      `content`, which covers all three.
 *
 * WHAT IS NEVER SENT: request bodies, headers, query strings, cookies, customer
 * names, phones or addresses. Only the route PATH (query stripped), the error's
 * class and first message line, and where in our code it was thrown. An error
 * MESSAGE can still quote data (Prisma echoes values in some errors), so it is
 * cut to 300 characters and phone-shaped digit runs are masked.
 *
 * NOISE CONTROL, because an alert channel that floods gets muted, and a muted
 * channel is no channel: the same fingerprint (where + error class + message)
 * is sent at most once per 10 minutes, and at most 30 messages per hour in
 * all. Suppressed repeats are counted and reported on the next message.
 *
 * NEVER THROWS, NEVER WAITS: the post is fire-and-forget with a 4s timeout.
 * Reporting a failure must not become a second failure in the request.
 * ========================================================================== */

export interface ErrorContext {
  /** Where: "api", "checkout", "worker", "request", "after-commit"… */
  readonly where: string;
  /** e.g. "POST /api/erp/orders/abc". Any query string is stripped here. */
  readonly route?: string;
  /** Tenant id, when known: lets the operator tell one store from all. */
  readonly tenantId?: string | null;
}

const DEDUPE_MS = 10 * 60_000;
const HOURLY_CAP = 30;
const POST_TIMEOUT_MS = 4_000;

const lastSent = new Map<string, number>();
const suppressed = new Map<string, number>();
let windowStart = 0;
let sentInWindow = 0;

/** Phone-shaped runs (8+ digits, optional +) → masked. */
const scrub = (text: string): string =>
  text.replace(/\+?\d[\d\s-]{7,}\d/g, "•••").slice(0, 300);

const stripQuery = (route: string | undefined): string | undefined =>
  route?.split("?")[0];

/** The first non-empty line (Prisma's init errors start with a blank one). */
const firstLine = (text: string): string =>
  text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";

/** First line of the message and the error's class. */
function describe(error: unknown): { kind: string; message: string; at: string | null } {
  if (error instanceof Error) {
    const at = error.stack
      ?.split("\n")
      .slice(1)
      .map((l) => l.trim())
      .find((l) => l.includes("/src/") || l.includes("\\src\\") || l.includes(".next/server"));
    const code = (error as { code?: unknown }).code;
    return {
      kind: typeof code === "string" ? `${error.name} ${code}` : error.name,
      message: scrub(firstLine(error.message || "")),
      at: at ? at.slice(0, 200) : null,
    };
  }
  return { kind: typeof error, message: scrub(firstLine(String(error))), at: null };
}

/** Exposed for the tests: decide whether this fingerprint may be sent now. */
export function shouldSend(fingerprint: string, now: number): { send: boolean; repeats: number } {
  if (now - windowStart >= 60 * 60_000) {
    windowStart = now;
    sentInWindow = 0;
  }
  const last = lastSent.get(fingerprint);
  if ((last !== undefined && now - last < DEDUPE_MS) || sentInWindow >= HOURLY_CAP) {
    suppressed.set(fingerprint, (suppressed.get(fingerprint) ?? 0) + 1);
    return { send: false, repeats: 0 };
  }
  const repeats = suppressed.get(fingerprint) ?? 0;
  suppressed.delete(fingerprint);
  lastSent.set(fingerprint, now);
  sentInWindow += 1;
  return { send: true, repeats };
}

/** Test hook: forget every window. */
export function resetAlertState(): void {
  lastSent.clear();
  suppressed.clear();
  windowStart = 0;
  sentInWindow = 0;
}

/** The text a human reads in the alert channel. */
export function alertText(
  ctx: ErrorContext,
  info: ReturnType<typeof describe>,
  repeats: number,
): string {
  const lines = [
    `⚠️ LandingOS ${ctx.where} error${process.env.RENDER_SERVICE_NAME ? ` (${process.env.RENDER_SERVICE_NAME})` : ""}`,
    ctx.route ? `Route: ${stripQuery(ctx.route)}` : null,
    ctx.tenantId ? `Tenant: ${ctx.tenantId}` : null,
    `${info.kind}: ${info.message || "(no message)"}`,
    info.at ? `At: ${info.at}` : null,
    repeats > 0 ? `(+${repeats} more of this since the last alert)` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

export function reportError(error: unknown, ctx: ErrorContext): void {
  try {
    const info = describe(error);
    const route = stripQuery(ctx.route);
    // Always: one line, greppable in Render's log as "[alert]". The full
    // error (with stack) still goes to the log as before, beside it.
    console.error(
      "[alert] " +
        JSON.stringify({ where: ctx.where, route, tenantId: ctx.tenantId ?? undefined, ...info }),
    );
    console.error(error);

    const url = process.env.ALERT_WEBHOOK_URL;
    if (!url) return;

    const fingerprint = `${ctx.where}|${route ?? ""}|${info.kind}|${info.message}`;
    const { send, repeats } = shouldSend(fingerprint, Date.now());
    if (!send) return;

    const text = alertText({ ...ctx, route }, info, repeats);
    void fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Slack reads `text`, Discord `content`, Telegram `text` (+ chat_id in the URL).
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(POST_TIMEOUT_MS),
    }).catch((postError) => {
      console.error("[alert] webhook post failed:", postError?.message ?? postError);
    });
  } catch {
    // Reporting must never be the thing that breaks a request.
  }
}
