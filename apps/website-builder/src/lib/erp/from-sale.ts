import "server-only";

import { Prisma, type TenantDb } from "@landingos/db";
import { productRegistry } from "@landingos/product-registry";

import { nextReference } from "./ids";
import { normalizePhone } from "./phone";
import { variantLabelFromSnapshot } from "./variant-label";
import { syncClientFromOrder } from "./clients";
import { autoAssignOnCreate } from "./assign";
import { notifyNewOrder } from "./notify";
// OFF.1 — the per-offer parcel split, kept in the one tested place.
import {
  sameParcelLines,
  ownOrderLines,
  ownOrderTotal,
  ownOrderDeliveryTotal,
  ownParcelFeeOf,
  sameParcelTotal,
} from "@/lib/landing/offers";

/* =============================================================================
 * Builder → ERP, as a domain event rather than a network call (M-05).
 *
 * WHAT THIS REPLACES.
 *
 * A storefront checkout wrote a `SalesOrder` and then fired an `order.created`
 * webhook, deliberately unawaited, which the ERP received over HTTP and turned
 * into its own order. That was right when the ERP was a separate Express
 * application with its own database. It is wrong now: both records live in the
 * same Postgres, reachable from the same transaction, and going out over the
 * network to get from one to the other means the sale can be recorded while the
 * fulfilment record is not — with nothing to reconcile them and no error
 * anybody sees, because the call was fire-and-forget by design.
 *
 * Now it is one transaction. Either the customer has an order and the
 * call-centre has something to confirm, or neither happened.
 *
 * WHAT STAYS.
 *
 * The `order.created` webhook. It becomes purely the TENANT-FACING integration
 * feature it was always also serving as — a company subscribing their own
 * endpoint to their own events — and that has to keep being fire-and-forget,
 * because somebody else's server being down is not a reason to fail a
 * customer's checkout.
 *
 * ENTITLEMENT, NOT ASSUMPTION.
 *
 * A tenant with the builder and not the ERP must still be able to sell. The
 * fulfilment record simply is not created, checked through the registry so
 * nothing here enumerates products.
 * ========================================================================== */

/**
 * Does this tenant hold this product? **Read inside the caller's transaction.**
 *
 * `db` is not optional and cannot be `asPlatform()`. `Subscription` is one of
 * the 47 RLS-scoped tables, so an unbound client reads NOTHING from it and every
 * caller comes back `false` — silently, because row-level security denies by
 * returning zero rows rather than by erroring. That is exactly how the worker's
 * tick shipped in 6.5b reporting "0 jobs over 0 tenants" as though it were a
 * quiet day; see the note on `POST /api/jobs/tick`.
 */
export async function hasProduct(db: TenantDb, productId: string): Promise<boolean> {
  const subscription = await db.subscription.findFirst({
    select: { status: true, entitlements: true },
  });
  if (!subscription) return false;
  // A lapsed subscription stops producing work for a product nobody is paying
  // for, without anyone editing a membership — the same rule `can()` applies.
  if (subscription.status !== "ACTIVE" && subscription.status !== "TRIALING") return false;

  const entitlements = Array.isArray(subscription.entitlements)
    ? (subscription.entitlements as unknown[]).map(String)
    : [];
  return productRegistry.isEnabled(productId, entitlements);
}

/** Does this tenant hold the ERP? Read inside the caller's transaction. */
export const hasErp = (db: TenantDb): Promise<boolean> => hasProduct(db, "erp");

export interface SaleSnapshot {
  readonly id: string;
  readonly customerName: string;
  readonly phone: string;
  readonly wilaya: string;
  readonly baladia: string;
  readonly address: string | null;
  readonly notes: string | null;
  readonly quantity: number;
  readonly productPrice: Prisma.Decimal;
  readonly shippingPrice: Prisma.Decimal;
  readonly totalPrice: Prisma.Decimal;
  readonly shippingMethod: string;
  readonly productTitle: string;
  readonly variants: unknown;
  /* OFF.1 — the offers this customer accepted, already priced and snapshotted
   * by the checkout. The SAME_ORDER ones become extra line items on this
   * fulfilment record; the OWN_ORDER ones become fulfilment orders OF THEIR
   * OWN, by the merchant's per-offer choice — see the block below the create.
   * Optional so every caller that predates offers is unchanged. */
  readonly offerLines?: readonly {
    offerId: string;
    title: string;
    price: string;
    quantity: number;
    fulfilment: string;
    /* Null for a title-only offer (a gift, a warranty) — the schema's
     * deliberately inert case, which the stock resolver must skip in silence
     * rather than warn about. */
    targetPageId?: string | null;
    /* The line's own-parcel delivery fee — "0" for SAME_ORDER, the resolved
     * fee for OWN_ORDER. Absent on snapshots that predate the fee (= "0"). */
    deliveryFee?: string | null;
  }[];
}

/**
 * The fields the client-counter sync and the new-order notification read.
 *
 * One constant because the row is now selected from two places — the create and
 * the promotion — and `syncClientFromOrder` silently does nothing useful if it
 * is handed a shape missing the fields its transitions key off.
 */
const ORDER_VIEW = {
  id: true, reference: true, status: true, deliveryOutcome: true, price: true,
  phone: true, client: true, wilaya: true, commune: true, createdAt: true,
} as const;

/**
 * Create the operational record for a sale, in the caller's transaction.
 *
 * Idempotent on `salesOrderId`, which is unique: a retried checkout, or a
 * replayed event, produces one fulfilment order rather than two parcels for one
 * payment.
 *
 * The customer registry is updated here too, from the same function every other
 * order path uses — so a storefront customer accumulates lifetime history in
 * exactly the same way a phoned-in one does, rather than existing as a separate
 * kind of customer nobody counted.
 */
export async function fulfilmentFromSale(
  db: TenantDb,
  tenantId: string,
  sale: SaleSnapshot,
  /**
   * The abandoned-cart row this customer already has, if the checkout resolved
   * one from the draft token (LB.57). Promoted in place rather than duplicated
   * — see the block below. Null for a customer who never abandoned anything,
   * which is every caller that predates the draft bridge.
   */
  promoteDraftFulfilmentId: string | null = null,
  /**
   * SEC.12 — the order-abuse rules' verdict, when they flagged this sale.
   *
   * Written onto the ERP row because that is the only screen anyone works
   * from. Deliberately NOT onto `classification`: that column is a human
   * verdict travelling with `fakeResponsible` and `fakeAt`, and a rule writing
   * it would make "who called this fake" meaningless. A suspicion and a
   * verdict are different facts.
   *
   * Applied to BOTH branches below — a promoted abandoned cart is just as
   * capable of being sabotage as a fresh order, and losing the flag on the
   * promotion path would make the rule silently weaker for returning visitors.
   */
  review: { readonly reason: string; readonly flaggedAt: Date } | null = null,
  /**
   * FO.1 — the fake-order score, when the device had earlier orders to compare
   * with. Written on both branches for the same reason as `review`.
   */
  fake: { readonly score: number; readonly signals: readonly { code: string; points: number }[] } | null = null,
): Promise<{ id: string; created: boolean }> {
  const existing = await db.fulfillmentOrder.findUnique({
    where: { salesOrderId: sale.id },
    select: { id: true },
  });
  if (existing) return { id: existing.id, created: false };

  const phone = normalizePhone(sale.phone);

  /* BS.2 — the brand the sale was made under, by NAME (the ERP's `brand` is
   * free text, and the order manager's brand filter and column read it). One
   * indexed read in the caller's transaction; the sale row already exists. */
  const brandName: string | undefined = (
    await (db as any).salesOrder.findUnique({
      where: { id: sale.id },
      select: { landingPage: { select: { brand: { select: { name: true } } } } },
    })
  )?.landingPage?.brand?.name;

  /* The commercial facts, hoisted because this row now has TWO ways of coming
   * into being — created fresh, or promoted from the abandoned cart the same
   * customer left earlier — and both must state the sale identically.
   *
   * The money is copied from the SNAPSHOT, never recomputed. The sale is what
   * the customer agreed to pay; recalculating it here would let a later price
   * change alter an order that has already been placed. */
  const commercial = {
    client: sale.customerName,
    phone,
    phoneNormalized: phone,
    wilaya: sale.wilaya,
    commune: sale.baladia,
    product: sale.productTitle,
    /* INV.2 — WHICH variant was bought, in the column the ERP actually reads.
     *
     * This was the gap. The selection has always travelled in
     * `lineItems[0].variants` below, which is a display field: nothing joins
     * on it, nothing matches on it, and `applyMovement` finds a variant BY
     * NAME off THIS column. So every storefront sale reached the call-centre
     * naming no variant — the products screen showed the product's roll-up
     * instead of the variant's level, `unknownVariant` could never fire
     * because there was no name to be unknown, and stock moved (or, before
     * INV.1, appeared to move) against the product as a whole.
     *
     * It is written in ONE place on purpose. This object feeds both branches
     * below — the fresh create and LB.57's promotion of an abandoned cart —
     * and a promoted order that lost its variant would be the same bug back
     * again for exactly the customers who came back and bought. */
    productVariant: variantLabelFromSnapshot(sale.variants),
    quantity: sale.quantity,
    unitPrice: sale.productPrice,
    /* OFF.1 — what THIS parcel collects, not what the sale is worth.
     *
     * `SalesOrder.totalPrice` includes every accepted offer, OWN_ORDER ones
     * included — the commercial event is what the customer agreed to pay
     * across all deliveries, and the pinned pricing test says so. But this
     * column is the number a courier asks for at a door, and an OWN_ORDER
     * offer is in a DIFFERENT box: collecting its price here would charge the
     * customer for a parcel they have not received yet, and the offer's own
     * order (created below) would then either collect it AGAIN or state a
     * price of zero and vanish from its product's revenue. So each fulfilment
     * order carries its own parcel's worth, and the set of them sums back to
     * the sale's total. */
    price: sale.totalPrice.minus(ownOrderTotal(sale.offerLines ?? [])),
    /* The goods IN THIS PARCEL — the "Items" figure on the orders screen. A
     * SAME_ORDER offer is goods in this box, so leaving it out makes the
     * rendered breakdown (Items + Delivery) disagree with the row's own
     * Total, which is how the gap was actually caught. */
    subtotal: sale.productPrice
      .times(sale.quantity)
      .plus(sameParcelTotal(sale.offerLines ?? [])),
    /* OFF.1 — THIS parcel's delivery fee. The sale's `shippingPrice` is every
     * fee the customer pays, separate parcels included; the main courier
     * carries one of them. With no OWN_ORDER offer this is the sale's figure
     * unchanged. */
    shippingCost: sale.shippingPrice.minus(ownOrderDeliveryTotal(sale.offerLines ?? [])),
    /* OFF.1 — the product, then whatever rode along in the SAME parcel.
     *
     * `FulfillmentOrder.lineItems` has always been a Json array; until now it
     * held exactly one entry because a `SalesOrder` is one product. An
     * accepted `SAME_ORDER` offer is a second thing in the same box, with one
     * delivery fee and one call to confirm — so it belongs here, and the
     * call-centre sees it on the order it is already working.
     *
     * `OWN_ORDER` offers are deliberately ABSENT: the merchant chose for them
     * to become their own order, with their own reference and their own
     * counters — created below, after this row — and putting them here as
     * well would ship them twice. */
    lineItems: [
      {
        title: sale.productTitle,
        quantity: sale.quantity,
        price: sale.productPrice.toString(),
        variants: sale.variants,
      },
      ...sameParcelLines(sale.offerLines ?? []).map((line) => ({
        title: line.title,
        quantity: line.quantity,
        price: line.price,
        variants: [],
        /* Marked, so a screen or an export can tell an extra from the product
         * the customer actually came for — and so `resolveStockLines` knows
         * this entry consumes stock too: until it walked these, a SAME_ORDER
         * offer was charged and packed while its level never moved. */
        offerId: line.offerId,
        /* Null means inert (no product behind the title); the stock resolver
         * skips it silently instead of warning about a designed case. */
        targetPageId: line.targetPageId ?? null,
      })),
    ] as never,
    deliveryMethod: sale.shippingMethod,
    note: sale.notes ?? "",
    ...(brandName ? { brand: brandName } : {}),
  };

  /* PROMOTION IN PLACE — LB.57.
   *
   * This customer abandoned their cart, the ERP raised a lead for it, an agent
   * may already have phoned them, and now they have come back and bought.
   *
   * Creating a second row here would give the call-centre two records for one
   * customer: two ORD- numbers, two notifications, and the call history
   * stranded on the row nobody is working. So the abandoned row BECOMES the
   * order — keeping its reference, its assignment and its `OrderCall` history,
   * and gaining the sale.
   *
   * The `salesOrderId: null` in the WHERE is the guard and it is ATOMIC: two
   * checkouts racing one draft cannot both promote, and the loser falls through
   * to create its own row rather than silently returning someone else's.
   *
   * `before` is null on the client sync because the abandoned row was never
   * counted — `fulfilmentFromDraft` skips the lifetime counters on purpose. So
   * this is the customer's first counted order whichever branch runs, and
   * promotion cannot double-count. The two decisions hold each other up.
   */
  if (promoteDraftFulfilmentId) {
    const { count } = await db.fulfillmentOrder.updateMany({
      where: { id: promoteDraftFulfilmentId, salesOrderId: null },
      data: {
        ...commercial,
        salesOrderId: sale.id,
        // A placed order now: it leaves the `orderType=abandoned` filter, and
        // the source records that this sale was RECOVERED rather than sold
        // outright — which is the one thing a merchant would want to count.
        orderType: "normal",
        status: "pending",
        source: "storefront_recovered",
        ...(review ? { reviewReason: review.reason, reviewFlaggedAt: review.flaggedAt } : {}),
        ...(fake ? { fakeScore: fake.score, fakeSignals: fake.signals as never } : {}),
      },
    });

    if (count === 1) {
      const promoted = await db.fulfillmentOrder.findUnique({
        where: { id: promoteDraftFulfilmentId },
        select: { ...ORDER_VIEW, agentUserId: true },
      });
      if (promoted) {
        await syncClientFromOrder(db, tenantId, null, promoted);
        await notifyNewOrder(db, tenantId, promoted);
        // OFF.1 — the recovered customer accepted offers like any other; the
        // promotion branch must not be the door where they quietly vanish.
        await createOwnOrderFulfilments(db, tenantId, sale, phone, promoted.agentUserId, review);
        return { id: promoted.id, created: true };
      }
    }
  }

  // The storefront is where most orders come from, so it is the door that
  // matters most for assignment. It must never be the door that FAILS a
  // purchase, though: a roster problem is not a reason to lose a sale, so the
  // order is created unassigned if this cannot answer.
  let agentUserId: string | null = null;
  try {
    agentUserId = await autoAssignOnCreate(db, tenantId);
  } catch (error) {
    console.error("[erp] auto-assign on checkout failed; order left unassigned", error);
  }

  const created = await db.fulfillmentOrder.create({
    data: {
      tenantId,
      reference: await nextReference(db, tenantId, "order"),
      salesOrderId: sale.id,
      // Provenance, so a manager can tell a storefront sale from a phone order
      // or a Shopify import at a glance.
      source: "storefront",
      platform: "landingos",
      ...commercial,
      // Arrives unconfirmed, like every other order: a storefront submission is
      // a request to buy, and the call-centre confirming it is the product.
      status: "pending",
      agentUserId,
      ...(review ? { reviewReason: review.reason, reviewFlaggedAt: review.flaggedAt } : {}),
      ...(fake ? { fakeScore: fake.score, fakeSignals: fake.signals as never } : {}),
    },
    select: ORDER_VIEW,
  });

  await syncClientFromOrder(db, tenantId, null, created);
  // A storefront sale is a new order like any other, and it is the one the
  // call-centre most needs to be told about — it arrived while nobody was
  // looking at a screen.
  await notifyNewOrder(db, tenantId, { ...created, agentUserId });
  await createOwnOrderFulfilments(db, tenantId, sale, phone, agentUserId, review);
  return { id: created.id, created: true };
}

/* =============================================================================
 * OFF.1 — the OWN_ORDER offers become fulfilment orders of their own.
 *
 * THIS IS THE HALF WHOSE ABSENCE HELD OFF.1 OUT OF THE 25 AUG DEPLOY. The
 * checkout charged for every accepted offer (the pricing test pins that), the
 * main parcel correctly excluded the OWN_ORDER ones — they are meant to be
 * their own order — and nothing created that order. A customer would have paid
 * for a thing the call-centre never saw, never picked and never shipped.
 *
 * Each OWN_ORDER line becomes a real order: its own ORD- reference, its own
 * status, its own product counters — which is the merchant's stated reason for
 * choosing the mode at all. It goes through the same client sync and the same
 * new-order notification as any order, and its stock moves on ITS confirm
 * through the ordinary scalar path (`product` = the offer's title), not
 * through the offer-marked line-item walk — the `fromOfferId` key below is
 * deliberately NOT `offerId`, because on this row the offer IS the primary
 * product, and the marker that means "an extra riding along" would make the
 * stock resolver take the same stock twice.
 *
 * THE MONEY. `price` is this parcel's own worth (the amount its courier
 * collects): the offer's goods plus ITS OWN delivery fee, which is what the
 * main order's `price` no longer includes — the split is `ownOrderTotal`, and
 * the two sides sum back to the sale's total. `shippingCost` is the fee the
 * checkout resolved and snapshotted on the line (`deliveryFee`): the
 * merchant's per-offer choice — the main order's fee by default, or a fixed
 * one, 0 included (15 Dec 2026). A line written before the fee existed reads
 * as 0, exactly what that order charged.
 *
 * IDEMPOTENT BY THE PRIMARY'S GUARD. These creates run in the checkout's own
 * transaction, after the primary row: a replayed event finds the primary via
 * its unique `salesOrderId` and returns before reaching here, so the offers
 * cannot be re-created without the primary being re-created — which the
 * constraint forbids. `salesOrderId` stays NULL on these rows (the column is
 * unique and the primary holds it); `source: "storefront_offer"` plus
 * `fromOfferId` is the provenance.
 * ========================================================================== */
async function createOwnOrderFulfilments(
  db: TenantDb,
  tenantId: string,
  sale: SaleSnapshot,
  phone: string,
  agentUserId: string | null,
  review: { readonly reason: string; readonly flaggedAt: Date } | null,
): Promise<void> {
  for (const line of ownOrderLines(sale.offerLines ?? [])) {
    const unitPrice = new Prisma.Decimal(line.price);
    const subtotal = unitPrice.times(line.quantity);
    const shippingCost = ownParcelFeeOf(line);

    const created = await db.fulfillmentOrder.create({
      data: {
        tenantId,
        reference: await nextReference(db, tenantId, "order"),
        source: "storefront_offer",
        platform: "landingos",
        client: sale.customerName,
        phone,
        phoneNormalized: phone,
        wilaya: sale.wilaya,
        commune: sale.baladia,
        product: line.title,
        // A whole product, never a variant of the main one — OFF.1's founding
        // distinction. Empty is the truthful value.
        productVariant: "",
        quantity: line.quantity,
        unitPrice,
        subtotal,
        shippingCost,
        price: subtotal.plus(shippingCost),
        lineItems: [
          {
            title: line.title,
            quantity: line.quantity,
            price: line.price,
            variants: [],
            fromOfferId: line.offerId,
          },
        ] as never,
        // The same customer answers the same door for both parcels.
        deliveryMethod: sale.shippingMethod,
        note: sale.notes ?? "",
        status: "pending",
        // The primary's agent: one customer, one phone call, both orders
        // confirmed in the same sentence.
        agentUserId,
        ...(review ? { reviewReason: review.reason, reviewFlaggedAt: review.flaggedAt } : {}),
      },
      select: ORDER_VIEW,
    });

    await syncClientFromOrder(db, tenantId, null, created);
    await notifyNewOrder(db, tenantId, { ...created, agentUserId });
  }
}
