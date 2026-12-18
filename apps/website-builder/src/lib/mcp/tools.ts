import { createHmac, randomBytes } from "node:crypto";

import { ToolInputError, type McpTool } from "./protocol.ts";
import {
  analyticsComparison,
  analyticsRange,
  conversionRate,
  percentDelta,
  previousWindow,
  storefrontAnalytics,
  type AnalyticsRange,
} from "../builder/analytics.ts";
import { buildInsightSummary } from "../builder/insight-summary.ts";
import { adSpendPanel, campaignNameKey, campaignCostPerOrder, spendDateWindow } from "../builder/ad-spend-panel.ts";

/* =============================================================================
 * MCP.1 — the LandingOS tools Claude can call. READ-ONLY, every one.
 *
 * REUSE OVER RE-DERIVATION. Traffic numbers come from `storefrontAnalytics`,
 * the page funnel from `buildInsightSummary` and spend from `adSpendPanel`:
 * the SAME functions the Traffic screen and the Analyze button call. Claude
 * therefore sees exactly the figures the merchant sees, and a fix to one is a
 * fix to both. Only the order breakdowns are new queries, because no screen
 * aggregates orders this way yet.
 *
 * THE PRIVACY LINE. Customer names, street addresses, raw phone numbers and
 * device/IP markers never leave this module. Orders carry wilaya, baladia, a
 * masked phone and repeat COUNTS — enough to spot a fake-order pattern
 * without handing a third party anyone's identity.
 *
 * ISOLATION is the platform's, not ours: every query runs inside
 * `ctx.read(tenantId, …)`, which the transports implement with `withTenant`
 * (RLS binds the tenant) plus `SET TRANSACTION READ ONLY` (the database
 * refuses any write, whatever a tool's code says).
 * ========================================================================== */

export interface McpStore {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly currency: string;
  readonly timezone: string;
}

export interface LandingosMcpCtx {
  /** The stores this connection may read. Never empty. */
  readonly stores: ReadonlyArray<McpStore>;
  /** Run `work` against ONE store's data, read-only. */
  readonly read: <T>(tenantId: string, work: (db: any) => Promise<T>) => Promise<T>;
  /** Injectable clock for the suite. */
  readonly now?: () => Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const ORDER_PERIODS = ["today", "yesterday", "3d", "week", "month", "90d", "custom"] as const;
const TRAFFIC_PERIODS = ["today", "yesterday", "3d", "week", "month", "custom"] as const;
const PAGE_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

/* ---------------------------------------------------------------------------
 * Shared argument schemas
 * ------------------------------------------------------------------------- */

const storeArg = {
  type: "string",
  description: "Store slug from list_stores. Optional when the connection can only see one store.",
};
const fromArg = { type: "string", description: "First day, YYYY-MM-DD. Only with period=custom." };
const toArg = { type: "string", description: "Last day (inclusive), YYYY-MM-DD. Only with period=custom." };
const pageArg = { type: "string", description: "Landing page id, slug or exact title (from list_pages)." };

/* ---------------------------------------------------------------------------
 * Argument helpers
 * ------------------------------------------------------------------------- */

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export function resolveStore(ctx: LandingosMcpCtx, arg: unknown): McpStore {
  const wanted = str(arg);
  if (!wanted) {
    if (ctx.stores.length === 1) return ctx.stores[0]!;
    throw new ToolInputError(
      `Several stores are available; pass "store" as one of: ${ctx.stores.map((s) => s.slug).join(", ")}.`,
    );
  }
  const hit = ctx.stores.find((s) => s.slug === wanted || s.id === wanted || s.name === wanted);
  if (!hit) {
    throw new ToolInputError(
      `No store "${wanted}" on this connection. Available: ${ctx.stores.map((s) => s.slug).join(", ")}.`,
    );
  }
  return hit;
}

/** Traffic windows: the Traffic screen's own vocabulary, including its
 * 30-day clamp (raw visits are pruned after 30 days). */
function trafficRange(args: Record<string, unknown>, now: Date): AnalyticsRange {
  const period = str(args.period) ?? "week";
  if (!(TRAFFIC_PERIODS as readonly string[]).includes(period)) {
    throw new ToolInputError(`period must be one of ${TRAFFIC_PERIODS.join(", ")}.`);
  }
  return analyticsRange({ range: period, from: str(args.from), to: str(args.to) }, now);
}

const parseDay = (value: string | undefined): Date | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(y!, m! - 1, d!);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Order and spend windows: orders are never pruned, so these may reach a
 * year back — the traffic clamp would hide history that exists. */
export function longRange(args: Record<string, unknown>, now: Date): AnalyticsRange {
  const period = str(args.period) ?? "week";
  if (!(ORDER_PERIODS as readonly string[]).includes(period)) {
    throw new ToolInputError(`period must be one of ${ORDER_PERIODS.join(", ")}.`);
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "90d") {
    // Calendar arithmetic, not 89 x 24h: a 90-day window crosses a DST change
    // in any zone that has one, and the hour would land the start mid-day.
    const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89);
    return { period: "custom", days: 90, since, until: new Date(now.getTime() + 1) };
  }
  if (period === "custom") {
    const a = parseDay(str(args.from));
    const b = parseDay(str(args.to));
    if (!a || !b) throw new ToolInputError("period=custom needs from and to as YYYY-MM-DD.");
    const since = a <= b ? a : b;
    const last = a <= b ? b : a;
    const until = new Date(last.getTime() + DAY_MS);
    const days = Math.round((until.getTime() - since.getTime()) / DAY_MS);
    if (days > 366) throw new ToolInputError("A custom window may span at most 366 days.");
    return { period: "custom", days, since, until };
  }
  return analyticsRange({ range: period }, now);
}

const windowOf = (r: AnalyticsRange) => ({
  period: r.period,
  days: r.days,
  since: r.since,
  // `until` is exclusive; an open window ends "now".
  until: r.until,
});

async function resolvePage(db: any, arg: unknown) {
  const wanted = str(arg);
  if (!wanted) throw new ToolInputError('Pass "page" (id, slug or exact title from list_pages).');
  const page =
    (await db.landingPage.findFirst({ where: { id: wanted } })) ??
    (await db.landingPage.findFirst({ where: { slug: wanted } })) ??
    (await db.landingPage.findFirst({ where: { title: wanted } }));
  if (!page) throw new ToolInputError(`No landing page "${wanted}" in this store. Call list_pages for ids.`);
  return page as { id: string; title: string; slug: string };
}

/** "0551234567" → "05••••••67". Enough to tell two numbers apart in a list,
 * not enough to call anyone. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 4) return "•".repeat(digits.length);
  return digits.slice(0, 2) + "•".repeat(digits.length - 4) + digits.slice(-2);
}

/** "2026-10-17 21:14:05" — wall-clock time in the store's zone. Orders are
 * shown to the model in the merchant's time, never as bare UTC (a model
 * reading "…T20:14:05Z" tends to drop the Z and call it local). */
export function localTime(at: Date, timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Per-process secret: the anonymous ids below are stable for as long as this
 * server runs (one Claude conversation, typically) and meaningless after. A
 * plain hash would not do — Algerian mobile numbers are few enough to
 * brute-force a SHA in seconds; an HMAC under a key that never leaves the
 * process cannot be reversed. */
const ANON_KEY = randomBytes(32);

/** "P-3f9a1c0e": same phone (or device) in the same store ⇒ same label, so
 * repeat customers can be grouped without the number. The store id is mixed
 * in, so one customer cannot be linked across stores. */
export function anonymousId(
  kind: "phone" | "device",
  storeId: string,
  value: string | null | undefined,
  key: Buffer = ANON_KEY,
): string | null {
  if (!value) return null;
  const h = createHmac("sha256", key).update(`${kind}\0${storeId}\0${value}`).digest("hex").slice(0, 8);
  return `${kind === "phone" ? "P" : "D"}-${h}`;
}

const pct = (num: number, den: number): number | null => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);
const round1 = (n: number | null): number | null => (n === null ? null : Math.round(n * 10) / 10);

/* ---------------------------------------------------------------------------
 * The tools
 * ------------------------------------------------------------------------- */

const listStores: McpTool<LandingosMcpCtx> = {
  name: "list_stores",
  title: "List stores",
  description:
    "The stores (tenants) this connection can read, with their currency, time zone, brands and how many landing pages each has by status. Call this first.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  run: async (_args, ctx) => {
    const out: unknown[] = [];
    for (const store of ctx.stores) {
      const detail = await ctx.read(store.id, async (db) => {
        const byStatus = await db.landingPage.groupBy({ by: ["status"], _count: { _all: true } });
        const brands = await db.brand.findMany({ select: { name: true, slug: true, isVisible: true }, orderBy: { name: "asc" } });
        return {
          pagesByStatus: Object.fromEntries(byStatus.map((g: any) => [g.status, g._count._all])),
          brands,
        };
      });
      out.push({ slug: store.slug, name: store.name, currency: store.currency, timezone: store.timezone, ...detail });
    }
    return { stores: out };
  },
};

const listPages: McpTool<LandingosMcpCtx> = {
  name: "list_pages",
  title: "List landing pages",
  description:
    "A store's landing pages (one page = one cash-on-delivery product): id, slug, title, status, price and old price, brand, category, and how many variants, FAQs, reviews and images each has. Newest-edited first.",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      status: { type: "string", enum: [...PAGE_STATUSES], description: "Optional filter." },
    },
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    return ctx.read(store.id, async (db) => {
      const status = str(args.status)?.toUpperCase();
      if (status && !PAGE_STATUSES.includes(status as never)) {
        throw new ToolInputError(`status must be one of ${PAGE_STATUSES.join(", ")}.`);
      }
      const pages = await db.landingPage.findMany({
        where: status ? { status } : {},
        orderBy: { updatedAt: "desc" },
        take: 200,
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          published: true,
          price: true,
          oldPrice: true,
          currency: true,
          createdAt: true,
          updatedAt: true,
          brand: { select: { name: true } },
          category: { select: { name: true } },
          _count: { select: { variants: true, faqs: true, reviews: true, media: true } },
        },
      });
      return {
        store: store.slug,
        count: pages.length,
        pages: pages.map((p: any) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          status: p.status,
          published: p.published,
          price: p.price,
          oldPrice: p.oldPrice,
          currency: p.currency,
          brand: p.brand?.name ?? null,
          category: p.category?.name ?? null,
          counts: p._count,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        })),
      };
    });
  },
};

const trafficReport: McpTool<LandingosMcpCtx> = {
  name: "traffic_report",
  title: "Traffic report",
  description:
    "The Traffic screen's numbers for a window: views, unique and returning visitors, orders and conversion, with the change against the previous window of the same length; per page, per source channel and per ad campaign/ad (utm_campaign / utm_content) views and orders; in-page behaviour per page (saw the form, scroll depth, FAQ, gallery and variant use, sticky-buy and WhatsApp clicks, active time); abandoned-checkout drafts; and which FAQ questions get opened. Windows reach back 30 days at most (raw visits are pruned after that).",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      period: { type: "string", enum: [...TRAFFIC_PERIODS], default: "week" },
      from: fromArg,
      to: toArg,
    },
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    const range = trafficRange(args, ctx.now?.() ?? new Date());
    return ctx.read(store.id, async (db) => {
      const current = await storefrontAnalytics(db, range);
      const prevWindow = previousWindow(range);
      const previous = await analyticsComparison(db, prevWindow);
      const t = current.totals;
      const conv = conversionRate(t.orders, t.views);
      const prevConv = conversionRate(previous.orders, previous.views);
      return {
        store: store.slug,
        window: windowOf(range),
        totals: { ...t, conversionPct: round1(conv) },
        previousWindow: {
          since: prevWindow.since,
          until: prevWindow.until,
          ...previous,
          conversionPct: round1(prevConv),
        },
        changePct: {
          views: round1(percentDelta(t.views, previous.views)),
          orders: round1(percentDelta(t.orders, previous.orders)),
          visitors: round1(percentDelta(t.visitors, previous.visitors)),
          conversionPoints: conv !== null && prevConv !== null ? round1(conv - prevConv) : null,
        },
        byPage: current.byPage,
        byChannel: current.byChannel,
        byCampaign: current.byCampaign,
        behaviorByPage: current.behaviorByPage,
        draftsByPage: current.draftsByPage,
        faqOpensByPage: current.faqOpensByPage,
      };
    });
  },
};

const pageReport: McpTool<LandingosMcpCtx> = {
  name: "page_report",
  title: "One landing page in depth",
  description:
    "Everything about one landing page: its content (price, old price, variants with their prices, FAQ questions, feature and review counts), the funnel the Analyze button uses (views, orders, behaviour of measured visits, how often each FAQ is opened, checkout drafts started and with a phone), orders by status for the window, and the last AI analyses stored for the page with their recommendations.",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      page: pageArg,
      days: { type: "integer", minimum: 1, maximum: 30, default: 7, description: "Window in days (max 30)." },
    },
    required: ["page"],
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    const daysRaw = Number(args.days ?? 7);
    const days = Number.isInteger(daysRaw) && daysRaw >= 1 && daysRaw <= 30 ? daysRaw : 7;
    return ctx.read(store.id, async (db) => {
      const ref = await resolvePage(db, args.page);
      const page = await db.landingPage.findFirst({
        where: { id: ref.id },
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          published: true,
          price: true,
          oldPrice: true,
          currency: true,
          description: true,
          announcement: true,
          buttonText: true,
          ctaButtonText: true,
          brand: { select: { name: true } },
          category: { select: { name: true } },
          variants: { select: { name: true, value: true, extraPrice: true, price: true, compareAtPrice: true }, orderBy: { displayOrder: "asc" } },
          faqs: { select: { id: true, question: true }, orderBy: { displayOrder: "asc" } },
          _count: { select: { features: true, reviews: true, media: true } },
          updatedAt: true,
        },
      });
      const funnel = await buildInsightSummary(db, { id: page.id, title: page.title, faqs: page.faqs }, days);
      const since = new Date(Date.now() - days * DAY_MS);
      const statusGroups = await db.salesOrder.groupBy({
        by: ["status"],
        where: { landingPageId: page.id, createdAt: { gte: since } },
        _count: { _all: true },
      });
      const insights = await db.landingInsight.findMany({
        where: { landingPageId: page.id },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: { createdAt: true, windowDays: true, model: true, recommendations: true },
      });
      const { faqs, _count, brand, category, ...rest } = page;
      return {
        store: store.slug,
        page: {
          ...rest,
          brand: brand?.name ?? null,
          category: category?.name ?? null,
          faqQuestions: faqs.map((f: any) => f.question),
          counts: _count,
        },
        windowDays: days,
        funnel,
        ordersByStatus: Object.fromEntries(statusGroups.map((g: any) => [g.status, g._count._all])),
        recentAnalyses: insights,
      };
    });
  },
};

const ORDER_STATUSES = ["NEW", "CONFIRMED", "PREPARING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;

const ordersReport: McpTool<LandingosMcpCtx> = {
  name: "orders_report",
  title: "Orders report",
  description:
    "Order breakdowns for a window, optionally for one page: count and value by status, confirmation/cancellation/delivery rates, by wilaya (with each wilaya's delivered and cancelled counts), by delivery method (HOME/DESK), by traffic source, by ad campaign and ad, by page, a day-by-day series, and repeat signals (phone numbers and devices that ordered more than once — a fake-order pattern). Statuses are as set in the order list. Windows may reach back up to a year.",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      period: { type: "string", enum: [...ORDER_PERIODS], default: "week" },
      from: fromArg,
      to: toArg,
      page: { ...pageArg, description: "Optional: limit to one landing page (id, slug or exact title)." },
    },
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    const range = longRange(args, ctx.now?.() ?? new Date());
    return ctx.read(store.id, async (db) => {
      const page = str(args.page) ? await resolvePage(db, args.page) : null;
      const where: Record<string, unknown> = { createdAt: { gte: range.since, lt: range.until } };
      if (page) where.landingPageId = page.id;

      const byStatusRaw = await db.salesOrder.groupBy({
        by: ["status"],
        where,
        _count: { _all: true },
        _sum: { totalPrice: true, quantity: true },
      });
      const byStatus: Record<string, { orders: number; value: number; units: number }> = {};
      for (const s of ORDER_STATUSES) byStatus[s] = { orders: 0, value: 0, units: 0 };
      for (const g of byStatusRaw) {
        byStatus[g.status] = {
          orders: g._count._all,
          value: Number(g._sum.totalPrice ?? 0),
          units: g._sum.quantity ?? 0,
        };
      }
      const total = Object.values(byStatus).reduce((n, r) => n + r.orders, 0);
      const totalValue = Object.values(byStatus).reduce((n, r) => n + r.value, 0);
      const c = (s: string) => byStatus[s]!.orders;
      const confirmedOrLater = c("CONFIRMED") + c("PREPARING") + c("SHIPPED") + c("DELIVERED");
      const settled = c("DELIVERED") + c("CANCELLED");

      const wilayaRaw = await db.salesOrder.groupBy({ by: ["wilaya", "status"], where, _count: { _all: true } });
      const wilayas = new Map<string, { wilaya: string; orders: number; delivered: number; cancelled: number }>();
      for (const g of wilayaRaw) {
        const row = wilayas.get(g.wilaya) ?? { wilaya: g.wilaya, orders: 0, delivered: 0, cancelled: 0 };
        row.orders += g._count._all;
        if (g.status === "DELIVERED") row.delivered += g._count._all;
        if (g.status === "CANCELLED") row.cancelled += g._count._all;
        wilayas.set(g.wilaya, row);
      }

      const methodRaw = await db.salesOrder.groupBy({ by: ["shippingMethod"], where, _count: { _all: true } });
      const sourceRaw = await db.salesOrder.groupBy({ by: ["sourceChannel"], where, _count: { _all: true } });
      const campaignRaw = await db.salesOrder.groupBy({
        by: ["utmCampaign", "utmContent"],
        where: { ...where, utmCampaign: { not: null } },
        _count: { _all: true },
      });
      const pageRaw = page
        ? []
        : await db.salesOrder.groupBy({ by: ["landingPageId", "status"], where, _count: { _all: true } });
      const pageTitles = new Map<string, string>(
        pageRaw.length
          ? (
              await db.landingPage.findMany({
                where: { id: { in: [...new Set(pageRaw.map((g: any) => g.landingPageId))] } },
                select: { id: true, title: true },
              })
            ).map((p: any) => [p.id, p.title])
          : [],
      );
      const pages = new Map<string, { landingPageId: string; title: string | null; orders: number; delivered: number; cancelled: number }>();
      for (const g of pageRaw) {
        const row = pages.get(g.landingPageId) ?? {
          landingPageId: g.landingPageId,
          title: pageTitles.get(g.landingPageId) ?? null,
          orders: 0,
          delivered: 0,
          cancelled: 0,
        };
        row.orders += g._count._all;
        if (g.status === "DELIVERED") row.delivered += g._count._all;
        if (g.status === "CANCELLED") row.cancelled += g._count._all;
        pages.set(g.landingPageId, row);
      }

      // Day series in the STORE's zone, so "Tuesday" is the merchant's Tuesday.
      const pageFilter = page ? page.id : null;
      const daily = (await db.$queryRaw`
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${store.timezone}, 'YYYY-MM-DD') AS "day",
               COUNT(*)::int AS "orders",
               COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled",
               COALESCE(SUM("totalPrice"), 0)::float AS "value"
        FROM "SalesOrder"
        WHERE "createdAt" >= ${range.since} AND "createdAt" < ${range.until}
          AND (${pageFilter}::text IS NULL OR "landingPageId" = ${pageFilter})
        GROUP BY 1 ORDER BY 1
      `) as Array<{ day: string; orders: number; cancelled: number; value: number }>;

      // Repeat signals: counts only, never the phone or device itself.
      const [repeats] = (await db.$queryRaw`
        SELECT
          (SELECT COUNT(*)::int FROM (SELECT "phone" FROM "SalesOrder"
             WHERE "createdAt" >= ${range.since} AND "createdAt" < ${range.until}
               AND (${pageFilter}::text IS NULL OR "landingPageId" = ${pageFilter})
             GROUP BY "phone" HAVING COUNT(*) > 1) p) AS "phonesWithRepeats",
          (SELECT COALESCE(SUM(n), 0)::int FROM (SELECT COUNT(*) AS n FROM "SalesOrder"
             WHERE "createdAt" >= ${range.since} AND "createdAt" < ${range.until}
               AND (${pageFilter}::text IS NULL OR "landingPageId" = ${pageFilter})
             GROUP BY "phone" HAVING COUNT(*) > 1) p) AS "ordersFromRepeatPhones",
          (SELECT COUNT(*)::int FROM (SELECT "deviceToken" FROM "SalesOrder"
             WHERE "createdAt" >= ${range.since} AND "createdAt" < ${range.until}
               AND (${pageFilter}::text IS NULL OR "landingPageId" = ${pageFilter})
               AND "deviceToken" IS NOT NULL
             GROUP BY "deviceToken" HAVING COUNT(*) > 1) d) AS "devicesWithRepeats",
          (SELECT COALESCE(SUM(n), 0)::int FROM (SELECT COUNT(*) AS n FROM "SalesOrder"
             WHERE "createdAt" >= ${range.since} AND "createdAt" < ${range.until}
               AND (${pageFilter}::text IS NULL OR "landingPageId" = ${pageFilter})
               AND "deviceToken" IS NOT NULL
             GROUP BY "deviceToken" HAVING COUNT(*) > 1) d) AS "ordersFromRepeatDevices"
      `) as [Record<string, number>];

      const byCount = <T extends { orders: number }>(a: T, b: T) => b.orders - a.orders;
      return {
        store: store.slug,
        currency: store.currency,
        window: windowOf(range),
        page: page ? { id: page.id, title: page.title } : null,
        totals: {
          orders: total,
          value: totalValue,
          averageOrderValue: total > 0 ? Math.round(totalValue / total) : null,
          confirmationRatePct: pct(confirmedOrLater, total),
          cancellationRatePct: pct(c("CANCELLED"), total),
          deliveredOfSettledPct: pct(c("DELIVERED"), settled),
          stillOpen: c("NEW") + c("CONFIRMED") + c("PREPARING") + c("SHIPPED"),
        },
        byStatus,
        byWilaya: [...wilayas.values()].sort(byCount).slice(0, 58),
        byShippingMethod: Object.fromEntries(methodRaw.map((g: any) => [g.shippingMethod, g._count._all])),
        bySource: sourceRaw
          .map((g: any) => ({ source: g.sourceChannel ?? "unattributed", orders: g._count._all }))
          .sort(byCount),
        byCampaign: campaignRaw
          .map((g: any) => ({ campaign: g.utmCampaign, ad: g.utmContent ?? null, orders: g._count._all }))
          .sort(byCount)
          .slice(0, 50),
        byPage: [...pages.values()].sort(byCount),
        daily,
        repeats,
      };
    });
  },
};

const listOrders: McpTool<LandingosMcpCtx> = {
  name: "list_orders",
  title: "List orders (masked)",
  description:
    "Individual orders, newest first, with customer identity withheld: time (createdAtLocal, in the store's own time zone, named in `timezone`), status, page, wilaya and baladia, quantity, chosen variants, product/shipping/total price, delivery method, traffic source and ad campaign/ad, a masked phone (e.g. 05••••••67), anonymous phoneId/deviceId labels, and how many orders that same phone and that same device placed in total. To group repeat customers use phoneId/deviceId, never the masked phone: two different numbers can share a mask. The labels are only comparable within this connection. Use it to inspect patterns the reports point at.",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      period: { type: "string", enum: [...ORDER_PERIODS], default: "week" },
      from: fromArg,
      to: toArg,
      status: { type: "string", enum: [...ORDER_STATUSES] },
      page: { ...pageArg, description: "Optional: only this landing page." },
      wilaya: { type: "string", description: "Optional: only this wilaya (name as stored)." },
      limit: { type: "integer", minimum: 1, maximum: 100, default: 25 },
    },
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    const range = longRange(args, ctx.now?.() ?? new Date());
    const limitRaw = Number(args.limit ?? 25);
    const limit = Number.isInteger(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 25;
    const status = str(args.status)?.toUpperCase();
    if (status && !(ORDER_STATUSES as readonly string[]).includes(status)) {
      throw new ToolInputError(`status must be one of ${ORDER_STATUSES.join(", ")}.`);
    }
    return ctx.read(store.id, async (db) => {
      const page = str(args.page) ? await resolvePage(db, args.page) : null;
      const where: Record<string, unknown> = { createdAt: { gte: range.since, lt: range.until } };
      if (page) where.landingPageId = page.id;
      if (status) where.status = status;
      if (str(args.wilaya)) where.wilaya = str(args.wilaya);
      const rows = await db.salesOrder.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          createdAt: true,
          status: true,
          phone: true,
          deviceToken: true,
          wilaya: true,
          baladia: true,
          quantity: true,
          variants: true,
          productPrice: true,
          shippingPrice: true,
          totalPrice: true,
          shippingMethod: true,
          sourceChannel: true,
          sourceDetail: true,
          utmCampaign: true,
          utmContent: true,
          landingPage: { select: { title: true } },
        },
      });
      const phones = [...new Set(rows.map((r: any) => r.phone).filter(Boolean))];
      const devices = [...new Set(rows.map((r: any) => r.deviceToken).filter(Boolean))];
      const phoneCounts = new Map<string, number>(
        phones.length
          ? (
              await db.salesOrder.groupBy({ by: ["phone"], where: { phone: { in: phones } }, _count: { _all: true } })
            ).map((g: any) => [g.phone, g._count._all])
          : [],
      );
      const deviceCounts = new Map<string, number>(
        devices.length
          ? (
              await db.salesOrder.groupBy({
                by: ["deviceToken"],
                where: { deviceToken: { in: devices } },
                _count: { _all: true },
              })
            ).map((g: any) => [g.deviceToken, g._count._all])
          : [],
      );
      return {
        store: store.slug,
        currency: store.currency,
        timezone: store.timezone,
        window: windowOf(range),
        count: rows.length,
        orders: rows.map((r: any) => ({
          ref: r.id.slice(-8),
          createdAtLocal: localTime(r.createdAt, store.timezone),
          createdAtUtc: r.createdAt,
          status: r.status,
          page: r.landingPage?.title ?? null,
          wilaya: r.wilaya,
          baladia: r.baladia,
          quantity: r.quantity,
          variants: r.variants,
          productPrice: r.productPrice,
          shippingPrice: r.shippingPrice,
          totalPrice: r.totalPrice,
          shippingMethod: r.shippingMethod,
          source: r.sourceChannel ?? "unattributed",
          sourceDetail: r.sourceDetail ?? null,
          campaign: r.utmCampaign ?? null,
          ad: r.utmContent ?? null,
          phoneMasked: maskPhone(r.phone),
          phoneId: anonymousId("phone", store.id, r.phone),
          deviceId: anonymousId("device", store.id, r.deviceToken),
          ordersFromThisPhone: r.phone ? (phoneCounts.get(r.phone) ?? 1) : null,
          ordersFromThisDevice: r.deviceToken ? (deviceCounts.get(r.deviceToken) ?? 1) : null,
        })),
      };
    });
  },
};

const adSpendReport: McpTool<LandingosMcpCtx> = {
  name: "ad_spend_report",
  title: "Ad spend report",
  description:
    "Meta ad spend for a window, from the store's connected ad account (the same panel the Traffic screen shows): total spend in the AD ACCOUNT's currency, impressions, clicks, link clicks, CTR, CPC, CPM, reach and frequency, Meta-reported purchases and ROAS, cost per store order, spend per campaign joined to the store's own orders for that campaign (via utm_campaign), and a day-by-day spend series. Spend is NOT converted to the store currency.",
  inputSchema: {
    type: "object",
    properties: {
      store: storeArg,
      period: { type: "string", enum: [...ORDER_PERIODS], default: "week" },
      from: fromArg,
      to: toArg,
    },
    additionalProperties: false,
  },
  run: async (args, ctx) => {
    const store = resolveStore(ctx, args.store);
    const range = longRange(args, ctx.now?.() ?? new Date());
    return ctx.read(store.id, async (db) => {
      const panel = await adSpendPanel(db, range, store.currency);
      if (panel.state !== "ready") {
        return { store: store.slug, window: windowOf(range), spend: panel };
      }
      const dates = spendDateWindow(range);
      const daily = await db.adSpendDaily.findMany({
        where: { adAccountId: panel.adAccountId, date: dates },
        orderBy: { date: "asc" },
        select: { date: true, spend: true, impressions: true, clicks: true, linkClicks: true, metaPurchases: true },
      });
      const orderByCampaign = await db.salesOrder.groupBy({
        by: ["utmCampaign"],
        where: { createdAt: { gte: range.since, lt: range.until }, utmCampaign: { not: null } },
        _count: { _all: true },
      });
      const ordersByKey = new Map<string, number>();
      for (const g of orderByCampaign) {
        const key = campaignNameKey(g.utmCampaign);
        ordersByKey.set(key, (ordersByKey.get(key) ?? 0) + g._count._all);
      }
      const { spendByCampaignName, campaigns, ...summary } = panel;
      return {
        store: store.slug,
        window: windowOf(range),
        spend: {
          ...summary,
          campaigns: campaigns.map((cmp) => {
            const orders = ordersByKey.get(campaignNameKey(cmp.name)) ?? 0;
            return { ...cmp, storeOrders: orders, costPerStoreOrder: campaignCostPerOrder(cmp.spend, orders) };
          }),
        },
        daily: daily.map((d: any) => ({
          day: d.date.toISOString().slice(0, 10),
          spend: d.spend,
          impressions: d.impressions,
          clicks: d.clicks,
          linkClicks: d.linkClicks,
          metaPurchases: d.metaPurchases,
        })),
      };
    });
  },
};

export const LANDINGOS_TOOLS: ReadonlyArray<McpTool<LandingosMcpCtx>> = [
  listStores,
  listPages,
  trafficReport,
  pageReport,
  ordersReport,
  listOrders,
  adSpendReport,
];
