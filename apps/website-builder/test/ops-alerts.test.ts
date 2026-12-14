import { describe, test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { reportError, shouldSend, resetAlertState, alertText } from '../src/lib/ops/alerts.ts';

/* =============================================================================
 * OPS.1 — server errors reach the operator. No database, no app server: a
 * local HTTP listener stands in for the Telegram/Slack/Discord webhook.
 * ========================================================================== */

const received: string[] = [];
const hook = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    received.push(body);
    res.end('ok');
  });
});
await new Promise<void>((r) => hook.listen(0, '127.0.0.1', () => r()));
const port = (hook.address() as { port: number }).port;

const waitFor = async (n: number) => {
  for (let i = 0; i < 100 && received.length < n; i++) await new Promise((r) => setTimeout(r, 20));
};

// Keep the suite's own output quiet: reportError always logs.
const realError = console.error;
const logged: string[] = [];

beforeEach(() => {
  resetAlertState();
  received.length = 0;
  logged.length = 0;
  console.error = (...args: unknown[]) => void logged.push(args.map(String).join(' '));
  process.env.ALERT_WEBHOOK_URL = `http://127.0.0.1:${port}/hook`;
});

after(() => {
  console.error = realError;
  delete process.env.ALERT_WEBHOOK_URL;
  hook.close();
});

describe('OPS.1 — reportError', () => {
  test('logs one [alert] line and posts the text to the webhook', async () => {
    reportError(new TypeError('boom'), { where: 'api', route: 'GET /api/erp/orders?phone=0555123456', tenantId: 't1' });
    await waitFor(1);
    assert.ok(logged.some((l) => l.startsWith('[alert] ')));
    assert.equal(received.length, 1);
    const body = JSON.parse(received[0]);
    assert.equal(body.text, body.content);
    assert.match(body.text, /LandingOS api error/);
    assert.match(body.text, /Route: GET \/api\/erp\/orders$/m); // query stripped
    assert.match(body.text, /TypeError: boom/);
    assert.doesNotMatch(body.text, /0555123456/);
  });

  test('phone-shaped numbers in a message are masked', async () => {
    const text = alertText({ where: 'api' }, { kind: 'Error', message: 'x', at: null }, 0);
    assert.doesNotMatch(text, /\d{8}/);
    reportError(new Error('Unique constraint on phone 0555 12 34 56 failed'), { where: 'api' });
    assert.ok(logged.some((l) => l.includes('•••') && !l.includes('0555 12 34 56') && l.startsWith('[alert]')));
    await waitFor(1);
    assert.doesNotMatch(received[0], /0555 12 34 56/);
  });

  test('the same error is sent once per 10 minutes, repeats counted on the next', () => {
    const t0 = 1_000_000;
    assert.deepEqual(shouldSend('a', t0), { send: true, repeats: 0 });
    assert.equal(shouldSend('a', t0 + 1_000).send, false);
    assert.equal(shouldSend('a', t0 + 2_000).send, false);
    assert.equal(shouldSend('b', t0 + 3_000).send, true); // a different error is not held back
    assert.deepEqual(shouldSend('a', t0 + 10 * 60_000), { send: true, repeats: 2 });
  });

  test('at most 30 messages an hour in all', () => {
    const t0 = 5_000_000;
    let sent = 0;
    for (let i = 0; i < 50; i++) if (shouldSend(`e${i}`, t0 + i).send) sent++;
    assert.equal(sent, 30);
    assert.equal(shouldSend('late', t0 + 60 * 60_000).send, true); // the next hour opens
  });

  test('no webhook configured: logs only, posts nothing', async () => {
    delete process.env.ALERT_WEBHOOK_URL;
    reportError(new Error('quiet'), { where: 'worker tracking-poll' });
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(received.length, 0);
    assert.ok(logged.some((l) => l.startsWith('[alert] ')));
  });

  test('a dead webhook never throws into the caller', async () => {
    process.env.ALERT_WEBHOOK_URL = 'http://127.0.0.1:1/nothing-listens';
    assert.doesNotThrow(() => reportError(new Error('x'), { where: 'api' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(logged.some((l) => l.includes('webhook post failed')));
  });

  test('a message starting with a blank line reports its first real line', async () => {
    reportError(new Error('\n  Can\'t reach database server at host:5432\n more'), { where: 'api' });
    await waitFor(1);
    assert.match(JSON.parse(received[0]).text, /Error: Can't reach database server/);
  });

  test('a thrown non-Error is reported too', async () => {
    reportError('plain string', { where: 'checkout' });
    await waitFor(1);
    assert.match(JSON.parse(received[0]).text, /string: plain string/);
  });
});
