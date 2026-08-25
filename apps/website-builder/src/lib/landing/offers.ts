import { Prisma } from "@landingos/db";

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
}

/** One accepted offer, snapshotted onto the order. */
export interface OfferLine {
  readonly offerId: string;
  readonly title: string;
  readonly price: string;
  readonly quantity: number;
  readonly fulfilment: string;
  readonly targetPageId: string | null;
}

export interface PricedOffers {
  readonly lines: OfferLine[];
  /** What the accepted offers add to the order, before shipping. */
  readonly total: Prisma.Decimal;
}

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
 * ONLY `ON_FORM` OFFERS CAN BE ACCEPTED HERE. `AFTER_ORDER` is the
 * post-purchase step (OFF.2, not built), and honouring it at checkout would
 * let a crafted body buy something the page never offered.
 */
export function priceAcceptedOffers(
  offers: readonly OfferForPricing[],
  acceptedIds: readonly string[],
): PricedOffers {
  const wanted = new Set(acceptedIds);
  const lines: OfferLine[] = [];
  let total = new Prisma.Decimal(0);

  for (const offer of offers) {
    if (!wanted.has(offer.id)) continue;
    if (!offer.isActive) continue;
    if (offer.trigger !== "ON_FORM") continue;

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
    });
    total = total.plus(offer.price);
  }

  return { lines, total };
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
 * OWN PARCEL, not on the customer's main one.
 *
 * The sale's `totalPrice` includes every accepted offer (the commercial event:
 * what the customer agreed to pay across all deliveries), but cash on delivery
 * is collected per parcel, and a courier must never ask for money for a thing
 * that is not in the box they are handing over. So the fulfilment side splits
 * the same total the checkout computed: the main order's `price` is the total
 * MINUS this, and each own-order fulfilment carries its own line's worth.
 * The two sides always sum back to `SalesOrder.totalPrice` — Decimal, like
 * every figure that ends up on a bill.
 */
export const ownOrderTotal = (
  lines: readonly Pick<OfferLine, "fulfilment" | "price" | "quantity">[],
): Prisma.Decimal =>
  ownOrderLines(lines).reduce(
    (sum, line) => sum.plus(new Prisma.Decimal(line.price).times(line.quantity)),
    new Prisma.Decimal(0),
  );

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
