import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  completeWithProvider,
  retryDelayMs,
  AiCallError,
  MAX_ATTEMPTS_PRIMARY,
  MAX_RETRY_AFTER_MS,
  TOTAL_BUDGET_MS,
  type AiCompletionConfig,
} from '../src/lib/erp/ai-complete.ts';
import { platformCompletionConfig } from '../src/lib/platform/platform-ai.ts';

/* =============================================================================
 * RF.1 — retry and fallback around one AI completion.
 *
 * Found in production (Dec 2026): the Traffic screen's Analyze answered
 * "Provider error 503." for two days — Google's "model overloaded" — and the
 * call had been made exactly once. These tests pin the new policy against a
 * LOCAL stub provider (no database, no running app, no network), with the
 * backoff's sleep and clock injected so nothing here waits for real.
 * ========================================================================== */

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

/** Per-model scripted replies; the last one repeats. */
const script = new Map<string, Reply[]>();
const hits: string[] = [];
let onHit: (() => void) | null = null;
let server: Server;
let port = 0;

const ok = (text = 'hello'): Reply => ({
  status: 200,
  body: {
    choices: [{ message: { content: text }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 3, completion_tokens: 1 },
  },
});
const geminiOk = (text = 'salam'): Reply => ({
  status: 200,
  body: {
    candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 1 },
  },
});
const err = (status: number, headers?: Record<string, string>): Reply => ({
  status,
  body: { error: { status: 'X', message: 'scripted' } },
  headers,
});

function modelOfRequest(url: string, body: string): string {
  const m = url.match(/\/models\/([^:]+):generateContent/);
  if (m) return decodeURIComponent(m[1]!);
  try {
    return JSON.parse(body).model;
  } catch {
    return '?';
  }
}

before(async () => {
  // SEC.7's test seam: the outbound guard refuses loopback unless allowlisted.
  process.env.OUTBOUND_PRIVATE_ALLOWLIST = '127.0.0.1';
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const model = modelOfRequest(req.url ?? '', body);
      hits.push(model);
      onHit?.();
      const replies = script.get(model) ?? [err(500)];
      const reply = replies.length > 1 ? replies.shift()! : replies[0]!;
      res.writeHead(reply.status, { 'content-type': 'application/json', ...(reply.headers ?? {}) });
      res.end(JSON.stringify(reply.body ?? {}));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => {
  script.clear();
  hits.length = 0;
  onHit = null;
});

const cfg = (over: Partial<AiCompletionConfig> = {}): AiCompletionConfig => ({
  type: 'openai-compat',
  baseUrl: `http://127.0.0.1:${port}/v1`,
  apiKey: 'sk-test-secret-rf1',
  defaultModel: 'main-model',
  temperature: null,
  maxTokens: null,
  timeoutMs: null,
  fallbackModel: null,
  ...over,
});

const MSGS = [{ role: 'user' as const, content: 'hi' }];

/** Instant sleeps on a fake clock, recording every wait. */
function fakeTime() {
  let clock = 0;
  const waits: number[] = [];
  return {
    waits,
    advance: (ms: number) => {
      clock += ms;
    },
    opts: {
      now: () => clock,
      sleep: async (ms: number) => {
        waits.push(ms);
        clock += ms;
      },
      random: () => 0.5, // no jitter: the base delay exactly
    },
  };
}

async function expectAiError(p: Promise<unknown>): Promise<AiCallError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof AiCallError, `expected AiCallError, got ${e}`);
    return e;
  }
  assert.fail('expected the call to throw');
}

describe('retryDelayMs (pure)', () => {
  test('base delays with ±25% jitter', () => {
    assert.equal(retryDelayMs(0, null, () => 0.5), 1_000);
    assert.equal(retryDelayMs(0, null, () => 0), 750);
    assert.equal(retryDelayMs(0, null, () => 1), 1_250);
    assert.equal(retryDelayMs(1, null, () => 0.5), 3_000);
    assert.equal(retryDelayMs(7, null, () => 0.5), 3_000, 'the last base delay repeats');
  });

  test("a provider's Retry-After is honoured when longer, and capped", () => {
    assert.equal(retryDelayMs(0, '4', () => 0.5), 4_000);
    assert.equal(retryDelayMs(1, '1', () => 0.5), 3_000, 'never shorter than our own backoff');
    assert.equal(retryDelayMs(0, '600', () => 0.5), MAX_RETRY_AFTER_MS);
    assert.equal(retryDelayMs(0, 'Wed, 21 Oct 2026 07:28:00 GMT', () => 0.5), 1_000, 'a date form is ignored');
  });
});

describe('completeWithProvider — retry and fallback (RF.1)', () => {
  test('a 503 that clears on the third attempt answers, after two backoff waits', async () => {
    script.set('main-model', [err(503), err(503), ok('third time')]);
    const t = fakeTime();
    const answer = await completeWithProvider(cfg(), MSGS, t.opts);
    assert.equal(answer.text, 'third time');
    assert.equal(answer.model, 'main-model');
    assert.equal(answer.attempts, 3);
    assert.equal(answer.usedFallback, false);
    assert.deepEqual(t.waits, [1_000, 3_000]);
    assert.deepEqual(hits, ['main-model', 'main-model', 'main-model']);
  });

  test('a 503 that never clears, with no fallback, is AI_PROVIDER_BUSY naming the status and attempts', async () => {
    script.set('main-model', [err(503)]);
    const e = await expectAiError(completeWithProvider(cfg(), MSGS, fakeTime().opts));
    assert.equal(e.code, 'AI_PROVIDER_BUSY');
    assert.equal(e.status, 503);
    assert.match(e.message, /Provider error 503 \(3 attempts; main-model\)\./);
    assert.equal(hits.length, MAX_ATTEMPTS_PRIMARY);
    assert.ok(!e.message.includes('sk-test-secret-rf1'), 'the key never reaches an error');
  });

  test('429 is busy too, and its Retry-After is waited out', async () => {
    script.set('main-model', [err(429, { 'retry-after': '5' }), ok()]);
    const t = fakeTime();
    const answer = await completeWithProvider(cfg(), MSGS, t.opts);
    assert.equal(answer.attempts, 2);
    assert.deepEqual(t.waits, [5_000]);
  });

  test('a busy main model falls back to the fallback model, on the same key', async () => {
    script.set('main-model', [err(503)]);
    script.set('spare-model', [ok('from the spare')]);
    const answer = await completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, fakeTime().opts);
    assert.equal(answer.text, 'from the spare');
    assert.equal(answer.model, 'spare-model');
    assert.equal(answer.usedFallback, true);
    assert.equal(answer.attempts, 4);
    assert.deepEqual(hits, ['main-model', 'main-model', 'main-model', 'spare-model']);
  });

  test('a retired main model (404) goes straight to the fallback — no pointless retries', async () => {
    script.set('main-model', [err(404)]);
    script.set('spare-model', [ok()]);
    const t = fakeTime();
    const answer = await completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, t.opts);
    assert.equal(answer.model, 'spare-model');
    assert.deepEqual(hits, ['main-model', 'spare-model']);
    assert.deepEqual(t.waits, []);
  });

  test('both models busy: the error names both and stays AI_PROVIDER_BUSY', async () => {
    script.set('main-model', [err(503)]);
    script.set('spare-model', [err(503)]);
    const e = await expectAiError(
      completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, fakeTime().opts),
    );
    assert.equal(e.code, 'AI_PROVIDER_BUSY');
    assert.match(e.message, /5 attempts; main-model → spare-model/);
    assert.equal(hits.length, 5);
  });

  test('400 / 401 / 403 are never retried and never fall back', async () => {
    for (const status of [400, 401, 403]) {
      hits.length = 0;
      script.set('main-model', [err(status)]);
      script.set('spare-model', [ok()]);
      const e = await expectAiError(
        completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, fakeTime().opts),
      );
      assert.equal(e.code, 'AI_UPSTREAM_ERROR');
      assert.equal(e.status, status);
      assert.equal(e.message, `Provider error ${status}.`, 'a single attempt keeps the old message');
      assert.deepEqual(hits, ['main-model'], `status ${status}`);
    }
  });

  test('a 500 is retried but stays AI_UPSTREAM_ERROR (not "busy") when it never clears', async () => {
    script.set('main-model', [err(500)]);
    const e = await expectAiError(completeWithProvider(cfg(), MSGS, fakeTime().opts));
    assert.equal(e.code, 'AI_UPSTREAM_ERROR');
    assert.equal(hits.length, 3);
  });

  test('an answer cut off at the token limit is not retried — repeating it only spends money', async () => {
    script.set('main-model', [
      { status: 200, body: { choices: [{ message: { content: '{"a":' }, finish_reason: 'length' }] } },
    ]);
    const e = await expectAiError(completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, fakeTime().opts));
    assert.match(e.message, /cut off/);
    assert.deepEqual(hits, ['main-model']);
  });

  test('no retry is started once the total budget is nearly spent', async () => {
    script.set('main-model', [err(503)]);
    const t = fakeTime();
    // The first attempt "takes" almost the whole budget.
    onHit = () => t.advance(TOTAL_BUDGET_MS - 3_000);
    const e = await expectAiError(completeWithProvider(cfg({ fallbackModel: 'spare-model' }), MSGS, t.opts));
    assert.equal(e.code, 'AI_PROVIDER_BUSY');
    assert.deepEqual(hits, ['main-model'], 'neither a retry nor the fallback was attempted');
    assert.deepEqual(t.waits, []);
  });

  test('a connection that fails outright is retried', async () => {
    const t = fakeTime();
    const dead = cfg({ baseUrl: 'http://127.0.0.1:9/v1' }); // nothing listens on the discard port
    const e = await expectAiError(completeWithProvider(dead, MSGS, t.opts));
    assert.equal(e.code, 'AI_UPSTREAM_ERROR');
    assert.match(e.message, /could not be reached \(3 attempts/);
    assert.equal(t.waits.length, 2);
  });

  test('gemini: the fallback model goes into the URL path, the key stays in the query only', async () => {
    script.set('gemini-main', [err(503)]);
    script.set('gemini-spare', [geminiOk('salam')]);
    const answer = await completeWithProvider(
      cfg({
        type: 'gemini',
        baseUrl: `http://127.0.0.1:${port}/v1beta`,
        defaultModel: 'gemini-main',
        fallbackModel: 'models/gemini-spare',
      }),
      MSGS,
      fakeTime().opts,
    );
    assert.equal(answer.text, 'salam');
    assert.equal(answer.model, 'models/gemini-spare');
    assert.deepEqual(hits, ['gemini-main', 'gemini-main', 'gemini-main', 'gemini-spare']);
  });

  test('a fallback equal to the main model is ignored rather than tried twice', async () => {
    script.set('main-model', [err(503)]);
    const e = await expectAiError(
      completeWithProvider(cfg({ fallbackModel: ' main-model ' }), MSGS, fakeTime().opts),
    );
    assert.equal(e.code, 'AI_PROVIDER_BUSY');
    assert.equal(hits.length, 3);
  });
});

describe('platformCompletionConfig', () => {
  test('carries the fallback model; a pre-RF.1 credential reads as no fallback', () => {
    const base = { type: 'gemini', apiKey: 'k', defaultModel: 'a', baseUrl: 'https://x' };
    assert.equal(platformCompletionConfig(base).fallbackModel, null);
    assert.equal(platformCompletionConfig({ ...base, fallbackModel: 'b' }).fallbackModel, 'b');
    assert.equal(platformCompletionConfig(base).timeoutMs, null);
  });
});
