import Link from "next/link";

import { withTenant } from "@landingos/db";
import { can } from "@landingos/auth";
import { resolveStatus, toneVars } from "@landingos/ui";
import { formatMoney, formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { requireProduct } from "@/lib/console/product-page";
import { actionErrors } from "@/lib/console/action-errors";
import { DataTable, StatusPill } from "@/components/console/data-table";
import { FilterBar } from "@/components/console/filter-bar";
import { Pager } from "@/components/console/pager";
import type { FilterField } from "@/components/console/filter-field";
import { PageHeader, PageBody } from "@/components/console/ui/primitives";
import { ListFrame } from "@/components/console/ui/list-frame";
import { OrderBulkBar, type BulkStrings } from "@/components/console/erp/order-bulk";
import { OrderCreatePanel } from "@/components/console/erp/order-create";
import { OrderExportPanel } from "@/components/console/erp/order-export";
import { OrderRowActions } from "@/components/console/erp/order-row-actions";
import { CsvImportPanel } from "@/components/console/erp/csv-import";
import {
  filterStrings, pagerStrings, orderCreateStrings, orderExportStrings, rowActionStrings,
  importStrings, sortStrings, densityStrings, emptyCopy, stockLabels,
} from "@/lib/console/erp-strings";
import { ProductThumb } from "@/components/console/erp/product-thumb";
import { StockChip } from "@/components/console/erp/stock-chip";
import { resolveOrderProducts } from "@/lib/erp/order-product";
import { loadFakePercents } from "@/lib/erp/fake-orders";
import { scopedWhere, seesWholeBook, mayTouchOrder } from "@/lib/erp/scope";
import {
  orderFilters, orderSort, orderFilterFields, orderRowFacts, orderProductChoices,
  ORDER_LIST_SELECT, ORDER_STATUSES, BULK_BOOK_LIMIT,
} from "@/lib/erp/orders";
import { ORDER_SORT_FIELDS } from "@/lib/erp/sort-fields";
import { readSettings } from "@/lib/erp/settings";
import { exportWhere } from "@/lib/erp/export";
import { readBrandScope, erpOrderBrandWhere } from "@/lib/console/brand-scope";

export const dynamic = "force-dynamic";

/* =============================================================================
 * The order book.
 *
 * The screen an agent lives in. Three things it does NOT do, each because the
 * ERP's version did and it cost something:
 *
 *   - It does not download every order and filter in the browser. That was
 *     PERF-02: 291 ms on 5,000 rows, re-run on every event and again every 30
 *     seconds. The filter, the scope and the page are all in the query.
 *   - It does not attach call history per row. Joining it is what made the old
 *     list quadratic; the count is what the list renders.
 *   - It does not trust a query parameter to widen the scope. `scopedWhere`
 *     ANDs the caller's scope with their filters rather than spreading them,
 *     so `?agentUserId=` cannot reach a colleague's queue.
 *
 * The filters are read from the URL through the SAME `orderFilters` the API
 * uses, so the screen and the endpoint cannot interpret `?status=` differently.
 * LP.3 made them REACHABLE: nine filters existed here and none had a control,
 * so the answer to "pending orders in Alger from yesterday" was to hand-write a
 * URL. The bar is built from `orderFilterFields`, which lives in the same module
 * as `orderFilters` — one vocabulary, so a filter added to the API gets a
 * control instead of going stale.
 * ========================================================================== */

const PAGE_SIZE = 50;

export default async function ErpOrdersScreen({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, locale: raw, t } = await requireProduct("erp", "/console/erp/orders");
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    if (typeof v === "string") params.set(k, v);
  }

  const managesBook = seesWholeBook(session);

  // Clamped to the real last page. Following a stale bookmark to page 40 of a
  // list that now has three must not show an empty table — an empty table reads
  // as "no matches", which is a lie about the data.
  const page = Math.max(1, Number(params.get("page")) || 1);
  // BS.2 — the brand chosen in the console header narrows the whole book.
  const brandW = erpOrderBrandWhere(await readBrandScope(session.auth!.tenantId));
  const filtered = scopedWhere(session, orderFilters(params), brandW);

  /* FO.2 — identical repeats fold into ONE entry, but only in the plain list.
   * Any filter or search shows every order on its own row, so a collapsed
   * order can always be found by what it is. Paging and sorting are not
   * filters. Done here and not in `orderFilters`, which export and analytics
   * share: those count real orders, and every repeat is one. */
  const NOT_FILTERS = new Set(["page", "sort", "dir", "density", "flash"]);
  const groupRepeats = ![...params.entries()].some(
    ([k, v]) => !NOT_FILTERS.has(k) && v.trim() !== "",
  );
  const where = groupRepeats ? { AND: [filtered, { repeatCollapsed: false }] } : filtered;

  const {
    orders, total, members, carriers, confirmedCount, alertMinutes, flagged, notes,
    followupOverdue, catalog: catalogByOrder, repeats, fakePercents, productChoices,
  } =
    await withTenant(session.auth!.tenantId, async (db) => {
    const total = await db.fulfillmentOrder.count({ where });
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const safePage = Math.min(page, pages);

    const orders = await db.fulfillmentOrder.findMany({
      where,
      orderBy: orderSort(params.get("sort"), params.get("dir")),
      skip: (safePage - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: ORDER_LIST_SELECT,
    });

    /* LP.8 / N21 — THE TWO FACTS THAT LIVE ON `OrderCall`, FETCHED FOR THE PAGE
     * AND NOT PER ROW.
     *
     * `ORDER_LIST_SELECT` deliberately carries no call history: attaching it
     * per row is what made the ERP's list quadratic (3,006 ms on 5,000 orders,
     * audit PERF-02). That decision stands. These are TWO bounded queries over
     * the fifty ids already on this page — not a join, not per row, and not
     * affected by how many orders the tenant has.
     *
     * `distinct` on the flag query means one row per order however many
     * suspicious calls it carries; the note query takes the newest note per
     * order the same way the queue screen already does. */
    const ids = orders.map((o) => o.id);
    const [flaggedRows, noteRows, overdueTasks] = ids.length
      ? await Promise.all([
          db.orderCall.findMany({
            where: { orderId: { in: ids }, suspicious: true },
            distinct: ["orderId"],
            select: { orderId: true },
          }),
          db.orderCall.findMany({
            where: { orderId: { in: ids }, note: { not: null } },
            distinct: ["orderId"],
            orderBy: [{ orderId: "asc" }, { time: "desc" }],
            select: { orderId: true, note: true },
          }),
          /* THE AUDIT'S FINDING. LP.8 rendered the overdue-follow-up badge from
           * `FulfillmentOrder.callReminderStatus`, and **nothing on this
           * platform writes that column** — `POST /followup/tasks/[id]/resolve`
           * says so in its own comment ("NO SECOND MARKER... nothing on this
           * platform reads `callReminderStatus` at all"), which was true when it
           * was written and stopped being true when LP.8 added a reader.
           *
           * The badge could therefore never appear. The fix is the direction
           * that decision already chose: `FollowupTask` IS the record, so the
           * badge asks the record rather than a duplicated column. Bounded to
           * the page's ids, like the two queries above. */
          db.followupTask.findMany({
            where: { orderId: { in: ids }, status: "overdue" },
            distinct: ["orderId"],
            select: { orderId: true },
          }),
        ])
      : [[], [], []];

    const result = {
    total,
    orders,
    /* PM.2 / PM.5 — the catalogue row behind each line, resolved for the PAGE.
       Two reads for fifty orders, never two per row: the match is on a
       normalised name Postgres has no index for, so it cannot be a join, and a
       query per row is exactly the cost PERF-02 refuses. */
    catalog: await resolveOrderProducts(db, orders),
    alertMinutes: Number((await readSettings(db)).alertMinutes) || 60,
    flagged: new Set(flaggedRows.map((r) => r.orderId)),
    notes: new Map(noteRows.map((r) => [r.orderId, r.note as string])),
    followupOverdue: new Set(overdueTasks.map((r) => r.orderId)),
    /* FO.2 — the earlier members of every repeat group on this page, in one
       read, through the caller's own scope. Keyed by group id; the row on
       screen is the newest member, so its count is these plus itself. */
    repeats: await (async () => {
      const groupIds = [...new Set(orders.map((o) => o.repeatGroupId).filter((g): g is string => Boolean(g)))];
      const byGroup = new Map<string, Array<{
        id: string; reference: string | null; createdAt: Date; status: string | null;
        client: string | null; phone: string | null; price: unknown; quantity: number | null;
      }>>();
      if (groupIds.length === 0) return byGroup;
      const members = await db.fulfillmentOrder.findMany({
        where: scopedWhere(session, { repeatGroupId: { in: groupIds } }),
        orderBy: { createdAt: "desc" },
        select: {
          id: true, reference: true, createdAt: true, status: true, client: true,
          phone: true, price: true, quantity: true, repeatGroupId: true,
        },
      });
      for (const m of members) {
        const list = byGroup.get(m.repeatGroupId!) ?? [];
        list.push(m);
        byGroup.set(m.repeatGroupId!, list);
      }
      return byGroup;
    })(),
    // Same rule as the order detail: only for a caller who already sees the
    // whole book, because assigning in bulk is refused for anybody else.
    members: managesBook
      ? await db.membership.findMany({
          orderBy: { createdAt: "asc" },
          select: { userId: true, jobRole: true, user: { select: { name: true, email: true } } },
        })
      : [],
    // The tenant's own carriers, so the new-order panel offers codes that
    // resolve. `createShipment` looks the code up and silently falls back to
    // the default when it matches nothing, which is how a typed code books the
    // wrong carrier and says so nowhere.
    carriers: await db.carrier.findMany({
      where: { active: true },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      select: { code: true, name: true },
    }),
    // What a CARRIER export would actually contain, which is not `total`: the
    // three carrier formats force `status: confirmed` (D-LP.6.3), so showing
    // the filtered total beside them would promise rows the file will not have.
    // Counted through `exportWhere`, so this number and the file cannot
    // disagree about what the link does.
    confirmedCount: await db.fulfillmentOrder.count({
      where: exportWhere(session, params, "zr", undefined, brandW),
    }),
    /* PF.1 — the product names the filter bar offers, from the orders this
       person can see (their scope and the header's brand), not from the
       other filters: picking "today" must not empty the product list. */
    productChoices: await orderProductChoices(db, scopedWhere(session, {}, brandW)),
    };

    /* FO.3 — the fake percentage of the flagged orders on this page, so it
       reads off the row without opening Fake orders. A folded repeat row
       stands for its whole group, so it shows the highest percentage in the
       group: an identical repeat of a flagged order must not hide the flag.
       One bounded read over the page's ids and their group members. */
    const groupMemberIds = [...result.repeats.values()].flat().map((m) => m.id);
    const percents = await loadFakePercents(db, [...ids, ...groupMemberIds]);
    const fakePercents = new Map<string, number>();
    for (const o of orders) {
      const group = o.repeatGroupId ? result.repeats.get(o.repeatGroupId) ?? [] : [];
      const found = [o.id, ...group.map((m) => m.id)]
        .map((id) => percents.get(id))
        .filter((v): v is number => v !== undefined);
      if (found.length) fakePercents.set(o.id, Math.max(...found));
    }
    return { ...result, fakePercents };
  });

  const currency = session.tenant!.currency;

  // Phase 6.3b. `erp:orders:write` is what `POST /orders/bulk` checks, so it is
  // what decides whether the bar exists at all — a MEMBER reads the book by
  // role glob and cannot change a row in it.
  const mayWrite = can(session.auth!, "erp:orders:write");

  const statusChoices = ORDER_STATUSES.map((value) => ({
    value,
    label: t(resolveStatus("confirmation", value).labelKey),
  }));

  const bulkStrings: BulkStrings = {
    saving: t("common.saving"),
    selected: t("erp.write.selected"),
    selectAll: t("common.selectAll"),
    changeStatus: t("erp.write.changeStatus"),
    apply: t("erp.write.apply"),
    assignTo: t("erp.write.assignTo"),
    assign: t("erp.write.assign"),
    deleteSelected: t("erp.write.deleteSelected"),
    exportSelected: t("erp.write.exportSelected"),
    outcome: t("erp.write.outcome"),
    of: t("erp.write.of"),
    markFake: t("erp.write.markFake"),
    clearFake: t("erp.write.clearFake"),
    fakeReason: t("erp.write.fakeReason"),
    followupAgent: t("erp.write.followupAgent"),
    assignFollowup: t("erp.write.assignFollowup"),
    autoAssign: t("erp.write.autoAssign"),
    carrier: t("erp.row.carrier"),
    createShipments: t("erp.write.createShipments"),
    sendToDelivery: t("erp.write.sendToDelivery"),
    bookingHint: t("erp.write.bookingHint"),
  };

  const rowStrings = rowActionStrings(t);
  const stock = stockLabels(t);
  const memberOptions = members.map((m) => ({
    value: m.userId,
    label: m.user.name || m.user.email,
  }));
  const carrierOptions = carriers.map((c) => ({
    value: c.code ?? "",
    label: c.name ?? c.code ?? "",
  }));
  /* LP.9 — only people the assignment rule would actually accept.
     `assignFollowupAgent` checks `eligibleAgents(…, "followup")`, which starts
     from the job role; offering somebody without it produces a control whose
     every outcome is "nobody eligible". The rest of that rule (suspended, day
     off, holds `erp:orders:write`) is deliberately NOT reimplemented here —
     it is the route's, it changes by the hour, and a screen that copies it
     would be a second opinion. This narrows to the stable half. */
  const followupOptions = members
    .filter((m) => m.jobRole === "followup" || m.jobRole === "both")
    .map((m) => ({ value: m.userId, label: m.user.name || m.user.email }));

  /** A small badge. Every row fact renders through one, so they cannot drift
   *  apart visually, and each carries a `data-badge` a test can name. */
  const badge = (kind: string, label: string, tone?: "danger" | "warning" | "info") => (
    <span
      key={kind}
      data-badge={kind}
      className="me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
      style={tone ? toneVars(tone) : undefined}
    >
      {label}
    </span>
  );

  const money = (v: { toString(): string } | null | undefined) =>
    formatMoney((v ?? 0).toString(), locale, currency);

  /* UI.12 — the sort state, built from the module that VALIDATES it.
   *
   * `orderSort` has read these two parameters since Phase 5 and no control on
   * any screen ever set them. A column offers a header link only where its key
   * is one `ORDER_SORT_FIELDS` publishes, so a header cannot promise an
   * ordering the query would ignore. */
  const sortKeyOf = (key: string) =>
    (ORDER_SORT_FIELDS as readonly string[]).includes(key) ? key : undefined;

  /* Built from the same module the route validates against. `agentUserId` is
     offered only to somebody who already sees the whole book — `scopedWhere`
     ANDs the scope in regardless, so the control would be a filter that cannot
     change anything for an agent, which teaches the wrong model of what they
     can see. */
  const fields: readonly FilterField[] = orderFilterFields({
    t,
    statuses: statusChoices,
    members: managesBook ? memberOptions : undefined,
    products: productChoices,
  });

  /* Whether the reader narrowed the list, so an empty table can say which of
     the two empties it is. `sort`, `dir` and `page` are not filters — a list
     sorted by price still contains everything it contained. */
  const hasFilter = fields.some((f) => (params.get(f.name) ?? "").trim() !== "");

  const sortState = {
    basePath: "/console/erp/orders",
    params,
    active: params.get("sort"),
    dir: (params.get("dir") ?? "").toLowerCase() === "asc" ? ("asc" as const) : ("desc" as const),
    s: sortStrings(t),
  };

  const table = (
    <DataTable
        testId="erp-orders-table"
        empty={t("erp.orders.noneYet")}
        emptyCopy={emptyCopy(t, hasFilter, t("erp.orders.noneYet"))}
        caption={t("erp.orders.title")}
        sort={sortState}
        rows={orders}
        rowKey={(o) => o.id}
        // `data-flash-id` is what `row-flash.ts` looks for (N22). It carries the
        // same value as `data-order-id` deliberately: the flash primitive is
        // generic across entities, and giving it its own attribute means the
        // clients list and the shipments list can use it without teaching it
        // what an order is.
        rowAttrs={(o) => ({ "data-order-id": o.id, "data-flash-id": o.id })}
        /* FO.2 — a repeat group opens out to its earlier orders. Only in the
           grouped list: once filtered, every member is a row of its own. */
        expandLabel={t("erp.orders.repeatExpand")}
        rowDetail={(o) => {
          if (!groupRepeats || !o.repeatGroupId) return null;
          const earlier = (repeats.get(o.repeatGroupId) ?? []).filter((m) => m.id !== o.id);
          if (earlier.length === 0) return null;
          return (
            <div data-testid="repeat-group" data-group={o.repeatGroupId}>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                {t("erp.orders.repeatEarlier")}
              </p>
              <ul className="space-y-1 text-xs">
                {earlier.map((m) => (
                  <li key={m.id} data-repeat-member={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <Link
                      href={`/console/erp/orders/${m.id}`}
                      className="font-mono underline-offset-2 hover:underline"
                      dir="ltr"
                    >
                      {m.reference ?? "—"}
                    </Link>
                    <span className="text-muted-foreground">{formatDate(m.createdAt, locale)}</span>
                    <span>{m.client ?? "—"}</span>
                    <span className="font-mono" dir="ltr">{m.phone ?? "—"}</span>
                    <span className="tabular-nums">× {m.quantity ?? 1}</span>
                    {(() => {
                      const tone = resolveStatus("confirmation", m.status ?? "");
                      return (
                        <StatusPill status={m.status ?? "unknown"} label={t(tone.labelKey)} vars={toneVars(tone.tone)} />
                      );
                    })()}
                  </li>
                ))}
              </ul>
            </div>
          );
        }}
        columns={[
          // The selection lives in the DOM as a plain checkbox, which is what
          // HTML already has for choosing several rows. It keeps this table a
          // SERVER component — the filter, the scope and the page all stay in
          // the query (PERF-02) — and there is no second copy of what is ticked
          // to drift from what is on screen.
          ...(mayWrite
            ? [
                {
                  id: "select",
                  header: "",
                  cell: (o: (typeof orders)[number]) => (
                    <input
                      type="checkbox"
                      name="orderId"
                      value={o.id}
                      aria-label={o.reference ?? o.id}
                      className="h-4 w-4 rounded border-input"
                    />
                  ),
                },
              ]
            : []),
          {
            id: "reference",
            header: t("erp.orders.reference"),
            // The order book's default ordering is by arrival, so this is the
            // column that carries it.
            sortKey: sortKeyOf("createdAt"),
            width: "11rem",
            /* LP.8 / N10, N21 — THE ROW SAYS WHAT KIND OF ORDER THIS IS.
             *
             * The measured density gap was 8 facts against 14, and this column
             * carries four of the six that were missing: the type (a draft and
             * an abandoned cart are not orders somebody agreed to), the fake
             * flag, the overdue tag and the note. Each is a decision an
             * operator makes from the LIST — the point of the legacy row is
             * that you do not open an order to find out whether to call it. */
            cell: (o) => {
              const facts = orderRowFacts(o, alertMinutes);
              const note = notes.get(o.id);
              return (
                <div className="min-w-[9rem]">
                  <Link
                    href={`/console/erp/orders/${o.id}`}
                    className="font-mono text-xs underline-offset-2 hover:underline"
                    dir="ltr"
                  >
                    {/* The number a customer reads back over the phone
                        (D-05.3). Falls back to nothing rather than showing a
                        cuid, which would be worse than an empty cell. */}
                    {o.reference ?? "—"}
                  </Link>
                  {/* FO.2 — how many identical orders this entry stands for. */}
                  {(() => {
                    const group = o.repeatGroupId ? repeats.get(o.repeatGroupId) : undefined;
                    return group && group.length > 1 ? (
                      <span
                        data-badge="repeat"
                        data-repeat-count={String(group.length)}
                        title={t("erp.orders.repeatCount", { count: String(group.length) })}
                        className="ms-1.5 inline-flex min-w-5 items-center justify-center rounded-full border border-border bg-surface-subtle px-1.5 text-[10px] font-semibold leading-4 tabular-nums"
                      >
                        {group.length}
                      </span>
                    ) : null;
                  })()}
                  <div className="mt-1">
                    {badge(
                      facts.draft ? "draft" : facts.abandoned ? "abandoned" : "normal",
                      facts.draft
                        ? t("erp.row.typeDraft")
                        : facts.abandoned
                          ? t("erp.row.typeAbandoned")
                          : t("erp.row.typeNormal"),
                      facts.draft || facts.abandoned ? "warning" : undefined,
                    )}
                    {/* LP.9 — the reason is the tooltip, like the note badge.
                        It was written by the classify route and read by
                        nothing at all until this slice. */}
                    {facts.fake && (
                      <span
                        data-badge="fake"
                        title={[o.fakeReason, o.fakeResponsible].filter(Boolean).join(" · ") || undefined}
                        className="me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
                        style={toneVars("danger")}
                      >
                        {t("erp.filters.fake")}
                      </span>
                    )}
                    {/* SEC.12 — the abuse rules' badge. It NAMES the rule in
                        its tooltip, because "device" tells an agent where to
                        look next and an unexplained warning colour does not.
                        The row stays in the normal queue: hiding a flagged
                        order would make it invisible to the people actually
                        working it, which is the LB.23b failure in a costume. */}
                    {facts.review && (
                      <span
                        data-badge="review"
                        data-review-reason={facts.review}
                        title={t("erp.row.reviewWhy", { reason: facts.review })}
                        className="me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
                        style={toneVars("warning")}
                      >
                        {t("erp.row.review")}
                      </span>
                    )}
                    {facts.overdue && badge("overdue", t("erp.row.overdue"), "danger")}
                    {fakePercents.has(o.id) && (
                      <span
                        data-badge="fake-percent"
                        data-percent={String(fakePercents.get(o.id))}
                        className="me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums"
                        style={toneVars(fakePercents.get(o.id)! >= 60 ? "danger" : "warning")}
                      >
                        {t("erp.fakeOrders.percent", { percent: String(fakePercents.get(o.id)) })}
                      </span>
                    )}
                    {flagged.has(o.id) && badge("suspicious", t("erp.row.suspicious"), "danger")}
                    {/* The note itself is the tooltip, exactly as the legacy
                        row does it — the badge says one exists, hovering says
                        what it is, and neither costs a click. */}
                    {note && (
                      <span
                        data-badge="note"
                        title={note}
                        className="me-1 inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
                      >
                        {t("erp.row.noted")}
                      </span>
                    )}
                  </div>
                  {(o.salesChannelName || o.platform || o.brand) && (
                    <div
                      data-testid="row-channel"
                      className="mt-1 truncate text-[11px] text-muted-foreground"
                    >
                      {[o.salesChannelName, o.brand, o.platform].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  {/* Date AND time. "Today" is not a useful answer in a call
                      centre where the question is whether an order came in
                      before or after the last round of calls. */}
                  <div className="mt-1 text-[11px] text-muted-foreground" dir="ltr">
                    {formatDate(o.createdAt, locale)}
                    {" · "}
                    {o.createdAt.toISOString().slice(11, 16)}
                  </div>
                </div>
              );
            },
          },
          {
            id: "customer",
            header: t("erp.orders.customer"),
            sortKey: sortKeyOf("client"),
            cell: (o) => (
              <>
                <span className="font-medium">{o.client || "—"}</span>
                {/* A phone number is always left-to-right, even on an RTL page,
                    or the digits appear reordered. */}
                <span className="mt-0.5 block font-mono text-xs text-muted-foreground" dir="ltr">
                  {o.phone}
                </span>
              </>
            ),
          },
          {
            id: "destination",
            header: t("erp.orders.destination"),
            /* MOBILE REPRESENTATION, measured: this table is 1,075px wide and
               a 360px phone saw a third of it — with STATUS and ACTIONS, the
               two facts a triage pass runs on, off-screen. Destination,
               product and call count yield below `md`; they stay in the DOM
               (assertions and copy-paste see them) and the detail page keeps
               carrying them. Nothing is removed — only what a thumb-width
               screen leads with changes. */
            className: "hidden md:table-cell",
            cell: (o) => (
              <span className="text-muted-foreground">
                {[o.wilaya, o.commune].filter(Boolean).join(" · ") || "—"}
              </span>
            ),
          },
          {
            id: "product",
            header: t("erp.orders.product"),
            className: "hidden md:table-cell",
            cell: (o) => {
              /* PM.2 / PM.5 — the thing being sold, and whether there is any of
                 it left. The legacy shows a photograph on every order row; the
                 platform ported the column and none of the readers. The
                 catalogue is read ONCE for the page (`resolveOrderProducts`),
                 never per row — PERF-02's rule, and the same reason
                 `ORDER_LIST_SELECT` joins no call history. */
              const catalog = catalogByOrder.get(o.id);
              return (
                <div className="flex min-w-[9rem] items-start gap-2">
                  <ProductThumb src={catalog?.image} alt="" size="xs" />
                  <div className="min-w-0">
                    <span className="block truncate">{o.product || "—"}</span>
                    {o.productVariant && (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {o.productVariant}
                      </span>
                    )}
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>
                        {t("erp.orders.quantity")}: {o.quantity ?? 1}
                      </span>
                      {/* Only when it is a problem. A green pill on every row is
                          how the two that matter disappear. */}
                      {catalog && (
                        <StockChip
                          stock={catalog.stock}
                          threshold={catalog.threshold}
                          labels={stock}
                          showLabel={false}
                          onlyWhenAlert
                        />
                      )}
                    </span>
                  </div>
                </div>
              );
            },
          },
          {
            id: "total",
            header: t("erp.orders.total"),
            numeric: true,
            align: "end",
            sortKey: sortKeyOf("price"),
            /* THE BREAKDOWN, NOT ONLY THE TOTAL. A customer disputing 4,900 is
             * disputing one of three numbers, and the legacy row shows all
             * three. Rendered only where they exist: an order typed in over the
             * phone carries a flat price (N15), and printing "delivery: 0" for
             * it would state a fact nobody recorded. */
            cell: (o) => (
              <div className="min-w-[7rem]">
                <div className="font-medium">{money(o.price)}</div>
                {(o.unitPrice != null || o.shippingCost != null || o.discount != null) && (
                  <dl
                    data-testid="row-breakdown"
                    className="mt-0.5 space-y-0.5 text-[11px] text-muted-foreground"
                  >
                    {o.unitPrice != null && (
                      <div className="flex justify-between gap-2">
                        <dt>{t("erp.row.unitPrice")}</dt>
                        <dd>{money(o.subtotal ?? o.unitPrice)}</dd>
                      </div>
                    )}
                    {o.shippingCost != null && (
                      <div className="flex justify-between gap-2">
                        <dt>{t("erp.row.shipping")}</dt>
                        <dd>{money(o.shippingCost)}</dd>
                      </div>
                    )}
                    {o.discount != null && (
                      <div className="flex justify-between gap-2">
                        <dt>{t("erp.row.discount")}</dt>
                        <dd>−{money(o.discount)}</dd>
                      </div>
                    )}
                  </dl>
                )}
              </div>
            ),
          },
          {
            id: "status",
            header: t("erp.orders.status"),
            sortKey: sortKeyOf("status"),
            cell: (o) => {
              // The tone comes from @landingos/ui, so a pending order here
              // looks like the equivalent state anywhere else on the platform.
              const tone = resolveStatus("confirmation", o.status ?? "");
              return (
                <div className="min-w-[8rem]">
                  <StatusPill
                    status={o.status ?? "unknown"}
                    label={t(tone.labelKey)}
                    vars={toneVars(tone.tone)}
                  />
                  {o.deliveryStatus && (
                    <span
                      data-testid="row-delivery-status"
                      className="mt-1 block text-[11px] text-muted-foreground"
                    >
                      {o.deliveryStatus}
                    </span>
                  )}
                  {o.trackingNumber && (
                    <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground" dir="ltr">
                      {o.trackingNumber}
                    </span>
                  )}
                  {followupOverdue.has(o.id) && (
                    <span className="mt-1 block">
                      {badge("followup-overdue", t("erp.followUp.escalation"), "danger")}
                    </span>
                  )}
                </div>
              );
            },
          },
          {
            id: "calls",
            header: t("erp.orders.calls"),
            className: "hidden md:table-cell",
            numeric: true,
            align: "end",
            cell: (o) => o._count.calls,
          },
          /* LP.8 / N9 — THE INLINE CONTROLS.
           *
           * Offered only where `erp:orders:write` holds AND `mayTouchOrder`
           * does for this row (D-06.2) — the same two checks `PATCH
           * /orders/[id]` makes, in the same order. `mayTouchOrder` is
           * effectively true for every row an agent can see (`orderScope` and
           * it admit the same set) and is asked anyway: the two functions are
           * separate rules and a screen that assumes they agree is a screen
           * that breaks silently the day one of them changes. */
          ...(mayWrite
            ? [
                {
                  id: "actions",
                  header: t("erp.row.quickActions"),
                  cell: (o: (typeof orders)[number]) => (
                    <OrderRowActions
                      orderId={o.id}
                      errors={actionErrors(t)}
                      s={rowStrings}
                      status={o.status ?? "pending"}
                      statuses={statusChoices}
                      agentUserId={o.agentUserId ?? ""}
                      members={managesBook ? memberOptions : undefined}
                      carrierCode={o.carrierCode ?? ""}
                      carriers={managesBook ? carrierOptions : undefined}
                      express={Boolean(o.expressDelivery)}
                      mayWrite={mayTouchOrder(session, o)}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
  );

  const pager = (
    <Pager
      basePath="/console/erp/orders"
      params={params}
      info={{ page, pageSize: PAGE_SIZE, total }}
      s={pagerStrings(t)}
      testId="erp-orders-pager"
    />
  );

  /* UI.15 — the four write panels move ABOVE the header's fold, into the
   * header's own action row, and the reading surface starts at the filters.
   *
   * They were rendered in sequence between the title and the table, so a
   * manager opening the busiest screen in the building scrolled past four
   * collapsed write surfaces to reach the data. Every one of them still renders
   * its contents in the DOM (D-06.4) and is still gated on exactly the
   * permission its route checks (D-06.2) — what changed is where they sit. */
  const writePanels = mayWrite && (
    <div className="space-y-3">
      {/* `erp:orders:write` is what POST /api/erp/orders checks, so it is what
          decides whether the panel exists (D-06.2). An agent may take an order
          too — the route accepts one from them; only naming the assignee is a
          manager's call, which is why `members` is conditional and the panel is
          not. */}
      <OrderCreatePanel
        errors={actionErrors(t)}
        s={orderCreateStrings(t)}
        statuses={statusChoices}
        members={managesBook ? memberOptions : undefined}
        carriers={carrierOptions}
      />

      {/* LP.19 / R17 — how a new tenant's history arrives. Beside the create
          panel because both are "an order that did not come from a customer
          pressing buy", and gated on the same `erp:orders:write`. */}
      <CsvImportPanel
        endpoint="/api/erp/orders/import"
        errors={actionErrors(t)}
        s={importStrings(t, "orders")}
        testId="erp-order-import"
      />
    </div>
  );

  return (
    <>
      <PageBody>
      <PageHeader
        title={t("erp.orders.title")}
        description={
          managesBook ? t("erp.overview.wholeBook") : t("erp.overview.myQueue")
        }
      />

      {writePanels}

      <div className="space-y-3">
        <FilterBar
          basePath="/console/erp/orders"
          params={params}
          fields={fields}
          s={filterStrings(t)}
          testId="erp-orders-filters"
        />

        {/* Below the bar and above the table, because the file it produces IS
            the filtered list — the legacy's separate Export screen could only
            ever export "all confirmed" and never what an operator had narrowed
            to. */}
        <OrderExportPanel
          params={params}
          s={orderExportStrings(t)}
          confirmedCount={confirmedCount}
          filteredTotal={total}
          maySeeAgentReport={can(session.auth!, "erp:agents:manage")}
        />

        <ListFrame pager={pager} density={densityStrings(t)}>
          {mayWrite ? (
            <OrderBulkBar
              errors={actionErrors(t)}
              s={bulkStrings}
              statuses={statusChoices}
              members={memberOptions}
              managesBook={managesBook}
              followupMembers={followupOptions}
              carriers={managesBook ? carrierOptions : []}
              // `erp:shipments:write` is what `POST /orders/[id]/shipment`
              // checks and what the bulk route checks for both booking actions
              // (D-06.2).
              mayBook={can(session.auth!, "erp:shipments:write")}
              bookLimit={BULK_BOOK_LIMIT}
            >
              {table}
            </OrderBulkBar>
          ) : (
            table
          )}
        </ListFrame>
      </div>
      </PageBody>
    </>
  );
}
