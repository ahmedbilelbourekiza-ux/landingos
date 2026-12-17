/* =============================================================================
 * OFF.1 — what the STOREFRONT shows a customer about the offers, and the one
 * rule both sides use to decide which offers can be bought at all.
 *
 * Pure and dependency-free: the order form runs it in the browser, the
 * checkout runs `acceptedOffers` inside `priceAcceptedOffers`, and the
 * suite runs both side by side to prove they agree.
 *
 * THE RULE THIS FILE EXISTS FOR: a customer is shown each separate-parcel
 * offer's delivery fee BEFORE they accept it, and the figure shown is the
 * figure charged. Three things make that hold:
 *   1. the page offers exactly what the checkout will price
 *      (`offerChains`, shared — the VAR.2 rule: never show what the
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

/** The fields the offer rules read. */
export interface OfferAvailability {
  readonly id: string;
  readonly isActive: boolean;
  readonly trigger: string;
}

/**
 * The offers a customer can be shown, grouped into DECLINE CHAINS.
 *
 * `rows` must be in display order (the editor's order, `displayOrder`). Every
 * active ON_FORM offer opens a chain. The ON_DECLINE offers that follow it in
 * the list are its fallbacks, in order: the form shows the chain's first step,
 * and each "no thanks" replaces the step on screen with the next one. That is
 * what the editor's wording promises: "if the customer declines the previous
 * offer". The link is the order of the list, so it needs no column of its own.
 *
 * What is dropped, and why:
 *   - an inactive ON_DECLINE step is skipped, and the chain carries on past
 *     it. Pausing one fallback does not break the ones after it;
 *   - an ON_DECLINE offer with no active ON_FORM offer heading its chain is
 *     never shown. Its "previous offer" is switched off or does not exist,
 *     so nothing can be declined to reach it;
 *   - AFTER_ORDER (OFF.2, the post-purchase step) is never shown here, and it
 *     ends the chain above it.
 */
export function offerChains<T extends OfferAvailability>(rows: readonly T[]): T[][] {
  const chains: T[][] = [];
  let open: T[] | null = null;
  for (const row of rows) {
    if (row.trigger === "ON_FORM") {
      open = row.isActive ? [row] : null;
      if (open) chains.push(open);
    } else if (row.trigger === "ON_DECLINE") {
      if (open && row.isActive) open.push(row);
    } else {
      open = null;
    }
  }
  return chains;
}

/**
 * Which of `acceptedIds` the checkout honours: AT MOST ONE PER CHAIN, the
 * earliest step accepted. The form only ever offers one step of a chain at a
 * time, so a body naming two is not the form's, and it gets the first.
 * A downsell is the alternative to the offer it replaces, never a second
 * purchase beside it.
 *
 * Shared by the browser's quote and the checkout's pricing, so the two agree
 * on what a set of ticks buys.
 */
export function acceptedOffers<T extends OfferAvailability>(
  rows: readonly T[],
  acceptedIds: ReadonlySet<string> | readonly string[],
): T[] {
  const wanted = new Set(acceptedIds);
  const out: T[] = [];
  for (const chain of offerChains(rows)) {
    const pick = chain.find((o) => wanted.has(o.id));
    if (pick) out.push(pick);
  }
  return out;
}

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
  /** The id of the offer heading this one's decline chain (its own id when it heads one). */
  readonly chainId: string;
}

type Money = { toString(): string } | number | string | null | undefined;
const num = (v: Money): number | null =>
  v === null || v === undefined ? null : Number(String(v));

/**
 * Database rows → what the page may show, in display order, chain by chain.
 * Only rows in a chain survive (`offerChains`), and a same-parcel row's fee
 * is cleared here, just as the checkout ignores it.
 */
export function toStorefrontOffers(rows: readonly Record<string, any>[] | null | undefined): StorefrontOffer[] {
  const normalised = (rows ?? []).map((r) => ({
    row: r,
    id: String(r.id),
    isActive: Boolean(r.isActive),
    trigger: String(r.trigger),
  }));
  return offerChains(normalised).flatMap((chain) =>
    chain.map(({ row: r, id }): StorefrontOffer => {
      const own = r.fulfilment === "OWN_ORDER";
      return {
        id,
        kind: String(r.kind ?? "UPSELL"),
        title: String(r.targetTitle ?? ""),
        headline: r.headline ?? null,
        description: r.description ?? null,
        image: r.image ?? null,
        price: num(r.price) ?? 0,
        compareAtPrice: num(r.compareAtPrice),
        fulfilment: own ? "OWN_ORDER" : "SAME_ORDER",
        ownParcelDeliveryFee: own ? num(r.ownParcelDeliveryFee) : null,
        chainId: chain[0].id,
      };
    }),
  );
}

/** One offer on screen, and whether "no thanks" leads to another. */
export interface OfferStep {
  readonly offer: StorefrontOffer;
  /** True when a "no thanks" on this step shows the chain's next offer in its place. */
  readonly hasFallback: boolean;
}

/**
 * What the form shows: for each chain, the first step the customer has not
 * declined. A chain whose every step was declined shows nothing.
 */
export function visibleOfferSteps(
  offers: readonly StorefrontOffer[],
  declined: ReadonlySet<string>,
): OfferStep[] {
  const chains = new Map<string, StorefrontOffer[]>();
  for (const o of offers) {
    const chain = chains.get(o.chainId);
    if (chain) chain.push(o);
    else chains.set(o.chainId, [o]);
  }
  const steps: OfferStep[] = [];
  for (const chain of chains.values()) {
    const at = chain.findIndex((o) => !declined.has(o.id));
    if (at >= 0) steps.push({ offer: chain[at], hasFallback: at < chain.length - 1 });
  }
  return steps;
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
 * offer once (not per unit), each separate parcel's fee once, and at most one
 * offer per decline chain (`acceptedOffers`, the checkout's own rule).
 */
export function quoteOffers(
  offers: readonly StorefrontOffer[],
  acceptedIds: ReadonlySet<string> | readonly string[],
  mainShipping: number | null,
): OfferQuote {
  const taken = new Set<string>();
  const wanted = new Set(acceptedIds);
  const lines: OfferQuoteLine[] = [];
  let goods = 0;
  let fees = 0;
  let feesKnown = true;
  for (const offer of offers) {
    if (!wanted.has(offer.id) || taken.has(offer.chainId)) continue;
    taken.add(offer.chainId);
    const fee = offerParcelFee(offer, mainShipping);
    lines.push({ id: offer.id, title: offer.title, price: offer.price, fulfilment: offer.fulfilment, fee });
    goods += offer.price;
    if (fee === null) feesKnown = false;
    else fees += fee;
  }
  return { lines, goods: cents(goods), fees: cents(fees), feesKnown };
}
