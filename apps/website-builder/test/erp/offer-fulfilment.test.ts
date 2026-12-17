import { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { withTenant } from '@landingos/db';

import {
  skip, uid, makeErpTenant, makeTenant, makeManager, slugOf, storefront, checkout, draftToken, cleanup,
  contractTest as test,
  type Storefront,
} from './helpers.ts';

import { blankOffer, fromApi, toApi } from '../../src/lib/landing/offer-editor.ts';
import { quoteOffers, toStorefrontOffers } from '../../src/lib/landing/offer-quote.ts';
import { BASE } from './helpers.ts';
/* =============================================================================
 * test/erp/offer-fulfilment.test.ts — OFF.1's fulfilment half, the part whose
 * absence held it out of the 25 Aug deploy.
 *
 * The defect class this file exists to make unbuildable: A CUSTOMER CHARGED
 * FOR A THING THE WAREHOUSE NEVER HEARS ABOUT. It had two instances, one per
 * fulfilment mode:
 *
 *   OWN_ORDER    charged on the sale's total, excluded from the main parcel
 *                (correctly — it is meant to be its own order), and NOTHING
 *                CREATED THAT ORDER. Money for nothing delivered.
 *   SAME_ORDER   charged, packed into `lineItems`, visible to the call-centre
 *                — and invisible to `resolveStockLines`, which read only the
 *                scalar product columns. Stock never moved for the offer, and
 *                the only way anybody finds out is by counting the shelf.
 *
 * So every test here walks the FULL LOOP — checkout charge, fulfilment
 * contents, ledger movement, shelf level — because each of the three halves
 * passed its own tests while the loop as a whole lost money.
 *
 * Route-shaped on both sides (the public checkout in, the ERP PATCH door for
 * confirm/cancel), for LB.23b's reason: a function test cannot see that
 * nothing reaches the function.
 * ========================================================================== */

let erp: Awaited<ReturnType<typeof makeErpTenant>>;
let erpSlug = '';

before(async () => {
  if (skip) return;
  erp = await makeErpTenant('offers');
  erpSlug = await slugOf(erp.tenantId);
});

after(async () => {
  if (skip) return;
  await cleanup();
});

/* -----------------------------------------------------------------------------
 * Fixtures
 * -------------------------------------------------------------------------- */

/** A catalogue product holding product-level stock (no variants). */
const catalogue = (name: string, stock: number) =>
  withTenant(erp.tenantId, (db) =>
    db.catalogProduct.create({
      data: { tenantId: erp.tenantId, name, stock, variants: [] },
      select: { id: true },
    }),
  );

/* Annotated returns on the `(db as any)` fixtures below, for the reason
 * abandoned-bridge.test.ts documents: the tenant client's generated types do
 * not carry the builder models, so without them the awaited value widens to
 * `unknown` and every property read is a type error rather than a test. */

/** A minimal published page for the product an offer sells. */
const targetPage = (title: string): Promise<{ id: string }> =>
  withTenant(erp.tenantId, (db) =>
    (db as any).landingPage.create({
      data: {
        tenantId: erp.tenantId,
        title,
        slug: `offer-target-${uid()}`,
        price: 1000,
        published: true,
        status: 'PUBLISHED',
      },
      select: { id: true },
    }),
  );

/** An offer ON the shop's page, selling `targetTitle`. */
const makeOffer = (
  shop: Storefront,
  over: {
    targetTitle: string;
    price: number;
    fulfilment: 'SAME_ORDER' | 'OWN_ORDER';
    targetPageId?: string | null;
    ownParcelDeliveryFee?: number | null;
  },
): Promise<{ id: string }> =>
  withTenant(erp.tenantId, (db) =>
    (db as any).landingOffer.create({
      data: {
        tenantId: erp.tenantId,
        landingPageId: shop.page.id,
        kind: 'UPSELL',
        trigger: 'ON_FORM',
        targetPageId: over.targetPageId ?? null,
        targetTitle: over.targetTitle,
        price: over.price,
        fulfilment: over.fulfilment,
        ownParcelDeliveryFee: over.ownParcelDeliveryFee ?? null,
        isActive: true,
        displayOrder: 0,
      },
      select: { id: true },
    }),
  );

const stockOf = (productId: string) =>
  withTenant(erp.tenantId, async (db) => {
    const row = await db.catalogProduct.findUnique({
      where: { id: productId },
      select: { stock: true },
    });
    return row?.stock ?? null;
  });

const saleOf = (
  salesOrderId: string,
): Promise<{ totalPrice: unknown; shippingPrice: unknown; offerLines: unknown[] }> =>
  withTenant(erp.tenantId, (db) =>
    (db as any).salesOrder.findUnique({
      where: { id: salesOrderId },
      select: { totalPrice: true, shippingPrice: true, offerLines: true },
    }),
  );

const primaryFor = (salesOrderId: string) =>
  withTenant(erp.tenantId, (db) =>
    db.fulfillmentOrder.findUnique({
      where: { salesOrderId },
      select: {
        id: true, reference: true, price: true, subtotal: true, lineItems: true,
        agentUserId: true, status: true, quantity: true, shippingCost: true,
      },
    }),
  );

/** The own-order fulfilments raised for offers named `title`. */
const offerOrders = (title: string) =>
  withTenant(erp.tenantId, (db) =>
    db.fulfillmentOrder.findMany({
      where: { source: 'storefront_offer', product: title },
      select: {
        id: true, reference: true, price: true, shippingCost: true, subtotal: true,
        quantity: true, salesOrderId: true, agentUserId: true, lineItems: true,
        phoneNormalized: true, status: true, productVariant: true,
      },
    }),
  );

const movements = (orderId: string, reason: string) =>
  withTenant(erp.tenantId, (db) =>
    db.inventoryMovement.count({ where: { orderId, reason } }),
  );

const patchStatus = (orderId: string, status: string) =>
  erp.manager.api('PATCH', `/api/erp/orders/${orderId}`, { status });

/* -----------------------------------------------------------------------------
 * SAME_ORDER — one parcel: charge, contents, and the shelf
 * -------------------------------------------------------------------------- */

describe('OFF.1 — a SAME_ORDER offer reaches the parcel, the ledger and the shelf', () => {
  let shop: Storefront;
  let mainProductId = '';
  let offerProductId = '';
  let offerTitle = '';
  let salesOrderId = '';
  let orderId = '';

  test('a checkout accepting the offer is charged for it', async () => {
    shop = await storefront(erp.tenantId);
    mainProductId = (await catalogue(shop.page.title, 10)).id;
    offerTitle = `Spare Strap ${uid()}`;
    offerProductId = (await catalogue(offerTitle, 7)).id;
    const page = await targetPage(offerTitle);
    const offer = await makeOffer(shop, {
      targetTitle: offerTitle, price: 300, fulfilment: 'SAME_ORDER', targetPageId: page.id,
    });

    const r = await checkout(erpSlug, shop, 'Same Parcel', {
      quantity: 2,
      acceptedOfferIds: [offer.id],
    });
    assert.equal(r.status, 201);
    salesOrderId = r.body.data.id;

    // 4900 × 2 + the offer's 300 + home delivery 500 — the tenant's rows, not
    // the client's arithmetic.
    const sale = await saleOf(salesOrderId);
    assert.equal(String(sale.totalPrice), '10600');
    assert.equal((sale.offerLines as unknown[]).length, 1);
  });

  test('the parcel carries the offer as a marked line item, and collects the full amount', async () => {
    const order = await primaryFor(salesOrderId);
    assert.ok(order);
    orderId = order.id;

    const items = order.lineItems as Array<Record<string, unknown>>;
    assert.equal(items.length, 2);
    // The product the customer came for is unmarked; the extra is marked.
    assert.equal(items[0].offerId, undefined);
    assert.ok(items[1].offerId);
    // The stock resolver's inert/real discriminator travels with the entry.
    assert.ok(items[1].targetPageId);
    // One box, one collection: SAME_ORDER money stays on the main parcel.
    assert.equal(String(order.price), '10600');
    // And the Items figure counts the goods IN the box — product 9800 plus
    // the offer's 300 — so the screen's breakdown sums to its own total.
    assert.equal(String(order.subtotal), '10100');
  });

  test('confirming moves stock for the product AND the offer', async () => {
    const r = await patchStatus(orderId, 'confirmed');
    assert.equal(r.status, 200);

    // Two movements, one per catalogue line — the offer stopped being the
    // line the ledger could not see.
    assert.equal(await movements(orderId, 'confirm'), 2);
    assert.equal(await stockOf(mainProductId), 8); // 10 − qty 2
    assert.equal(await stockOf(offerProductId), 6); // 7 − 1
  });

  test('cancelling gives both lines back', async () => {
    const r = await patchStatus(orderId, 'cancelled');
    assert.equal(r.status, 200);

    assert.equal(await movements(orderId, 'cancel'), 2);
    assert.equal(await stockOf(mainProductId), 10);
    assert.equal(await stockOf(offerProductId), 7);
  });
});

/* -----------------------------------------------------------------------------
 * OWN_ORDER — its own order, its own money, its own stock
 * -------------------------------------------------------------------------- */

describe('OFF.1 — an OWN_ORDER offer becomes a real order of its own', () => {
  let shop: Storefront;
  let mainProductId = '';
  let offerProductId = '';
  let offerTitle = '';
  let salesOrderId = '';
  let primaryId = '';
  let offerOrderId = '';

  test('the sale totals everything; each parcel collects only its own', async () => {
    shop = await storefront(erp.tenantId);
    mainProductId = (await catalogue(shop.page.title, 10)).id;
    offerTitle = `Bulky Add-on ${uid()}`;
    offerProductId = (await catalogue(offerTitle, 5)).id;
    const page = await targetPage(offerTitle);
    const offer = await makeOffer(shop, {
      targetTitle: offerTitle, price: 700, fulfilment: 'OWN_ORDER', targetPageId: page.id,
    });

    const r = await checkout(erpSlug, shop, 'Own Order', {
      quantity: 1,
      acceptedOfferIds: [offer.id],
    });
    assert.equal(r.status, 201);
    salesOrderId = r.body.data.id;

    // The commercial event: 4900 + 700 + the main delivery 500 + the
    // separate parcel's OWN delivery fee — by default the same 500 to the
    // same door (15 Dec 2026). The fulfilment choice decides where it ships
    // and what that shipment costs, never whether the goods are paid for.
    const sale = await saleOf(salesOrderId);
    assert.equal(String(sale.totalPrice), '6600');
    // `shippingPrice` is every fee the customer pays: two parcels, two fees.
    assert.equal(String(sale.shippingPrice), '1000');
    const line = (sale.offerLines as Array<Record<string, unknown>>)[0];
    assert.equal(line.deliveryFee, '500');

    // The main parcel no longer collects the offer's 700 — its courier is not
    // handing that box over.
    const primary = await primaryFor(salesOrderId);
    assert.ok(primary);
    primaryId = primary.id;
    assert.equal(String(primary.price), '5400');
    // …nor the second parcel's fee: this courier carries one parcel.
    assert.equal(String(primary.shippingCost), '500');
    // And the offer is NOT smuggled into this parcel's contents.
    assert.equal((primary.lineItems as unknown[]).length, 1);
  });

  test('the second order exists, priced as its own parcel', async () => {
    const rows = await offerOrders(offerTitle);
    assert.equal(rows.length, 1);
    const own = rows[0];
    offerOrderId = own.id;

    // A real order: its own ORD- reference, pending like every arrival.
    assert.match(String(own.reference), /^ORD-/);
    assert.equal(own.status, 'pending');
    // Its own parcel's worth, its own delivery fee included — and the split
    // is exhaustive: 5400 + 1200 = 6600.
    assert.equal(String(own.price), '1200');
    assert.equal(String(own.subtotal), '700');
    assert.equal(String(own.shippingCost), '500');
    assert.equal(own.quantity, 1);
    // The unique salesOrderId belongs to the primary; provenance is the
    // source plus the marked line item.
    assert.equal(own.salesOrderId, null);
    const items = own.lineItems as Array<Record<string, unknown>>;
    assert.equal(items.length, 1);
    assert.ok(items[0].fromOfferId);
    // NOT `offerId` — on this row the offer IS the primary product, and the
    // ride-along marker would make the stock resolver take it twice.
    assert.equal(items[0].offerId, undefined);

    // One customer, one call: the primary's agent answers for both.
    const primary = await primaryFor(salesOrderId);
    assert.equal(own.agentUserId, primary!.agentUserId);
  });

  test('confirming the offer order moves ONLY the offer product', async () => {
    const r = await patchStatus(offerOrderId, 'confirmed');
    assert.equal(r.status, 200);

    assert.equal(await movements(offerOrderId, 'confirm'), 1);
    assert.equal(await stockOf(offerProductId), 4); // 5 − 1
    assert.equal(await stockOf(mainProductId), 10); // untouched
  });

  test('confirming the primary moves ONLY the main product', async () => {
    const r = await patchStatus(primaryId, 'confirmed');
    assert.equal(r.status, 200);

    assert.equal(await movements(primaryId, 'confirm'), 1);
    assert.equal(await stockOf(mainProductId), 9); // 10 − qty 1
    // The offer's stock did not move again: fromOfferId is not a ride-along.
    assert.equal(await stockOf(offerProductId), 4);
  });
});

/* -----------------------------------------------------------------------------
 * The second delivery fee — configurable per offer (15 Dec 2026)
 * -------------------------------------------------------------------------- */

describe('OFF.1 — the separate parcel’s delivery fee, as the merchant set it', () => {
  test('a fixed fee on the offer is charged once, and collected on that parcel only', async () => {
    const shop = await storefront(erp.tenantId);
    const offerTitle = `Fixed Fee Add-on ${uid()}`;
    const page = await targetPage(offerTitle);
    const offer = await makeOffer(shop, {
      targetTitle: offerTitle, price: 700, fulfilment: 'OWN_ORDER', targetPageId: page.id,
      ownParcelDeliveryFee: 250,
    });

    const r = await checkout(erpSlug, shop, 'Fixed Fee', { quantity: 1, acceptedOfferIds: [offer.id] });
    assert.equal(r.status, 201);

    // 4900 + 700 + main delivery 500 + the offer's own 250.
    const sale = await saleOf(r.body.data.id);
    assert.equal(String(sale.totalPrice), '6350');
    assert.equal(String(sale.shippingPrice), '750');

    const primary = await primaryFor(r.body.data.id);
    assert.equal(String(primary!.price), '5400');
    assert.equal(String(primary!.shippingCost), '500');

    const [own] = await offerOrders(offerTitle);
    assert.equal(String(own.shippingCost), '250');
    assert.equal(String(own.price), '950');
    // Every dinar has exactly one courier: 5400 + 950 = 6350.
    assert.equal(
      Number(primary!.price) + Number(own.price),
      Number(sale.totalPrice),
    );
  });

  test('a fixed fee of 0 ships separately at no extra charge', async () => {
    const shop = await storefront(erp.tenantId);
    const offerTitle = `Free Ship Add-on ${uid()}`;
    const offer = await makeOffer(shop, {
      targetTitle: offerTitle, price: 700, fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: 0,
    });

    const r = await checkout(erpSlug, shop, 'Free Second', { quantity: 1, acceptedOfferIds: [offer.id] });
    assert.equal(r.status, 201);
    const sale = await saleOf(r.body.data.id);
    assert.equal(String(sale.totalPrice), '6100'); // 4900 + 700 + 500
    assert.equal(String(sale.shippingPrice), '500');

    const [own] = await offerOrders(offerTitle);
    assert.equal(String(own.shippingCost), '0');
    assert.equal(String(own.price), '700');
  });

  test('a same-parcel offer never adds a fee, even with one left on its row', async () => {
    const shop = await storefront(erp.tenantId);
    // Written straight to the row, past the API's normalisation, to prove
    // the checkout does not depend on it.
    const offer = await makeOffer(shop, {
      targetTitle: `Same Box ${uid()}`, price: 300, fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: 999,
    });

    const r = await checkout(erpSlug, shop, 'Same Box', { quantity: 1, acceptedOfferIds: [offer.id] });
    assert.equal(r.status, 201);
    const sale = await saleOf(r.body.data.id);
    assert.equal(String(sale.totalPrice), '5700'); // 4900 + 300 + 500
    assert.equal(String(sale.shippingPrice), '500');

    const primary = await primaryFor(r.body.data.id);
    assert.equal(String(primary!.price), '5700');
    assert.equal(String(primary!.shippingCost), '500');
  });

  test('one checkout, both choices: one fee per parcel, every parcel sums back', async () => {
    const shop = await storefront(erp.tenantId);
    const sameTitle = `Ride Along ${uid()}`;
    const ownA = `Second Parcel A ${uid()}`;
    const ownB = `Second Parcel B ${uid()}`;
    const same = await makeOffer(shop, { targetTitle: sameTitle, price: 300, fulfilment: 'SAME_ORDER' });
    const a = await makeOffer(shop, { targetTitle: ownA, price: 700, fulfilment: 'OWN_ORDER' });
    const b = await makeOffer(shop, {
      targetTitle: ownB, price: 1100, fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: 150,
    });

    const r = await checkout(erpSlug, shop, 'Mixed', {
      quantity: 1, acceptedOfferIds: [same.id, a.id, b.id],
    });
    assert.equal(r.status, 201);

    // Goods 4900 + 300 + 700 + 1100 = 7000; fees 500 (main) + 500 (A,
    // default) + 150 (B, fixed) = 1150; the same-parcel offer adds none.
    const sale = await saleOf(r.body.data.id);
    assert.equal(String(sale.totalPrice), '8150');
    assert.equal(String(sale.shippingPrice), '1150');

    const primary = await primaryFor(r.body.data.id);
    // The main parcel: product + the ride-along + one fee.
    assert.equal(String(primary!.price), '5700');
    assert.equal(String(primary!.shippingCost), '500');
    assert.equal((primary!.lineItems as unknown[]).length, 2);

    const [orderA] = await offerOrders(ownA);
    const [orderB] = await offerOrders(ownB);
    assert.equal(String(orderA.price), '1200');
    assert.equal(String(orderB.price), '1250');
    assert.equal(
      Number(primary!.price) + Number(orderA.price) + Number(orderB.price),
      Number(sale.totalPrice),
    );
  });
});

describe('OFF.1 — the offers API stores the fee choice', () => {
  /* Offers are edited in the BUILDER, so this needs a tenant that holds it —
     the ERP fixture above holds only `product.erp`, and the route answers 403
     to that, correctly. */
  let tenantId = '';
  let editor: Awaited<ReturnType<typeof makeManager>>;
  before(async () => {
    if (skip) return;
    tenantId = await makeTenant('offers-api', ['product.erp', 'product.website-builder']);
    editor = await makeManager(tenantId);
  });

  const put = (pageId: string, items: unknown[]) =>
    editor.api('PUT', `/api/builder/landings/${pageId}/offers`, { items });
  const get = (pageId: string) => editor.api('GET', `/api/builder/landings/${pageId}/offers`);

  test('a separate parcel keeps its fee; a default one stores null; a same parcel stores none', async () => {
    const shop = await storefront(tenantId);
    const r = await put(shop.page.id, [
      { kind: 'UPSELL', targetTitle: 'Fixed', price: 700, fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: 250 },
      { kind: 'UPSELL', targetTitle: 'Default', price: 700, fulfilment: 'OWN_ORDER' },
      { kind: 'UPSELL', targetTitle: 'Free', price: 700, fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: 0 },
      { kind: 'UPSELL', targetTitle: 'Same', price: 300, fulfilment: 'SAME_ORDER', ownParcelDeliveryFee: 400 },
    ]);
    assert.equal(r.status, 200);

    const g = await get(shop.page.id);
    assert.equal(g.status, 200);
    const fees = Object.fromEntries(
      (g.body.data.items as Array<{ targetTitle: string; ownParcelDeliveryFee: unknown }>).map(
        (i) => [i.targetTitle, i.ownParcelDeliveryFee === null ? null : String(i.ownParcelDeliveryFee)],
      ),
    );
    assert.deepEqual(fees, { Fixed: '250', Default: null, Free: '0', Same: null });
  });

  test("the editor's own body round-trips: what the merchant chose is what the screen reads back", async () => {
    const shop = await storefront(tenantId);
    const rows = [
      { ...blankOffer(), targetTitle: 'Same', price: '300' },
      { ...blankOffer(), targetTitle: 'Main fee', price: '700', fulfilment: 'OWN_ORDER' as const, feeMode: 'MAIN' as const },
      { ...blankOffer(), targetTitle: 'Fixed', price: '700', fulfilment: 'OWN_ORDER' as const, feeMode: 'FIXED' as const, fee: '250' },
      { ...blankOffer(), targetTitle: 'Free', price: '1 200,50', fulfilment: 'OWN_ORDER' as const, feeMode: 'FIXED' as const, fee: '0' },
    ];
    const r = await put(shop.page.id, rows.map(toApi));
    assert.equal(r.status, 200);

    const g = await get(shop.page.id);
    const back = (g.body.data.items as Record<string, any>[]).map(fromApi);
    // Array order is display order, and the delivery choice survives as chosen.
    assert.deepEqual(
      back.map((b) => [b.targetTitle, b.fulfilment, b.fulfilment === 'OWN_ORDER' ? b.feeMode : '-', b.fee]),
      [
        ['Same', 'SAME_ORDER', '-', ''],
        ['Main fee', 'OWN_ORDER', 'MAIN', ''],
        ['Fixed', 'OWN_ORDER', 'FIXED', '250'],
        ['Free', 'OWN_ORDER', 'FIXED', '0'],
      ],
    );
    assert.equal(Number(back[3].price), 1200.5, 'the comma-typed price was stored as money');
  });

  test("an offer may not point at its own page, and the editor's refusal code is mapped", async () => {
    const shop = await storefront(tenantId);
    const r = await put(shop.page.id, [
      toApi({ ...blankOffer(), targetTitle: 'Self', price: '1', targetPageId: shop.page.id }),
    ]);
    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, 'OFFER_SELF_TARGET');
  });

  test('a negative fee is refused', async () => {
    const shop = await storefront(tenantId);
    const r = await put(shop.page.id, [
      { kind: 'UPSELL', targetTitle: 'Bad', price: 700, fulfilment: 'OWN_ORDER', ownParcelDeliveryFee: -1 },
    ]);
    assert.equal(r.status, 422);
  });
});

/* -----------------------------------------------------------------------------
 * The storefront: each separate parcel's fee is shown before it is accepted
 * -------------------------------------------------------------------------- */

describe('OFF.1 — the storefront shows each offer and its delivery before acceptance', () => {
  let shop: Storefront;
  let pageSlug = '';
  const ids: Record<string, string> = {};
  const T = uid();

  before(async () => {
    if (skip) return;
    shop = await storefront(erp.tenantId);
    const offers = [
      ['Same', 300, 'SAME_ORDER', null, true, 'ON_FORM'],
      ['Main', 700, 'OWN_ORDER', null, true, 'ON_FORM'],
      ['Fixed', 650, 'OWN_ORDER', 250, true, 'ON_FORM'],
      ['Free', 400, 'OWN_ORDER', 0, true, 'ON_FORM'],
      ['Off', 100, 'SAME_ORDER', null, false, 'ON_FORM'],
      ['Declined', 100, 'OWN_ORDER', 50, true, 'ON_DECLINE'],
    ] as const;
    await withTenant(erp.tenantId, async (db) => {
      for (const [i, [name, price, fulfilment, fee, isActive, trigger]] of offers.entries()) {
        const row = await (db as any).landingOffer.create({
          data: {
            tenantId: erp.tenantId, landingPageId: shop.page.id, kind: 'UPSELL', trigger,
            targetTitle: `${name} ${T}`, price, fulfilment, ownParcelDeliveryFee: fee,
            isActive, displayOrder: i,
          },
          select: { id: true },
        });
        ids[name] = row.id;
      }
      pageSlug = (await (db as any).landingPage.findUnique({
        where: { id: shop.page.id }, select: { slug: true },
      })).slug;
    });
  });

  /** The rendered card of one offer: from its marker to the end of its label. */
  const cardOf = (html: string, id: string) => {
    const at = html.indexOf(`data-offer-id="${id}"`);
    return at < 0 ? '' : html.slice(at, html.indexOf('</label>', at));
  };

  test('only offers the checkout will price are on the page, each with its delivery line', async () => {
    const html = await fetch(`${BASE}/${erpSlug}/${pageSlug}`).then((r) => r.text());
    assert.match(html, /data-testid="offer-picker"/);
    for (const hidden of ['Off', 'Declined']) {
      assert.ok(!html.includes(`${hidden} ${T}`), `${hidden} must not reach the page`);
    }
    // Same parcel: no extra fee.
    assert.match(cardOf(html, ids.Same), /بدون رسوم توصيل إضافية/);
    // Separate parcel, fixed: the fee itself, before any wilaya is chosen.
    assert.match(cardOf(html, ids.Fixed), /طرد منفصل — رسوم توصيل إضافية: DA 250\.00/);
    // Separate parcel, free.
    assert.match(cardOf(html, ids.Free), /طرد منفصل — توصيله مجاني/);
    // Separate parcel at the main order's fee: no wilaya yet, so it says the
    // fee comes with the wilaya rather than inventing a number.
    assert.match(cardOf(html, ids.Main), /طرد منفصل — برسوم توصيل إضافية تظهر بعد اختيار الولاية/);
    // Nothing is pre-ticked: accepting is the customer's act.
    assert.ok(!/<input[^>]*type="checkbox"[^>]*checked/.test(cardOf(html, ids.Main)));
  });

  test("the total the page quotes is the total the checkout charges", async () => {
    // The page's own data path: the rows it loads, through the browser's quote.
    const pageRows: Record<string, any>[] = await withTenant(erp.tenantId, (db) =>
      (db as any).landingOffer.findMany({
        where: { landingPageId: shop.page.id }, orderBy: { displayOrder: 'asc' },
      }),
    );
    const accepted = [ids.Same, ids.Main, ids.Fixed, ids.Free, ids.Off, ids.Declined];
    // HOME to the fixture wilaya costs 500; quantity 1 of the 4900 product.
    const quote = quoteOffers(toStorefrontOffers(pageRows), accepted, 500);
    const shownTotal = 4900 + 500 + quote.goods + quote.fees;
    assert.equal(shownTotal, 4900 + 500 + (300 + 700 + 650 + 400) + (500 + 250 + 0));

    const r = await checkout(erpSlug, shop, 'Quoted Customer', { quantity: 1, acceptedOfferIds: accepted });
    assert.equal(r.status, 201);
    const sale = await saleOf(r.body.data.id);
    assert.equal(Number(sale.totalPrice), shownTotal);
    assert.equal(Number(sale.shippingPrice), 500 + quote.fees);
    // The receipt names the offers and says which arrive in a parcel of their own.
    const thanks = await fetch(`${BASE}/${erpSlug}/thank-you/${r.body.data.id}`).then((x) => x.text());
    for (const name of ['Same', 'Main', 'Fixed', 'Free']) assert.ok(thanks.includes(`${name} ${T}`), name);
    assert.ok(!thanks.includes(`Declined ${T}`) && !thanks.includes(`Off ${T}`));
    // Counted in the rendered markup only: Next inlines the server tree again
    // in its flight scripts, which would count every line twice.
    const markup = thanks.split('self.__next_f')[0];
    assert.equal(markup.split('يصلك في طرد منفصل — رسوم التوصيل').length - 1, 3, 'three separate parcels');
  });
});

/* -----------------------------------------------------------------------------
 * The guards around the new path
 * -------------------------------------------------------------------------- */

describe('OFF.1 — the guards around the offer fulfilments', () => {
  test('a replayed checkout creates the offer order once', async () => {
    const shop = await storefront(erp.tenantId);
    const offerTitle = `Replay Add-on ${uid()}`;
    const page = await targetPage(offerTitle);
    await catalogue(offerTitle, 3);
    const offer = await makeOffer(shop, {
      targetTitle: offerTitle, price: 200, fulfilment: 'OWN_ORDER', targetPageId: page.id,
    });

    // The draft token doubles as the idempotency key (SEC.11): a network retry
    // resends it verbatim.
    const token = draftToken();
    const ph = '0550001122';
    const first = await checkout(erpSlug, shop, 'Replay', {
      quantity: 1, acceptedOfferIds: [offer.id], draftToken: token, phone: ph,
    });
    const second = await checkout(erpSlug, shop, 'Replay', {
      quantity: 1, acceptedOfferIds: [offer.id], draftToken: token, phone: ph,
    });
    assert.equal(first.status, 201);
    // The replay is answered, not refused — and answered with the SAME sale.
    assert.equal(second.body.data.id, first.body.data.id);

    // One sale, one primary, ONE offer order — not one per retry.
    assert.equal((await offerOrders(offerTitle)).length, 1);
  });

  test('a title-only offer is charged and packed, and deliberately moves nothing', async () => {
    const shop = await storefront(erp.tenantId);
    const mainProductId = (await catalogue(shop.page.title, 10)).id;
    // A warranty: no target page, no catalogue row — inert by the schema's
    // own design, and it must be QUIET about it, not a warning per confirm.
    const offer = await makeOffer(shop, {
      targetTitle: `Extended Warranty ${uid()}`, price: 900, fulfilment: 'SAME_ORDER',
    });

    const r = await checkout(erpSlug, shop, 'Warranty Buyer', {
      quantity: 1, acceptedOfferIds: [offer.id],
    });
    assert.equal(r.status, 201);

    const primary = await primaryFor(r.body.data.id);
    assert.ok(primary);
    const items = primary.lineItems as Array<Record<string, unknown>>;
    assert.equal(items.length, 2);
    // Charged — the warranty is real money…
    assert.equal(String(primary.price), '6300'); // 4900 + 900 + 500
    // …and marked inert, so the stock walk skips it in silence.
    assert.equal(items[1].targetPageId, null);

    const confirmed = await patchStatus(primary.id, 'confirmed');
    assert.equal(confirmed.status, 200);
    // Exactly one movement: the main product. Nothing tried to move a
    // warranty off a shelf.
    assert.equal(await movements(primary.id, 'confirm'), 1);
    assert.equal(await stockOf(mainProductId), 9);
  });

  test('an order with no offers is untouched by any of this', async () => {
    const shop = await storefront(erp.tenantId);
    const mainProductId = (await catalogue(shop.page.title, 6)).id;

    const r = await checkout(erpSlug, shop, 'No Offers', { quantity: 1 });
    assert.equal(r.status, 201);

    const primary = await primaryFor(r.body.data.id);
    assert.ok(primary);
    assert.equal((primary.lineItems as unknown[]).length, 1);
    // 4900 + 500, the whole total on the one parcel there is.
    assert.equal(String(primary.price), '5400');

    await patchStatus(primary.id, 'confirmed');
    assert.equal(await movements(primary.id, 'confirm'), 1);
    assert.equal(await stockOf(mainProductId), 5);
  });
});

/* -----------------------------------------------------------------------------
 * The decline step: "no thanks" shows the fallback in the offer's place
 * -------------------------------------------------------------------------- */

describe('OFF.1 — the decline step, page to charge', () => {
  let shop: Storefront;
  let pageSlug = '';
  const ids: Record<string, string> = {};
  const T = uid();

  before(async () => {
    if (skip) return;
    shop = await storefront(erp.tenantId);
    // Bracelet on the form; if declined, a gift box (its own parcel, fixed
    // fee 150); and an unrelated strap with no fallback.
    const offers = [
      ['Bracelet', 'ON_FORM', 300, 'SAME_ORDER', null],
      ['Box', 'ON_DECLINE', 100, 'OWN_ORDER', 150],
      ['Strap', 'ON_FORM', 200, 'SAME_ORDER', null],
    ] as const;
    await withTenant(erp.tenantId, async (db) => {
      for (const [i, [name, trigger, price, fulfilment, fee]] of offers.entries()) {
        const row = await (db as any).landingOffer.create({
          data: {
            tenantId: erp.tenantId, landingPageId: shop.page.id,
            kind: trigger === 'ON_DECLINE' ? 'DOWNSELL' : 'UPSELL', trigger,
            targetTitle: `${name} ${T}`, price, fulfilment, ownParcelDeliveryFee: fee,
            isActive: true, displayOrder: i,
          },
          select: { id: true },
        });
        ids[name] = row.id;
      }
      pageSlug = (await (db as any).landingPage.findUnique({
        where: { id: shop.page.id }, select: { slug: true },
      })).slug;
    });
  });

  test('the page shows the offer with a "no thanks", and keeps the fallback off screen', async () => {
    const html = await fetch(`${BASE}/${erpSlug}/${pageSlug}`).then((r) => r.text());
    // The rendered markup only, every script removed: the flight data carries
    // the fallback's details for the browser to show after a "no thanks", and
    // Next may stream some of it ahead of the form.
    const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
    assert.ok(markup.includes(`data-offer-id="${ids.Bracelet}"`));
    assert.ok(markup.includes(`data-offer-id="${ids.Strap}"`));
    assert.ok(!markup.includes(`data-offer-id="${ids.Box}"`), 'the fallback waits for a "no thanks"');
    // One "no thanks", on the offer that has a fallback; none on the strap.
    assert.equal(markup.split('data-testid="offer-decline"').length - 1, 1);
    const bracelet = markup.indexOf(`data-offer-id="${ids.Bracelet}"`);
    const strap = markup.indexOf(`data-offer-id="${ids.Strap}"`);
    const decline = markup.indexOf('data-testid="offer-decline"');
    assert.ok(bracelet < decline && decline < strap, 'the button sits under the bracelet');
    assert.match(markup, /لا شكراً/);
    // The fallback reaches the browser, ready to replace the card.
    assert.ok(html.includes(`Box ${T}`));
  });

  test('declined, then the fallback accepted: its price and its own parcel fee are charged', async () => {
    const r = await checkout(erpSlug, shop, 'Decline Customer', {
      quantity: 1, acceptedOfferIds: [ids.Box, ids.Strap],
    });
    assert.equal(r.status, 201);
    const sale = await saleOf(r.body.data.id);
    // 4900 + 500 home delivery + box 100 + strap 200 + box parcel 150.
    assert.equal(Number(sale.totalPrice), 4900 + 500 + 100 + 200 + 150);
    assert.equal(Number(sale.shippingPrice), 500 + 150);
    assert.deepEqual(
      (sale.offerLines as { offerId: string }[]).map((l) => l.offerId).sort(),
      [ids.Box, ids.Strap].sort(),
    );
  });

  test('a body naming an offer and its fallback is charged for the offer only', async () => {
    const r = await checkout(erpSlug, shop, 'Both Customer', {
      quantity: 1, acceptedOfferIds: [ids.Bracelet, ids.Box],
    });
    assert.equal(r.status, 201);
    const sale = await saleOf(r.body.data.id);
    assert.equal(Number(sale.totalPrice), 4900 + 500 + 300);
    assert.deepEqual((sale.offerLines as { offerId: string }[]).map((l) => l.offerId), [ids.Bracelet]);
  });
});
