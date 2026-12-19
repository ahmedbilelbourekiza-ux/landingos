import { z } from "zod";

/* =============================================================================
 * The storefront wire contract — ONE vocabulary for the browser and the API.
 *
 * LB.1. Before this module existed the purchase form and the checkout route
 * each held their own copy of the body shape, and the two had drifted apart in
 * every field that was renamed by the platform port: the form sent `landingId`
 * where the route required `landingPageId`, a numeric `baladiaId` where the
 * route required `baladiaName`, and name/value `variants` where the route
 * priced from `variantIds`. Every browser checkout answered 422 while the
 * contract suite — which posts the route's own shape — stayed green.
 *
 * The rule this module enforces is D-LP.3's, applied to a public API: the
 * vocabulary lives in the module that validates it, and every consumer imports
 * it rather than re-declaring it. This file is directive-free ON PURPOSE: the
 * route (server) parses with these schemas and the form (client) builds its
 * body from the same inferred types, so a renamed field breaks the build
 * instead of the customer.
 * ========================================================================== */

/**
 * The traffic-source EVIDENCE bundle (AN.1) — raw browser facts, captured at
 * session start and forwarded verbatim. The channel is derived SERVER-SIDE
 * (`lib/storefront/traffic-source.ts`) on every path that stores one, so the
 * client never carries the mapping and the vocabulary cannot be spoofed into
 * the database — only evidence arrives, bounded like every anonymous input.
 */
export const SourceEvidenceBody = z.object({
  utmSource: z.string().trim().max(200).optional().nullable(),
  /* BH.4 — the rest of the UTM triplet. utm_campaign is the future join key
   * to campaign-level spend; stored raw like utmSource, bounded like every
   * anonymous input. */
  utmCampaign: z.string().trim().max(200).optional().nullable(),
  utmContent: z.string().trim().max(200).optional().nullable(),
  utmMedium: z.string().trim().max(200).optional().nullable(),
  fbclid: z.string().trim().max(500).optional().nullable(),
  ttclid: z.string().trim().max(500).optional().nullable(),
  gclid: z.string().trim().max(500).optional().nullable(),
  referrer: z.string().trim().max(500).optional().nullable(),
});

export type SourceEvidenceInput = z.input<typeof SourceEvidenceBody>;

/**
 * QTY.1 — the most units one order may carry, on every store.
 *
 * The storefront stepper stops here and the checkout refuses more. An order
 * for ten bundles (89,000 DA, 18 Dec) was a customer's slip, not a sale, and
 * it reached Meta as a Purchase worth ten times a real one, which is the value
 * the campaign then learns from. Captures and funnel events that still carry a
 * larger number (a tab opened before this shipped) are CLAMPED rather than
 * refused: a draft is a lead and must not be lost over its quantity.
 */
export const MAX_ORDER_QUANTITY = 2;

/** Background captures: any count the old ceiling allowed, folded to the cap. */
const cappedQuantity = z.coerce
  .number()
  .int()
  .min(1)
  .max(99)
  .transform((q) => Math.min(q, MAX_ORDER_QUANTITY));

/** POST /api/storefront/[tenant]/orders — the checkout body. */
export const CheckoutBody = z.object({
  landingPageId: z.string().min(1),
  customerName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(6).max(40),
  wilayaId: z.coerce.number().int().positive(),
  baladiaName: z.string().trim().min(1).max(160),
  address: z.string().trim().max(500).optional().default(""),
  notes: z.string().trim().max(1000).optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(MAX_ORDER_QUANTITY),
  shippingMethod: z.enum(["HOME", "DESK"]).default("HOME"),
  /** Chosen option ids. What they COST is looked up, never sent. */
  variantIds: z.array(z.string()).max(20).default([]),
  /* OFF.1 — which offers this customer accepted, by id. IDS ONLY, exactly like
   * `variantIds` above and for the same reason: the body says what was chosen,
   * never what it costs. Every figure is recomputed from the tenant's own
   * offer rows, so a forged price buys nothing. */
  acceptedOfferIds: z.array(z.string()).max(20).default([]),
  /**
   * The visitor's abandoned-checkout token, when one exists. Lets the server
   * mark the draft converted so a customer who bought stops being chased as a
   * lead. Optional: a visitor whose sessionStorage was unavailable still gets
   * to buy.
   */
  draftToken: z.string().trim().min(8).max(120).optional(),
  /**
   * SEC.12 — the browser's own long-lived id (`landingos_visitor_id`), the
   * SAME value AN.2's visit beacon has been sending since it shipped.
   *
   * Not a second identity and not the draft token: the draft token is one
   * checkout attempt and now retires itself on purchase (SEC.11), while this
   * one is the machine and outlives everything. Sharing AN.2's value rather
   * than minting a rival is what lets an order and that visitor's page views
   * be recognised as the same browser, which is what an investigation needs.
   *
   * Optional, and absence is never held against a customer — private browsing
   * produces none. Bounded like every other anonymous input here.
   */
  deviceToken: z.string().trim().min(8).max(120).optional(),
  /**
   * Ad-attribution identifiers, captured browser-side and used ONLY for
   * server-side conversion events (LB.5). Bounded because they arrive from an
   * anonymous client and are forwarded to third parties. `ttp` and
   * `gaClientId` joined the set in the readiness audit: without them the
   * server-side TikTok event loses its browser identity and the GA4 event
   * cannot join the session that produced it.
   */
  fbc: z.string().trim().max(500).optional(),
  fbp: z.string().trim().max(500).optional(),
  ttclid: z.string().trim().max(500).optional(),
  ttp: z.string().trim().max(500).optional(),
  gaClientId: z.string().trim().max(200).optional(),
  /**
   * AN.1 — the session's traffic-source evidence, as the visit beacon stored
   * it. The route derives the channel and snapshots it onto the order, so
   * "sales by source" needs no join against raw visits. Optional: an order is
   * never refused over missing attribution.
   */
  visitSource: SourceEvidenceBody.optional(),
});

export type CheckoutBodyInput = z.input<typeof CheckoutBody>;

/** What a successful checkout returns inside the platform envelope. */
export interface CheckoutSuccess {
  id: string;
  total: string;
}

/**
 * POST /api/storefront/[tenant]/draft-orders — abandoned-checkout capture.
 *
 * Wilaya and baladia travel as NAMES, not ids: a draft is a lead somebody
 * reads, and storing the name the customer saw keeps it readable without a
 * join — the same snapshot rule SalesOrder follows.
 */
export const DraftBody = z.object({
  token: z.string().trim().min(8).max(120),
  landingPageId: z.string().min(1),
  customerName: z.string().trim().max(160).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  wilaya: z.string().trim().max(120).optional().nullable(),
  baladia: z.string().trim().max(160).optional().nullable(),
  quantity: cappedQuantity.optional(),
  /** Selected options at capture time, name/value pairs like the order's. */
  variants: z
    .array(z.object({ name: z.string().trim().max(120), value: z.string().trim().max(160) }))
    .max(20)
    .optional(),
  shippingMethod: z.enum(["HOME", "DESK"]).optional(),
  /**
   * Ad-attribution identifiers, exactly as the checkout body carries them.
   * They are NEVER stored on the draft — the route reads them only at the
   * moment the captured phone turns the draft into a Lead event, so the Lead
   * a platform optimises a campaign on carries the click that produced it.
   */
  fbc: z.string().trim().max(500).optional(),
  fbp: z.string().trim().max(500).optional(),
  ttclid: z.string().trim().max(500).optional(),
  ttp: z.string().trim().max(500).optional(),
  gaClientId: z.string().trim().max(200).optional(),
});

export type DraftBodyInput = z.input<typeof DraftBody>;

/**
 * POST /api/storefront/[tenant]/visits — the first-party page-view beacon
 * (AN.1). Fired once per rendered storefront page by a client effect, which
 * is deliberate twice over: crawlers that never execute JS never count, and
 * the count keeps working the day the pages themselves become cacheable
 * (LB.14a.2) — a server-render write would tally cache misses, not visitors.
 * Same tolerance rules as DraftBody: every refusal is a silent 204.
 */
export const VisitBody = z.object({
  /** AN.2 — the LONG-LIVED visitor id (localStorage), not a session token:
   * distinct values in a window are unique visitors. */
  token: z.string().trim().min(8).max(120),
  pageKind: z.enum(["landing", "home", "category"]),
  /** Present exactly when pageKind is "landing". */
  landingPageId: z.string().min(1).optional(),
  source: SourceEvidenceBody.optional(),
  /* BH.4 — the device CLASS, decided client-side from the viewport at
   * arrival. An enum so junk cannot reach a GROUP BY column. */
  deviceClass: z.enum(['mobile', 'desktop']).optional(),
  /** AN.2 — true when the visitor id existed before this session began.
   * Client-decided (localStorage outlives the 30-day row retention, so this
   * stays honest past the prune horizon); a strict boolean, so junk fails
   * the parse and the beacon is dropped whole rather than half-recorded. */
  isReturning: z.boolean().optional().default(false),
  /** BH.1 — the per-view id the exit beacon will address this row by (the
   * DraftOrder.token pattern). Optional: a view still counts without one. */
  viewId: z.string().trim().min(8).max(120).optional(),
});

export type VisitBodyInput = z.input<typeof VisitBody>;

/** The template's section landmarks, deepest-last — the vocabulary the
 * furthest-section signal speaks. Shared with the collector so the client
 * cannot invent a landmark the aggregates would then group by. */
export const BH_SECTIONS = ["hero", "description", "reviews", "faq", "footer"] as const;

/**
 * POST /api/storefront/[tenant]/visits/behavior — BH.1's exit beacon.
 *
 * One flush per page-view lifecycle (re-flushes allowed; counters are
 * monotonic client-side, so a later flush only ever knows more), addressed
 * by the arrival beacon's viewId. Every count is bounded because this
 * arrives from an anonymous client and lands in columns the Traffic screen
 * averages — one absurd value would poison a mean.
 */
export const VisitBehaviorBody = z.object({
  viewId: z.string().trim().min(8).max(120),
  furthestSection: z.enum(BH_SECTIONS).optional(),
  /* BH.4 — the deepest landmark still visible AT the exit flush: where the
   * visitor actually was when they left, where furthest is only how far
   * they ever got. Same vocabulary, same opt-in enforcement. */
  exitSection: z.enum(BH_SECTIONS).optional(),
  sawForm: z.boolean().optional(),
  galleryChanges: z.number().int().min(0).max(5000).optional(),
  galleryDeepestIndex: z.number().int().min(0).max(500).optional(),
  faqOpens: z.number().int().min(0).max(5000).optional(),
  faqOpenedIds: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  variantChanges: z.number().int().min(0).max(5000).optional(),
  stickyBuyClicked: z.boolean().optional(),
  whatsappClicked: z.boolean().optional(),
  /** Visibility-gated. Capped at 24h — beyond that is a forgotten tab. */
  activeMs: z.number().int().min(0).max(86_400_000).optional(),
});

export type VisitBehaviorInput = z.input<typeof VisitBehaviorBody>;

/**
 * POST /api/storefront/[tenant]/events — the funnel relay (CAPI.1).
 *
 * The server half of the browser's ViewContent / AddToCart / InitiateCheckout,
 * carrying the SAME `eventId` the browser pixel fired with so Meta and TikTok
 * count each once. Only these three names: Purchase and Lead are already sent
 * server-side by the checkout and draft routes, from data the server owns.
 *
 * No money travels: value and currency are read from the landing page row,
 * so an anonymous caller cannot report a fake basket into a merchant's ads.
 */
export const FUNNEL_RELAY_EVENTS = ["ViewContent", "AddToCart", "InitiateCheckout"] as const;

export const FunnelEventBody = z.object({
  name: z.enum(FUNNEL_RELAY_EVENTS),
  /** Browser-minted, shared with fbq's eventID. */
  eventId: z.string().trim().regex(/^[A-Za-z0-9_.:-]{8,80}$/),
  landingPageId: z.string().min(1).max(60),
  quantity: cappedQuantity.optional(),
  fbc: z.string().trim().max(500).optional(),
  fbp: z.string().trim().max(500).optional(),
  ttclid: z.string().trim().max(500).optional(),
  ttp: z.string().trim().max(500).optional(),
});

export type FunnelEventInput = z.input<typeof FunnelEventBody>;

/** One destination row from GET /api/storefront/[tenant]/wilayas. */
export interface WilayaItem {
  id: number;
  code: string;
  name: string;
  nameAr: string | null;
  baladias: { id: number; name: string; nameAr: string | null }[];
  /** Decimal strings — a price never passes through a JS float (M-06). */
  homePrice: string;
  deskPrice: string | null;
  /** Priced on this page, not inherited — free shipping does not zero it. */
  pagePrice?: boolean;
}
