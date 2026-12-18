"use client";

import { PriceBlock } from "./price-block";
import { BenefitsList } from "./benefits-list";
import { VariantSelectors } from "./variant-selectors";
import { OrderSummary } from "./order-summary";
import { PurchaseForm } from "./purchase-form";
import type { LandingPageData } from "@/types/landing";
import { useUnitPrice, useWasPrice, type LandingOrderStore } from "@/lib/landing/store";

export function ProductInfo({
  page,
  store,
}: {
  page: LandingPageData;
  store: LandingOrderStore;
}) {
  /* VP.1 — the headline is the price of what is SELECTED, so a variant with
     its own price is never advertised at the product price it does not cost.
     The store starts on each group's first option on the server and the
     client alike, so first paint and hydration agree. The was-price and its
     badge hide themselves when the selection is at or above it. */
  const unitPrice = useUnitPrice(store);
  // VC.1 — a bundle with a compare-at price brings its own was-price and
  // percentage badge to the headline; any other selection keeps the page's.
  const wasPrice = useWasPrice(store, page.oldPrice);
  return (
    // The entrance is a CSS animation, not framer: a framer initial state
    // server-renders as opacity 0 and holds the column invisible until the
    // bundle hydrates — seconds on a throttled phone (LB.44). CSS starts at
    // first paint and needs no JavaScript.
    <div className="landing-fade-up flex flex-col gap-6" dir="rtl">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {page.title}
        </h1>
        {page.description && (
          <p className="text-base leading-relaxed text-muted-foreground">
            {page.description}
          </p>
        )}
      </div>

      <div className="py-1">
        <PriceBlock price={unitPrice} oldPrice={wasPrice} currency={page.currency} />
      </div>

      {/* LB.12 — the merchant's own benefits when any exist, the standard COD
          badges otherwise; `showFeatures` (default true) can hide the strip. */}
      {(page.setting?.showFeatures ?? true) && <BenefitsList features={page.features} wrap={Boolean(page.assurances?.length)} />}

      <VariantSelectors store={store} currency={page.currency} />

      <OrderSummary store={store} currency={page.currency} />

      <div className="border-t pt-6" style={{ borderColor: "var(--theme-border)" }}>
        <PurchaseForm
          store={store}
          landingId={page.id}
          productTitle={page.title}
          buttonText={page.buttonText}
          currency={page.currency}
          config={page.orderForm}
          // Defaults match the schema's: a product with no settings row has
          // always been home-delivery-only.
          homeDeliveryEnabled={page.setting?.homeDeliveryEnabled ?? true}
          stopDeskEnabled={page.setting?.stopDeskEnabled ?? false}
          assurances={page.assurances}
          previewQuote={page.previewQuote}
          offers={page.offers}
        />
      </div>
    </div>
  );
}
