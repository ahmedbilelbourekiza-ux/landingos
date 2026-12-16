import { cache, Fragment } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";

import { withTenant } from "@landingos/db";
import { formatMoney, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { resolveStorefrontTenant, storefrontHref } from "@/lib/storefront/resolve-tenant";
import { PurchaseTracker } from "@/components/landing/tracking-scripts";
import { ThemeProvider } from "@/components/landing/theme-provider";
import { StorefrontTracking } from "@/components/landing/storefront-tracking";
import { toThemeData } from "@/lib/landing/mappers";
import { brandHomeHref } from "@/lib/storefront/brand";
import { parseBrandSite, brandLandingTheme } from "@/lib/brand-site/schema";
import { isFlaggedScore } from "@/lib/erp/fake-score";

export const dynamic = "force-dynamic";

/* =============================================================================
 * Post-checkout confirmation.
 *
 * Shows only what the person who just ordered already knows: what they bought,
 * how much it cost, and where it is going. An order id from another tenant is
 * unreachable even if valid, because the query is bound.
 *
 * Safe to show without a session because the id is a cuid and therefore not
 * guessable. It deliberately does NOT echo the phone number or the full street
 * address back onto a page that might be left open or shared.
 * ========================================================================== */

/**
 * NOINDEX, EXPLICITLY — this is the one storefront page that must never be
 * found, and it now has to say so itself.
 *
 * The storefront layout opts this whole subtree INTO indexing, which is right
 * for a shop and wrong for a customer's order: this page carries a name, a
 * wilaya and a total. "Unguessable id" is what makes it safe to serve without
 * a session; it is NOT what keeps it out of an index, because a crawler does
 * not have to guess a URL that was linked, pasted into a chat, or handed over
 * in a `Referer` header.
 *
 * `LB.14a` already refuses to let any shared cache hold this response. This is
 * the same decision one layer out, and the two belong together: a page nobody
 * may cache is a page nobody may index.
 *
 * LB.36 — the ORDER CONFIRMATION wears the brand of the page it came from
 * (the user's "everywhere" decision): when the ordered page has a brand, the
 * tab title is the brand's name instead of the layout's store name. The
 * function form exists only for that; noindex is restated unchanged. The
 * order load is cache()d (LB.51's rule) so metadata and body share ONE query.
 */
const loadOrder = cache(async (tenantId: string, orderId: string): Promise<any> =>
  withTenant(tenantId, (db) =>
    (db as any).salesOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        customerName: true,
        wilaya: true,
        baladia: true,
        quantity: true,
        totalPrice: true,
        // OFF.1 — the accepted offers' snapshot, so the receipt names what the
        // total includes and says which items arrive in a parcel of their own.
        offerLines: true,
        createdAt: true,
        landingPage: {
          select: {
            id: true, title: true, slug: true, currency: true, theme: true,
            brand: { select: { id: true, name: true, slug: true, isVisible: true, site: true } },
          },
        },
        // FO.1 — the fake-order score, when the tenant has the ERP.
        // FO.2 — and whether it is an identical repeat (a group member that
        // is not the group's first order).
        fulfillment: { select: { id: true, fakeScore: true, repeatGroupId: true } },
      },
    }),
  ),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; orderId: string }>;
}): Promise<Metadata> {
  const noindex: Metadata = { robots: { index: false, follow: false } };
  const { tenant: tenantSlug, orderId } = await params;
  const tenant = await resolveStorefrontTenant(tenantSlug);
  if (!tenant) return noindex;
  const order = await loadOrder(tenant.id, orderId);
  const brandName = order?.landingPage?.brand?.name;
  return {
    ...noindex,
    ...(brandName ? { title: { absolute: brandName } } : {}),
  };
}

export default async function ThankYouPage({
  params,
}: {
  params: Promise<{ tenant: string; orderId: string }>;
}) {
  const { tenant: tenantSlug, orderId } = await params;
  const tenant = await resolveStorefrontTenant(tenantSlug);
  if (!tenant) notFound();

  const locale = isLocale(tenant.locale) ? tenant.locale : DEFAULT_LOCALE;

  const order = await loadOrder(tenant.id, orderId);

  if (!order) notFound();

  /* BS.1 — the confirmation belongs to the brand the shopper bought from:
   * its theme (when the page had none), its own thank-you line, and a way
   * back to the BRAND home rather than the store's. */
  const brand = order.landingPage?.brand ?? null;
  const brandSite = brand ? parseBrandSite(brand.site) : null;
  const continueHref =
    brand && (brand.isVisible || tenant.domainBrandId === brand.id)
      ? brandHomeHref(tenant, brand)
      : storefrontHref(tenant);
  const confirmationTheme = order.landingPage?.theme
    ? toThemeData(order.landingPage.theme)
    : brandSite && brand
      ? brandLandingTheme(brandSite, brand.id)
      : toThemeData(null);

  const row = (label: string, value: React.ReactNode, strong = false) => (
    <div className={`flex justify-between gap-4${strong ? " border-t border-border pt-2 font-medium" : ""}`}>
      <dt className={strong ? "" : "text-muted-foreground"}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    // The LAST step of the checkout journey wears the theme of the landing
    // page the order came from — the customer keeps looking at the page they
    // just bought on, not at their OS's idea of this site. Without a scope,
    // next-themes' `.dark` on <html> reaches in and a dark-phone customer
    // buys on a light page and lands on a near-black confirmation (the same
    // bleed LB.26 fixed for the landing pages themselves).
    <ThemeProvider theme={confirmationTheme}>
      {/* PX.1 — the ORDERED page's pixels and nothing else, reversing LB.35's
          "whole active set". A store running two brands must not report one
          brand's sale into the other's dataset, and the server-side Purchase
          (orders route) is scoped the same way, so browser and server reach
          the same pixels and deduplicate. A page with nothing ticked — or an
          order whose page was deleted — fires no pixel here. */}
      {order.landingPage?.id ? (
        <StorefrontTracking tenantId={tenant.id} landingPageId={order.landingPage.id} />
      ) : null}
      {/* Arabic like the rest of the storefront (the purchase form's strings
          are Arabic literals): this page was the one English screen a customer
          saw, on every single sale (M-04, storefront half). */}
      <main className="mx-auto max-w-lg px-4 py-16 text-center" data-testid="thank-you" dir="rtl">
        {/* The browser-side Purchase, keyed on the ORDER ID — the same dedup id
            the server-side conversion event carries, so ad platforms count this
            sale once however many of the two got through (LB.5). */}
        {/* FO.1 — not for an order the fake score flagged: the checkout
            held back the server half by the same rule, and a browser-only
            Purchase would still teach the ad platforms the wrong buyer.
            FO.2 — nor for an identical repeat: the group's first order
            already reported this purchase. */}
        {isFlaggedScore(order.fulfillment?.fakeScore) ||
        (order.fulfillment?.repeatGroupId && order.fulfillment.repeatGroupId !== order.fulfillment.id) ? null : (
          <PurchaseTracker
            orderId={order.id}
            value={Number(order.totalPrice)}
            currency={order.landingPage?.currency ?? tenant.currency}
            contentId={order.landingPage?.id}
            contentName={order.landingPage?.title}
            quantity={order.quantity}
          />
        )}
        <h1 className="text-2xl font-semibold">شكراً لك، {order.customerName}</h1>
        <p className="mt-2 text-base text-muted-foreground">
          {brandSite?.thankYou || "تم استلام طلبك بنجاح. سنتصل بك قريباً لتأكيده."}
        </p>

        <dl className="mt-8 space-y-2 rounded-lg border border-border p-4 text-start text-sm">
          {row("رقم الطلب", <span className="font-mono text-xs" dir="ltr">{order.id}</span>)}
          {row("المنتج", order.landingPage?.title ?? "—")}
          {row("الكمية", <span className="tabular-nums">{order.quantity}</span>)}
          {/* OFF.1 — each accepted offer, from the order's own snapshot (what
              was charged, not today's offer). A separate parcel is said so,
              with its fee, because the customer will receive two deliveries. */}
          {(Array.isArray(order.offerLines) ? order.offerLines : []).map((line: any, i: number) =>
            <Fragment key={line.offerId ?? i}>
              {row(line.title, <span className="tabular-nums">{formatMoney(String(line.price), locale)}</span>)}
              {line.fulfilment === "OWN_ORDER" &&
                row(
                  "يصلك في طرد منفصل — رسوم التوصيل",
                  <span className="tabular-nums">
                    {Number(line.deliveryFee ?? 0) === 0 ? "مجاني" : formatMoney(String(line.deliveryFee), locale)}
                  </span>,
                )}
            </Fragment>,
          )}
          {row("التوصيل إلى", `${order.wilaya} · ${order.baladia}`)}
          {row("الإجمالي", <span className="tabular-nums">{formatMoney(String(order.totalPrice), locale)}</span>, true)}
        </dl>

        <Link href={continueHref} className="mt-8 inline-block text-sm underline">
          مواصلة التسوق
        </Link>
      </main>
    </ThemeProvider>
  );
}
