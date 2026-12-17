/* =============================================================================
 * OFF.1 — the offers editor's data rules, kept apart from its JSX so they can
 * be tested without a browser (node --test cannot import a .tsx file).
 *
 * The delivery choice maps one-to-one onto `LandingOffer.ownParcelDeliveryFee`:
 *   same parcel                  → null (the route nulls it regardless)
 *   separate parcel, main fee    → null (the checkout uses the main order's fee)
 *   separate parcel, fixed fee   → that number, 0 included
 * ========================================================================== */

export type Kind = "UPSELL" | "BUNDLE" | "DOWNSELL";
export type Trigger = "ON_FORM" | "ON_DECLINE";
export type Fulfilment = "SAME_ORDER" | "OWN_ORDER";
export type FeeMode = "MAIN" | "FIXED";

export const KINDS: readonly Kind[] = ["UPSELL", "BUNDLE", "DOWNSELL"];
export const TRIGGERS: readonly Trigger[] = ["ON_FORM", "ON_DECLINE"];

/**
 * Whether the editor shows the "when to offer it" choice for this offer.
 *
 * "If the customer declines the previous offer" (ON_DECLINE) means the offer
 * ABOVE it in this list: the storefront shows it in that offer's place when
 * the customer presses "no thanks" (`offerChains`). The first offer has
 * nothing above it, so it gets the choice only if it already carries
 * ON_DECLINE (moved up, say), so the merchant can switch it back.
 */
export function triggerChoiceShown(row: { trigger: Trigger }, index: number): boolean {
  return index > 0 || row.trigger !== "ON_FORM";
}

/**
 * The offer an ON_DECLINE row stands in for: the nearest row above it that
 * the customer would see first. Inactive ON_DECLINE rows are skipped, as the
 * storefront skips them. Returns that row's index, or null when the chain
 * has no ON_FORM offer at its head, so nothing can be declined to reach it.
 * An inactive ON_FORM head still counts here: the merchant paused it, and
 * the editor names it rather than calling the row broken.
 */
export function declinedOfferIndex(
  rows: readonly Pick<OfferRow, "trigger" | "isActive">[],
  index: number,
): number | null {
  let replaces: number | null = null;
  for (let i = index - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.trigger === "ON_DECLINE" && !r.isActive) continue;
    if (replaces === null) replaces = i;
    if (r.trigger === "ON_FORM") return replaces;
  }
  return null;
}

/** The route's own cap (`Body.items.max(20)`), so the button stops where the API would. */
export const MAX_OFFERS = 20;

export interface OfferRow {
  key: string;
  kind: Kind;
  trigger: Trigger;
  targetPageId: string | null;
  targetTitle: string;
  headline: string;
  description: string;
  /** Not edited here; carried so a save does not drop an image set elsewhere. */
  image: string | null;
  price: string;
  compareAtPrice: string;
  fulfilment: Fulfilment;
  feeMode: FeeMode;
  fee: string;
  isActive: boolean;
}

export interface PageOption {
  id: string;
  title: string;
  price: string | null;
}

const MONEY = /^\d{1,9}(\.\d{1,2})?$/;
/** "1 200,50" → "1200.50". The fr and ar keypads offer a comma. */
export function normaliseMoney(raw: string): string {
  return raw.trim().replace(/\s/g, "").replace(",", ".");
}
export function isMoney(raw: string): boolean {
  return MONEY.test(normaliseMoney(raw));
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** API row → editor row. A stored fee means FIXED; null means "the main order's fee". */
export function fromApi(item: Record<string, any>, index: number): OfferRow {
  const fee = item.ownParcelDeliveryFee;
  return {
    key: String(item.id ?? `offer-${index}`),
    kind: KINDS.includes(item.kind) ? item.kind : "UPSELL",
    trigger: TRIGGERS.includes(item.trigger) ? item.trigger : "ON_FORM",
    targetPageId: item.targetPageId ?? null,
    targetTitle: text(item.targetTitle),
    headline: text(item.headline),
    description: text(item.description),
    image: item.image ?? null,
    price: text(item.price),
    compareAtPrice: text(item.compareAtPrice),
    fulfilment: item.fulfilment === "OWN_ORDER" ? "OWN_ORDER" : "SAME_ORDER",
    feeMode: fee === null || fee === undefined ? "MAIN" : "FIXED",
    fee: fee === null || fee === undefined ? "" : String(fee),
    isActive: item.isActive !== false,
  };
}

/**
 * Editor row → the route's body item. The fee is sent ONLY for a separate
 * parcel with a fixed fee; every other state sends null, which the route
 * stores as null (and a same-parcel row is nulled there regardless).
 */
export function toApi(row: OfferRow) {
  const fixed = row.fulfilment === "OWN_ORDER" && row.feeMode === "FIXED";
  return {
    kind: row.kind,
    trigger: row.trigger,
    targetPageId: row.targetPageId,
    targetTitle: row.targetTitle.trim(),
    headline: row.headline.trim() || null,
    description: row.description.trim() || null,
    image: row.image,
    price: normaliseMoney(row.price),
    compareAtPrice: row.compareAtPrice.trim() ? normaliseMoney(row.compareAtPrice) : null,
    fulfilment: row.fulfilment,
    ownParcelDeliveryFee: fixed ? normaliseMoney(row.fee) : null,
    isActive: row.isActive,
  };
}

/** The first problem with the list, as a message key; null when it can be saved. */
export function firstOfferProblem(rows: readonly OfferRow[]): string | null {
  for (const [i, r] of rows.entries()) {
    if (r.trigger === "ON_DECLINE" && declinedOfferIndex(rows, i) === null) {
      return "builder.editor.offerDeclineNeedsOffer";
    }
    if (!r.targetTitle.trim()) return "builder.editor.offerTitleRequired";
    if (!isMoney(r.price)) return "builder.editor.offerPriceInvalid";
    if (r.compareAtPrice.trim() && !isMoney(r.compareAtPrice)) {
      return "builder.editor.offerCompareAtInvalid";
    }
    if (r.fulfilment === "OWN_ORDER" && r.feeMode === "FIXED" && !isMoney(r.fee)) {
      return "builder.editor.offerFeeInvalid";
    }
  }
  return null;
}

let counter = 0;
const newKey = () => `new-offer-${Date.now()}-${++counter}`;

export function blankOffer(): OfferRow {
  return {
    key: newKey(),
    kind: "UPSELL",
    trigger: "ON_FORM",
    targetPageId: null,
    targetTitle: "",
    headline: "",
    description: "",
    image: null,
    price: "",
    compareAtPrice: "",
    // Same parcel is the default because it is the one that cannot surprise a
    // customer with a second delivery charge.
    fulfilment: "SAME_ORDER",
    feeMode: "MAIN",
    fee: "",
    isActive: true,
  };
}

