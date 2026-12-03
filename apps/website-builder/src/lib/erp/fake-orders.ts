import type { TenantDb } from "@landingos/db";

import { normalizePhone } from "./phone";
import {
  FAKE_SCORE_FLAG,
  fakePercent,
  isFlaggedScore,
  signalsFrom,
  type FakeSignal,
  type FakeSignalCode,
} from "./fake-score";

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
 * The connection is shown as a LETTER per card (A, B, …), never as the hash:
 * the hash is meaningless to a person, and "orders 1 and 3 share a
 * connection" is all anyone needs to read off it.
 * ========================================================================== */

export interface FakeCardOrder {
  readonly salesOrderId: string;
  readonly fulfilmentId: string | null;
  readonly reference: string | null;
  readonly createdAt: Date;
  readonly customerName: string;
  readonly phone: string;
  readonly wilaya: string;
  readonly baladia: string;
  readonly address: string;
  readonly totalPrice: string;
  /** "A", "B", … — the same letter means the same connection. Null if unknown. */
  readonly connection: string | null;
  readonly score: number | null;
  /** True when this order's Purchase was held back from the ad platforms. */
  readonly heldBack: boolean;
  readonly status: string | null;
}

export interface FakeCard {
  readonly deviceToken: string;
  readonly score: number;
  /** FO.2 — how much identity changed across the device's orders, 0–95. */
  readonly percent: number;
  /** The strongest version of each reason across the device's flagged orders. */
  readonly signals: readonly FakeSignal[];
  readonly orders: readonly FakeCardOrder[];
  readonly lastOrderAt: Date;
}

/** Cards on one screen, newest first. A burst of sabotage is a handful of devices. */
const MAX_CARDS = 30;

/** Every flagged order still waiting for an answer, grouped by device. */
export async function loadFakeCards(db: TenantDb): Promise<FakeCard[]> {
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

  const sales: Array<{
    id: string;
    deviceToken: string;
    createdAt: Date;
    customerName: string;
    phone: string;
    wilaya: string;
    baladia: string;
    address: string;
    totalPrice: unknown;
    ipHash: string | null;
    fulfillment: {
      id: string;
      reference: string | null;
      status: string | null;
      fakeScore: number | null;
      fakeSignals: unknown;
    } | null;
  }> = await (db as any).salesOrder.findMany({
    where: { deviceToken: { in: tokens } },
    orderBy: { createdAt: "asc" },
    take: 1000,
    select: {
      id: true, deviceToken: true, createdAt: true, customerName: true, phone: true,
      wilaya: true, baladia: true, address: true, totalPrice: true, ipHash: true,
      fulfillment: {
        select: { id: true, reference: true, status: true, fakeScore: true, fakeSignals: true },
      },
    },
  });

  const cards: FakeCard[] = [];
  for (const token of tokens) {
    const rows = sales.filter((s) => s.deviceToken === token);
    if (rows.length === 0) continue;

    const letters = new Map<string, string>();
    const letterFor = (hash: string | null) => {
      if (!hash) return null;
      if (!letters.has(hash)) letters.set(hash, String.fromCharCode(65 + (letters.size % 26)));
      return letters.get(hash)!;
    };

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

    cards.push({
      deviceToken: token,
      score,
      percent: fakePercent(
        rows.map((r) => ({
          customerName: r.customerName,
          phone: normalizePhone(r.phone) || r.phone,
          wilaya: r.wilaya,
          baladia: r.baladia,
          address: r.address,
          ipHash: r.ipHash,
        })),
      ),
      signals: [...strongest.values()].sort((a, b) => b.points - a.points),
      lastOrderAt: rows[rows.length - 1].createdAt,
      orders: rows.map((r) => ({
        salesOrderId: r.id,
        fulfilmentId: r.fulfillment?.id ?? null,
        reference: r.fulfillment?.reference ?? null,
        createdAt: r.createdAt,
        customerName: r.customerName,
        phone: r.phone,
        wilaya: r.wilaya,
        baladia: r.baladia,
        address: r.address,
        totalPrice: String(r.totalPrice),
        connection: letterFor(r.ipHash),
        score: r.fulfillment?.fakeScore ?? null,
        heldBack: isFlaggedScore(r.fulfillment?.fakeScore),
        status: r.fulfillment?.status ?? null,
      })),
    });
  }

  return cards.sort((a, b) => b.lastOrderAt.getTime() - a.lastOrderAt.getTime());
}

/** The two answers a card takes: "Real customer" and "Confirmed fake". */
export const FAKE_VERDICTS = ["real", "fake"] as const;
export type FakeVerdictAnswer = (typeof FAKE_VERDICTS)[number];
