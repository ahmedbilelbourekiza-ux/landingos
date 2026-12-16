import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { Prisma } from '@landingos/db';

import { priceAcceptedOffers } from '../src/lib/landing/offers.ts';
import {
  isOfferableAtCheckout,
  offerParcelFee,
  quoteOffers,
  toStorefrontOffers,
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
      rows.filter((r) => isOfferableAtCheckout(r)).map((r) => r.id),
      shown.map((o) => o.id),
    );
  });

  test('a switched-off or after-decline offer is dropped by the checkout too, even if posted', () => {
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
        { ...shown[2], id: 'a', price: 0.1 },
        { ...shown[2], id: 'b', price: 0.2, ownParcelDeliveryFee: 0.1 },
      ],
      ['a', 'b'],
      500,
    );
    assert.equal(q.goods, 0.3);
    assert.equal(q.fees, 250.1);
  });
});
