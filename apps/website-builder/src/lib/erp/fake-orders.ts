import type { TenantDb } from "@landingos/db";

import { normalizePhone } from "./phone";
import {
  FAKE_LOOKBACK_DAYS,
  FAKE_SCORE_FLAG,
  isFlaggedScore,
  signalsFrom,
  type FakeSignal,
  type FakeSignalCode,
} from "./fake-score";
import {
  buildStory,
  inPercentRange,
  orderPercent,
  type StoryEntry,
  type StoryOrderInput,
} from "./fake-story";

/* =============================================================================
 * FO.1 — the Fake orders screen's data: one card per device.
 *
 * A card opens when an order from a device scores at or above the line and
 * nobody has answered it yet. It shows EVERY order that device placed, first
 * to last — including the first one, which scored nothing and was reported to
 * the ad platforms normally — because the comparison is the evidence: "order 1
 * was Ahmed in Oran, order 2 was Karim in Blida, same phone".
 *
 * The card closes when someone answers it ("real" or "fake"), which is written
 * onto every order from that device. A later flagged order from the same
 * device opens it again.
 *
 * FO.3 — each card is told as a story (fake-story.ts): every order with what
 * changed against the one before, the points behind each change, and whether
 * Meta got the Purchase. Cards are sorted by fake percentage, highest first.
 *
 * The connection is shown as a LETTER per card (A, B, …), never as the hash:
 * the hash is meaningless to a person, and "orders 1 and 3 share a
 * connection" is all anyone needs to read off it.
 * ========================================================================== */

/** One order on a card: its place in the device's story (FO.3). */
export type FakeCardOrder = StoryEntry;

export interface FakeCard {
  readonly deviceToken: string;
  readonly score: number;
  /** FO.2/FO.3 — the highest fake percentage any of the device's orders reached, 0–95. */
  readonly percent: number;
  /** The strongest version of each reason across the device's flagged orders. */
  readonly signals: readonly FakeSignal[];
  readonly orders: readonly FakeCardOrder[];
  /** Orders before this are outside the look-back and were never compared. */
  readonly windowStart: Date | null;
  readonly lastOrderAt: Date;
}

/** Cards on one screen. A burst of sabotage is a handful of devices. */
const MAX_CARDS = 30;

type SaleRow = {
  id: string;
  deviceToken: string;
  landingPageId: string;
  createdAt: Date;
  customerName: string;
  phone: string;
  wilaya: string;
  baladia: string;
  address: string;
  totalPrice: unknown;
  ipHash: string | null;
  landingPage: { title: string } | null;
  fulfillment: {
    id: string;
    reference: string | null;
    status: string | null;
    fakeScore: number | null;
    fakeSignals: unknown;
    repeatGroupId: string | null;
  } | null;
};

const SALE_SELECT = {
  id: true, deviceToken: true, landingPageId: true, createdAt: true, customerName: true, phone: true,
  wilaya: true, baladia: true, address: true, totalPrice: true, ipHash: true,
  landingPage: { select: { title: true } },
  fulfillment: {
    select: { id: true, reference: true, status: true, fakeScore: true, fakeSignals: true, repeatGroupId: true },
  },
} as const;

const storyInput = (r: SaleRow): StoryOrderInput => ({
  salesOrderId: r.id,
  fulfilmentId: r.fulfillment?.id ?? null,
  reference: r.fulfillment?.reference ?? null,
  createdAt: r.createdAt,
  landingPageId: r.landingPageId,
  productTitle: r.landingPage?.title ?? "",
  customerName: r.customerName,
  phone: r.phone,
  phoneKey: normalizePhone(r.phone) || r.phone,
  wilaya: r.wilaya,
  baladia: r.baladia,
  address: r.address,
  ipHash: r.ipHash,
  totalPrice: String(r.totalPrice),
  status: r.fulfillment?.status ?? null,
  score: r.fulfillment?.fakeScore ?? null,
  signals: signalsFrom(r.fulfillment?.fakeSignals),
  repeatGroupId: r.fulfillment?.repeatGroupId ?? null,
});

/**
 * Every flagged order still waiting for an answer, grouped by device, highest
 * fake percentage first. `min`/`max` keep only cards whose percentage is in
 * that range (inclusive; null is open).
 */
export async function loadFakeCards(
  db: TenantDb,
  range: { min?: number | null; max?: number | null } = {},
): Promise<FakeCard[]> {
  const flagged: Array<{ salesOrder: { deviceToken: string | null } | null }> =
    await (db as any).fulfillmentOrder.findMany({
      where: { fakeScore: { gte: FAKE_SCORE_FLAG }, fakeReview: null },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { salesOrder: { select: { deviceToken: true } } },
    });

  const tokens: string[] = [];
  for (const row of flagged) {
    const token = row.salesOrder?.deviceToken;
    if (token && !tokens.includes(token)) tokens.push(token);
    if (tokens.length >= MAX_CARDS) break;
  }
  if (tokens.length === 0) return [];

  const sales: SaleRow[] = await (db as any).salesOrder.findMany({
    where: { deviceToken: { in: tokens } },
    orderBy: { createdAt: "asc" },
    take: 1000,
    select: SALE_SELECT,
  });

  const cards: FakeCard[] = [];
  for (const token of tokens) {
    const rows = sales.filter((s) => s.deviceToken === token);
    if (rows.length === 0) continue;

    const strongest = new Map<FakeSignalCode, FakeSignal>();
    let score = 0;
    for (const r of rows) {
      const s = r.fulfillment?.fakeScore ?? null;
      if (!isFlaggedScore(s)) continue;
      score = Math.max(score, s!);
      for (const sig of signalsFrom(r.fulfillment?.fakeSignals)) {
        const prev = strongest.get(sig.code);
        if (!prev || sig.points > prev.points) strongest.set(sig.code, sig);
      }
    }

    const story = buildStory(rows.map(storyInput));
    if (!inPercentRange(story.percent, range.min ?? null, range.max ?? null)) continue;

    cards.push({
      deviceToken: token,
      score,
      percent: story.percent,
      signals: [...strongest.values()].sort((a, b) => b.points - a.points),
      orders: story.entries,
      windowStart: story.windowStart,
      lastOrderAt: rows[rows.length - 1].createdAt,
    });
  }

  return cards.sort(
    (a, b) => b.percent - a.percent || b.lastOrderAt.getTime() - a.lastOrderAt.getTime(),
  );
}

/**
 * FO.3 — the fake percentage of each FLAGGED order among `fulfilmentIds`, for
 * the badge in the order list and on the order page. Same number as that
 * order's line on its Fake orders card: its product's orders from its device
 * in the look-back, up to and including it. Orders below the line get none.
 */
export async function loadFakePercents(
  db: TenantDb,
  fulfilmentIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (fulfilmentIds.length === 0) return out;

  const flagged: Array<{
    id: string;
    salesOrder: { id: string; deviceToken: string | null; landingPageId: string; createdAt: Date } | null;
  }> = await (db as any).fulfillmentOrder.findMany({
    where: { id: { in: [...fulfilmentIds] }, fakeScore: { gte: FAKE_SCORE_FLAG } },
    select: {
      id: true,
      salesOrder: { select: { id: true, deviceToken: true, landingPageId: true, createdAt: true } },
    },
  });
  const targets = flagged.filter((f) => f.salesOrder?.deviceToken);
  if (targets.length === 0) return out;

  const earliest = Math.min(...targets.map((f) => f.salesOrder!.createdAt.getTime()));
  const sales: SaleRow[] = await (db as any).salesOrder.findMany({
    where: {
      deviceToken: { in: [...new Set(targets.map((f) => f.salesOrder!.deviceToken!))] },
      landingPageId: { in: [...new Set(targets.map((f) => f.salesOrder!.landingPageId))] },
      createdAt: { gte: new Date(earliest - FAKE_LOOKBACK_DAYS * 86_400_000) },
    },
    orderBy: { createdAt: "asc" },
    take: 2000,
    select: SALE_SELECT,
  });

  for (const f of targets) {
    const so = f.salesOrder!;
    const rows = sales
      .filter((s) => s.deviceToken === so.deviceToken && s.landingPageId === so.landingPageId)
      .map(storyInput);
    const i = rows.findIndex((r) => r.salesOrderId === so.id);
    if (i >= 0) out.set(f.id, orderPercent(rows, i));
  }
  return out;
}

/** The two answers a card takes: "Real customer" and "Confirmed fake". */
export const FAKE_VERDICTS = ["real", "fake"] as const;
export type FakeVerdictAnswer = (typeof FAKE_VERDICTS)[number];
