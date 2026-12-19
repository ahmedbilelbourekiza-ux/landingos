import {
  sha256Lower,
  phoneCandidates,
  splitName,
  normalizeName,
  normalizeLocation,
  type ServerTrackingEvent,
  type TrackingDestination,
} from "../events.ts";

/* =============================================================================
 * Meta Conversions API adapter (LB.5).
 *
 * Replaces lib/meta/capi.ts, which referenced an out-of-scope `tenantId`
 * (a guaranteed ReferenceError swallowed by its own catch) and had zero
 * callers — no server-side Meta event was ever sent (BUILDER_AUDIT §2).
 *
 * Advanced matching: phone, first/last name, city (commune), state (wilaya)
 * and country are hashed per Meta's normalisation spec; fbc/fbp/ip/user-agent travel unhashed as the spec
 * requires. `event_id` carries the caller's dedup key so a browser pixel event
 * with the same id is deduplicated in Events Manager rather than counted
 * twice. `test_event_code` is passed through when the integration carries one,
 * which is how a customer verifies delivery in Events Manager before go-live.
 * ========================================================================== */

const GRAPH_API_VERSION = "v25.0";

/** Overridable so the contract tests can stand up a local receiver. */
function graphBase(): string {
  return process.env.META_GRAPH_BASE ?? "https://graph.facebook.com";
}

export function buildMetaPayload(event: ServerTrackingEvent, testCode: string | null) {
  const userData: Record<string, unknown> = {
    country: [sha256Lower("dz")],
  };
  // `ph` accepts several hashes; the E.164 candidate (see phoneCandidates) is
  // the one Meta's matching actually recognises for a local number.
  if (event.customer?.phone) {
    const candidates = phoneCandidates(event.customer.phone);
    if (candidates.length) userData.ph = candidates.map(sha256Lower);
  }
  if (event.customer?.name) {
    const { first, last } = splitName(normalizeName(event.customer.name));
    if (first) userData.fn = [sha256Lower(first)];
    if (last) userData.ln = [sha256Lower(last)];
  }
  // ct/st: normalised BEFORE hashing (no spaces, no punctuation) — a hash of
  // "Bordj Bou Arreridj" matches nothing; "bordjbouarreridj" is Meta's key.
  const city = event.customer?.city ? normalizeLocation(event.customer.city) : "";
  if (city) userData.ct = [sha256Lower(city)];
  const state = event.customer?.state ? normalizeLocation(event.customer.state) : "";
  if (state) userData.st = [sha256Lower(state)];
  const ctx = event.context ?? {};
  if (ctx.fbc) userData.fbc = ctx.fbc;
  if (ctx.fbp) userData.fbp = ctx.fbp;
  if (ctx.ip) userData.client_ip_address = ctx.ip;
  if (ctx.userAgent) userData.client_user_agent = ctx.userAgent;

  const customData: Record<string, unknown> = {};
  if (event.currency) customData.currency = event.currency;
  if (event.value != null) customData.value = String(event.value);
  if (event.contentId) {
    customData.content_ids = [event.contentId];
    customData.content_type = "product";
  }
  if (event.contentName) customData.content_name = event.contentName;
  if (event.quantity != null) customData.num_items = event.quantity;

  return {
    data: [
      {
        event_name: event.name,
        event_time: event.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: event.eventId,
        action_source: "website",
        ...(ctx.url ? { event_source_url: ctx.url } : {}),
        user_data: userData,
        ...(Object.keys(customData).length ? { custom_data: customData } : {}),
      },
    ],
    ...(testCode ? { test_event_code: testCode } : {}),
  };
}

/**
 * POST one payload and return Meta's answer (`events_received`, `messages`,
 * `fbtrace_id`). Throws on a non-2xx with Meta's error text, which names the
 * problem precisely (expired token, wrong dataset id, missing permission).
 * The token travels as a query parameter, Meta's documented form; it is never
 * logged — only the response body is.
 */
export async function postMetaEvents(
  pixelId: string,
  accessToken: string,
  payload: unknown,
): Promise<Record<string, unknown>> {
  const url =
    `${graphBase()}/${GRAPH_API_VERSION}/${encodeURIComponent(pixelId)}/events` +
    `?access_token=${encodeURIComponent(accessToken)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(`Meta CAPI ${res.status}: ${text.slice(0, 300)}`);
  }
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * CAPI.2 — the server log line for one Purchase: what it carried and what Meta
 * answered.
 *
 * WHY. On 18 Dec two orders that came from ads were never attributed, and
 * nothing on this side could say whether their Purchase had carried a click id:
 * the dispatcher logged failures only, and a 200 from Meta was silence. This is
 * the record that makes the next mismatch provable instead of guessed.
 *
 * WHAT, AND WHAT NOT. Which match keys were PRESENT, never their values (they
 * are a customer's hashed phone and name, and a click id). The one exception is
 * the time inside `fbc` (`fb.1.<ms>.<fbclid>`), logged as an ISO date: it is
 * when the cookie was written, which is what tells a stale click id from a
 * fresh one. Value and quantity are the order's own figures, not personal.
 */
export function describeMetaSend(
  pixelId: string,
  payload: ReturnType<typeof buildMetaPayload>,
  response: Record<string, unknown> | null,
  error?: unknown,
): string {
  const row = payload.data[0];
  const user = (row?.user_data ?? {}) as Record<string, unknown>;
  const custom = ((row as { custom_data?: Record<string, unknown> })?.custom_data ?? {});
  const has = (key: string) => (user[key] ? "y" : "n");

  let fbcAt = "-";
  if (typeof user.fbc === "string") {
    const ms = Number(user.fbc.split(".")[2]);
    fbcAt = Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : "unreadable";
  }

  const keys = ["ph", "fn", "ln", "ct", "st", "fbp", "client_ip_address", "client_user_agent"]
    .map((k) => `${k.replace("client_ip_address", "ip").replace("client_user_agent", "ua")}=${has(k)}`)
    .join(" ");

  const answer = error
    ? `failed: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`
    : `events_received=${response?.events_received ?? "?"} fbtrace_id=${response?.fbtrace_id ?? "?"}` +
      (Array.isArray(response?.messages) && response!.messages.length
        ? ` messages=${JSON.stringify(response!.messages).slice(0, 200)}`
        : "");

  return (
    `[tracking] meta ${pixelId} ${row?.event_name} ${row?.event_id} ` +
    `fbc=${has("fbc")} fbc_at=${fbcAt} ${keys} ` +
    `value=${custom.value ?? "-"} num_items=${custom.num_items ?? "-"}` +
    `${payload.test_event_code ? " test=y" : ""} -> ${answer}`
  );
}

/** Which events get the CAPI.2 line. Purchase only: it is the one a campaign
 * optimises on, and one line per order keeps the log readable. */
const LOGGED_EVENTS = new Set(["Purchase"]);

/** One send, caught by the dispatcher — a tracking failure never surfaces. */
export async function sendMetaEvent(
  destination: TrackingDestination,
  event: ServerTrackingEvent,
): Promise<void> {
  if (!destination.serverToken) return; // browser-pixel-only configuration
  const payload = buildMetaPayload(event, destination.testCode);
  const logged = LOGGED_EVENTS.has(String(event.name));
  try {
    const response = await postMetaEvents(destination.publicId, destination.serverToken, payload);
    if (logged) console.info(describeMetaSend(destination.publicId, payload, response));
  } catch (error) {
    // Logged here WITH the match keys, then rethrown so the dispatcher's own
    // per-destination failure line still names the integration.
    if (logged) console.warn(describeMetaSend(destination.publicId, payload, null, error));
    throw error;
  }
}
