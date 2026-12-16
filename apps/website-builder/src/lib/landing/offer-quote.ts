/* =============================================================================
 * OFF.1 — what the STOREFRONT shows a customer about the offers, and the one
 * rule both sides use to decide which offers can be bought at all.
 *
 * Pure and dependency-free: the order form runs it in the browser, the
 * checkout runs `isOfferableAtCheckout` inside `priceAcceptedOffers`, and the
 * suite runs both side by side to prove they agree.
 *
 * THE RULE THIS FILE EXISTS FOR: a customer is shown each separate-parcel
 * offer's delivery fee BEFORE they accept it, and the figure shown is the
 * figure charged. Three things make that hold:
 *   1. the page offers exactly what the checkout will price
 *      (`isOfferableAtCheckout`, shared — the VAR.2 rule: never show what the
 *      checkout then refuses, never charge what the page did not show);
 *   2. the fee is worked out by the same rule as `ownParcelDeliveryFee`
 *      (same parcel → 0; separate → its fixed fee, or the main order's fee);
 *   3. the main order's fee the browser holds comes from the same resolver the
 *      checkout uses (`deliveryPricesFor`, via the wilayas route), so "the main
 *      order's fee" means one number on both sides.
 *
 * The browser's figures are for DISPLAY. The checkout recomputes everything in
 * Decimal from the tenant's own rows; nothing priced here is ever sent.
 * ========================================================================== */

/** The fields the checkout's filter reads. */
export interface OfferAvailability {
  readonly isActive: boolean;
  readonly trigger: string;
}

/**
 * Can this offer be accepted on the order form?
 *
 * ON_FORM only: ON_DECLINE (a downsell after a refused offer) and AFTER_ORDER
 * (OFF.2) are steps the form does not have yet, so showing them would sell
 * something the checkout then silently drops — and the customer would have
 * been shown a total they are not charged.
 */
export const isOfferableAtCheckout = (offer: OfferAvailability): boolean =>
  offer.isActive && offer.trigger === "ON_FORM";

/** An offer as the storefront receives it: display fields, money as numbers. */
export interface StorefrontOffer {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly headline: string | null;
  readonly description: string | null;
  readonly image: string | null;
  readonly price: number;
  readonly compareAtPrice: number | null;
  readonly fulfilment: "SAME_ORDER" | "OWN_ORDER";
  /** OWN_ORDER only: null = the main order's fee, a number = fixed (0 = free). */
  readonly ownParcelDeliveryFee: number | null;
}

type Money = { toString(): string } | number | string | null | undefined;
const num = (v: Money): number | null =>
  v === null || v === undefined ? null : Number(String(v));

/**
 * Database rows → what the page may show, in display order. Only offerable
 * rows survive, and a same-parcel row's fee is cleared here as the checkout
 * ignores it there.
 */
export function toStorefrontOffers(rows: readonly Record<string, any>[] | null | undefined): StorefrontOffer[] {
  return (rows ?? [])
    .filter((r) => isOfferableAtCheckout({ isActive: Boolean(r.isActive), trigger: String(r.trigger) }))
    .map((r) => {
      const own = r.fulfilment === "OWN_ORDER";
      return {
        id: String(r.id),
        kind: String(r.kind ?? "UPSELL"),
        title: String(r.targetTitle ?? ""),
        headline: r.headline ?? null,
        description: r.description ?? null,
        image: r.image ?? null,
        price: num(r.price) ?? 0,
        compareAtPrice: num(r.compareAtPrice),
        fulfilment: own ? "OWN_ORDER" : "SAME_ORDER",
        ownParcelDeliveryFee: own ? num(r.ownParcelDeliveryFee) : null,
      };
    });
}

/**
 * The delivery fee of this offer's parcel, as the customer will be charged it.
 *
 * `mainShipping` is the fee the form quotes for the main order (the chosen
 * wilaya and method), or null while none is chosen. The answer is null only
 * when it genuinely cannot be known yet: a separate parcel that costs "the
 * same as the main order" before the customer has said where they live.
 */
export function offerParcelFee(
  offer: Pick<StorefrontOffer, "fulfilment" | "ownParcelDeliveryFee">,
  mainShipping: number | null,
): number | null {
  if (offer.fulfilment !== "OWN_ORDER") return 0;
  return offer.ownParcelDeliveryFee ?? mainShipping;
}

export interface OfferQuoteLine {
  readonly id: string;
  readonly title: string;
  readonly price: number;
  readonly fulfilment: StorefrontOffer["fulfilment"];
  /** This line's own-parcel fee; 0 for a same-parcel line; null = not known yet. */
  readonly fee: number | null;
}

export interface OfferQuote {
  readonly lines: OfferQuoteLine[];
  /** What the accepted offers add, before any delivery. */
  readonly goods: number;
  /** The separate parcels' fees, summed (unknown ones count as 0 — see `feesKnown`). */
  readonly fees: number;
  /** False while a separate parcel's fee waits on the wilaya. */
  readonly feesKnown: boolean;
}

/** Round to the cent, so float noise never reaches a figure a customer reads. */
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What the accepted offers add to this order, in the checkout's terms: each
 * offer once (not per unit), and each separate parcel's fee once.
 */
export function quoteOffers(
  offers: readonly StorefrontOffer[],
  acceptedIds: ReadonlySet<string> | readonly string[],
  mainShipping: number | null,
): OfferQuote {
  const wanted = new Set(acceptedIds);
  const lines: OfferQuoteLine[] = [];
  let goods = 0;
  let fees = 0;
  let feesKnown = true;
  for (const offer of offers) {
    if (!wanted.has(offer.id)) continue;
    const fee = offerParcelFee(offer, mainShipping);
    lines.push({ id: offer.id, title: offer.title, price: offer.price, fulfilment: offer.fulfilment, fee });
    goods += offer.price;
    if (fee === null) feesKnown = false;
    else fees += fee;
  }
  return { lines, goods: cents(goods), fees: cents(fees), feesKnown };
}
