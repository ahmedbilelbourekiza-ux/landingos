import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";

import { isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { resolveStorefrontTenant } from "@/lib/storefront/resolve-tenant";
import { brandBySlug, brandHomeHref, brandProducts } from "@/lib/storefront/brand";
import { BrandHome } from "@/components/brand-site/brand-home";
import { StorefrontTracking } from "@/components/landing/storefront-tracking";
import { VisitBeacon } from "@/components/landing/visit-beacon";

export const dynamic = "force-dynamic";

/* =============================================================================
 * BS.1 — a brand's home on the store host: <store>/brand/<slug>.
 *
 * The same page a brand's OWN domain serves at its root (see ../../page.tsx).
 * On a brand-bound domain this path is not the brand's address — "/" is — so
 * it redirects there for the domain's own brand and 404s for any other: a
 * brand's website never shows another brand.
 * ========================================================================== */

async function load(tenantSlug: string, brandSlug: string) {
  const tenant = await resolveStorefrontTenant(tenantSlug);
  if (!tenant) return null;
  const brand = await brandBySlug(tenant.id, brandSlug);
  if (!brand) return null;
  return { tenant, brand };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; brandSlug: string }>;
}): Promise<Metadata> {
  const { tenant, brandSlug } = await params;
  const found = await load(tenant, brandSlug);
  if (!found) return { robots: { index: false, follow: false } };
  const { brand } = found;
  const description = brand.site?.heroText || brand.description || undefined;
  return {
    title: { absolute: brand.name },
    description,
    alternates: { canonical: brandHomeHref(found.tenant, brand) },
    openGraph: { siteName: brand.name, title: brand.name, description },
    ...(brand.logo ? { icons: { icon: brand.logo } } : {}),
  };
}

export default async function BrandHomePage({
  params,
}: {
  params: Promise<{ tenant: string; brandSlug: string }>;
}) {
  const { tenant: tenantSlug, brandSlug } = await params;
  const found = await load(tenantSlug, brandSlug);
  if (!found) notFound();
  const { tenant, brand } = found;

  if (tenant.domainBrandId) {
    if (tenant.domainBrandId === brand.id) redirect("/");
    notFound();
  }

  const locale = isLocale(tenant.locale) ? tenant.locale : DEFAULT_LOCALE;
  const products = await brandProducts(tenant, brand);

  return (
    <>
      <StorefrontTracking tenantId={tenant.id} />
      <VisitBeacon endpoint={`/api/storefront/${tenant.slug}/visits`} pageKind="home" />
      <BrandHome brand={brand} products={products} locale={locale} homeHref={brandHomeHref(tenant, brand)} />
    </>
  );
}
