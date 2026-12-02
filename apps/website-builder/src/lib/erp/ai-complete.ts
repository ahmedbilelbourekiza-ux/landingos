import { aiProviderPreset } from "./ai-providers.ts";
import { guardedFetch, OutboundRefusedError } from "../net/outbound-guard.ts";

/* =============================================================================
 * One completion, any provider (LB.24).
 *
 * The first code in the new platform that asks a model to produce anything.
 * `ai-connection.ts` next door proves a credential works; this module spends
 * it. The adapters are ports of the legacy trio (`apps/erp/lib/ai/providers/`)
 * with everything LB.24 does not need removed: no streaming, no conversation
 * history, no agent permission clamps — one system prompt, one user message,
 * one text answer.
 *
 * The request builders and response readers are exported PURE — a (cfg,
 * messages) pair in, a {url, headers, body} out — so the suite asserts every
 * provider's wire shape without a server or a network (the calc.ts rule).
 * Only `completeWithProvider` (through `attemptOnce`) touches fetch.
 *
 * NO `server-only` directive, deliberately (the tracking providers' rule):
 * the module HOLDS no secret — the key arrives as an argument and only the
 * route may load one — and the directive would make the wire shapes
 * untestable from node. Nothing here may be imported by a client component.
 *
 * Money note: every call here bills the TENANT's own key. Nothing in this
 * module may log, echo or serialize `cfg.apiKey`; errors carry the provider's
 * status and a short detail, never the request headers.
 * ========================================================================== */

export interface AiCompletionConfig {
  readonly type: string | null;
  readonly baseUrl: string | null;
  readonly apiKey: string | null;
  readonly defaultModel: string | null;
  readonly temperature: number | null;
  readonly maxTokens: number | null;
  readonly timeoutMs: number | null;
  /**
   * RF.1 — a second model on the SAME provider and key, tried only when the
   * main model keeps answering "busy/unavailable/gone" after its retries
   * (see FALLBACK_STATUSES). Optional; absent means no fallback.
   */
  readonly fallbackModel?: string | null;
}

export interface AiMessage {
  readonly role: "system" | "user";
  readonly content: string;
}

export interface AiWireRequest {
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

export type AiCallErrorCode = "AI_UPSTREAM_ERROR" | "AI_EMPTY_ANSWER" | "AI_PROVIDER_BUSY";

/** Refusals the route can name to the operator. */
export class AiCallError extends Error {
  readonly code: AiCallErrorCode;
  /** The provider's HTTP status when it answered with one; null otherwise. */
  readonly status: number | null;

  constructor(code: AiCallErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "AiCallError";
    this.code = code;
    this.status = status;
  }
}

/* =============================================================================
 * RF.1 — retry and fallback.
 *
 * Found in production (Dec 2026): the Traffic screen's Analyze failed for two
 * days with "Provider error 503." — Google answering that the model was
 * overloaded — and this module made exactly ONE attempt, so every transient
 * capacity blip reached the merchant as a failure.
 *
 * The rules:
 *  - RETRY the same model on statuses that mean "try again later"
 *    (RETRYABLE_STATUSES) and on a connection that failed outright, with
 *    jittered backoff, honouring a short Retry-After. A TIMEOUT is not retried
 *    on the same model: it already spent a full attempt budget.
 *  - FALL BACK to `fallbackModel` (same key, same provider) when the main
 *    model's last answer was retryable, a timeout, or 404 (model retired —
 *    how gemini-2.0-flash died in Aug 2026).
 *  - NEVER retry or fall back on 400/401/403 or on an answer that arrived but
 *    was unusable (not JSON, truncated, empty): those are not transient, and
 *    repeating them only spends money.
 *  - The whole thing lives inside TOTAL_BUDGET_MS, so a request never hangs
 *    for minutes behind a stack of timeouts.
 *
 * The quota is unaffected: routes reserve ONE AiUsageEvent per merchant
 * action before calling this, whatever happens inside.
 * ========================================================================== */

export const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 429, 500, 502, 503, 504]);
/** Statuses that mean "the provider is overloaded or rate-limiting" — what
 * the merchant is told as "busy, try again in a few minutes". */
export const BUSY_STATUSES: ReadonlySet<number> = new Set([429, 503]);
/** Retryable statuses plus 404 (the configured model no longer exists). */
export const FALLBACK_STATUSES: ReadonlySet<number> = new Set([...RETRYABLE_STATUSES, 404]);

export const MAX_ATTEMPTS_PRIMARY = 3;
export const MAX_ATTEMPTS_FALLBACK = 2;
/** Base waits before retry 1, retry 2, … (the last value repeats). */
export const RETRY_BASE_DELAYS_MS: readonly number[] = [1_000, 3_000];
export const MAX_RETRY_AFTER_MS = 10_000;
export const TOTAL_BUDGET_MS = 150_000;
/** No attempt is started with less time than this left in the budget. */
const MIN_ATTEMPT_MS = 5_000;

/**
 * How long to wait before retry number `retryIndex` (0 = the first retry).
 * Jittered ±25% so many tenants hitting one overloaded model don't retry in
 * lockstep; a provider's Retry-After (seconds) is honoured when it asks for
 * longer, capped at MAX_RETRY_AFTER_MS. Pure — the suite pins it.
 */
export function retryDelayMs(
  retryIndex: number,
  retryAfter: string | null,
  random: () => number = Math.random,
): number {
  const base =
    RETRY_BASE_DELAYS_MS[Math.min(retryIndex, RETRY_BASE_DELAYS_MS.length - 1)] ?? 1_000;
  const jittered = Math.round(base * (0.75 + random() * 0.5));
  const seconds = retryAfter != null ? Number(retryAfter.trim()) : NaN;
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.max(jittered, Math.round(seconds * 1000)), MAX_RETRY_AFTER_MS);
  }
  return jittered;
}

/** Test seams for completeWithProvider; production passes nothing. */
export interface CompletionOptions {
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  readonly random?: () => number;
}

/* Generation needs room a chat default does not: a truncated JSON answer is a
 * worse failure than a slightly larger bill, so the token ceiling is floored
 * at 2048 and the timeout at 30s regardless of the provider row's chat-sized
 * settings. Both still respect a LARGER configured value. */
const MIN_GENERATION_TOKENS = 2048;
const MIN_TIMEOUT_MS = 30_000;
/* Room for a Gemini reasoning model to think WITHOUT starving the answer —
 * see the gemini branch below. On 3.6-flash output pricing the worst case
 * adds ~2 hundredths of a dollar per call, so AQ.1's "N calls is a spend
 * ceiling" argument survives unchanged. */
const GEMINI_THINKING_HEADROOM = 4_096;
const MAX_TIMEOUT_MS = 120_000;

const baseOf = (cfg: AiCompletionConfig): string =>
  (cfg.baseUrl && cfg.baseUrl.trim()) ||
  aiProviderPreset(cfg.type ?? "")?.baseUrl ||
  "";

const modelOf = (cfg: AiCompletionConfig): string =>
  (cfg.defaultModel && cfg.defaultModel.trim()) ||
  aiProviderPreset(cfg.type ?? "")?.model ||
  "";

const tokensOf = (cfg: AiCompletionConfig): number =>
  Math.max(cfg.maxTokens ?? MIN_GENERATION_TOKENS, MIN_GENERATION_TOKENS);

const temperatureOf = (cfg: AiCompletionConfig): number => cfg.temperature ?? 0.7;

export const generationTimeoutMs = (cfg: AiCompletionConfig): number =>
  Math.min(MAX_TIMEOUT_MS, Math.max(cfg.timeoutMs ?? MIN_TIMEOUT_MS, MIN_TIMEOUT_MS));

/** The system half, separated: Anthropic and Gemini take it out of band. */
const splitSystem = (messages: readonly AiMessage[]) => ({
  system: messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n"),
  users: messages.filter((m) => m.role === "user"),
});

export function buildCompletionRequest(
  cfg: AiCompletionConfig,
  messages: readonly AiMessage[],
): AiWireRequest {
  const base = baseOf(cfg).replace(/\/+$/, "");
  const model = modelOf(cfg);
  if (!base) throw new AiCallError("AI_UPSTREAM_ERROR", "The provider has no base URL.");
  if (!model) throw new AiCallError("AI_UPSTREAM_ERROR", "The provider has no model configured.");

  const { system, users } = splitSystem(messages);

  switch (cfg.type) {
    case "anthropic":
      return {
        url: `${base}/messages`,
        headers: {
          "content-type": "application/json",
          "x-api-key": cfg.apiKey ?? "",
          "anthropic-version": "2023-06-01",
        },
        body: {
          model,
          max_tokens: tokensOf(cfg),
          temperature: temperatureOf(cfg),
          messages: users.map((m) => ({ role: "user", content: m.content })),
          ...(system ? { system } : {}),
        },
      };
    case "gemini":
      return {
        // The key rides the query string — Gemini's own convention. Callers
        // must never log this URL; parity with ai-connection's deliberate
        // key-free `url` field in its results. Google's own listings name
        // models as `models/<id>`, so that prefix is normalized away rather
        // than doubled into a 404 the connection tester cannot catch.
        url: `${base}/models/${model.replace(/^models\//, "")}:generateContent?key=${encodeURIComponent(cfg.apiKey ?? "")}`,
        headers: { "content-type": "application/json" },
        body: {
          contents: [{ role: "user", parts: users.map((m) => ({ text: m.content })) }],
          generationConfig: {
            temperature: temperatureOf(cfg),
            /* Gemini 3 models REASON, and their thinking tokens spend the
             * same maxOutputTokens budget as the answer — measured on a
             * real gemini-3.6-flash call (24 Aug 2026): thoughts 1681 +
             * answer 363 ≈ the old cap of 2048, finishReason MAX_TOKENS,
             * JSON cut mid-object. So `maxTokens` here means the ANSWER
             * budget, and this adapter adds the thinking allowance on top —
             * with thinkingLevel "low", because a fixed-contract copy task
             * buys nothing with deep reasoning. */
            maxOutputTokens: tokensOf(cfg) + GEMINI_THINKING_HEADROOM,
            thinkingConfig: { thinkingLevel: "low" },
          },
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        },
      };
    default:
      // openai-compat carries everything else, exactly as the preset list says.
      return {
        url: `${base}/chat/completions`,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${cfg.apiKey ?? ""}`,
        },
        body: {
          model,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          temperature: temperatureOf(cfg),
          max_tokens: tokensOf(cfg),
        },
      };
  }
}

/** What the provider says the call cost. Display-only (AQ.1's ledger); the
 * quota's unit is calls, so a provider that reports nothing costs nothing in
 * accuracy — the pair is simply null. */
export interface AiUsageCounts {
  readonly promptTokens: number | null;
  readonly completionTokens: number | null;
}

export interface AiAnswer {
  readonly text: string;
  readonly usage: AiUsageCounts;
  /** The model that actually answered — the fallback's name when it was used. */
  readonly model: string;
  /** Provider requests made to get this answer, retries and fallback included. */
  readonly attempts: number;
  readonly usedFallback: boolean;
}

export function readCompletionUsage(type: string | null, json: unknown): AiUsageCounts {
  const j = json as any;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  if (type === "anthropic") {
    return {
      promptTokens: num(j?.usage?.input_tokens),
      completionTokens: num(j?.usage?.output_tokens),
    };
  }
  if (type === "gemini") {
    return {
      promptTokens: num(j?.usageMetadata?.promptTokenCount),
      completionTokens: num(j?.usageMetadata?.candidatesTokenCount),
    };
  }
  return {
    promptTokens: num(j?.usage?.prompt_tokens),
    completionTokens: num(j?.usage?.completion_tokens),
  };
}

/** Did the provider CUT the answer at its token limit? Each adapter names it
 * differently; a truncated answer must be refused with the truth rather than
 * reaching the copy parser as mystery bad JSON — that disguise cost a real
 * diagnosis cycle (24 Aug 2026). */
export function readTruncation(type: string | null, json: unknown): boolean {
  const j = json as any;
  if (type === "anthropic") return j?.stop_reason === "max_tokens";
  if (type === "gemini") return j?.candidates?.[0]?.finishReason === "MAX_TOKENS";
  return j?.choices?.[0]?.finish_reason === "length";
}

export function readCompletionResponse(type: string | null, json: unknown): string {
  const j = json as any;
  if (type === "anthropic") {
    return ((j?.content ?? []) as any[])
      .filter((b) => b?.type === "text")
      .map((b) => String(b.text ?? ""))
      .join("");
  }
  if (type === "gemini") {
    return ((j?.candidates?.[0]?.content?.parts ?? []) as any[])
      .map((p) => String(p?.text ?? ""))
      .join("");
  }
  return String(j?.choices?.[0]?.message?.content ?? "");
}

/** One attempt's outcome. A failure says whether it is worth repeating. */
type Attempt =
  | { readonly ok: true; readonly text: string; readonly usage: AiUsageCounts }
  | {
      readonly ok: false;
      readonly error: AiCallError;
      /** Same model again may succeed (busy, 5xx, connection dropped). */
      readonly retryable: boolean;
      /** A different model may succeed (the above, a timeout, or 404). */
      readonly fallbackable: boolean;
      readonly retryAfter: string | null;
    };

const fail = (
  error: AiCallError,
  retryable: boolean,
  fallbackable: boolean,
  retryAfter: string | null = null,
): Attempt => ({ ok: false, error, retryable, fallbackable, retryAfter });

/** ONE request to ONE model — the pre-RF.1 body of completeWithProvider,
 * returning its failure instead of throwing so the caller can decide. */
async function attemptOnce(
  cfg: AiCompletionConfig,
  messages: readonly AiMessage[],
  timeoutMs: number,
): Promise<Attempt> {
  let wire: AiWireRequest;
  try {
    wire = buildCompletionRequest(cfg, messages);
  } catch (error) {
    if (error instanceof AiCallError) return fail(error, false, false);
    throw error;
  }

  let res: Response;
  try {
    /* SEC.7 — a merchant-set baseUrl is a server-side fetch of an arbitrary
     * host, with a credential attached. guardedFetch refuses private-range
     * targets both as written and AS RESOLVED at request time, and re-checks
     * every redirect hop instead of letting the runtime follow them blind —
     * before this, a hostile "OpenAI-compatible" base could 302 the request
     * (x-api-key and all) at the cloud metadata service. */
    res = await guardedFetch(
      wire.url,
      {
        method: "POST",
        headers: wire.headers,
        body: JSON.stringify(wire.body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      },
      { protocols: ["https:", "http:"], maxRedirects: 3 },
    );
  } catch (error) {
    if (error instanceof OutboundRefusedError) {
      // The guard's own words — operator-actionable, and never a secret.
      // A refused URL is refused for every model: no retry, no fallback.
      return fail(new AiCallError("AI_UPSTREAM_ERROR", error.message), false, false);
    }
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return timedOut
      ? fail(new AiCallError("AI_UPSTREAM_ERROR", "The model did not answer in time."), false, true)
      : fail(new AiCallError("AI_UPSTREAM_ERROR", "The provider could not be reached."), true, true);
  }

  const text = await res.text().catch(() => "");
  if (!res.ok) {
    // The STATUS only — ai-connection's deliberate rule. A merchant-set
    // baseUrl makes this a server-side fetch of an arbitrary host, and
    // reflecting response bodies would upgrade that from a status oracle to
    // a read primitive.
    return fail(
      new AiCallError("AI_UPSTREAM_ERROR", `Provider error ${res.status}.`, res.status),
      RETRYABLE_STATUSES.has(res.status),
      FALLBACK_STATUSES.has(res.status),
      res.headers.get("retry-after"),
    );
  }

  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    return fail(
      new AiCallError("AI_UPSTREAM_ERROR", "The provider answered with something that is not JSON."),
      false,
      false,
    );
  }

  if (readTruncation(cfg.type, json)) {
    return fail(
      new AiCallError("AI_UPSTREAM_ERROR", "The model's answer was cut off at its token limit."),
      false,
      false,
    );
  }
  const answer = readCompletionResponse(cfg.type, json).trim();
  if (!answer) {
    return fail(new AiCallError("AI_EMPTY_ANSWER", "The model returned an empty answer."), false, false);
  }
  return { ok: true, text: answer, usage: readCompletionUsage(cfg.type, json) };
}

/**
 * Ask the configured provider for one answer, retrying transient failures
 * and falling back to `cfg.fallbackModel` (RF.1, rules above). Throws
 * `AiCallError` only. Never logs the key: the warnings name the model and
 * the status, nothing else.
 */
export async function completeWithProvider(
  cfg: AiCompletionConfig,
  messages: readonly AiMessage[],
  opts: CompletionOptions = {},
): Promise<AiAnswer> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const random = opts.random ?? Math.random;
  const deadline = now() + TOTAL_BUDGET_MS;

  const primary = modelOf(cfg);
  const fallback = cfg.fallbackModel?.trim() || "";
  const plan: { model: string; tries: number }[] = [{ model: primary, tries: MAX_ATTEMPTS_PRIMARY }];
  if (fallback && fallback.replace(/^models\//, "") !== primary.replace(/^models\//, "")) {
    plan.push({ model: fallback, tries: MAX_ATTEMPTS_FALLBACK });
  }

  let attempts = 0;
  let last: Extract<Attempt, { ok: false }> | null = null;
  const tried: string[] = [];

  models: for (const [index, step] of plan.entries()) {
    const stepCfg: AiCompletionConfig = { ...cfg, defaultModel: step.model };
    tried.push(step.model);
    for (let t = 0; t < step.tries; t++) {
      const remaining = deadline - now();
      if (remaining < MIN_ATTEMPT_MS) break models;
      attempts++;
      const result = await attemptOnce(stepCfg, messages, Math.min(generationTimeoutMs(cfg), remaining));
      if (result.ok) {
        return {
          text: result.text,
          usage: result.usage,
          model: step.model,
          attempts,
          usedFallback: index > 0,
        };
      }
      last = result;
      if (!result.retryable || t === step.tries - 1) break;
      const delay = retryDelayMs(t, result.retryAfter, random);
      if (now() + delay + MIN_ATTEMPT_MS > deadline) break models;
      console.warn(
        `[ai] ${step.model}: ${result.error.message} Retry ${t + 1}/${step.tries - 1} in ${delay}ms.`,
      );
      await sleep(delay);
    }
    if (!last?.fallbackable) break;
    if (index + 1 < plan.length) {
      console.warn(`[ai] ${step.model} failed (${last.error.message}); falling back to ${plan[index + 1]!.model}.`);
    }
  }

  // Unreachable without a recorded failure: the first attempt always runs
  // (the budget starts at TOTAL_BUDGET_MS).
  const error = last!.error;
  const suffix = attempts > 1 ? ` (${attempts} attempts; ${tried.join(" → ")})` : "";
  const code = error.status != null && BUSY_STATUSES.has(error.status) ? "AI_PROVIDER_BUSY" : error.code;
  throw new AiCallError(code, `${error.message.replace(/\.$/, "")}${suffix}.`, error.status);
}
