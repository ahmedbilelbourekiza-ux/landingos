import Link from "next/link";

import { withTenant } from "@landingos/db";
import { can } from "@landingos/auth";
import { toneVars } from "@landingos/ui";
import { formatMoney, formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { requireProduct } from "@/lib/console/product-page";
import { actionErrors } from "@/lib/console/action-errors";
import { PageHeader, PageBody, Section } from "@/components/console/ui/primitives";
import { DataTable } from "@/components/console/data-table";
import { FakeVerdictButtons } from "@/components/console/erp/fake-verdict";
import { seesWholeBook } from "@/lib/erp/scope";
import { loadFakeCards, type FakeCardOrder } from "@/lib/erp/fake-orders";

export const dynamic = "force-dynamic";

/**
 * FO.1 — Fake orders.
 *
 * One card per device whose orders changed name, phone or address often enough
 * to reach the score line. Every order from that device is listed, first to
 * last, so the comparison can be read straight off the card; the reasons
 * behind the score sit above it, and the two answers beside it.
 *
 * The orders stay in the normal order list and queue as well — this screen is
 * where the pattern is visible, not a place orders are hidden in. Nothing here
 * refuses or cancels anything.
 *
 * Whole-book only, like the verdict route: a card spans every agent's queue.
 */
export default async function ErpFakeOrdersScreen() {
  const { session, locale: raw, t } = await requireProduct("erp", "/console/erp/fake-orders");
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  const wholeBook = seesWholeBook(session);
  const mayAnswer = wholeBook && can(session.auth!, "erp:orders:write");

  const cards = wholeBook
    ? await withTenant(session.auth!.tenantId, (db) => loadFakeCards(db))
    : [];

  const errors = actionErrors(t);
  const verdictStrings = {
    saving: t("common.saving"),
    real: t("erp.fakeOrders.real"),
    fake: t("erp.fakeOrders.fake"),
  };

  return (
    <PageBody>
      <PageHeader
        title={t("erp.fakeOrders.title")}
        description={t("erp.fakeOrders.intro")}
      />

      {!wholeBook ? (
        <p className="text-sm text-muted-foreground" data-testid="fake-orders-managers-only">
          {t("erp.fakeOrders.managersOnly")}
        </p>
      ) : cards.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="fake-orders-none">
          {t("erp.fakeOrders.none")}
        </p>
      ) : (
        cards.map((card) => (
          <Section
            key={card.deviceToken}
            data-testid="fake-card"
            data-device={card.deviceToken}
            flush
            title={
              <span className="flex flex-wrap items-center gap-2">
                {/* FO.2 — the percentage is the headline; the score that
                    decided the flag stays as a quieter number beside it. */}
                <span
                  className="inline-block rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums"
                  style={toneVars(card.percent >= 60 ? "danger" : "warning")}
                  data-testid="fake-percent"
                  data-percent={String(card.percent)}
                >
                  {t("erp.fakeOrders.percent", { percent: String(card.percent) })}
                </span>
                <span className="text-xs font-normal text-muted-foreground tabular-nums" data-testid="fake-score">
                  {t("erp.fakeOrders.score", { score: String(card.score) })}
                </span>
                <span>{t("erp.fakeOrders.ordersFromDevice", { count: String(card.orders.length) })}</span>
              </span>
            }
            description={
              <span className="mt-1 flex flex-wrap gap-1.5" data-testid="fake-reasons">
                {card.signals.map((sig) => (
                  <span
                    key={sig.code}
                    data-signal={sig.code}
                    className="inline-block rounded-md border border-border px-1.5 py-0.5 text-xs"
                  >
                    {t(`erp.fakeOrders.signal.${sig.code}`)}{" "}
                    <span className="tabular-nums text-muted-foreground" dir="ltr">+{sig.points}</span>
                  </span>
                ))}
              </span>
            }
            actions={
              mayAnswer ? (
                <FakeVerdictButtons deviceToken={card.deviceToken} errors={errors} s={verdictStrings} />
              ) : undefined
            }
          >
            <DataTable
              testId="fake-card-orders"
              empty=""
              rows={card.orders as FakeCardOrder[]}
              rowKey={(o) => o.salesOrderId}
              columns={[
                {
                  id: "n",
                  header: "#",
                  cell: (o) => (
                    <span className="tabular-nums text-muted-foreground">
                      {card.orders.indexOf(o) + 1}
                    </span>
                  ),
                },
                {
                  id: "date",
                  header: t("erp.fakeOrders.col.date"),
                  cell: (o) => <span className="whitespace-nowrap text-xs">{formatDate(o.createdAt, locale)}</span>,
                },
                {
                  id: "customer",
                  header: t("erp.fakeOrders.col.customer"),
                  cell: (o) => <span className="font-medium">{o.customerName}</span>,
                },
                {
                  id: "phone",
                  header: t("erp.fakeOrders.col.phone"),
                  cell: (o) => <span className="font-mono text-xs" dir="ltr">{o.phone}</span>,
                },
                {
                  id: "address",
                  header: t("erp.fakeOrders.col.address"),
                  cell: (o) => (
                    <span className="text-xs">
                      {o.wilaya} · {o.baladia}
                      <span className="block text-muted-foreground">{o.address}</span>
                    </span>
                  ),
                },
                {
                  id: "connection",
                  header: t("erp.fakeOrders.col.connection"),
                  cell: (o) => <span className="font-mono text-xs">{o.connection ?? "—"}</span>,
                },
                {
                  id: "total",
                  header: t("erp.fakeOrders.col.total"),
                  cell: (o) => <span className="tabular-nums text-xs">{formatMoney(o.totalPrice, locale)}</span>,
                },
                {
                  id: "ads",
                  header: t("erp.fakeOrders.col.ads"),
                  cell: (o) => (
                    <span
                      data-held={o.heldBack ? "true" : "false"}
                      className="inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
                      style={toneVars(o.heldBack ? "warning" : "neutral")}
                    >
                      {o.heldBack ? t("erp.fakeOrders.adsHeld") : t("erp.fakeOrders.adsSent")}
                    </span>
                  ),
                },
                {
                  id: "order",
                  header: t("erp.fakeOrders.col.order"),
                  cell: (o) =>
                    o.fulfilmentId ? (
                      <Link
                        href={`/console/erp/orders/${o.fulfilmentId}`}
                        className="font-mono text-xs underline-offset-2 hover:underline"
                        dir="ltr"
                      >
                        {o.reference ?? o.fulfilmentId}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    ),
                },
              ]}
            />
          </Section>
        ))
      )}
    </PageBody>
  );
}
