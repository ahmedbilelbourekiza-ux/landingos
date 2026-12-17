import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  blankOffer,
  firstOfferProblem,
  fromApi,
  isMoney,
  normaliseMoney,
  toApi,
  triggerChoiceShown,
  type OfferRow,
} from '../src/lib/landing/offer-editor.ts';

/* =============================================================================
 * OFF.1 — the merchant's offers editor, without a browser.
 *
 * What the editor sends IS the merchant's delivery decision, so the mapping
 * between the three on-screen states and the one column is pinned here:
 *   same parcel                → ownParcelDeliveryFee null
 *   separate parcel, main fee  → null
 *   separate parcel, fixed fee → the number (0 included — "I pay it")
 * ========================================================================== */

const row = (patch: Partial<OfferRow> = {}): OfferRow => ({
  ...blankOffer(),
  targetTitle: 'Sérum',
  price: '700',
  ...patch,
});

describe('OFF.1 editor — the delivery choice maps onto the fee column', () => {
  test('a new offer starts as same parcel, active, with no fee', () => {
    const b = blankOffer();
    assert.equal(b.fulfilment, 'SAME_ORDER');
    assert.equal(b.feeMode, 'MAIN');
    assert.equal(b.isActive, true);
    assert.equal(toApi({ ...b, targetTitle: 'x', price: '1' }).ownParcelDeliveryFee, null);
  });

  test('same parcel sends no fee, even with a fixed one typed and then switched away from', () => {
    const body = toApi(row({ fulfilment: 'SAME_ORDER', feeMode: 'FIXED', fee: '250' }));
    assert.equal(body.fulfilment, 'SAME_ORDER');
    assert.equal(body.ownParcelDeliveryFee, null);
  });

  test("separate parcel at the main order's fee sends null", () => {
    const body = toApi(row({ fulfilment: 'OWN_ORDER', feeMode: 'MAIN', fee: '250' }));
    assert.equal(body.fulfilment, 'OWN_ORDER');
    assert.equal(body.ownParcelDeliveryFee, null);
  });

  test('separate parcel with a fixed fee sends that fee', () => {
    assert.equal(toApi(row({ fulfilment: 'OWN_ORDER', feeMode: 'FIXED', fee: '250' })).ownParcelDeliveryFee, '250');
  });

  test('a fixed fee of 0 is sent as 0, not dropped to null (0 = merchant pays, null = main fee)', () => {
    assert.equal(toApi(row({ fulfilment: 'OWN_ORDER', feeMode: 'FIXED', fee: '0' })).ownParcelDeliveryFee, '0');
  });

  test('reading back: a stored fee is FIXED, null is the main fee, 0 stays FIXED 0', () => {
    const base = { kind: 'UPSELL', trigger: 'ON_FORM', targetTitle: 'x', price: '1', fulfilment: 'OWN_ORDER' };
    const fixed = fromApi({ ...base, id: 'a', ownParcelDeliveryFee: '250' }, 0);
    assert.deepEqual([fixed.feeMode, fixed.fee], ['FIXED', '250']);
    const main = fromApi({ ...base, id: 'b', ownParcelDeliveryFee: null }, 1);
    assert.deepEqual([main.feeMode, main.fee], ['MAIN', '']);
    const free = fromApi({ ...base, id: 'c', ownParcelDeliveryFee: '0' }, 2);
    assert.deepEqual([free.feeMode, free.fee], ['FIXED', '0']);
  });

  test('a row read from the API and sent back unchanged keeps every saved field', () => {
    const stored = {
      id: 'o1', kind: 'BUNDLE', trigger: 'ON_DECLINE', targetPageId: 'p2', targetTitle: 'Pack',
      headline: 'Deux pour un', description: null, image: 'https://x/img.png', price: '1200',
      compareAtPrice: '1500', fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: '300', isActive: false,
    };
    assert.deepEqual(toApi(fromApi(stored, 0)), {
      kind: 'BUNDLE', trigger: 'ON_DECLINE', targetPageId: 'p2', targetTitle: 'Pack',
      headline: 'Deux pour un', description: null,
      // Not editable on this screen, and must survive a save made there.
      image: 'https://x/img.png',
      price: '1200', compareAtPrice: '1500', fulfilment: 'OWN_ORDER',
      ownParcelDeliveryFee: '300', isActive: false,
    });
  });

  test('the "after a declined offer" choice is hidden until the decline step exists', () => {
    // A new offer is shown on the order form and offers no other choice.
    assert.equal(blankOffer().trigger, 'ON_FORM');
    assert.equal(triggerChoiceShown(blankOffer()), false);
    // An offer that already carries ON_DECLINE keeps the field, so it can be
    // switched back rather than stay invisible on the storefront.
    assert.equal(triggerChoiceShown({ trigger: 'ON_DECLINE' }), true);
  });

  test('an unknown kind, trigger or fulfilment from the API falls back to the safe default', () => {
    const r = fromApi({ kind: 'X', trigger: 'AFTER_ORDER', fulfilment: '?', targetTitle: 't', price: '1' }, 0);
    assert.deepEqual([r.kind, r.trigger, r.fulfilment], ['UPSELL', 'ON_FORM', 'SAME_ORDER']);
  });
});

describe('OFF.1 editor — money and validation', () => {
  test('the comma the fr/ar keypads type, and spaces, are accepted', () => {
    assert.equal(normaliseMoney(' 1 200,5 '), '1200.5');
    assert.ok(isMoney('1 200,50'));
    assert.equal(toApi(row({ price: '1 200,50' })).price, '1200.50');
  });

  test('a negative, empty, or three-decimal amount is not money', () => {
    for (const bad of ['-5', '', 'abc', '1.234', '1e3']) assert.equal(isMoney(bad), false, bad);
  });

  test('blank optional fields are sent as null, not as empty strings or 0', () => {
    const body = toApi(row({ headline: '  ', description: '', compareAtPrice: '' }));
    assert.deepEqual([body.headline, body.description, body.compareAtPrice], [null, null, null]);
  });

  test('every problem is caught before the request, in the order the merchant reads the card', () => {
    assert.equal(firstOfferProblem([row()]), null);
    assert.equal(firstOfferProblem([row({ targetTitle: ' ' })]), 'builder.editor.offerTitleRequired');
    assert.equal(firstOfferProblem([row({ price: '' })]), 'builder.editor.offerPriceInvalid');
    assert.equal(firstOfferProblem([row({ compareAtPrice: 'x' })]), 'builder.editor.offerCompareAtInvalid');
    assert.equal(
      firstOfferProblem([row({ fulfilment: 'OWN_ORDER', feeMode: 'FIXED', fee: '' })]),
      'builder.editor.offerFeeInvalid',
    );
  });

  test('a blank fixed fee is only a problem when it would be used', () => {
    assert.equal(firstOfferProblem([row({ fulfilment: 'OWN_ORDER', feeMode: 'MAIN', fee: '' })]), null);
    assert.equal(firstOfferProblem([row({ fulfilment: 'SAME_ORDER', feeMode: 'FIXED', fee: '' })]), null);
  });
});
