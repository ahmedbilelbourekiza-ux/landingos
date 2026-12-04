import {
  FAKE_LOOKBACK_DAYS,
  FAKE_POINTS,
  fakePercent,
  foldText,
  isFlaggedScore,
  type FakeSignal,
  type OrderIdentity,
} from "./fake-score.ts";

/* =============================================================================
 * FO.3 — the story of one device, order by order.
 *
 * A Fake orders card used to be a table of every order; the reader had to spot
 * what changed and guess which change earned which points. This turns the same
 * rows into a timeline: for each order, what changed against the order just
 * before it, the points each change earned when the order was scored, why a
 * change earned nothing, and whether the Purchase reached Meta.
 *
 * Points are read back from what was STORED when the order was placed — the
 * numbers that actually decided the flag and the Meta hold — never recomputed.
 *
 * Pure: no database, no server. `loadFakeCards` feeds it.
 * ========================================================================== */

const DAY = 86_400_000;

export const STORY_FIELDS = ["phone", "name", "wilaya", "commune", "address", "product"] as const;
export type StoryField = (typeof STORY_FIELDS)[number];

/** Why a change carries the points it does. */
export type StoryNote =
  /** The score counted this change. */
  | "scored"
  /** A different product: orders of other products are never compared. */
  | "otherProduct"
  /** The first order of this product from this device — nothing to compare with. */
  | "firstOfProduct"
  /** FO.4 — the phone number was already used for this product: not scored. */
  | "samePhone"
  /** This value was already used on an earlier order of the same product. */
  | "seenBefore"
  /** The wilaya and the commune share one "new place" score, shown once. */
  | "samePlace"
  /** Not counted when this order was scored. */
  | "notCounted";

export interface StoryChange {
  readonly field: StoryField;
  readonly from: string;
  readonly to: string;
  readonly points: number;
  readonly note: StoryNote;
}

/** How this order's Purchase was treated by the ad platforms. */
export type MetaStatus = "sent" | "heldFake" | "heldRepeat";

export interface StoryOrderInput {
  readonly salesOrderId: string;
  readonly fulfilmentId: string | null;
  readonly reference: string | null;
  readonly createdAt: Date;
  readonly landingPageId: string;
  readonly productTitle: string;
  readonly customerName: string;
  /** As typed — shown to the reader. */
  readonly phone: string;
  /** Folded by `normalizePhone` — compared. */
  readonly phoneKey: string;
  readonly wilaya: string;
  readonly baladia: string;
  readonly address: string;
  readonly ipHash: string | null;
  readonly totalPrice: string;
  readonly status: string | null;
  readonly score: number | null;
  readonly signals: readonly FakeSignal[];
  readonly repeatGroupId: string | null;
}

export interface StoryEntry extends StoryOrderInput {
  /** 1-based position on the device, oldest first. */
  readonly n: number;
  /** "A", "B", … — the same letter means the same connection. */
  readonly connection: string | null;
  /** Empty for the device's first order. */
  readonly changes: readonly StoryChange[];
  /** Supporting points (connection, repeat) that are not a changed detail. */
  readonly extras: readonly FakeSignal[];
  /** Positions (`n`) of the earlier orders this one was compared with. */
  readonly comparedWith: readonly number[];
  /** Older than the look-back, counted from the device's newest order. */
  readonly outsideWindow: boolean;
  /** Fake percentage of this product's orders in the window, up to this one. */
  readonly percent: number;
  readonly meta: MetaStatus;
}

export interface Story {
  readonly entries: readonly StoryEntry[];
  /** The start of the look-back, counted from the newest order. */
  readonly windowStart: Date | null;
  /** The highest percentage any order reached. */
  readonly percent: number;
}

const placeKey = (o: StoryOrderInput) => `${foldText(o.wilaya)}|${foldText(o.baladia)}`;
const streetKey = (o: StoryOrderInput) => `${placeKey(o)}|${foldText(o.address).replace(/\s+/g, "")}`;

const identity = (o: StoryOrderInput): OrderIdentity => ({
  customerName: o.customerName,
  phone: o.phoneKey,
  wilaya: o.wilaya,
  baladia: o.baladia,
  address: o.address,
  ipHash: o.ipHash,
});

/** Same-product orders placed in the look-back before `o`, oldest first. */
function peersBefore(orders: readonly StoryOrderInput[], i: number): number[] {
  const o = orders[i];
  const since = o.createdAt.getTime() - FAKE_LOOKBACK_DAYS * DAY;
  const out: number[] = [];
  for (let j = 0; j < i; j++) {
    const p = orders[j];
    if (p.landingPageId === o.landingPageId && p.createdAt.getTime() >= since) out.push(j);
  }
  return out;
}

export function metaStatusOf(o: {
  fulfilmentId: string | null;
  score: number | null;
  repeatGroupId: string | null;
}): MetaStatus {
  if (isFlaggedScore(o.score)) return "heldFake";
  if (o.repeatGroupId && o.repeatGroupId !== o.fulfilmentId) return "heldRepeat";
  return "sent";
}

/** Fake percentage of one order: its product's orders in the window, up to it. */
export function orderPercent(orders: readonly StoryOrderInput[], i: number): number {
  const run = [...peersBefore(orders, i).map((j) => orders[j]), orders[i]];
  return fakePercent(run.map(identity));
}

/** The timeline. `orders` must be one device's orders, oldest first. */
export function buildStory(orders: readonly StoryOrderInput[]): Story {
  if (orders.length === 0) return { entries: [], windowStart: null, percent: 0 };

  const newest = orders[orders.length - 1].createdAt.getTime();
  const windowStart = new Date(newest - FAKE_LOOKBACK_DAYS * DAY);

  const letters = new Map<string, string>();
  const letterFor = (hash: string | null) => {
    if (!hash) return null;
    if (!letters.has(hash)) letters.set(hash, String.fromCharCode(65 + (letters.size % 26)));
    return letters.get(hash)!;
  };

  const entries = orders.map((o, i): StoryEntry => {
    const peers = peersBefore(orders, i);
    const pointsOf = (code: keyof typeof FAKE_POINTS) =>
      o.signals.find((s) => s.code === code)?.points ?? 0;

    const changes: StoryChange[] = [];
    if (i > 0) {
      const prev = orders[i - 1];
      const sameProduct = prev.landingPageId === o.landingPageId;
      const peerRows = peers.map((j) => orders[j]);
      /* The reason a change earned nothing, when it did. */
      const knownPhone = peerRows.some((p) => p.phoneKey === o.phoneKey);
      const why = (seen: boolean, field: StoryField): StoryNote =>
        !sameProduct && peers.length === 0
          ? "otherProduct"
          : peers.length === 0
            ? "firstOfProduct"
            : knownPhone && field !== "phone"
              ? "samePhone"
              : seen
                ? "seenBefore"
                : "notCounted";
      const push = (field: StoryField, from: string, to: string, points: number, seen: boolean) =>
        changes.push({ field, from, to, points, note: points > 0 ? "scored" : why(seen, field) });

      if (o.phoneKey !== prev.phoneKey) {
        push("phone", prev.phone, o.phone, pointsOf("phone"), peerRows.some((p) => p.phoneKey === o.phoneKey));
      }
      if (foldText(o.customerName) !== foldText(prev.customerName)) {
        const name = foldText(o.customerName);
        push("name", prev.customerName, o.customerName, pointsOf("name"),
          peerRows.some((p) => foldText(p.customerName) === name));
      }

      const place = pointsOf("place");
      const placeSeen = peerRows.some((p) => placeKey(p) === placeKey(o));
      let placeShown = false;
      if (foldText(o.wilaya) !== foldText(prev.wilaya)) {
        push("wilaya", prev.wilaya, o.wilaya, place, placeSeen);
        placeShown = place > 0;
      }
      if (foldText(o.baladia) !== foldText(prev.baladia)) {
        if (placeShown) {
          changes.push({ field: "commune", from: prev.baladia, to: o.baladia, points: 0, note: "samePlace" });
        } else {
          push("commune", prev.baladia, o.baladia, place, placeSeen);
        }
      }
      if (streetKey(o) !== streetKey(prev) && placeKey(o) === placeKey(prev)) {
        push("address", prev.address, o.address, pointsOf("street"),
          peerRows.some((p) => streetKey(p) === streetKey(o)));
      } else if (placeKey(o) !== placeKey(prev) && o.address !== prev.address) {
        /* A new place carries the address with it; its points are the place's. */
        changes.push({ field: "address", from: prev.address, to: o.address, points: 0, note: "samePlace" });
      }
      if (o.landingPageId !== prev.landingPageId) {
        changes.push({ field: "product", from: prev.productTitle, to: o.productTitle, points: 0, note: "otherProduct" });
      }
    }

    /* A change the stored score counted but the diff against the previous
     * order does not show (the value differs from an OLDER order, not the last
     * one) still has its points somewhere: as an extra line. */
    const shown = new Set(changes.filter((c) => c.points > 0).map((c) => fieldSignal(c.field)));
    const extras = o.signals.filter((s) => !shown.has(s.code));

    return {
      ...o,
      n: i + 1,
      connection: letterFor(o.ipHash),
      changes,
      extras,
      comparedWith: peers.map((j) => j + 1),
      outsideWindow: o.createdAt.getTime() < windowStart.getTime(),
      percent: orderPercent(orders, i),
      meta: metaStatusOf(o),
    };
  });

  return { entries, windowStart, percent: Math.max(0, ...entries.map((e) => e.percent)) };
}

function fieldSignal(field: StoryField): string {
  switch (field) {
    case "phone": return "phone";
    case "name": return "name";
    case "wilaya":
    case "commune": return "place";
    case "address": return "street";
    default: return "";
  }
}

/** Is `percent` inside the reader's filter? Bounds are inclusive; null is open. */
export function inPercentRange(percent: number, min: number | null, max: number | null): boolean {
  return (min === null || percent >= min) && (max === null || percent <= max);
}

/** A filter bound from a query string: 0–100, anything else is "no bound". */
export function percentBound(raw: string | string[] | undefined): number | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : null;
}
