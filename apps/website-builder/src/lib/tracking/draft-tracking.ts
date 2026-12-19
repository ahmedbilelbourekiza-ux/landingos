/* =============================================================================
 * CAPI.3 — the pure half of the confirmed-abandoned-cart Purchase.
 *
 * No `server-only`, no `@/` imports, so `node --test` can import it directly
 * (the rule `lib/tracking/events.ts` states). The database and dispatch half
 * lives in `lib/erp/abandoned-purchase.ts`, which explains the feature.
 * ========================================================================== */

/** What the capture route keeps from the visitor's browser. */
export interface DraftTracking {
  fbc: string | null;
  fbp: string | null;
  ip: string | null;
  userAgent: string | null;
  /** The page as the shopper saw it; Meta's `event_source_url`. */
  url: string | null;
}

const KEYS = ["fbc", "fbp", "ip", "userAgent", "url"] as const;

const clean = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 500) : null;

/**
 * Fold one capture's identifiers over what earlier captures kept.
 *
 * A present value wins; an absent one never blanks a stored one, because a
 * capture that lacks the click id (a cookie blocked mid-visit, a request from a
 * second tab) must not erase the one the ad click left. Pure, so the suite can
 * hold it to that.
 */
export function mergeDraftTracking(
  previous: unknown,
  next: Partial<DraftTracking>,
): DraftTracking {
  const prior = (previous && typeof previous === "object" ? previous : {}) as Record<string, unknown>;
  const out = {} as DraftTracking;
  for (const key of KEYS) out[key] = clean(next[key]) ?? clean(prior[key]);
  return out;
}

/** True when a stored context already has the page URL, so the capture route
 * can skip resolving it again on every keystroke debounce. */
export function hasTrackingUrl(stored: unknown): boolean {
  return Boolean(
    stored && typeof stored === "object" && clean((stored as Record<string, unknown>).url),
  );
}

export interface PricedVariant {
  name: string;
  value: string;
  price: unknown;
  extraPrice: unknown;
  displayOrder: number;
}

const num = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The order's value for Meta.
 *
 * The call-centre's price when it has typed one: that is what the customer
 * agreed to on the phone. A captured cart is stored at 0 (`fulfilmentFromDraft`
 * forces it: a draft carries no prices), so when nobody has set one, the
 * product price is rebuilt from the page's own rows the way the checkout prices
 * it (an option with its own price replaces the page price, extras add on top),
 * times the quantity. Delivery is not included: the wilaya's rate is not known
 * for a cart left half-filled. Exported for the suite.
 */
export function abandonedOrderValue(input: {
  price: unknown;
  quantity: number;
  pagePrice: unknown;
  pageVariants: readonly PricedVariant[];
  chosen: unknown;
}): number {
  const agreed = num(input.price);
  if (agreed > 0) return agreed;

  const picks = Array.isArray(input.chosen) ? input.chosen : [];
  const same = (a: unknown, b: unknown) =>
    String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
  const chosen = [...input.pageVariants]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .filter((v) => picks.some((p: any) => same(p?.name, v.name) && same(p?.value, v.value)));

  const own = chosen.find((v) => v.price != null && num(v.price) > 0);
  const extras = chosen.reduce((sum, v) => sum + num(v.extraPrice), 0);
  const unit = (own ? num(own.price) : num(input.pagePrice)) + extras;
  return Math.round(unit * Math.max(1, input.quantity) * 100) / 100;
}
