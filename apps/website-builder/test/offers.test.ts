import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { Prisma } from '@landingos/db';

import {
  priceAcceptedOffers,
  sameParcelLines,
  ownOrderLines,
  ownOrderTotal,
  ownOrderDeliveryTotal,
  ownParcelDeliveryFee,
  sameParcelTotal,
} from '../src/lib/landing/offers.ts';

/* =============================================================================
 * OFF.1 — pricing accepted offers, without a database.
 *
 * The money rules are the part worth pinning hardest, and they are pure, so
 * they are pinned here rather than through a checkout: what a customer is
 * charged must never depend on what their browser said it should be.
 * ========================================================================== */

const offer = (over: Partial<Parameters<typeof priceAcceptedOffers>[0][number]> = {}) => ({
  id: 'off-1',
  targetTitle: 'Spare strap',
  price: new Prisma.Decimal(500),
  fulfilment: 'SAME_ORDER',
  isActive: true,
  trigger: 'ON_FORM',
  targetPageId: null,
  ...over,
});

describe('OFF.1 — the price is the tenant’s, never the client’s', () => {
  test('an accepted offer is priced from the stored row', () => {
    const { lines, total } = priceAcceptedOffers([offer()], ['off-1']);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].price, '500');
    assert.equal(total.toString(), '500');
    // A SNAPSHOT: renaming the offer tomorrow must not rewrite this order.
    assert.equal(lines[0].title, 'Spare strap');
  });

  test('an id nobody offered buys nothing', () => {
    const { lines, total } = priceAcceptedOffers([offer()], ['off-forged']);
    assert.equal(lines.length, 0);
    assert.equal(total.toString(), '0');
  });

  test('a switched-off offer is dropped, not honoured', () => {
    const { lines } = priceAcceptedOffers([offer({ isActive: false })], ['off-1']);
    assert.equal(lines.length, 0);
  });

  test('a post-purchase offer cannot be accepted at checkout', () => {
    /* AFTER_ORDER is OFF.2's step and the storefront never shows it on the
       form. Honouring it here would let a crafted body buy something the page
       did not offer. */
    const { lines } = priceAcceptedOffers([offer({ trigger: 'AFTER_ORDER' })], ['off-1']);
    assert.equal(lines.length, 0);
  });

  test('several offers sum, and stay Decimal all the way', () => {
    const { total } = priceAcceptedOffers(
      [
        offer({ id: 'a', price: new Prisma.Decimal('19.99') }),
        offer({ id: 'b', price: new Prisma.Decimal('0.02') }),
      ],
      ['a', 'b'],
    );
    // Float arithmetic would put dust into a permanent commercial record.
    assert.equal(total.toString(), '20.01');
  });

  test('nothing accepted is zero, not a missing value', () => {
    const { lines, total } = priceAcceptedOffers([offer()], []);
    assert.deepEqual(lines, []);
    assert.equal(total.toString(), '0');
  });
});

describe('OFF.1 — the per-offer fulfilment choice', () => {
  /* The product owner's decision: NOT one platform-wide answer. Both are right
     for different offers — one parcel for an accessory in the same box, its own
     order when it ships from a different supplier or when each product's
     counters must move independently. */

  const priced = () =>
    priceAcceptedOffers(
      [
        offer({ id: 'same', targetTitle: 'Gift box', fulfilment: 'SAME_ORDER' }),
        offer({ id: 'own', targetTitle: 'Bulky item', fulfilment: 'OWN_ORDER' }),
      ],
      ['same', 'own'],
    ).lines;

  test('same-parcel and own-order lines are told apart', () => {
    const lines = priced();
    assert.deepEqual(sameParcelLines(lines).map((l) => l.title), ['Gift box']);
    assert.deepEqual(ownOrderLines(lines).map((l) => l.title), ['Bulky item']);
  });

  test('every line carries its own choice, so nothing downstream has to guess', () => {
    for (const line of priced()) {
      assert.ok(['SAME_ORDER', 'OWN_ORDER'].includes(line.fulfilment));
    }
  });

  test('both are charged for, whichever parcel they end up in', () => {
    // The fulfilment choice decides where it SHIPS, never whether it is paid
    // for — a total that excluded one would be a number no screen could use.
    const { total } = priceAcceptedOffers(
      [
        offer({ id: 'same', price: new Prisma.Decimal(300), fulfilment: 'SAME_ORDER' }),
        offer({ id: 'own', price: new Prisma.Decimal(700), fulfilment: 'OWN_ORDER' }),
      ],
      ['same', 'own'],
    );
    assert.equal(total.toString(), '1000');
  });
});

describe('OFF.1 — the per-parcel money split', () => {
  /* Cash on delivery is collected per parcel, and a courier must never ask for
     money for a thing that is not in the box. `ownOrderTotal` is the amount
     the fulfilment side moves OFF the main parcel and onto the offers' own
     orders — and the two sides must always sum back to the sale's total. */

  test('only OWN_ORDER lines move to their own parcel', () => {
    const { lines, total } = priceAcceptedOffers(
      [
        offer({ id: 'same', price: new Prisma.Decimal(300), fulfilment: 'SAME_ORDER' }),
        offer({ id: 'own', price: new Prisma.Decimal(700), fulfilment: 'OWN_ORDER' }),
      ],
      ['same', 'own'],
    );
    const own = ownOrderTotal(lines);
    assert.equal(own.toString(), '700');
    // The split is exhaustive: main parcel + own parcels = the sale's total.
    assert.equal(total.minus(own).toString(), '300');
  });

  test('no OWN_ORDER lines means the main parcel keeps the whole total', () => {
    const { lines } = priceAcceptedOffers(
      [offer({ id: 'same', price: new Prisma.Decimal(300), fulfilment: 'SAME_ORDER' })],
      ['same'],
    );
    assert.equal(ownOrderTotal(lines).toString(), '0');
  });

  test('the two parcel totals partition the offers exactly', () => {
    // `sameParcelTotal` feeds the main parcel's Items figure; `ownOrderTotal`
    // is what leaves for the offers' own orders. Together they must account
    // for every accepted offer — a line in neither would be charged and
    // never packed, the exact defect class this slice closes.
    const { lines, total } = priceAcceptedOffers(
      [
        offer({ id: 'same', price: new Prisma.Decimal(300), fulfilment: 'SAME_ORDER' }),
        offer({ id: 'own', price: new Prisma.Decimal(700), fulfilment: 'OWN_ORDER' }),
      ],
      ['same', 'own'],
    );
    assert.equal(sameParcelTotal(lines).toString(), '300');
    assert.equal(sameParcelTotal(lines).plus(ownOrderTotal(lines)).toString(), total.toString());
  });

  test('the split stays Decimal — dust cannot enter a bill', () => {
    const { lines } = priceAcceptedOffers(
      [
        offer({ id: 'a', price: new Prisma.Decimal('19.99'), fulfilment: 'OWN_ORDER' }),
        offer({ id: 'b', price: new Prisma.Decimal('0.02'), fulfilment: 'OWN_ORDER' }),
      ],
      ['a', 'b'],
    );
    assert.equal(ownOrderTotal(lines).toString(), '20.01');
  });
});

describe('OFF.1 — the second delivery fee, chosen per offer', () => {
  /* The merchant's per-offer choice (15 Dec 2026): SAME parcel — no extra fee;
     SEPARATE parcel — its own shipment and its own fee, by default the fee the
     main order pays to the same door, or a fixed figure set on the offer. */
  const main = new Prisma.Decimal(500);
  const D = (v: string | number) => new Prisma.Decimal(v);

  test('a same-parcel offer adds no fee, even if the row holds one', () => {
    // The API stores null there; pricing does not rely on that.
    const { lines, deliveryTotal } = priceAcceptedOffers(
      [offer({ fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: D(300) })],
      ['off-1'],
      main,
    );
    assert.equal(lines[0].deliveryFee, '0');
    assert.equal(deliveryTotal.toString(), '0');
  });

  test('a separate parcel with no fee of its own costs what the main parcel costs', () => {
    const { lines, deliveryTotal } = priceAcceptedOffers(
      [offer({ fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: null })],
      ['off-1'],
      main,
    );
    assert.equal(lines[0].deliveryFee, '500');
    assert.equal(deliveryTotal.toString(), '500');
  });

  test('a fixed fee on the offer wins over the main fee', () => {
    const { lines } = priceAcceptedOffers(
      [offer({ fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(250) })],
      ['off-1'],
      main,
    );
    assert.equal(lines[0].deliveryFee, '250');
  });

  test('a fixed fee of 0 is the merchant absorbing it — not "unset"', () => {
    const { lines, deliveryTotal } = priceAcceptedOffers(
      [offer({ fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(0) })],
      ['off-1'],
      main,
    );
    assert.equal(lines[0].deliveryFee, '0');
    assert.equal(deliveryTotal.toString(), '0');
  });

  test('free main shipping carries through to a default-fee separate parcel', () => {
    // `deliveryPricesFor` already applied free shipping to the main figure;
    // "same as the main order" means the same, zero included.
    assert.equal(ownParcelDeliveryFee({ fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: null }, D(0)).toString(), '0');
  });

  test('each separate parcel pays its own fee', () => {
    const { deliveryTotal } = priceAcceptedOffers(
      [
        offer({ id: 'a', fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: null }),
        offer({ id: 'b', fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(200) }),
        offer({ id: 'c', fulfilment: 'SAME_ORDER' }),
      ],
      ['a', 'b', 'c'],
      main,
    );
    assert.equal(deliveryTotal.toString(), '700'); // 500 + 200 + 0
  });

  test('the fee is never the client’s: an unaccepted offer adds none', () => {
    const { deliveryTotal } = priceAcceptedOffers(
      [offer({ fulfilment: 'OWN_ORDER' })],
      ['off-forged'],
      main,
    );
    assert.equal(deliveryTotal.toString(), '0');
  });

  test('without a main fee given, a default-fee parcel prices at 0 (callers predating the fee)', () => {
    const { lines } = priceAcceptedOffers([offer({ fulfilment: 'OWN_ORDER' })], ['off-1']);
    assert.equal(lines[0].deliveryFee, '0');
  });

  test('the per-parcel split now carries each parcel’s fee with its goods', () => {
    const { lines, total, deliveryTotal } = priceAcceptedOffers(
      [
        offer({ id: 'same', price: D(300), fulfilment: 'SAME_ORDER' }),
        offer({ id: 'own', price: D(700), fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: D(250) }),
      ],
      ['same', 'own'],
      main,
    );
    // What leaves the main parcel: the offer's goods AND its own fee.
    assert.equal(ownOrderTotal(lines).toString(), '950');
    assert.equal(ownOrderDeliveryTotal(lines).toString(), '250');
    // Exhaustive: same-parcel goods + own parcels = every offer and every
    // extra fee the customer was charged.
    assert.equal(
      sameParcelTotal(lines).plus(ownOrderTotal(lines)).toString(),
      total.plus(deliveryTotal).toString(),
    );
  });

  test('a line snapshotted before the fee existed reads as no fee', () => {
    const legacy = [{ fulfilment: 'OWN_ORDER', price: '700', quantity: 1 }];
    assert.equal(ownOrderTotal(legacy).toString(), '700');
    assert.equal(ownOrderDeliveryTotal(legacy).toString(), '0');
  });
});
