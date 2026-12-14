import { describe, before, after, test } from 'node:test';
import assert from 'node:assert/strict';

import { withTenant } from '@landingos/db';

import { uid, makeTenant, cleanup } from './helpers.ts';

// Database only: this suite calls the planner and the export directly, so it
// does not need the server the shared `skip` waits for.
const skip = process.env.PLATFORM_DATABASE_URL ? false : 'no PLATFORM_DATABASE_URL';
import { parcelExtras, withParcelExtras } from '../../src/lib/erp/parcel-contents.ts';

/* `shipments.ts` and `export.ts` are `server-only`, which exists only inside
 * Next's build. `next-resolve.mjs` maps it (and Next's import style) for THIS file, then load them —
 * so the planner and the export run here exactly as the routes call them,
 * without a built server. */
import { register } from 'node:module';
register('../support/next-resolve.mjs', import.meta.url);
const { planShipment } = await import('../../src/lib/erp/shipments.ts');
const { buildExport } = await import('../../src/lib/erp/export.ts');

/* =============================================================================
 * OFF.1 — the one-parcel gap: a SAME_ORDER offer is charged into the order's
 * `price` and stored as an offer-marked `lineItems` entry, but the courier
 * booking and the export read only `product`. The courier collected for two
 * items while the label named one. These tests pin that every text reader of
 * an order names what is in the box.
 *
 * No server: the pure half needs nothing, the DB half writes a fulfilment
 * order directly (the same shape `fulfilmentFromSale` writes) and calls the
 * planner and the export the routes call.
 * ========================================================================== */

const MAIN = { title: 'Miel Sidr', quantity: 1, price: '5000', variants: [] };
const SPOON = {
  title: 'Cuillère en bois', quantity: 1, price: '400', variants: [],
  offerId: 'off-spoon', targetPageId: null,
};

describe('OFF.1 parcel contents — pure', () => {
  test('only offer-marked entries are extras', () => {
    assert.deepEqual(parcelExtras([MAIN, SPOON]), [{ title: 'Cuillère en bois', quantity: 1 }]);
  });

  test('an order with no offer reads exactly as before', () => {
    assert.equal(withParcelExtras('Miel Sidr', [MAIN]), 'Miel Sidr');
    assert.equal(withParcelExtras('Miel Sidr', null), 'Miel Sidr');
    assert.equal(withParcelExtras(null, []), null);
    // A channel import's line items carry no offerId and must not be doubled.
    assert.equal(withParcelExtras('Shirt', [{ title: 'Shirt', quantity: 2 }]), 'Shirt');
  });

  test('extras are appended, with a count when more than one', () => {
    assert.equal(
      withParcelExtras('Miel Sidr', [MAIN, SPOON, { ...SPOON, title: 'Pot', quantity: 2, offerId: 'o2' }]),
      'Miel Sidr + Cuillère en bois + 2× Pot',
    );
  });

  test('malformed entries are ignored, never thrown on', () => {
    assert.deepEqual(parcelExtras([null, 5, { offerId: 'x' }, { offerId: '', title: 'a' }]), []);
    assert.deepEqual(parcelExtras('nope'), []);
  });
});

describe('OFF.1 parcel contents — the courier and the export see the offer', { skip }, () => {
  let tenantId = '';
  let orderId = '';
  let plainId = '';

  before(async () => {
    tenantId = await makeTenant('parcel');
    await withTenant(tenantId, async (db) => {
      await db.carrier.create({
        data: { tenantId, name: 'Mock', code: `mk${uid()}`, adapter: 'mock', isDefault: true, active: true },
      });
      const base = {
        tenantId, client: 'Test', phone: '0555000000', wilaya: 'Alger', commune: 'Alger',
        product: 'Miel Sidr', quantity: 1, status: 'confirmed', source: 'storefront',
      };
      orderId = (await db.fulfillmentOrder.create({
        data: { ...base, reference: `ORD-${uid()}`, price: 5400, lineItems: [MAIN, SPOON] as never },
        select: { id: true },
      })).id;
      plainId = (await db.fulfillmentOrder.create({
        data: { ...base, reference: `ORD-${uid()}`, price: 5000, lineItems: [MAIN] as never },
        select: { id: true },
      })).id;
    });
  });

  after(async () => {
    await cleanup();
  });

  test('the carrier booking names the offer it collects money for', async () => {
    const planned = await withTenant(tenantId, (db) => planShipment(db, orderId));
    assert.equal(planned.kind, 'plan');
    if (planned.kind !== 'plan') return;
    assert.equal(planned.plan.request.product, 'Miel Sidr + Cuillère en bois');
    assert.equal(planned.plan.request.price, '5400');
  });

  test('an order without an offer books exactly as before', async () => {
    const planned = await withTenant(tenantId, (db) => planShipment(db, plainId));
    assert.equal(planned.kind, 'plan');
    if (planned.kind !== 'plan') return;
    assert.equal(planned.plan.request.product, 'Miel Sidr');
  });

  for (const format of ['zr', 'ecom', 'ecotrac', 'orders'] as const) {
    test(`the ${format} export names the offer`, async () => {
      const result = await withTenant(tenantId, (db) =>
        buildExport(db, format, { id: { in: [orderId, plainId] } }),
      );
      assert.ok('csv' in result);
      if (!('csv' in result)) return;
      assert.match(result.csv, /Miel Sidr \+ Cuillère en bois/);
      // The plain order's row is untouched.
      assert.equal(result.csv.match(/Cuillère/g)?.length, 1);
    });
  }
});
