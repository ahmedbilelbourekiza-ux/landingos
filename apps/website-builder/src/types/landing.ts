// Landing-page view models. These intentionally mirror the Task 2 Prisma
// models (LandingPage + children), with one pragmatic adaptation: money is
// `number` here because the UI renders and computes with numbers, while
// Prisma stores `Decimal`. The conversion happens at the future data-fetch
// boundary (Decimal → Number), so swapping mock data for a real row is a
// type-only change in the loader — no component rewrite.

import type { OrderFormConfig } from "@/lib/landing/mock-order-form";

export type LandingMediaType = "IMAGE" | "VIDEO";
export type LandingPageStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
// Where an image renders: the top slider, or inline below the description.
export type LandingMediaPlacement = "GALLERY" | "DESCRIPTION";
// Home delivery to the customer's address, or pickup at the carrier's desk.
export type ShippingMethod = "HOME" | "DESK";

export interface LandingMediaData {
  id: string;
  type: LandingMediaType;
  url: string;
  altText: string | null;
  displayOrder: number;
}

export interface LandingVariantData {
  id: string;
  name: string;
  value: string;
  extraPrice: number;
  /** VP.1 — own unit price; null/absent means the product price. */
  price?: number | null;
  /** VC.1 — struck-through "was" price beside an own price; display only. */
  compareAtPrice?: number | null;
  displayOrder: number;
}

export interface LandingFeatureData {
  id: string;
  icon: string;
  title: string;
  description: string | null;
  displayOrder: number;
}

export interface LandingReviewData {
  id: string;
  customerName: string;
  customerAvatar: string | null;
  rating: number;
  reviewText: string;
  displayOrder: number;
}

export interface LandingFAQData {
  id: string;
  question: string;
  answer: string;
  displayOrder: number;
}

export interface LandingSettingData {
  countdownEnabled: boolean;
  stickyBuyButton: boolean;
  floatingWhatsapp: boolean;
  showReviews: boolean;
  showFAQ: boolean;
  showFeatures: boolean;
  // Shipping methods this product offers. The checkout only shows the enabled
  // ones; if just one is enabled there is nothing to choose and the selector
  // is skipped entirely.
  homeDeliveryEnabled: boolean;
  stopDeskEnabled: boolean;
}

/* The tenant's public identity — CAPABILITY_AUDIT B4. The storefront chrome
 * (nav, footer, floating WhatsApp, favicon) renders THIS, not the platform's
 * brand: a customer on a tenant's page is in that tenant's shop. Null fields
 * simply don't render; a null store falls back to the platform mark (a page
 * served before the tenant ever opened Settings → Store). */
export interface StorefrontStoreData {
  /** Always a real name — never null and never the platform's. Resolved by
   *  `resolveStoreName`, which treats an absent settings row and an untouched
   *  `storeName` default as the same thing: use the tenant's own name. */
  name: string;
  description: string | null;
  logo: string | null;
  facebook: string | null;
  instagram: string | null;
  tiktok: string | null;
  whatsapp: string | null;
  telegram: string | null;
  /** The tenant's own storefront root ("/acme") — the brand link's target.
   *  NULL where navigating would be wrong rather than merely unhelpful: the
   *  editor's preview drawer renders the real template inside the console, and
   *  a live link there would navigate the merchant out of their own editor. */
  homePath: string | null;
}

export interface LandingPageData {
  id: string;
  /** Editor preview drawer only. `id` there is the placeholder "preview" so the
   *  drawer's form can never place a real order; this carries the REAL page id
   *  for the one read that needs it — the delivery quote — plus the editor's
   *  free-shipping switch, so the drawer prices delivery as the live page will.
   *  Absent on every public render. */
  previewQuote?: { landingId: string; freeShipping: boolean };
  title: string;
  slug: string;
  status: LandingPageStatus;
  description: string | null;
  price: number;
  oldPrice: number | null;
  currency: string;
  buttonText: string;
  /** The merchant's announcement-bar text (General section). Null = never
   * set; the bar then shows its default line. Task-1 (24 Aug): this field
   * existed in storage and the editor PREVIEW since the port, but the live
   * template never received it — the bar hardcoded its default. */
  announcement: string | null;
  /** BS.1 — the lines under the order button, when the page's BRAND states
   *  its own. Absent = the template's default strip. A brand that makes no
   *  guarantee must not be shown one. */
  assurances?: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  facebookPixel: string | null;
  webhookUrl: string | null;
  published: boolean;
  // Slider images only. Description images are deliberately a separate field
  // rather than a filter applied by each consumer — `media` keeps meaning
  // exactly what it did, so nothing that reads it needed to change.
  media: LandingMediaData[];
  // Long-form images rendered below the description, in saved order.
  descriptionImages: LandingMediaData[];
  variants: LandingVariantData[];
  features: LandingFeatureData[];
  reviews: LandingReviewData[];
  faqs: LandingFAQData[];
  setting: LandingSettingData | null;
  /* VAR.2 — level per catalogue variant name ("M / Blue" → 3), supplied by the
   * storefront page ONLY when this page's merchant turned inventory
   * enforcement on AND the page is linked to a catalogue product. Absent or
   * null means "nothing to enforce", which is what every page says today. The
   * editor preview never supplies it: a preview has no warehouse. */
  stockByVariant?: Readonly<Record<string, number>> | null;
  // Field order, labels, and visibility for the checkout form. The storefront
  // previously hardcoded all of this; it now renders from here so the admin's
  // arrangement is what customers actually see.
  orderForm: OrderFormConfig;
  /** OFF.1 — the offers the order form shows, already limited to the ones the
   *  checkout will price. Supplied by the PUBLIC page only; absent (the editor
   *  preview) renders no offers. */
  offers?: import("@/lib/landing/offer-quote").StorefrontOffer[];
}

// Variants are stored flat (one row per option value) to match Prisma, but
// the UI renders one selector per option group (e.g. all "Size" values
// together). This grouped shape is derived at the view layer.
export interface VariantGroup {
  name: string;
  options: {
    id: string;
    value: string;
    extraPrice: number;
    price?: number | null;
    compareAtPrice?: number | null;
  }[];
}
