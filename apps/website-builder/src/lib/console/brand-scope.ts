import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";

import { withTenant } from "@landingos/db";

/* =============================================================================
 * BS.2 — "which brand am I looking at?", one answer for the whole console.
 *
 * The merchant picks a brand ONCE, in the console header, and every module
 * then shows only that brand: orders, products, inventory, finance, the queue,
 * landing pages, storefront orders, abandoned carts, analytics. "All brands"
 * is the unscoped view every screen had before.
 *
 * A COOKIE, not a query parameter, because the choice must survive every
 * link, every pager, every redirect and every export without each one
 * remembering to carry it — the same reason the locale is a cookie. It holds a
 * brand id; an id that does not resolve under the ACTIVE tenant (a deleted
 * brand, a switched company) reads as "all brands", never as an error.
 *
 * A VIEW filter, never an authorization rule: it narrows lists and totals and
 * nothing else. Opening one order, one product or one page by its URL is
 * decided by the permissions that always decided it.
 *
 * HOW EACH DOMAIN KNOWS A BRAND
 *   builder   LandingPage.brandId — a real relation.
 *   ERP       free-text `brand` columns (FulfillmentOrder, CatalogProduct,
 *             SalesChannel), matched by NAME, case-insensitively. A storefront
 *             order ALSO matches through its sale's / cart's page, so orders
 *             placed before the name was copied onto the row still count.
 *             Renaming a brand rewrites those columns (brands PATCH).
 * ========================================================================== */

export const BRAND_SCOPE_COOKIE = "los_brand";

export interface BrandScope {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

/** The brand the console is scoped to, or null for "all brands". */
export const readBrandScope = cache(async (tenantId: string): Promise<BrandScope | null> => {
  const id = (await cookies()).get(BRAND_SCOPE_COOKIE)?.value?.trim();
  if (!id || id.length > 64) return null;
  const row: any = await withTenant(tenantId, (db) =>
    (db as any).brand.findFirst({ where: { id }, select: { id: true, name: true, slug: true } }),
  );
  return row ? { id: row.id, name: row.name, slug: row.slug } : null;
});

/**
 * BS.5 — the brand a NEW page is born into: the header's choice. A page
 * created while "SELLIORA MIEL" is picked used to be born brandless, so it
 * vanished from the very list the merchant had just created it in and landed
 * on the store home instead. This is the one exception to "a view filter,
 * never a rule": it only fills a blank, and the editor's Brand field still
 * changes it.
 *
 * Takes the route's tenant-bound `db`, so a cookie naming another tenant's
 * brand resolves to nothing and the page is simply born brandless.
 */
export async function brandIdForNewPage(db: any): Promise<string | null> {
  const id = (await cookies()).get(BRAND_SCOPE_COOKIE)?.value?.trim();
  if (!id || id.length > 64) return null;
  const row = await db.brand.findFirst({ where: { id }, select: { id: true } });
  return row?.id ?? null;
}

type Where = Record<string, unknown>;

/** AND a brand condition onto an existing where, leaving it untouched when unscoped. */
export function andBrand<T extends Where>(where: T, brandWhere: Where | null): T {
  if (!brandWhere) return where;
  if (!Object.keys(where).length) return brandWhere as T;
  return { AND: [where, brandWhere] } as unknown as T;
}

const byName = (name: string) => ({ equals: name, mode: "insensitive" as const });

/** ERP orders (FulfillmentOrder) of the brand. */
export function erpOrderBrandWhere(scope: BrandScope | null): Where | null {
  if (!scope) return null;
  return {
    OR: [
      { brand: byName(scope.name) },
      { salesOrder: { is: { landingPage: { is: { brandId: scope.id } } } } },
      { draftOrder: { is: { landingPage: { is: { brandId: scope.id } } } } },
    ],
  };
}

/** ERP catalogue products (CatalogProduct) of the brand. */
export function catalogBrandWhere(scope: BrandScope | null): Where | null {
  return scope ? { brand: byName(scope.name) } : null;
}

/** ERP sales channels of the brand. */
export function channelBrandWhere(scope: BrandScope | null): Where | null {
  return scope ? { brand: byName(scope.name) } : null;
}

/** Builder landing pages of the brand. */
export function pageBrandWhere(scope: BrandScope | null): Where | null {
  return scope ? { brandId: scope.id } : null;
}

/** Builder rows that hang off a page (SalesOrder, DraftOrder, StorefrontVisit, …). */
export function viaPageBrandWhere(scope: BrandScope | null): Where | null {
  return scope ? { landingPage: { is: { brandId: scope.id } } } : null;
}

/**
 * Shipments and follow-up tasks: rows that carry an `orderId` with no
 * relation to follow, so the brand's order ids are read first (one indexed
 * query, ids only) and the caller filters `orderId: { in }`. Null = unscoped.
 */
export async function brandOrderIdsWhere(
  db: any,
  scope: BrandScope | null,
): Promise<{ orderId: { in: string[] } } | null> {
  const where = erpOrderBrandWhere(scope);
  if (!where) return null;
  const rows: Array<{ id: string }> = await db.fulfillmentOrder.findMany({
    where,
    select: { id: true },
    take: 20000,
  });
  return { orderId: { in: rows.map((r) => r.id) } };
}
