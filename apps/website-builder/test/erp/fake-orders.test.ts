import { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';

import { withTenant } from '@landingos/db';
import { SESSION_COOKIE } from '@landingos/auth';

import {
  skip, uid, phone, makeTenant, makeMember, makeAgent, slugOf,
  storefront, draftToken, cleanup, BASE,
  contractTest as test,
  type Storefront, type Caller,
} from './helpers.ts';
import {
  scoreFakeOrder,
  foldText,
  signalsFrom,
  isFlaggedScore,
  fakePercent,
  FAKE_SCORE_FLAG,
  FAKE_POINTS,
  type OrderIdentity,
} from '../../src/lib/erp/fake-score.ts';
import { repeatKeyOf, type RepeatIdentity } from '../../src/lib/erp/repeat-orders.ts';
import {
  buildStory,
  percentBound,
  inPercentRange,
  type StoryOrderInput,
} from '../../src/lib/erp/fake-story.ts';

/* =============================================================================
 * test/erp/fake-orders.test.ts — FO.1.
 *
 * The behaviour under test: one device placing orders under a changing name,
 * phone or address is scored, and at FAKE_SCORE_FLAG the order lands in Fake
 * orders and its Purchase is held back from the ad platforms. The first order
 * from a device is always normal. A shared connection on its own, or a repeat
 * with the same details, is never a signal. Nothing is ever refused by this.
 *
 * The SEC.12 limits are switched off in the end-to-end half so they cannot
 * refuse an order the score is meant to see; their own suite covers them.
 * ========================================================================== */

/* -----------------------------------------------------------------------------
 * Pure — no server, no database.
 * -------------------------------------------------------------------------- */

const base: OrderIdentity = {
  customerName: 'Ahmed Benali',
  phone: '0555123456',
  wilaya: 'Oran',
  baladia: 'Bir El Djir',
  address: '12 rue des Oliviers',
  ipHash: 'net-a',
};
const codes = (v: { signals: readonly { code: string }[] }) => v.signals.map((s) => s.code).sort();

describe('FO.1 pure — the score', () => {
  test('the first order from a device is never scored', () => {
    const v = scoreFakeOrder(base, []);
    assert.equal(v.score, 0);
    assert.equal(v.flagged, false);
  });

  test('a repeat with the same details is a normal repeat, spelling noise included', () => {
    const v = scoreFakeOrder(
      { ...base, customerName: '  ahmed   BENALI ', address: '12, Rue des oliviers' },
      [base],
    );
    assert.equal(v.score, 0);
    assert.deepEqual(v.signals, []);
  });

  test('the same connection alone is not a signal', () => {
    // Same device and connection, nothing about the person changed.
    assert.equal(scoreFakeOrder({ ...base }, [base, base]).score, 0);
  });

  test('a new phone AND a new name on one device is flagged', () => {
    const v = scoreFakeOrder(
      { ...base, customerName: 'Karim Saidi', phone: '0661987654', ipHash: 'net-b' },
      [base],
    );
    assert.deepEqual(codes(v), ['name', 'phone']);
    assert.equal(v.score, FAKE_POINTS.phone + FAKE_POINTS.name);
    assert.equal(v.flagged, true);
  });

  test('one changed detail does not flag on its own, even with the same connection', () => {
    const phoneOnly = scoreFakeOrder({ ...base, phone: '0661987654' }, [base]);
    assert.deepEqual(codes(phoneOnly), ['connection', 'phone']);
    assert.equal(phoneOnly.score, 45);
    assert.equal(phoneOnly.flagged, false, 'a second SIM is not sabotage');

    const nameOnly = scoreFakeOrder({ ...base, customerName: 'Fatima Benali', ipHash: null }, [base]);
    assert.equal(nameOnly.score, 0, 'FO.4 — same phone, so not scored');
    assert.equal(nameOnly.flagged, false, 'a parcel for a relative is not sabotage');
  });

  test('FO.4 — the same phone number is never scored, however much else changed', () => {
    // Honey for a mother in Blida, ordered from the customer's own phone and number.
    const gift = scoreFakeOrder(
      { ...base, customerName: 'Fatima Benali', wilaya: 'Blida', baladia: 'Boufarik', address: 'Cité 20' },
      [base, base],
    );
    assert.equal(gift.score, 0);
    assert.deepEqual(gift.signals, []);
    assert.equal(gift.flagged, false);
  });

  test('FO.4 — a mistyped number fixed by ordering again is not flagged', () => {
    // 0555123456 typed as 0555123446, then reordered with the right number.
    const typo = { ...base, phone: '0555123446' };
    const v = scoreFakeOrder({ ...base }, [typo]);
    assert.deepEqual(codes(v), ['connection', 'phone']);
    assert.equal(v.score, 45);
    assert.equal(v.flagged, false);
  });

  test('the third order from a changing device crosses the line', () => {
    const second = { ...base, phone: '0661987654' };
    const v = scoreFakeOrder({ ...base, phone: '0770111222' }, [base, second]);
    assert.deepEqual(codes(v), ['connection', 'phone', 'repeat']);
    assert.equal(v.score, 55);
    assert.equal(v.flagged, true);
  });

  test('a new street in the same commune counts less than a new commune', () => {
    // With a new phone — a known phone is never scored (FO.4).
    const fresh = { phone: '0661987654', ipHash: null };
    const street = scoreFakeOrder({ ...base, ...fresh, address: '7 boulevard Front de Mer' }, [base]);
    assert.deepEqual(codes(street), ['phone', 'street']);
    const place = scoreFakeOrder({ ...base, ...fresh, wilaya: 'Blida', baladia: 'Boufarik' }, [base]);
    assert.deepEqual(codes(place), ['phone', 'place']);
    assert.ok(place.score > street.score);
  });

  test('switching back to a number already used on the device is not a new phone', () => {
    const second = { ...base, phone: '0661987654' };
    const v = scoreFakeOrder({ ...base }, [base, second]);
    assert.equal(v.score, 0);
  });

  test('everything changed scores high and is capped at 100', () => {
    const v = scoreFakeOrder(
      { customerName: 'X Y', phone: '0699000000', wilaya: 'Alger', baladia: 'Bab Ezzouar', address: 'cité 5', ipHash: 'net-a' },
      [base, base],
    );
    assert.equal(v.score, 100);
    assert.deepEqual(codes(v), ['connection', 'name', 'phone', 'place', 'repeat']);
  });

  test('Arabic spelling variants fold together', () => {
    assert.equal(foldText('أحمد'), foldText('احمد'));
    assert.equal(foldText('فاطمة'), foldText('فاطمه'));
    assert.equal(foldText('مُحَمَّد'), foldText('محمد'));
  });

  test('stored signals are read back defensively', () => {
    assert.deepEqual(signalsFrom(null), []);
    assert.deepEqual(signalsFrom([{ code: 'phone', points: 35 }, { code: 'nope', points: 1 }, 'x']), [
      { code: 'phone', points: 35 },
    ]);
    assert.equal(isFlaggedScore(null), false);
    assert.equal(isFlaggedScore(FAKE_SCORE_FLAG - 1), false);
    assert.equal(isFlaggedScore(FAKE_SCORE_FLAG), true);
  });
});

describe('FO.2 pure — the fake percentage', () => {
  const o = (patch: Partial<OrderIdentity>): OrderIdentity => ({ ...base, ...patch });

  test('nothing changed is 0%, and one order has nothing to compare', () => {
    assert.equal(fakePercent([base]), 0);
    assert.equal(fakePercent([base, o({}), o({ customerName: 'AHMED  benali' })]), 0);
  });

  test('only the phone changed on order 2 is about 10%', () => {
    assert.equal(fakePercent([base, o({ phone: '0661987654' })]), 10);
  });

  test('another new phone on order 3 pushes it much higher', () => {
    const p = fakePercent([base, o({ phone: '0661987654' }), o({ phone: '0770111222' })]);
    assert.equal(p, 45);
  });

  test('name and location changing raise it further', () => {
    const phoneName = fakePercent([base, o({ phone: '0661987654', customerName: 'Karim' })]);
    assert.equal(phoneName, 40);
    const twoPhonesAndName = fakePercent([
      base, o({ phone: '0661987654' }), o({ phone: '0770111222', customerName: 'Karim' }),
    ]);
    assert.ok(twoPhonesAndName > 45, `got ${twoPhonesAndName}`);
  });

  test('everything changed but the device is about 95%, and never more', () => {
    const all = o({ phone: '0661987654', customerName: 'Karim', wilaya: 'Blida', baladia: 'Boufarik' });
    assert.equal(fakePercent([base, all]), 95);
    const worse = [base, all, o({ phone: '0699', customerName: 'Z', wilaya: 'Alger', baladia: 'Kouba' })];
    assert.equal(fakePercent(worse), 95);
  });
});

describe('FO.2 pure — the repeat key', () => {
  const order: RepeatIdentity = {
    customerName: 'Ahmed Benali', phone: '0555123456', wilaya: 'Oran', baladia: 'Bir El Djir',
    address: '12 rue des Oliviers', landingPageId: 'page-1',
    variants: [{ name: 'Size', value: 'M' }],
  };

  test('the same order typed slightly differently has the same key', () => {
    assert.equal(
      repeatKeyOf(order),
      repeatKeyOf({ ...order, customerName: ' ahmed  BENALI', address: '12, Rue des oliviers' }),
    );
  });

  test('any real difference — person, place, product or option — is a different key', () => {
    const k = repeatKeyOf(order);
    assert.notEqual(k, repeatKeyOf({ ...order, phone: '0661987654' }));
    assert.notEqual(k, repeatKeyOf({ ...order, customerName: 'Karim' }));
    assert.notEqual(k, repeatKeyOf({ ...order, baladia: 'Es Senia' }));
    assert.notEqual(k, repeatKeyOf({ ...order, address: '7 boulevard X' }));
    assert.notEqual(k, repeatKeyOf({ ...order, landingPageId: 'page-2' }));
    assert.notEqual(k, repeatKeyOf({ ...order, variants: [{ name: 'Size', value: 'L' }] }));
  });
});

/* -----------------------------------------------------------------------------
 * FO.3 pure — the story on a card.
 * -------------------------------------------------------------------------- */

const DAY_MS = 86_400_000;
const at0 = new Date('2026-10-01T10:00:00Z');
const storyOrder = (over: Partial<StoryOrderInput> & { daysAfter?: number }): StoryOrderInput => {
  const { daysAfter = 0, ...rest } = over;
  return {
    salesOrderId: `so-${uid()}`,
    fulfilmentId: `fo-${uid()}`,
    reference: null,
    createdAt: new Date(at0.getTime() + daysAfter * DAY_MS),
    landingPageId: 'honey',
    productTitle: 'Honey',
    customerName: 'Ahmed Benali',
    phone: '0555 12 34 56',
    phoneKey: '0555123456',
    wilaya: 'Oran',
    baladia: 'Bir El Djir',
    address: '12 rue des Oliviers',
    ipHash: 'net-a',
    totalPrice: '4900',
    status: null,
    score: null,
    signals: [],
    repeatGroupId: null,
    ...rest,
  };
};

describe('FO.3 pure — the story', () => {
  test('a different product from the same device is never counted', () => {
    const story = buildStory([
      storyOrder({}),
      storyOrder({
        daysAfter: 2, landingPageId: 'watch', productTitle: 'Watch',
        customerName: 'Karim', phone: '0666000000', phoneKey: '0666000000', wilaya: 'Blida', baladia: 'Boufarik',
      }),
    ]);
    const second = story.entries[1];
    assert.deepEqual(second.changes.map((c) => c.field).sort(), ['commune', 'name', 'phone', 'product', 'wilaya']);
    assert.ok(second.changes.every((c) => c.points === 0), 'nothing scores across products');
    assert.equal(second.changes.find((c) => c.field === 'phone')!.note, 'otherProduct');
    assert.deepEqual(second.comparedWith, []);
    assert.equal(story.percent, 0, 'a family ordering two products is 0% fake');
    assert.equal(second.meta, 'sent');
  });

  test('each change carries the points stored when the order was scored', () => {
    const story = buildStory([
      storyOrder({}),
      storyOrder({
        daysAfter: 1, customerName: 'Karim Ali', phone: '0666 00 00 00', phoneKey: '0666000000',
        score: 70, signals: [
          { code: 'phone', points: 35 }, { code: 'name', points: 25 }, { code: 'connection', points: 10 },
        ],
      }),
    ]);
    const e = story.entries[1];
    assert.equal(e.changes.find((c) => c.field === 'phone')!.points, 35);
    assert.equal(e.changes.find((c) => c.field === 'phone')!.from, '0555 12 34 56', 'shown as typed');
    assert.equal(e.changes.find((c) => c.field === 'name')!.points, 25);
    assert.deepEqual(e.extras.map((s) => s.code), ['connection'], 'connection is a supporting extra');
    assert.deepEqual(e.comparedWith, [1]);
    assert.equal(e.meta, 'heldFake');
    assert.equal(e.percent, 40, 'new phone + new name: 10 + 15 + 15');
  });

  test('switching back to an earlier value says so instead of scoring', () => {
    const story = buildStory([
      storyOrder({}),
      storyOrder({ daysAfter: 1, phone: '0666000000', phoneKey: '0666000000', score: 35, signals: [{ code: 'phone', points: 35 }] }),
      storyOrder({ daysAfter: 2 }),
    ]);
    const back = story.entries[2].changes.find((c) => c.field === 'phone')!;
    assert.equal(back.points, 0);
    assert.equal(back.note, 'seenBefore');
  });

  test('orders older than 60 days before the newest are outside the window and not compared', () => {
    const story = buildStory([
      storyOrder({ customerName: 'August name' }),
      storyOrder({ daysAfter: 70, customerName: 'October name' }),
    ]);
    assert.equal(story.entries[0].outsideWindow, true);
    assert.equal(story.entries[1].outsideWindow, false);
    assert.deepEqual(story.entries[1].comparedWith, [], 'the August order is not compared');
    assert.equal(story.entries[1].changes.find((c) => c.field === 'name')!.note, 'firstOfProduct');
    assert.equal(story.windowStart!.toISOString(), new Date(at0.getTime() + 10 * DAY_MS).toISOString());
  });

  test('an identical repeat that is not the first of its group is held as a repeat', () => {
    const first = storyOrder({});
    const story = buildStory([
      { ...first, repeatGroupId: first.fulfilmentId },
      storyOrder({ daysAfter: 1, repeatGroupId: first.fulfilmentId }),
    ]);
    assert.equal(story.entries[0].meta, 'sent');
    assert.equal(story.entries[1].meta, 'heldRepeat');
    assert.deepEqual(story.entries[1].changes, []);
  });

  test('FO.4 — a gift from the same phone says why it scored nothing', () => {
    const story = buildStory([
      storyOrder({}),
      storyOrder({ daysAfter: 5, customerName: 'Fatima Benali', wilaya: 'Blida', baladia: 'Boufarik' }),
    ]);
    const e = story.entries[1];
    assert.equal(e.changes.find((c) => c.field === 'name')!.note, 'samePhone');
    assert.equal(e.changes.find((c) => c.field === 'wilaya')!.note, 'samePhone');
    assert.ok(e.changes.every((c) => c.points === 0));
    assert.equal(e.meta, 'sent');
  });

  test('the percentage filter reads 0–100 and ignores anything else', () => {
    assert.equal(percentBound('60'), 60);
    assert.equal(percentBound(''), null);
    assert.equal(percentBound('abc'), null);
    assert.equal(percentBound('150'), null);
    assert.equal(inPercentRange(85, 80, 90), true);
    assert.equal(inPercentRange(85, 90, null), false);
    assert.equal(inPercentRange(85, null, null), true);
  });
});

/* -----------------------------------------------------------------------------
 * End to end — the real checkout, a Meta stub, the console screen.
 * -------------------------------------------------------------------------- */

const STUB_PORT = Number(process.env.TRACKING_STUB_PORT ?? 48790);
let stub: Server | null = null;
const metaEventIds: string[] = [];

let tenantId = '';
let slug = '';
let shop: Storefront;
let manager: Caller;
let agent: Caller;

async function configure(settings: Record<string, unknown>) {
  await withTenant(tenantId, async (db) => {
    for (const [key, value] of Object.entries(settings)) {
      await db.productSetting.upsert({
        where: { tenantId_product_key: { tenantId, product: 'erp', key } },
        create: { tenantId, product: 'erp', key, value: value as never },
        update: { value: value as never },
      });
    }
  });
}

async function order(o: {
  device?: string; name: string; phone: string; ip?: string; address?: string;
  /** FO.3 — another product (landing page). Defaults to the suite's shop. */
  at?: Storefront;
}) {
  const at = o.at ?? shop;
  const res = await fetch(`${BASE}/api/storefront/${slug}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(o.ip ? { 'cf-connecting-ip': o.ip } : {}) },
    body: JSON.stringify({
      landingPageId: at.page.id,
      customerName: o.name,
      phone: o.phone,
      wilayaId: at.wilaya.id,
      baladiaName: at.baladiaName,
      address: o.address ?? '12 Rue de Test',
      quantity: 1,
      shippingMethod: 'HOME',
      draftToken: draftToken(),
      ...(o.device ? { deviceToken: o.device } : {}),
    }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const erpRow = (salesOrderId: string) =>
  withTenant(tenantId, (db) =>
    db.fulfillmentOrder.findUnique({
      where: { salesOrderId },
      select: { fakeScore: true, fakeSignals: true, fakeReview: true, classification: true },
    }),
  );

const html = async (path: string, token?: string) => {
  const res = await fetch(BASE + path, {
    redirect: 'manual',
    headers: token ? { cookie: `${SESSION_COOKIE}=${token}; locale=en` } : {},
  });
  return { status: res.status, body: await res.text() };
};

/** Does the thank-you page carry the browser Purchase for this order? */
const firesBrowserPurchase = async (orderId: string) => {
  const page = await html(`/${slug}/thank-you/${orderId}`);
  assert.equal(page.status, 200);
  return new RegExp(`orderId\\\\?"\\s*:\\s*\\\\?"${orderId}`).test(page.body);
};

const sawMetaPurchase = async (orderId: string, ms: number) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (metaEventIds.includes(orderId)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return metaEventIds.includes(orderId);
};

before(async () => {
  if (skip) return;

  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw);
        for (const e of body?.data ?? []) {
          if (e?.event_name === 'Purchase' && e.event_id) metaEventIds.push(String(e.event_id));
        }
      } catch { /* not ours */ }
      res.statusCode = 200;
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((resolve, reject) => {
    stub!.once('error', reject);
    stub!.listen(STUB_PORT, '127.0.0.1', resolve);
  }).catch(() => { stub = null; });

  tenantId = await makeTenant('fake', ['product.erp', 'product.website-builder']);
  manager = await makeMember(tenantId, { role: 'OWNER', jobRole: 'both' });
  agent = await makeAgent(tenantId, 'both');
  slug = await slugOf(tenantId);
  shop = await storefront(tenantId);
  await configure({
    orderAbuseDeviceMode: 'off',
    orderAbuseNetworkMode: 'off',
    orderAbusePhoneMode: 'off',
  });

  // A Meta pixel ticked on the page, so the server half has somewhere to go.
  const created = await manager.api('POST', '/api/platform/integrations/tracking', {
    provider: 'meta', label: 'FO pixel', publicId: '999888777666', serverToken: 'EAAB-fo-token',
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  await withTenant(tenantId, (db) =>
    (db as any).landingPage.update({
      where: { id: shop.page.id },
      data: { trackingIntegrationIds: [created.body.data.id] },
    }),
  );
});

after(async () => {
  if (skip) return;
  if (stub) await new Promise<void>((resolve) => stub!.close(() => resolve()));
  await cleanup();
});

describe('FO.1 end to end — checkout, Meta, the Fake orders screen', () => {
  const device = `dev-${uid()}`;
  const first = { name: `Ahmed ${uid()}`, phone: phone() };
  let firstId = '';
  let secondId = '';

  test('the first order from a device is normal and reaches Meta', async (t) => {
    if (!stub) return t.skip(`tracking stub port ${STUB_PORT} is busy`);
    const r = await order({ device, ...first, ip: '41.200.0.10' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    firstId = r.body.data.id;

    const row = await erpRow(firstId);
    assert.equal(row?.fakeScore ?? null, null, 'nothing to compare with yet');
    assert.equal(await sawMetaPurchase(firstId, 8000), true, 'the server Purchase went out');
    assert.equal(await firesBrowserPurchase(firstId), true, 'the browser Purchase renders');
  });

  test('a new name, phone and address on the same device is accepted, flagged and held back', async (t) => {
    if (!stub) return t.skip(`tracking stub port ${STUB_PORT} is busy`);
    const r = await order({
      device, name: `Karim ${uid()}`, phone: phone(), ip: '41.200.0.10', address: '99 Avenue Ailleurs',
    });
    assert.equal(r.status, 201, 'never refused by the score');
    secondId = r.body.data.id;

    const row = await erpRow(secondId);
    assert.ok(isFlaggedScore(row?.fakeScore), `scored ${row?.fakeScore}`);
    /* The connection is only known when the server trusts the test's
     * cf-connecting-ip (SEC.10); a harness that does not records no ipHash,
     * and then the supporting signal is correctly absent. */
    const sale = (await withTenant(tenantId, (db) =>
      (db as any).salesOrder.findUnique({ where: { id: secondId }, select: { ipHash: true } }),
    )) as { ipHash: string | null };
    assert.deepEqual(
      signalsFrom(row?.fakeSignals).map((s) => s.code).sort(),
      sale.ipHash ? ['connection', 'name', 'phone', 'street'] : ['name', 'phone', 'street'],
    );
    assert.equal(await sawMetaPurchase(secondId, 3000), false, 'no server Purchase for a flagged order');
    assert.equal(await firesBrowserPurchase(secondId), false, 'no browser Purchase either');
  });

  test('another device on the same connection with its own details is a different customer', async () => {
    const r = await order({ device: `dev-${uid()}`, name: `Sara ${uid()}`, phone: phone(), ip: '41.200.0.10' });
    assert.equal(r.status, 201);
    const row = await erpRow(r.body.data.id);
    assert.equal(row?.fakeScore ?? null, null);
  });

  test('no device marker means no score, whatever the connection', async () => {
    const r = await order({ name: `Nadia ${uid()}`, phone: phone(), ip: '41.200.0.10' });
    assert.equal(r.status, 201);
    assert.equal((await erpRow(r.body.data.id))?.fakeScore ?? null, null);
  });

  test('the manager sees one card with every order from the device, first one included', async () => {
    const page = await html('/console/erp/fake-orders', manager.token);
    assert.equal(page.status, 200);
    assert.ok(page.body.includes(`data-device="${device}"`), 'the device has a card');
    assert.ok(page.body.includes(first.name), 'the first order is on the card');
    assert.ok(page.body.includes(first.phone));
    assert.ok(page.body.includes('data-signal="phone"'));
    assert.ok(page.body.includes('data-held="true"') && page.body.includes('data-held="false"'));
  });

  test('an agent sees no cards and cannot answer one', async () => {
    const page = await html('/console/erp/fake-orders', agent.token);
    assert.equal(page.status, 200);
    assert.ok(page.body.includes('fake-orders-managers-only'));
    assert.ok(!page.body.includes(`data-device="${device}"`));

    const r = await agent.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: device, verdict: 'fake' });
    assert.equal(r.status, 403);
  });

  test('"Confirmed fake" marks every order from the device and closes the card', async () => {
    const bad = await manager.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: device, verdict: 'maybe' });
    assert.equal(bad.status, 422);

    const r = await manager.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: device, verdict: 'fake' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.orders, 2);

    for (const id of [firstId, secondId]) {
      const row = await erpRow(id);
      assert.equal(row?.fakeReview, 'fake');
      assert.equal(row?.classification, 'fake', 'the existing fake mark every report reads');
    }
    const page = await html('/console/erp/fake-orders', manager.token);
    assert.ok(!page.body.includes(`data-device="${device}"`), 'an answered card is gone');
  });

  test('a repeat with the first order\'s exact details is not fake, and not reported twice', async (t) => {
    if (!stub) return t.skip(`tracking stub port ${STUB_PORT} is busy`);
    const r = await order({ device, ...first, ip: '41.200.0.10' });
    assert.equal(r.status, 201);
    const row = await erpRow(r.body.data.id);
    assert.equal(row?.fakeScore ?? 0, 0);
    assert.equal(await sawMetaPurchase(r.body.data.id, 3000), false, 'FO.2 — an identical repeat is held back');
    assert.equal(await firesBrowserPurchase(r.body.data.id), false);
  });

  test('the card shows a fake percentage', async () => {
    const d = `dev-${uid()}`;
    await order({ device: d, name: `Rami ${uid()}`, phone: phone() });
    await order({ device: d, name: `Lina ${uid()}`, phone: phone(), address: 'Cité 5' });
    const page = await html('/console/erp/fake-orders', manager.token);
    const card = page.body.slice(page.body.indexOf(`data-device="${d}"`));
    const m = card.match(/data-percent="(\d+)"/);
    assert.ok(m, 'the card carries a percentage');
    // New phone + new name + new street: 10 + 15 + 5 + all-three bonus 55.
    assert.equal(Number(m![1]), 85);

    // FO.3 — the timeline shows each change with its points.
    assert.ok(card.includes('data-change="phone"'), 'the phone change is on the timeline');
    assert.ok(/data-change="phone" data-points="35"/.test(card), 'with the points it earned');

    // FO.3 — the percentage filter, highest first.
    const inRange = await html('/console/erp/fake-orders?min=80&max=90', manager.token);
    assert.ok(inRange.body.includes(`data-device="${d}"`), '85% is inside 80–90');
    const above = await html('/console/erp/fake-orders?min=90', manager.token);
    assert.ok(!above.body.includes(`data-device="${d}"`), '85% is below 90');
    await manager.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: d, verdict: 'real' });
  });

  test('"Real customer" closes a card without touching the fake mark', async () => {
    const other = `dev-${uid()}`;
    await order({ device: other, name: `Yacine ${uid()}`, phone: phone() });
    const flagged = await order({ device: other, name: `Omar ${uid()}`, phone: phone() });
    assert.ok(isFlaggedScore((await erpRow(flagged.body.data.id))?.fakeScore));

    const r = await manager.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: other, verdict: 'real' });
    assert.equal(r.status, 200);
    const row = await erpRow(flagged.body.data.id);
    assert.equal(row?.fakeReview, 'real');
    assert.equal(row?.classification ?? '', '');
  });
});

/* -----------------------------------------------------------------------------
 * FO.2 — identical repeats fold into one entry in the order list.
 * -------------------------------------------------------------------------- */

const groupOf = (salesOrderId: string) =>
  withTenant(tenantId, (db) =>
    db.fulfillmentOrder.findUnique({
      where: { salesOrderId },
      select: { id: true, repeatGroupId: true, repeatCollapsed: true, fakeScore: true, fakeReview: true },
    }),
  );

describe('FO.2 end to end — identical repeats', () => {
  const same = { name: `Repeat ${uid()}`, phone: phone(), address: '5 rue Pareille' };
  const ids: string[] = [];

  test('three identical orders are kept, grouped, and none goes to Fake orders', async () => {
    const device = `dev-${uid()}`;
    for (let i = 0; i < 3; i++) {
      const r = await order({ device, ...same });
      assert.equal(r.status, 201);
      ids.push(r.body.data.id);
    }
    const rows = await Promise.all(ids.map(groupOf));
    const group = rows[0]?.repeatGroupId;
    assert.ok(group, 'the first order heads a group');
    assert.ok(rows.every((r) => r?.repeatGroupId === group), 'all three share it');
    assert.deepEqual(rows.map((r) => r?.repeatCollapsed), [true, true, false], 'only the newest shows');
    assert.ok(rows.every((r) => (r?.fakeScore ?? 0) === 0), 'an identical repeat is never scored');

    const fake = await html('/console/erp/fake-orders', manager.token);
    assert.ok(!fake.body.includes(`data-device="${device}"`));
  });

  test('only the first of the identical orders reaches Meta', async (t) => {
    if (!stub) return t.skip(`tracking stub port ${STUB_PORT} is busy`);
    assert.equal(await sawMetaPurchase(ids[0], 8000), true, 'the first is reported');
    assert.equal(await firesBrowserPurchase(ids[0]), true);
    for (const id of ids.slice(1)) {
      assert.equal(await sawMetaPurchase(id, 3000), false, `repeat ${id} has no server Purchase`);
      assert.equal(await firesBrowserPurchase(id), false, `repeat ${id} has no browser Purchase`);
    }
  });

  test('the list shows one entry with a count; the earlier orders open out beneath it', async () => {
    const rows = await Promise.all(ids.map(groupOf));
    const list = await html('/console/erp/orders', manager.token);
    assert.equal(list.status, 200);
    assert.ok(list.body.includes(`data-order-id="${rows[2]!.id}"`), 'the newest is a row');
    assert.ok(!list.body.includes(`data-order-id="${rows[0]!.id}"`), 'the earlier ones are not rows');
    assert.ok(list.body.includes('data-repeat-count="3"'));
    assert.ok(list.body.includes(`data-repeat-member="${rows[0]!.id}"`), 'reachable by expanding');
    assert.ok(list.body.includes(`data-repeat-member="${rows[1]!.id}"`));
  });

  test('searching shows every order of the group on its own row', async () => {
    const rows = await Promise.all(ids.map(groupOf));
    const list = await html(`/console/erp/orders?search=${encodeURIComponent(same.phone)}`, manager.token);
    for (const r of rows) assert.ok(list.body.includes(`data-order-id="${r!.id}"`));
  });

  test('FO.4 — the same order again days later is a new sale: not grouped, reported to Meta', async (t) => {
    if (!stub) return t.skip(`tracking stub port ${STUB_PORT} is busy`);
    const device = `dev-${uid()}`;
    const buyer = { name: `Honey ${uid()}`, phone: phone(), address: '8 rue du Miel' };
    const first = await order({ device, ...buyer });
    // The jar was bought two days ago.
    await withTenant(tenantId, (db) =>
      db.fulfillmentOrder.update({
        where: { salesOrderId: first.body.data.id },
        data: { createdAt: new Date(Date.now() - 2 * 86_400_000) },
      }),
    );
    const again = await order({ device, ...buyer });
    assert.equal(again.status, 201);
    const row = await groupOf(again.body.data.id);
    assert.equal(row?.repeatGroupId ?? null, null, 'a reorder after a day is its own row');
    assert.equal(row?.fakeScore ?? null, null, 'and not scored');
    assert.equal(await sawMetaPurchase(again.body.data.id, 8000), true, 'its Purchase reaches Meta');
  });

  test('a different product or different details is not grouped', async () => {
    const other = await order({ device: `dev-${uid()}`, ...same, address: '6 rue Autre' });
    assert.equal((await groupOf(other.body.data.id))?.repeatGroupId ?? null, null);
  });
});

/* -----------------------------------------------------------------------------
 * FO.3 — per-product scoring and the badges outside Fake orders.
 * -------------------------------------------------------------------------- */

describe('FO.3 end to end — per product, and the badge', () => {
  test('orders of a different product from the same device are never scored', async () => {
    const other = await storefront(tenantId);
    const device = `dev-${uid()}`;
    await order({ device, name: `Mother ${uid()}`, phone: phone() });
    const r = await order({ device, at: other, name: `Brother ${uid()}`, phone: phone(), address: '1 rue Loin' });
    assert.equal(r.status, 201);
    assert.equal((await erpRow(r.body.data.id))?.fakeScore ?? null, null, 'a different product has nothing to compare with');
    const fake = await html('/console/erp/fake-orders', manager.token);
    assert.ok(!fake.body.includes(`data-device="${device}"`));
  });

  test('a flagged order shows its fake percentage in the order list and on its page', async () => {
    const device = `dev-${uid()}`;
    await order({ device, name: `Badge ${uid()}`, phone: phone() });
    const second = { name: `Other ${uid()}`, phone: phone(), address: 'Cité 9' };
    const flagged = await order({ device, ...second });
    const fo = await groupOf(flagged.body.data.id);
    assert.ok(isFlaggedScore(fo?.fakeScore));

    const list = await html('/console/erp/orders', manager.token);
    const row = list.body.slice(list.body.indexOf(`data-order-id="${fo!.id}"`));
    assert.ok(list.body.includes(`data-order-id="${fo!.id}"`), 'the flagged order is a row');
    const m = row.match(/data-badge="fake-percent" data-percent="(\d+)"/);
    assert.ok(m, 'the row carries the fake percentage');
    assert.equal(Number(m![1]), 85);

    const detail = await html(`/console/erp/orders/${fo!.id}`, manager.token);
    assert.equal(detail.status, 200);
    assert.ok(/data-testid="order-fake-percent" data-percent="85"/.test(detail.body), 'and so does its page');

    // An identical repeat folds the flagged order under it; the folded row
    // must still show the flag.
    const repeat = await order({ device, ...second });
    const rep = await groupOf(repeat.body.data.id);
    assert.equal(rep?.repeatGroupId, fo!.id, 'the repeat joins the group of the flagged order');
    const folded = await html('/console/erp/orders', manager.token);
    const foldedRow = folded.body.slice(folded.body.indexOf(`data-order-id="${rep!.id}"`));
    assert.ok(folded.body.includes(`data-order-id="${rep!.id}"`), 'the repeat is the row');
    assert.ok(!folded.body.includes(`data-order-id="${fo!.id}"`), 'the flagged order is folded under it');
    assert.equal(foldedRow.match(/data-badge="fake-percent" data-percent="(\d+)"/)?.[1], '85');
    const repPage = await html(`/console/erp/orders/${rep!.id}`, manager.token);
    assert.ok(/data-testid="order-fake-percent" data-percent="85"/.test(repPage.body), 'its page agrees with its row');

    await manager.api('POST', '/api/erp/fake-orders/verdict', { deviceToken: device, verdict: 'real' });
  });
});
