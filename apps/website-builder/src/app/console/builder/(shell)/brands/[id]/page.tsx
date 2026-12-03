import { notFound } from "next/navigation";

import { can } from "@landingos/auth";
import { forTenant } from "@landingos/db";

import { requireProduct } from "@/lib/console/product-page";
import { actionErrors } from "@/lib/console/action-errors";
import { primaryPublicOrigin } from "@/lib/console/public-page-url";
import { PageHeader, PageBody } from "@/components/console/ui/primitives";
import { BrandSiteEditor } from "@/components/console/builder/brand-site-editor";
import { BRAND_SITE_LABEL_KEYS, type BrandSiteLabels } from "@/lib/brand-site/labels";
import { parseBrandSite } from "@/lib/brand-site/schema";

export const dynamic = "force-dynamic";

/* BS.1 — one brand's website: its look, home page, footer and own domain. */

export default async function BrandSiteScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session, t } = await requireProduct("website-builder", `/console/builder/brands/${id}`);
  if (!can(session.auth!, "website-builder:pages:write")) notFound();
  const mayManageDomains = can(session.auth!, "platform:domains:manage");

  const db = forTenant(session.auth!.tenantId);
  const [brand, pages, domains, origin, brands] = await Promise.all([
    (db as any).brand.findFirst({
      where: { id },
      select: { id: true, name: true, slug: true, logo: true, description: true, isVisible: true, site: true },
    }),
    (db as any).landingPage.findMany({
      where: { brandId: id, status: { not: "ARCHIVED" } },
      orderBy: { createdAt: "asc" },
      select: { slug: true, title: true, published: true },
    }),
    mayManageDomains
      ? (db as any).tenantDomain.findMany({
          orderBy: { createdAt: "asc" },
          select: { id: true, domain: true, verifiedAt: true, brandId: true },
        })
      : null,
    primaryPublicOrigin(db),
    (db as any).brand.findMany({ select: { id: true, name: true } }),
  ]);
  if (!brand) notFound();

  const names = new Map<string, string>(brands.map((b: any) => [b.id, b.name]));
  const ownDomain = (domains ?? []).find((d: any) => d.brandId === brand.id && d.verifiedAt);
  const publicUrl = ownDomain
    ? `https://${ownDomain.domain}`
    : brand.isVisible
      ? origin
        ? `${origin}/brand/${brand.slug}`
        : `/${session.tenant!.slug}/brand/${brand.slug}`
      : null;

  const labels = Object.fromEntries(
    BRAND_SITE_LABEL_KEYS.map((k) => [k, t(`builder.brandSite.${k}`)]),
  ) as BrandSiteLabels;

  return (
    <PageBody>
      <PageHeader
        title={`${t("builder.brandSite.heading")} — ${brand.name}`}
        description={t("builder.brandSite.subtitle")}
      />
      <BrandSiteEditor
        brand={{ id: brand.id, name: brand.name, logo: brand.logo, description: brand.description }}
        site={parseBrandSite(brand.site)}
        pages={pages}
        domains={
          domains
            ? domains.map((d: any) => ({
                id: d.id,
                domain: d.domain,
                verified: Boolean(d.verifiedAt),
                brandId: d.brandId ?? null,
                brandName: d.brandId ? (names.get(d.brandId) ?? null) : null,
              }))
            : null
        }
        publicUrl={publicUrl}
        labels={labels}
        errors={actionErrors(t)}
      />
    </PageBody>
  );
}
