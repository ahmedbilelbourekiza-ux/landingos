import Link from "next/link";

import { withTenant } from "@landingos/db";
import { can } from "@landingos/auth";
import { toneVars } from "@landingos/ui";
import { formatMoney, formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { requireProduct } from "@/lib/console/product-page";
import { actionErrors } from "@/lib/console/action-errors";
import { PageHeader, PageBody, Section } from "@/components/console/ui/primitives";
import { FakeVerdictButtons } from "@/components/console/erp/fake-verdict";
import { FakePercentBadge } from "@/components/console/erp/fake-percent-badge";
import { seesWholeBook } from "@/lib/erp/scope";
import { loadFakeCards, type FakeCard, type FakeCardOrder } from "@/lib/erp/fake-orders";
import { percentBound } from "@/lib/erp/fake-story";

export const dynamic = "force-dynamic";

type T = (key: string, vars?: Record<string, string>) => string;

/**
 * FO.1 / FO.3 — Fake orders.
 *
 * One card per device whose orders of ONE product changed name, phone or
 * address often enough to reach the score line. The card tells the device's
 * whole story, first order to last: what changed against the order before,
 * the points each change earned (or why it earned none), and whether Meta got
 * the Purchase. Orders older than the 60-day look-back are greyed out.
 *
 * Highest fake percentage first; `?min=&max=` keeps a percentage range.
 *
 * The orders stay in the normal order list and queue as well — this screen is
 * where the pattern is visible, not a place orders are hidden in. Nothing here
 * refuses or cancels anything. Whole-book only, like the verdict route.
 */
export default async function ErpFakeOrdersScreen({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { session, locale: raw, t } = await requireProduct("erp", "/console/erp/fake-orders");
  const locale = isLocale(raw) ? raw : DEFAULT_LOCALE;
  const wholeBook = seesWholeBook(session);
  const mayAnswer = wholeBook && can(session.auth!, "erp:orders:write");

  const params = await searchParams;
  const min = percentBound(params.min);
  const max = percentBound(params.max);
  const filtered = min !== null || max !== null;

  const cards = wholeBook
    ? await withTenant(session.auth!.tenantId, (db) => loadFakeCards(db, { min, max }))
    : [];

  const errors = actionErrors(t);
  const verdictStrings = {
    saving: t("common.saving"),
    real: t("erp.fakeOrders.real"),
    fake: t("erp.fakeOrders.fake"),
  };

  return (
    <PageBody>
      <PageHeader title={t("erp.fakeOrders.title")} description={t("erp.fakeOrders.intro")} />

      {wholeBook ? (
        <form
          method="get"
          className="flex flex-wrap items-end gap-2 text-sm"
          data-testid="fake-filter"
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("erp.fakeOrders.filter.min")}</span>
            <input
              type="number" name="min" min={0} max={100} defaultValue={min ?? ""}
              className="w-24 rounded-md border border-border bg-background px-2 py-1 tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t("erp.fakeOrders.filter.max")}</span>
            <input
              type="number" name="max" min={0} max={100} defaultValue={max ?? ""}
              className="w-24 rounded-md border border-border bg-background px-2 py-1 tabular-nums"
            />
          </label>
          <button type="submit" className="rounded-md border border-border px-3 py-1">
            {t("erp.fakeOrders.filter.apply")}
          </button>
          {filtered ? (
            <Link href="/console/erp/fake-orders" className="px-1 py-1 text-xs underline-offset-2 hover:underline">
              {t("erp.fakeOrders.filter.clear")}
            </Link>
          ) : null}
          <span className="ms-auto text-xs text-muted-foreground">{t("erp.fakeOrders.filter.sorted")}</span>
        </form>
      ) : null}

      {!wholeBook ? (
        <p className="text-sm text-muted-foreground" data-testid="fake-orders-managers-only">
          {t("erp.fakeOrders.managersOnly")}
        </p>
      ) : cards.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="fake-orders-none">
          {filtered ? t("erp.fakeOrders.filter.none") : t("erp.fakeOrders.none")}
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
                <FakePercentBadge
                  percent={card.percent}
                  label={t("erp.fakeOrders.percent", { percent: String(card.percent) })}
                />
                <span className="text-xs font-normal text-muted-foreground tabular-nums" data-testid="fake-score">
                  {t("erp.fakeOrders.score", { score: String(card.score) })}
                </span>
                <span>{t("erp.fakeOrders.ordersFromDevice", { count: String(card.orders.length) })}</span>
              </span>
            }
            description={
              <span className="mt-1 flex flex-col gap-1.5">
                <span className="flex flex-wrap gap-1.5" data-testid="fake-reasons">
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
                {card.windowStart ? (
                  <span className="text-xs text-muted-foreground" data-testid="fake-window">
                    {t("erp.fakeOrders.story.window", { date: formatDate(card.windowStart, locale) })}
                  </span>
                ) : null}
              </span>
            }
            actions={
              mayAnswer ? (
                <FakeVerdictButtons deviceToken={card.deviceToken} errors={errors} s={verdictStrings} />
              ) : undefined
            }
          >
            <Timeline card={card} t={t} locale={locale} />
          </Section>
        ))
      )}
    </PageBody>
  );
}

function Timeline({ card, t, locale }: { card: FakeCard; t: T; locale: Parameters<typeof formatDate>[1] }) {
  return (
    <ol className="divide-y divide-border" data-testid="fake-timeline">
      {card.orders.map((o) => (
        <li
          key={o.salesOrderId}
          className={`flex flex-col gap-2 px-4 py-3 ${o.outsideWindow ? "opacity-50" : ""}`}
          data-testid="fake-entry"
          data-n={String(o.n)}
          data-outside={o.outsideWindow ? "true" : "false"}
          data-entry-percent={String(o.percent)}
        >
          <Header o={o} t={t} locale={locale} />
          {o.n === 1 ? <Identity o={o} t={t} /> : <Changes o={o} t={t} />}
          <Footer o={o} t={t} />
        </li>
      ))}
    </ol>
  );
}

function Header({ o, t, locale }: { o: FakeCardOrder; t: T; locale: Parameters<typeof formatDate>[1] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="tabular-nums font-semibold text-muted-foreground">#{o.n}</span>
      <span className="whitespace-nowrap text-xs">{formatDate(o.createdAt, locale)}</span>
      <span className="font-medium" data-testid="fake-entry-product">{o.productTitle}</span>
      <span className="tabular-nums text-xs text-muted-foreground">{formatMoney(o.totalPrice, locale)}</span>
      {o.outsideWindow ? (
        <span
          className="inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
          style={toneVars("neutral")}
          data-testid="fake-outside"
        >
          {t("erp.fakeOrders.story.outside")}
        </span>
      ) : null}
      <span className="ms-auto flex items-center gap-2">
        {o.percent > 0 ? (
          <span className="text-xs tabular-nums text-muted-foreground">
            {t("erp.fakeOrders.story.orderPercent", { percent: String(o.percent) })}
          </span>
        ) : null}
        <span
          data-held={o.meta === "sent" ? "false" : "true"}
          data-meta={o.meta}
          className="inline-block rounded-full border px-1.5 py-0.5 text-[10px] leading-none"
          style={toneVars(o.meta === "sent" ? "neutral" : "warning")}
        >
          {t(`erp.fakeOrders.story.meta.${o.meta}`)}
        </span>
      </span>
    </div>
  );
}

/** The first order: who it was, in full. */
function Identity({ o, t }: { o: FakeCardOrder; t: T }) {
  return (
    <div className="text-xs">
      <span className="text-muted-foreground">{t("erp.fakeOrders.story.first")}: </span>
      <span className="font-medium">{o.customerName}</span>
      {" · "}
      <span className="font-mono" dir="ltr">{o.phone}</span>
      {" · "}
      {o.wilaya} · {o.baladia}
      <span className="block text-muted-foreground">{o.address}</span>
    </div>
  );
}

function Changes({ o, t }: { o: FakeCardOrder; t: T }) {
  if (o.changes.length === 0) {
    return <p className="text-xs text-muted-foreground">{t("erp.fakeOrders.story.unchanged")}</p>;
  }
  return (
    <ul className="flex flex-col gap-1 text-xs" data-testid="fake-changes">
      {o.changes.map((c) => (
        <li key={c.field} className="flex flex-wrap items-baseline gap-x-2" data-change={c.field} data-points={String(c.points)}>
          <span className="w-20 shrink-0 text-muted-foreground">{t(`erp.fakeOrders.story.field.${c.field}`)}</span>
          <span className={c.field === "phone" ? "font-mono" : ""} dir="auto">
            <span className="text-muted-foreground line-through">{c.from || "—"}</span>
            {" → "}
            <span className="font-medium">{c.to || "—"}</span>
          </span>
          {c.points > 0 ? (
            <span className="tabular-nums font-semibold" style={toneVars("danger")} dir="ltr">+{c.points}</span>
          ) : (
            <span className="text-muted-foreground">({t(`erp.fakeOrders.story.note.${c.note}`)})</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Footer({ o, t }: { o: FakeCardOrder; t: T }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {o.extras.length ? (
        <span className="flex flex-wrap items-center gap-1.5" data-testid="fake-extras">
          {t("erp.fakeOrders.story.extra")}:
          {o.extras.map((s) => (
            <span key={s.code} className="rounded-md border border-border px-1.5 py-0.5">
              {t(`erp.fakeOrders.signal.${s.code}`)} <span dir="ltr">+{s.points}</span>
            </span>
          ))}
        </span>
      ) : null}
      {o.score !== null ? (
        <span className="tabular-nums">{t("erp.fakeOrders.story.score", { score: String(o.score) })}</span>
      ) : null}
      {o.n > 1 ? (
        <span data-testid="fake-compared">
          {o.comparedWith.length
            ? t("erp.fakeOrders.story.compared", { list: o.comparedWith.map((n) => `#${n}`).join(", ") })
            : t("erp.fakeOrders.story.notCompared")}
        </span>
      ) : null}
      {o.connection ? <span>{t("erp.fakeOrders.col.connection")} {o.connection}</span> : null}
      {o.fulfilmentId ? (
        <Link
          href={`/console/erp/orders/${o.fulfilmentId}`}
          className="ms-auto font-mono underline-offset-2 hover:underline"
          dir="ltr"
        >
          {o.reference ?? t("erp.fakeOrders.story.open")}
        </Link>
      ) : null}
    </div>
  );
}
