import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { Prisma } from '@landingos/db';

import { priceAcceptedOffers } from '../src/lib/landing/offers.ts';
import {
  acceptedOffers,
  offerChains,
  offerParcelFee,
  quoteOffers,
  toStorefrontOffers,
  visibleOfferSteps,
} from '../src/lib/landing/offer-quote.ts';

/* =============================================================================
 * OFF.1 — the storefront's quote agrees with the checkout's price.
 *
 * The customer must see each separate parcel's delivery fee BEFORE accepting
 * it, and what they see must be what they are charged. The order form runs
 * `quoteOffers` in the browser; the checkout runs `priceAcceptedOffers` in
 * Decimal. Every case below runs BOTH over the same rows and demands the same
 * goods and the same fees — so the two cannot drift apart unnoticed.
 * ========================================================================== */

const D = (n: number | string) => new Prisma.Decimal(n);

/** Rows shaped like the database's, Decimals included. */
const rows = [
  { id: 'same', kind: 'UPSELL', targetTitle: 'Same', price: D(300), fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: D(999), isActive: true, trigger: 'ON_FORM', targetPageId: null },
  { id: 'main', kind: 'UPSELL', targetTitle: 'Main fee', price: D(700), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: null, isActive: true, trigger: 'ON_FORM', targetPageId: null },
  { id: 'fixed', kind: 'BUNDLE', targetTitle: 'Fixed', price: D('650.50'), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(250), isActive: true, trigger: 'ON_FORM', targetPageId: null },
  { id: 'free', kind: 'UPSELL', targetTitle: 'Free', price: D(400), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(0), isActive: true, trigger: 'ON_FORM', targetPageId: null },
  { id: 'off', kind: 'UPSELL', targetTitle: 'Off', price: D(100), fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: null, isActive: false, trigger: 'ON_FORM', targetPageId: null },
  { id: 'declined', kind: 'DOWNSELL', targetTitle: 'Declined', price: D(100), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(50), isActive: true, trigger: 'ON_DECLINE', targetPageId: null },
];

const shown = toStorefrontOffers(rows);

describe('OFF.1 storefront — which offers the page shows', () => {
  test('exactly the ones the checkout will price: on, and on the form', () => {
    assert.deepEqual(shown.map((o) => o.id), ['same', 'main', 'fixed', 'free']);
    assert.deepEqual(
      offerChains(rows).flat().map((r) => r.id),
      shown.map((o) => o.id),
    );
  });

  test('a switched-off offer, and the fallback under it, are dropped by the checkout too, even if posted', () => {
    const priced = priceAcceptedOffers(rows, ['off', 'declined'], D(500));
    assert.equal(priced.lines.length, 0);
    assert.equal(priced.total.toString(), '0');
  });

  test("money arrives as numbers, and a same-parcel row's stray fee is cleared", () => {
    const same = shown.find((o) => o.id === 'same')!;
    assert.equal(same.ownParcelDeliveryFee, null);
    const fixed = shown.find((o) => o.id === 'fixed')!;
    assert.deepEqual([fixed.price, fixed.ownParcelDeliveryFee], [650.5, 250]);
    assert.equal(shown.find((o) => o.id === 'main')!.ownParcelDeliveryFee, null);
    assert.equal(shown.find((o) => o.id === 'free')!.ownParcelDeliveryFee, 0);
  });
});

describe('OFF.1 storefront — the fee shown before accepting', () => {
  const byId = (id: string) => shown.find((o) => o.id === id)!;

  test('same parcel: no fee, wilaya chosen or not', () => {
    assert.equal(offerParcelFee(byId('same'), null), 0);
    assert.equal(offerParcelFee(byId('same'), 500), 0);
  });

  test("separate parcel at the main fee: unknown until the wilaya, then the main order's fee", () => {
    assert.equal(offerParcelFee(byId('main'), null), null);
    assert.equal(offerParcelFee(byId('main'), 500), 500);
    assert.equal(offerParcelFee(byId('main'), 0), 0, 'free main shipping carries through');
  });

  test('separate parcel with a fixed fee: known before the wilaya, whatever it is', () => {
    assert.equal(offerParcelFee(byId('fixed'), null), 250);
    assert.equal(offerParcelFee(byId('fixed'), 800), 250);
    assert.equal(offerParcelFee(byId('free'), null), 0);
  });

  test('an unknown fee is reported as such and adds nothing yet', () => {
    const q = quoteOffers(shown, ['main', 'fixed'], null);
    assert.equal(q.feesKnown, false);
    assert.equal(q.fees, 250);
    assert.equal(q.lines.find((l) => l.id === 'main')!.fee, null);
  });
});

describe('OFF.1 storefront — what the page totals is what the checkout charges', () => {
  const cases: Array<[string, string[], number]> = [
    ['nothing accepted', [], 500],
    ['same parcel only', ['same'], 500],
    ['separate parcel at the main fee', ['main'], 500],
    ['separate parcel, fixed fee', ['fixed'], 500],
    ['separate parcel, free', ['free'], 500],
    ['everything, home delivery', ['same', 'main', 'fixed', 'free'], 500],
    ['everything, desk delivery', ['same', 'main', 'fixed', 'free'], 300],
    ['everything, free main shipping', ['same', 'main', 'fixed', 'free'], 0],
    ['ids the page never showed are ignored by both', ['main', 'off', 'declined', 'nope'], 500],
  ];

  for (const [name, ids, main] of cases) {
    test(name, () => {
      const quote = quoteOffers(shown, ids, main);
      const priced = priceAcceptedOffers(rows, ids, D(main));
      assert.equal(quote.feesKnown, true);
      assert.equal(quote.goods, Number(priced.total.toString()), 'offer goods');
      assert.equal(quote.fees, Number(priced.deliveryTotal.toString()), 'separate-parcel fees');
      assert.deepEqual(
        quote.lines.map((l) => [l.id, l.fee]),
        priced.lines.map((l) => [l.offerId, Number(l.deliveryFee)]),
        'line by line, same offers, same fees',
      );
    });
  }

  test('decimal prices sum without float noise', () => {
    const q = quoteOffers(
      [
        { ...shown[2], id: 'a', chainId: 'a', price: 0.1 },
        { ...shown[2], id: 'b', chainId: 'b', price: 0.2, ownParcelDeliveryFee: 0.1 },
      ],
      ['a', 'b'],
      500,
    );
    assert.equal(q.goods, 0.3);
    assert.equal(q.fees, 250.1);
  });
});

/* -----------------------------------------------------------------------------
 * The decline step: "no thanks" on an offer shows the next one in its place
 * -------------------------------------------------------------------------- */

const row = (id: string, trigger: string, extra: Record<string, unknown> = {}) => ({
  id, kind: trigger === 'ON_DECLINE' ? 'DOWNSELL' : 'UPSELL', targetTitle: id, price: D(100),
  fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: null, isActive: true, trigger, targetPageId: null,
  ...extra,
});

/* watch (1000 on the page) → bracelet 300 → gift box 100 (separate parcel,
 * fixed 150); then an unrelated strap with no fallback. */
const chainRows = [
  row('bracelet', 'ON_FORM', { price: D(300) }),
  row('box', 'ON_DECLINE', { price: D(100), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(150) }),
  row('pouch', 'ON_DECLINE', { price: D(50) }),
  row('strap', 'ON_FORM', { price: D(200) }),
];
const chainShown = toStorefrontOffers(chainRows);
const ids = (xs: readonly { id: string }[]) => xs.map((x) => x.id);

describe('OFF.1 decline step — which offer replaces which', () => {
  test('each ON_DECLINE offer joins the chain of the ON_FORM offer above it', () => {
    assert.deepEqual(offerChains(chainRows).map(ids), [['bracelet', 'box', 'pouch'], ['strap']]);
    assert.deepEqual(
      chainShown.map((o) => [o.id, o.chainId]),
      [['bracelet', 'bracelet'], ['box', 'bracelet'], ['pouch', 'bracelet'], ['strap', 'strap']],
    );
  });

  test('a paused fallback is skipped, and the chain carries on past it', () => {
    const r = [row('a', 'ON_FORM'), row('b', 'ON_DECLINE', { isActive: false }), row('c', 'ON_DECLINE')];
    assert.deepEqual(offerChains(r).map(ids), [['a', 'c']]);
  });

  test('a fallback whose offer is switched off, missing, or post-purchase is never shown', () => {
    assert.deepEqual(offerChains([row('x', 'ON_DECLINE'), row('a', 'ON_FORM')]).map(ids), [['a']]);
    assert.deepEqual(
      offerChains([row('a', 'ON_FORM', { isActive: false }), row('b', 'ON_DECLINE')]).map(ids),
      [],
      'the offer it replaces is off, so nothing can be declined to reach it',
    );
    assert.deepEqual(
      offerChains([row('a', 'ON_FORM'), row('later', 'AFTER_ORDER'), row('b', 'ON_DECLINE')]).map(ids),
      [['a']],
    );
  });
});

describe('OFF.1 decline step — what the form shows', () => {
  const steps = (declined: string[]) =>
    visibleOfferSteps(chainShown, new Set(declined)).map((s) => [s.offer.id, s.hasFallback]);

  test('first the head of each chain; "no thanks" only where a fallback exists', () => {
    assert.deepEqual(steps([]), [['bracelet', true], ['strap', false]]);
  });

  test('each "no thanks" shows the next offer of that chain in its place', () => {
    assert.deepEqual(steps(['bracelet']), [['box', true], ['strap', false]]);
    assert.deepEqual(steps(['bracelet', 'box']), [['pouch', false], ['strap', false]]);
  });

  test('a chain declined to the end shows nothing; the others stay', () => {
    assert.deepEqual(steps(['bracelet', 'box', 'pouch']), [['strap', false]]);
  });
});

describe('OFF.1 decline step — one offer per chain, on both sides', () => {
  const cases: Array<[string, string[], string[]]> = [
    ['the first offer, accepted', ['bracelet'], ['bracelet']],
    ['declined once, the fallback accepted', ['box'], ['box']],
    ['declined twice, the last fallback accepted', ['pouch', 'strap'], ['pouch', 'strap']],
    ['a body naming an offer AND its fallback gets the first only', ['box', 'bracelet'], ['bracelet']],
    ['two fallbacks of one chain: the earlier', ['pouch', 'box'], ['box']],
  ];
  for (const [name, accepted, bought] of cases) {
    test(name, () => {
      assert.deepEqual(ids(acceptedOffers(chainRows, accepted)), bought);
      const priced = priceAcceptedOffers(chainRows, accepted, D(500));
      const quote = quoteOffers(chainShown, accepted, 500);
      assert.deepEqual(priced.lines.map((l) => l.offerId), bought);
      assert.deepEqual(quote.lines.map((l) => l.id), bought);
      assert.equal(quote.goods, Number(priced.total.toString()));
      assert.equal(quote.fees, Number(priced.deliveryTotal.toString()));
    });
  }

  test("the fallback's own price and parcel fee are what is charged", () => {
    const priced = priceAcceptedOffers(chainRows, ['box'], D(500));
    assert.equal(priced.total.toString(), '100');
    assert.equal(priced.deliveryTotal.toString(), '150');
  });
});
