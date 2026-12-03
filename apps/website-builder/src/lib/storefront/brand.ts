import "server-only";

import { cache } from "react";

import { withTenant } from "@landingos/db";

import { parseBrandSite, type BrandSite } from "@/lib/brand-site/schema";
import { storefrontHref, type StorefrontTenant } from "./resolve-tenant";

/* =============================================================================
 * BS.1 — which BRAND a storefront request is inside, and the isolation rule.
 *
 * A brand is an independent website. Three ways a shopper is inside one:
 *
 *   1. its own domain     sellioramiel.com            (TenantDomain.brandId)
 *   2. its home path      <store>/brand/selliora-miel
 *   3. one of its pages   <store>/orange-bundle        (LandingPage.brandId)
 *
 * THE ISOLATION RULE, stated once here and applied by every storefront route:
 *
 *   - On a brand's own domain, ONLY that brand's pages exist. Another brand's
 *     page, an unbranded page, a category — all 404, exactly as if they were
 *     another company's. The root is the brand home.
 *   - Every link a branded page offers back ("home", "continue shopping")
 *     goes to the BRAND home, never to the store's.
 *   - The store's own home and categories list only UNBRANDED pages, so a
 *     brand's products never appear mixed in with "normal" products.
 *
 * A branded page still answers on the store host by its plain slug — that is
 * the URL every ad already running points at, and breaking it would cost
 * real orders. It simply wears its brand and leads back to it.
 * ========================================================================== */

export interface StorefrontBrand {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly logo: string | null;
  readonly description: string | null;
  readonly site: BrandSite | null;
}

const BRAND_SELECT = {
  id: true, name: true, slug: true, logo: true, description: true, site: true, isVisible: true,
} as const;

function toBrand(row: any): StorefrontBrand | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    logo: row.logo ?? null,
    description: row.description ?? null,
    site: parseBrandSite(row.site),
  };
}

/** The brand by id (a page's brandId, a domain's brandId). Hidden brands too —
 *  a hidden brand still dresses its own pages; it just has no public home. */
export const brandById = cache(
  async (tenantId: string, brandId: string): Promise<StorefrontBrand | null> =>
    toBrand(
      await withTenant(tenantId, (db) =>
        (db as any).brand.findFirst({ where: { id: brandId }, select: BRAND_SELECT }),
      ),
    ),
);

/** The brand whose public home this slug is. Only VISIBLE brands have one. */
export const brandBySlug = cache(
  async (tenantId: string, slug: string): Promise<StorefrontBrand | null> =>
    toBrand(
      await withTenant(tenantId, (db) =>
        (db as any).brand.findFirst({
          where: { slug: slug.toLowerCase(), isVisible: true },
          select: BRAND_SELECT,
        }),
      ),
    ),
);

/** The brand this request's DOMAIN belongs to, or null (platform / store domain). */
export async function domainBrand(tenant: StorefrontTenant): Promise<StorefrontBrand | null> {
  if (!tenant.domainBrandId) return null;
  return brandById(tenant.id, tenant.domainBrandId);
}

/** Where "home" is for a brand, for however the shopper reached it. */
export function brandHomeHref(tenant: StorefrontTenant, brand: { id: string; slug: string }): string {
  if (tenant.domainBrandId === brand.id) return "/";
  return storefrontHref(tenant, `/brand/${brand.slug}`);
}

/**
 * The landing-page WHERE for a listing under the isolation rule:
 * inside a brand → that brand's pages; the store itself → unbranded pages.
 */
export function listingScope(brandId: string | null): { brandId: string | null } {
  return { brandId };
}

/**
 * Whether a page may be served on this request at all. On a brand's own
 * domain only that brand's pages exist; elsewhere every published page does.
 */
export function pageAllowedHere(tenant: StorefrontTenant, pageBrandId: string | null): boolean {
  if (!tenant.domainBrandId) return true;
  return pageBrandId === tenant.domainBrandId;
}

/**
 * A brand's published products, in the order its site lists them (the
 * `cards` order), then newest first — the brand home's product grid.
 */
export async function brandProducts(
  tenant: StorefrontTenant,
  brand: StorefrontBrand,
): Promise<import("@/components/brand-site/brand-home").BrandHomeProduct[]> {
  const rows = await withTenant(tenant.id, (db) =>
    (db as any).landingPage.findMany({
      where: { published: true, status: "PUBLISHED", brandId: brand.id },
      orderBy: { createdAt: "desc" },
      take: 48,
      select: {
        id: true, title: true, slug: true, price: true, currency: true,
        media: {
          where: { placement: "GALLERY" },
          orderBy: { displayOrder: "asc" },
          take: 1,
          select: { url: true, altText: true },
        },
      },
    }),
  );
  const order = new Map((brand.site?.cards ?? []).map((c, i) => [c.slug, i]));
  return (rows as any[])
    .map((p, i) => ({ p, rank: order.get(p.slug) ?? 1000 + i }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ p }) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      price: p.price,
      currency: p.currency,
      href: storefrontHref(tenant, `/${p.slug}`),
      image: p.media[0] ?? null,
    }));
}
