/* =============================================================================
 * OFF.1 — what is IN the parcel, for everything that reads an order as text.
 *
 * An accepted SAME_ORDER offer rides in the customer's own parcel: the
 * checkout adds its price to the order's `price`, and `fulfilmentFromSale`
 * writes it as a second `lineItems` entry marked with `offerId`. But every
 * place a human or a courier actually reads the order from (the order page,
 * the carrier booking, the export files) read only the scalar `product`
 * column. So the call-centre confirmed one item, the label named one item,
 * and the courier collected the money for two. This is the one reader of the
 * ride-alongs they all use, so they cannot disagree about what is in the box.
 *
 * NO `server-only` and no database: pure, so the suite tests it directly.
 *
 * ONLY OFFER-MARKED ENTRIES COUNT. `lineItems` is also written by the channel
 * imports (Shopify and the like), whose first entry IS the scalar product and
 * whose shape we do not own. Reading only entries carrying `offerId` leaves
 * every non-offer order exactly as it was.
 * ========================================================================== */

export interface ParcelExtra {
  readonly title: string;
  readonly quantity: number;
}

/** The ride-along offers recorded on an order's `lineItems`, in order. */
export function parcelExtras(lineItems: unknown): ParcelExtra[] {
  if (!Array.isArray(lineItems)) return [];
  const extras: ParcelExtra[] = [];
  for (const item of lineItems) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.offerId !== "string" || !entry.offerId) continue;
    const title = typeof entry.title === "string" ? entry.title.trim() : "";
    if (!title) continue;
    const q = Math.trunc(Number(entry.quantity));
    extras.push({ title, quantity: Number.isFinite(q) && q > 0 ? q : 1 });
  }
  return extras;
}

/** "Cuillère" or "2× Cuillère". */
export const extraLabel = (extra: ParcelExtra): string =>
  extra.quantity > 1 ? `${extra.quantity}× ${extra.title}` : extra.title;

/**
 * The product text with the ride-alongs appended: "Miel Sidr + Cuillère".
 * Unchanged (including null) when the order carries no offer, so every order
 * without one reads exactly as before.
 */
export function withParcelExtras(product: string | null, lineItems: unknown): string | null {
  const extras = parcelExtras(lineItems);
  if (extras.length === 0) return product;
  return [product ?? "", ...extras.map(extraLabel)].filter(Boolean).join(" + ");
}
