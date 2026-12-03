import { forTenant } from "@landingos/db";
import { formatMoney, formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { requireProduct } from "@/lib/console/product-page";
import { PageHeader, PageBody } from "@/components/console/ui/primitives";
import { DataTable } from "@/components/console/data-table";
import { readBrandScope, viaPageBrandWhere, andBrand } from "@/lib/console/brand-scope";

export const dynamic = "force-dynamic";

/**
 * Abandoned checkouts — visitors who started the order form and never
 * submitted, captured as they typed so a phone number survives them leaving.
 *
 * Drafts that later converted are excluded. Those were leads that took a while
 * rather than abandonment, and mixing them in makes the list unactionable.
 */
export default async function BuilderAbandonedScreen() {
  const { session, locale: raw, t } = await requireProduct(
    "website-builder",
    "/console/builder/abandoned",
  );
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;

  // BS.2 — the brand chosen in the console header: carts left on its pages.
  const brandW = viaPageBrandWhere(await readBrandScope(session.auth!.tenantId));
  const drafts = await forTenant(session.auth!.tenantId).draftOrder.findMany({
    where: andBrand({ convertedOrderId: null }, brandW),
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      customerName: true,
      phone: true,
      wilaya: true,
      totalPrice: true,
      updatedAt: true,
      landingPage: { select: { title: true } },
    },
  });

  return (
    <>
      <PageBody>
      <PageHeader title={t("builder.nav.abandoned")} />
      <DataTable
        testId="abandoned-table"
        empty={t("common.empty")}
        rows={drafts}
        rowKey={(d) => d.id}
        rowAttrs={(d) => ({ "data-draft-id": d.id })}
        columns={[
          {
            id: "customer",
            header: t("builder.orders.colCustomer"),
            cell: (d) => (
              <>
                <span className="font-medium">{d.customerName ?? "—"}</span>
                <span className="mt-0.5 block font-mono text-xs text-muted-foreground" dir="ltr">
                  {d.phone ?? "—"}
                </span>
              </>
            ),
          },
          {
            id: "product",
            header: t("builder.orders.colPage"),
            cell: (d) => (
              <span className="text-muted-foreground">{d.landingPage?.title ?? "—"}</span>
            ),
          },
          {
            id: "total",
            header: t("builder.orders.colTotal"),
            align: "end",
            numeric: true,
            cell: (d) =>
              d.totalPrice == null ? "—" : formatMoney(String(d.totalPrice), locale),
          },
          {
            // The cell is a timestamp, and its header used to say "Status".
            id: "seen",
            header: t("builder.abandoned.colSeen"),
            cell: (d) => (
              <span className="text-xs text-muted-foreground">
                {formatDate(d.updatedAt, locale)}
              </span>
            ),
          },
        ]}
      />
      </PageBody>
    </>
  );
}
