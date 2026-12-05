import Link from "next/link";

import { forTenant } from "@landingos/db";
import { can } from "@landingos/auth";
import { resolveStatus, toneVars } from "@landingos/ui";
import { formatMoney, formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { requireProduct } from "@/lib/console/product-page";
import { primaryPublicOrigin, publicPagePath } from "@/lib/console/public-page-url";
import { PageHeader, PageBody, EmptyState } from "@/components/console/ui/primitives";
import { DataTable, StatusPill } from "@/components/console/data-table";
import { PageRowActions } from "@/components/console/builder/page-row-actions";
import { PublishToErpPanel } from "@/components/console/builder/publish-to-erp";
import { PageBulkBar } from "@/components/console/builder/page-bulk";
import { actionErrors } from "@/lib/console/action-errors";
import { readBrandScope, pageBrandWhere, andBrand } from "@/lib/console/brand-scope";

export const dynamic = "force-dynamic";

/* =============================================================================
 * Landing pages — the builder's core screen.
 *
 * A SERVER component reading through the tenant-bound client, not a client
 * component fetching /api. The legacy version fetched its own API over the
 * network from the browser; here the page and the query run in one request, so
 * there is a single round trip and no loading state to design. The API route
 * still exists for anything that genuinely needs it.
 *
 * Note what is absent: no `where: { tenantId }`. The binding is applied by
 * forTenant and enforced by row-level security, and a second filter here would
 * be a weaker copy of a rule that already holds.
 * ========================================================================== */

export default async function BuilderPagesScreen({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const { session, locale: raw, t } = await requireProduct("website-builder", "/console/builder/pages");
  const showArchived = (await searchParams).archived === "1";
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  const mayEdit = can(session.auth!, "website-builder:pages:write");
  /* LB.21 — the control only exists for a tenant that HAS the Manager and may
     write its catalogue. A builder-only company has nothing to publish into,
     and offering the button would be a control that always refuses. */
  const hasErpProduct =
    session.products.some((p) => p.id === "erp") &&
    can(session.auth!, "erp:products:write");
  const errors = actionErrors(t);
  const tenantSlug = session.tenant!.slug;

  /* LB.33 — archived pages are OUT of the working list by default and reachable
     through `?archived=1`. This is a status filter, not a tenant filter: rule 2
     still holds, the binding decides whose rows these are. Counting both lists
     in the same pass means the "Archived (3)" door can state its own size, and
     a merchant with none never sees a door to an empty room. */
  const db = forTenant(session.auth!.tenantId);
  // BS.2 — the brand chosen in the console header: only its landing pages.
  const brandScope = await readBrandScope(session.auth!.tenantId);
  const brandW = pageBrandWhere(brandScope);
  const [pages, archivedCount, publicOrigin] = await Promise.all([
    db.landingPage.findMany({
      where: andBrand<Record<string, unknown>>(
        showArchived ? { status: "ARCHIVED" } : { status: { not: "ARCHIVED" } },
        brandW,
      ) as any,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        published: true,
        price: true,
        currency: true,
        updatedAt: true,
        category: { select: { name: true } },
        _count: { select: { salesOrders: true } },
      },
    }),
    db.landingPage.count({ where: andBrand<Record<string, unknown>>({ status: "ARCHIVED" }, brandW) as any }),
    // Every row's View door speaks the tenant's own domain once one is
    // verified and primary — one query for the whole list (LB.46).
    primaryPublicOrigin(db),
  ]);

  return (
    <>
      <PageBody>
      <PageHeader
        title={t("builder.nav.pages")}
        actions={
          mayEdit ? (
            <Link
              href="/console/builder/pages/new"
              className="ui-btn ui-btn-primary tap"
            >
              {t("common.create")}
            </Link>
          ) : undefined
        }
      />

      {/* LB.21 — the bridge into the Manager, offered only to a tenant that
          HAS the Manager and may write its catalogue. The route checks both
          again; this decides whether the control exists at all (D-06.2). */}
      {mayEdit && hasErpProduct && (
        <PublishToErpPanel errors={errors} />
      )}

      {/* The archive door. Shown when there is something behind it, or when
          you are already through it and need the way back. */}
      {(archivedCount > 0 || showArchived) && (
        <p className="mt-4 text-sm">
          {showArchived ? (
            <Link href="/console/builder/pages" className="underline underline-offset-4">
              {t("builder.pages.backToActive")}
            </Link>
          ) : (
            <Link
              href="/console/builder/pages?archived=1"
              data-testid="archived-link"
              className="text-muted-foreground underline underline-offset-4"
            >
              {t("builder.pages.archivedCount", { count: archivedCount })}
            </Link>
          )}
        </p>
      )}

      {pages.length === 0 ? (
        <EmptyState
          testId="landings-table"
          // The archived view's emptiness means something different from a new
          // workspace's: offering "create your first page" to someone who came
          // looking for what they archived would answer a question they did
          // not ask.
          // BS.5 — and a brand's emptiness is not the store's: the store may
          // have dozens of pages, none of them under this brand yet.
          title={showArchived ? t("builder.pages.archivedEmpty")
            : brandScope ? t("builder.pages.brandEmpty", { brand: brandScope.name })
            : t("builder.overview.firstPageTitle")}
          description={showArchived ? t("builder.pages.archivedHint")
            : brandScope ? t("builder.pages.brandEmptyHint", { brand: brandScope.name })
            : t("builder.overview.firstPageHint")}
          action={
            mayEdit && !showArchived ? (
              <Link href="/console/builder/pages/new" className="ui-btn ui-btn-primary tap">
                {t("builder.overview.createPage")}
              </Link>
            ) : undefined
          }
        />
      ) : (
      /* BULK.1 — the selection is a FORM wrapping the SERVER-rendered table
         (OrderBulkBar's rule), so the list keeps its query-side filtering, its
         archived scope and its 50-row window, and nothing mirrors which rows
         are ticked. The bar gates itself: a reader gets this same table with
         no bar and no checkboxes, from ONE copy of it (D-06.2).

         A plain block comment rather than a braced JSX one: this sits in the
         ternary's EXPRESSION position, where braces are not JSX children. */
      <PageBulkBar
        errors={errors}
        canWrite={mayEdit}
        canSend={Boolean(hasErpProduct)}
        archivedView={showArchived}
        s={{
          saving: t("common.saving"),
          selected: t("builder.pages.bulkSelected"),
          selectAll: t("builder.pages.bulkSelectAll"),
          sendToManager: t("builder.pages.publishToErp"),
          archive: t("builder.pages.archive"),
          restore: t("builder.pages.restore"),
          delete: t("builder.pages.delete"),
          deleteConfirm: t("builder.pages.bulkDeleteConfirm"),
          outcome: t("builder.pages.bulkOutcome"),
          refusedHasOrders: t("builder.pages.bulkRefusedHasOrders"),
          nothingSelected: t("builder.pages.bulkNothingSelected"),
        }}
      >
      <DataTable
        testId="landings-table"
        empty={t("common.empty")}
        rows={pages}
        rowKey={(p) => p.id}
        rowAttrs={(p) => ({ "data-page-id": p.id })}
        columns={[
          /* BULK.1 — a PLAIN checkbox, named `pageId`, because the bar reads
             the selection with `FormData` rather than mirroring it in state.
             Rendered only for a writer, so a reader's table is unchanged. */
          ...(mayEdit
            ? [
                {
                  id: "select",
                  header: "",
                  cell: (p: (typeof pages)[number]) => (
                    <input
                      type="checkbox"
                      name="pageId"
                      value={p.id}
                      data-testid="page-select"
                      aria-label={p.title}
                      className="size-4"
                    />
                  ),
                },
              ]
            : []),
          {
            id: "title",
            // The column says what the CELL holds. It used to reuse the nav
            // item's key, so the title column of the pages screen was headed
            // "Landing pages" — a label for the screen, not the column.
            header: t("builder.pages.colPage"),
            cell: (p) => (
              <>
                <span className="font-medium">{p.title}</span>
                <span className="mt-0.5 block font-mono text-xs text-muted-foreground" dir="ltr">
                  /{p.slug}
                </span>
              </>
            ),
          },
          {
            id: "category",
            header: t("builder.pages.colCategory"),
            cell: (p) => <span className="text-muted-foreground">{p.category?.name ?? "—"}</span>,
          },
          {
            id: "orders",
            header: t("builder.nav.orders"),
            numeric: true,
            cell: (p) => p._count.salesOrders,
          },
          {
            id: "price",
            // Was `builder.nav.deliveryPrices` — this is the PRODUCT's price,
            // and calling it "Delivery prices" told merchants the wrong fact.
            header: t("builder.pages.colPrice"),
            align: "end",
            numeric: true,
            // Formatted from the Decimal's string form so it never passes
            // through a JS float (M-06).
            cell: (p) => formatMoney(String(p.price), locale, p.currency),
          },
          {
            id: "status",
            header: t("common.status"),
            cell: (p) => {
              const s = resolveStatus("landingPage", p.status);
              return (
                <>
                  <StatusPill status={p.status} label={t(s.labelKey)} vars={toneVars(s.tone)} />
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {formatDate(p.updatedAt, locale)}
                  </span>
                </>
              );
            },
          },
          // The row's doors, where the API would accept the caller (D-06.2):
          // before LB.6 this list had NO way into the editor at all.
          ...(mayEdit
            ? [
                {
                  id: "actions",
                  header: "",
                  cell: (p: (typeof pages)[number]) => (
                    <PageRowActions
                      id={p.id}
                      publicPath={publicPagePath(publicOrigin, tenantSlug, p.slug)}
                      published={p.published}
                      archived={p.status === "ARCHIVED"}
                      // Already selected for the Orders column above, so
                      // deciding whether Delete may be offered costs nothing.
                      orderCount={p._count.salesOrders}
                      labels={{
                        edit: t("common.edit"),
                        duplicate: t("builder.pages.duplicate"),
                        view: t("builder.pages.view"),
                        archive: t("builder.pages.archive"),
                        restore: t("builder.pages.restore"),
                        archiveConfirm: t("builder.pages.archiveConfirm"),
                        delete: t("builder.pages.delete"),
                        deleteConfirm: t("builder.pages.deleteConfirm"),
                      }}
                      errors={errors}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
      </PageBulkBar>
      )}
      </PageBody>
    </>
  );
}
