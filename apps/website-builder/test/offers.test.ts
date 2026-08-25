import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { Prisma } from '@landingos/db';

import {
  priceAcceptedOffers,
  sameParcelLines,
  ownOrderLines,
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
