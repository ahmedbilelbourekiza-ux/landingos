import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeDraftTracking,
  hasTrackingUrl,
  abandonedOrderValue,
} from '../src/lib/tracking/draft-tracking.ts';
import { CheckoutBody, DraftBody, MAX_ORDER_QUANTITY } from '../src/lib/storefront/contract.ts';

/* CAPI.3 and QTY.1 — the pure rules, no server needed. */

describe('CAPI.3 — the browser identifiers a draft keeps (pure)', () => {
  test('a later capture without the click id never erases the one already kept', () => {
    const first = mergeDraftTracking(null, { fbc: 'fb.1.1.click', fbp: 'fb.1.1.browser', ip: '41.1.1.1', userAgent: 'UA' });
    const later = mergeDraftTracking(first, { fbc: null, fbp: '', ip: null, userAgent: 'UA2' });
    assert.equal(later.fbc, 'fb.1.1.click');
    assert.equal(later.fbp, 'fb.1.1.browser');
    assert.equal(later.ip, '41.1.1.1');
    assert.equal(later.userAgent, 'UA2', 'a present value still replaces');
  });

  test('junk stored values read as nothing, and long ones are clipped', () => {
    const out = mergeDraftTracking('not an object', { userAgent: 'x'.repeat(900) });
    assert.equal(out.fbc, null);
    assert.equal(out.userAgent!.length, 500);
  });

  test('the page URL is resolved once: a stored one is recognised', () => {
    assert.equal(hasTrackingUrl({ url: 'https://shop/x' }), true);
    assert.equal(hasTrackingUrl({ url: '  ' }), false);
    assert.equal(hasTrackingUrl(null), false);
  });
});

describe('CAPI.3 — the value a confirmed abandoned cart reports (pure)', () => {
  const pageVariants = [
    { name: 'Pack', value: '1 kg', price: 3450, extraPrice: 0, displayOrder: 0 },
    { name: 'Pack', value: '3 kg', price: 8900, extraPrice: 0, displayOrder: 1 },
    { name: 'Gift', value: 'Box', price: null, extraPrice: 300, displayOrder: 2 },
  ];

  test('the price the call-centre typed wins', () => {
    assert.equal(abandonedOrderValue({ price: '9100', quantity: 1, pagePrice: 3450, pageVariants, chosen: [] }), 9100);
  });

  test('otherwise the chosen option’s own price, extras on top, times the quantity', () => {
    const chosen = [{ name: 'Pack', value: '3 kg' }, { name: 'gift', value: 'box ' }];
    assert.equal(abandonedOrderValue({ price: 0, quantity: 2, pagePrice: 3450, pageVariants, chosen }), (8900 + 300) * 2);
  });

  test('no option chosen falls back to the page price', () => {
    assert.equal(abandonedOrderValue({ price: null, quantity: 1, pagePrice: 3450, pageVariants, chosen: 'junk' }), 3450);
  });
});

describe('QTY.1 — two units per order at most (pure)', () => {
  const base = {
    landingPageId: 'p', customerName: 'Ab', phone: '0555000000', wilayaId: 1, baladiaName: 'B',
  };

  test('the cap is two', () => assert.equal(MAX_ORDER_QUANTITY, 2));

  test('the checkout accepts two and refuses three', () => {
    assert.equal(CheckoutBody.safeParse({ ...base, quantity: 2 }).success, true);
    assert.equal(CheckoutBody.safeParse({ ...base, quantity: 3 }).success, false);
  });

  test('a draft from an old tab is clamped, never refused', () => {
    const r = DraftBody.safeParse({ token: 'tok-12345678', landingPageId: 'p', quantity: 10 });
    assert.equal(r.success, true);
    assert.equal(r.success && r.data.quantity, 2);
  });
});
