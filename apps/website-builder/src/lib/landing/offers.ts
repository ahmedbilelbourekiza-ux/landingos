import { Prisma } from "@landingos/db";
// The one rule for which offers can be bought — shared with the storefront,
// so the page never shows an offer this file would then drop.
import { acceptedOffers } from "./offer-quote.ts";

/* =============================================================================
 * OFF.1 — pricing the offers a customer accepted.
 *
 * NO `server-only`: the arithmetic is pure, so the suite exercises it without a
 * database — `calc.ts`'s rule, and the reason the money rules in this platform
 * are testable at all. The route owns the reads.
 *
 * PRICES ARE NEVER TRUSTED FROM THE CLIENT, which is the checkout's single
 * most important property and applies to an offer exactly as it applies to a
 * variant: the body says WHICH offers were accepted, and every figure is
 * recomputed here from the tenant's own rows. A forged offer price buys
 * nothing.
 *
 * DECIMAL END TO END (M-06). These become `SalesOrder.totalPrice`, which is
 * `numeric`, and float arithmetic here would store dust into a permanent
 * commercial record — `19.99 × 3 = 59.9700…006`.
 * ========================================================================== */

/** An offer row, as much of it as pricing needs. */
export interface OfferForPricing {
  readonly id: string;
  readonly targetTitle: string;
  readonly price: Prisma.Decimal;
  readonly fulfilment: string;
  readonly isActive: boolean;
  readonly trigger: string;
  readonly targetPageId: string | null;
  /** OWN_ORDER only — see `ownParcelDeliveryFee`. Absent/null = the main fee. */
  readonly ownParcelDeliveryFee?: Prisma.Decimal | null;
}

/** One accepted offer, snapshotted onto the order. */
export interface OfferLine {
  readonly offerId: string;
  readonly title: string;
  readonly price: string;
  readonly quantity: number;
  readonly fulfilment: string;
  readonly targetPageId: string | null;
  /* The delivery fee of THIS line's own parcel: "0" for SAME_ORDER (it rides
   * in the main parcel, whose fee is already paid), the resolved fee for
   * OWN_ORDER. A snapshot like `price` — the merchant changing the offer's fee
   * tomorrow must not rewrite what this customer agreed to pay. Lines written
   * before the fee existed lack it, and every reader treats that as "0", which
   * is exactly what those orders charged. */
  readonly deliveryFee: string;
}

export interface PricedOffers {
  readonly lines: OfferLine[];
  /** What the accepted offers add to the order, before shipping. */
  readonly total: Prisma.Decimal;
  /** The separate parcels' delivery fees, summed — shipping the customer pays
   *  ON TOP of the main order's fee. Zero when no OWN_ORDER offer was taken. */
  readonly deliveryTotal: Prisma.Decimal;
}

/**
 * The per-offer second delivery fee — the merchant's choice, resolved.
 *
 *   SAME_ORDER   same parcel, so no extra fee. Always zero, whatever the row
 *                holds (the API stores null there; this does not trust that).
 *   OWN_ORDER    a separate parcel, with its own shipment and its own fee:
 *                - null  → the SAME fee the checkout quoted for the main order
 *                  (the customer's wilaya and method, after LB.20's
 *                  overrides and free shipping). A second parcel to the same
 *                  door costs what the first did; that is the default a
 *                  merchant would expect and the one figure the storefront can
 *                  already show without a second lookup.
 *                - a number → that fixed fee for this offer, whatever the
 *                  wilaya. Zero is a real answer: the merchant absorbs it.
 */
export function ownParcelDeliveryFee(
  offer: Pick<OfferForPricing, "fulfilment" | "ownParcelDeliveryFee">,
  mainShipping: Prisma.Decimal,
): Prisma.Decimal {
  if (offer.fulfilment !== "OWN_ORDER") return new Prisma.Decimal(0);
  const fixed = offer.ownParcelDeliveryFee;
  return fixed === null || fixed === undefined
    ? new Prisma.Decimal(mainShipping)
    : new Prisma.Decimal(fixed);
}

/** A line's own-parcel fee, reading pre-fee snapshots as zero. */
const lineDeliveryFee = (line: { deliveryFee?: string | null }): Prisma.Decimal =>
  new Prisma.Decimal(line.deliveryFee ?? 0);

/**
 * Price the accepted offers, ignoring anything the customer could not have
 * legitimately accepted.
 *
 * WHAT IS SILENTLY DROPPED, and why dropping beats refusing: an offer that has
 * been switched off, or that belongs to another page, or that is not shown on
 * the form at all, is not an error the CUSTOMER can do anything about — most
 * often it is a page left open while the merchant edited their offers. Failing
 * the whole checkout over it would lose a real sale to protect nothing; the
 * customer gets the product they came for at the price the server computed,
 * and the stale extra simply does not appear.
 *
 * ONLY WHAT THE FORM CAN SHOW CAN BE ACCEPTED HERE: an active ON_FORM offer,
 * or an active ON_DECLINE offer in a chain the form shows, and at most one per
 * chain (`acceptedOffers`, which the browser's quote applies too). A downsell
 * replaces the offer it follows; it is never bought beside it. `AFTER_ORDER`
 * is the post-purchase step (OFF.2, not built), and honouring it at checkout
 * would let a crafted body buy something the page never offered.
 *
 * `offers` MUST be in display order: the chains are read from it.
 */
export function priceAcceptedOffers(
  offers: readonly OfferForPricing[],
  acceptedIds: readonly string[],
  /** The main order's delivery fee — what an OWN_ORDER offer with no fixed
   *  fee of its own charges for its parcel. Zero when omitted. */
  mainShipping: Prisma.Decimal = new Prisma.Decimal(0),
): PricedOffers {
  const lines: OfferLine[] = [];
  let total = new Prisma.Decimal(0);
  let deliveryTotal = new Prisma.Decimal(0);

  for (const offer of acceptedOffers(offers, acceptedIds)) {

    const fee = ownParcelDeliveryFee(offer, mainShipping);
    lines.push({
      offerId: offer.id,
      // A SNAPSHOT, like every other commercial fact on an order: renaming an
      // offer tomorrow must not rewrite what this customer agreed to buy.
      title: offer.targetTitle,
      price: offer.price.toString(),
      // One per order for now. The quantity control is OFF.2's; a column that
      // could only ever be 1 would be a lie about what this supports.
      quantity: 1,
      fulfilment: offer.fulfilment,
      targetPageId: offer.targetPageId,
      // Per PARCEL, not per unit: one separate parcel, one fee.
      deliveryFee: fee.toString(),
    });
    total = total.plus(offer.price);
    deliveryTotal = deliveryTotal.plus(fee);
  }

  return { lines, total, deliveryTotal };
}

/**
 * The lines that ride along in the SAME parcel.
 *
 * The merchant's per-offer choice, read at the one moment it matters: a
 * `SAME_ORDER` line joins the fulfilment record the customer's order already
 * creates, and an `OWN_ORDER` line does not (it becomes its own, which is
 * OFF.1's second half). Splitting the list here rather than at the call site
 * keeps the meaning of the enum in one place.
 */
export const sameParcelLines = <T extends Pick<OfferLine, "fulfilment">>(
  lines: readonly T[],
): T[] => lines.filter((line) => line.fulfilment === "SAME_ORDER");

export const ownOrderLines = <T extends Pick<OfferLine, "fulfilment">>(
  lines: readonly T[],
): T[] => lines.filter((line) => line.fulfilment === "OWN_ORDER");

/**
 * What the OWN_ORDER lines are worth — the amount that is COLLECTED ON THEIR
 * OWN PARCELS, not on the customer's main one: their goods AND their own
 * delivery fees.
 *
 * The sale's `totalPrice` includes every accepted offer and every parcel's fee
 * (the commercial event: what the customer agreed to pay across all
 * deliveries), but cash on delivery is collected per parcel, and a courier
 * must never ask for money for a thing that is not in the box they are handing
 * over — nor for another parcel's delivery. So the fulfilment side splits the
 * same total the checkout computed: the main order's `price` is the total
 * MINUS this, and each own-order fulfilment carries its own line's worth plus
 * its own fee. The two sides always sum back to `SalesOrder.totalPrice` —
 * Decimal, like every figure that ends up on a bill.
 */
export const ownOrderTotal = (
  lines: readonly (Pick<OfferLine, "fulfilment" | "price" | "quantity"> & {
    deliveryFee?: string | null;
  })[],
): Prisma.Decimal =>
  ownOrderLines(lines).reduce(
    (sum, line) =>
      sum.plus(new Prisma.Decimal(line.price).times(line.quantity)).plus(lineDeliveryFee(line)),
    new Prisma.Decimal(0),
  );

/**
 * The OWN_ORDER parcels' delivery fees alone — what the main parcel's
 * `shippingCost` must NOT include, because `SalesOrder.shippingPrice` is every
 * fee the customer pays and the main courier carries only one of them.
 */
export const ownOrderDeliveryTotal = (
  lines: readonly (Pick<OfferLine, "fulfilment"> & { deliveryFee?: string | null })[],
): Prisma.Decimal =>
  ownOrderLines(lines).reduce((sum, line) => sum.plus(lineDeliveryFee(line)), new Prisma.Decimal(0));

/** One OWN_ORDER line's own-parcel fee (pre-fee snapshots read as zero). */
export const ownParcelFeeOf = lineDeliveryFee;

/**
 * The mirror: what the SAME_ORDER lines add to the MAIN parcel's goods.
 *
 * Feeds the fulfilment order's `subtotal` — the "Items" figure the orders
 * screen shows — because a parcel carrying a ride-along offer whose Items line
 * omitted it would display a breakdown that does not sum to its own total
 * (caught on the rendered screen, not by a route test, in the OFF.1 live
 * pass).
 */
export const sameParcelTotal = (
  lines: readonly Pick<OfferLine, "fulfilment" | "price" | "quantity">[],
): Prisma.Decimal =>
  sameParcelLines(lines).reduce(
    (sum, line) => sum.plus(new Prisma.Decimal(line.price).times(line.quantity)),
    new Prisma.Decimal(0),
  );
