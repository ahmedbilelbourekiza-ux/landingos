import type { TenantDb } from "@landingos/db";

/* =============================================================================
 * FO.1 — the fake-order score.
 *
 * SEC.12 (order-abuse.ts) COUNTS orders per device, connection and phone and
 * applies the merchant's limits. Those limits are untouched by this module.
 * This one answers a different question: does this device's ordering LOOK like
 * one person inventing customers?
 *
 * The behaviour it scores is identity churn on ONE device. A person faking
 * orders keeps the same phone or laptop and changes the name, the number and
 * the address each time. A real returning customer keeps them. So:
 *
 *   same device, same details        -> a normal repeat. Score 0.
 *   same device, same phone number   -> the same reachable person (a gift
 *                                       to a relative, a new address).
 *                                       Score 0. (FO.4)
 *   same device, details changed     -> points per detail that changed.
 *   same connection only             -> NOT a signal. Families and mobile
 *                                       carriers share connections; two
 *                                       devices with two phones on one
 *                                       connection are two customers.
 *
 * The connection only ADDS points when it backs up a device that is already
 * changing details — it never starts a score.
 *
 * Pure apart from `loadDevicePriors`, and with no `server-only` import, so the
 * suite can test the arithmetic without a server (the order-abuse.ts rule).
 * The phone arrives already folded by `normalizePhone` at the call site.
 * ========================================================================== */

/** At or above this, the order goes to Fake orders and its Purchase is held. */
export const FAKE_SCORE_FLAG = 50;

/** How far back a device's earlier orders are compared. */
export const FAKE_LOOKBACK_DAYS = 60;

/* FO.3 — the comparison is PER PRODUCT (per landing page). One phone ordering
 * honey for a mother in Oran and a watch for a brother in Blida is a family
 * using one phone, not a person inventing customers: orders of a DIFFERENT
 * product from the same device are never compared, so they add no points.
 * The Fake orders card still lists them — they are part of the story — but
 * they score nothing. */

/**
 * What each signal is worth. Chosen so ONE changed detail never flags on its
 * own (a second SIM, a parcel for a spouse) and two changed details do:
 *
 *   phone + name                 35 + 25       = 60  flagged
 *   phone alone, same connection 35 + 10       = 45  not flagged
 *                                (a typo in the number, fixed by reordering)
 *   phone alone, third order     35 + 10 + 10  = 55  flagged
 *   everything changed           35+25+20+10   = 90  flagged
 *
 * Name, place and street only ever add to a NEW phone: with a phone already
 * used on this device for this product the order is not scored at all (FO.4).
 */
export const FAKE_POINTS = {
  /** A phone number this device has not ordered with before. */
  phone: 35,
  /** A name this device has not ordered under before. */
  name: 25,
  /** A wilaya/commune this device has not shipped to before. */
  place: 20,
  /** Same commune, but a street address this device has not used. */
  street: 10,
  /** The same connection as an earlier order on this device. Supporting only. */
  connection: 10,
  /** Three or more orders of this product from this device. Supporting only. */
  repeat: 10,
} as const;

export type FakeSignalCode = keyof typeof FAKE_POINTS;

export interface FakeSignal {
  readonly code: FakeSignalCode;
  readonly points: number;
}

/** One order's identity, as the score compares it. */
export interface OrderIdentity {
  readonly customerName: string;
  /** Already folded by `normalizePhone`. */
  readonly phone: string;
  readonly wilaya: string;
  readonly baladia: string;
  readonly address: string;
  readonly ipHash: string | null;
}

export interface FakeVerdict {
  readonly score: number;
  readonly signals: readonly FakeSignal[];
  readonly flagged: boolean;
}

export const NOT_SCORED: FakeVerdict = { score: 0, signals: [], flagged: false };

/* -----------------------------------------------------------------------------
 * Folding — so spelling noise is not mistaken for a new identity.
 * -------------------------------------------------------------------------- */

/** Lowercase, Arabic diacritics and tatweel removed, Latin accents removed, spaces collapsed. */
export function foldText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // Latin combining accents
    .replace(/[ً-ٰٟـ]/g, "") // Arabic harakat, dagger alif, tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** An address compared without spaces or punctuation: "12, rue X" = "12 rue x". */
const foldAddress = (value: string) => foldText(value).replace(/\s+/g, "");
const placeOf = (o: OrderIdentity) => `${foldText(o.wilaya)}|${foldText(o.baladia)}`;

/* -----------------------------------------------------------------------------
 * The score.
 * -------------------------------------------------------------------------- */

/**
 * Score this order against the device's EARLIER orders.
 *
 * Each detail counts once, as "not seen on this device before" — not "differs
 * from the last order" — so someone alternating between two numbers is not
 * re-scored for switching back, and a real customer correcting a typo once is
 * not scored again on every later order.
 *
 * With no earlier order there is nothing to compare: score 0. The first order
 * from a device is always treated as normal, which is also why its Purchase
 * always reaches the ad platforms.
 */
export function scoreFakeOrder(
  current: OrderIdentity,
  priors: readonly OrderIdentity[],
): FakeVerdict {
  if (priors.length === 0) return NOT_SCORED;

  const signals: FakeSignal[] = [];
  const add = (code: FakeSignalCode) => signals.push({ code, points: FAKE_POINTS[code] });

  const phones = new Set(priors.map((p) => p.phone).filter(Boolean));
  const names = new Set(priors.map((p) => foldText(p.customerName)).filter(Boolean));
  const places = new Set(priors.map(placeOf));
  const streets = new Set(priors.map((p) => `${placeOf(p)}|${foldAddress(p.address)}`));

  /* FO.4 — the same phone number is the same reachable person. Someone
   * inventing customers needs numbers that answer as those customers; a real
   * customer sending honey to a mother in Blida keeps their own number and
   * changes the name and the address. So a phone this device already ordered
   * this product with is never scored, whatever else changed. */
  if (current.phone && phones.has(current.phone)) return NOT_SCORED;

  if (current.phone && !phones.has(current.phone)) add("phone");
  if (foldText(current.customerName) && !names.has(foldText(current.customerName))) add("name");

  if (!places.has(placeOf(current))) add("place");
  else if (!streets.has(`${placeOf(current)}|${foldAddress(current.address)}`)) add("street");

  // Nothing about the person changed: a normal repeat, whatever else is true.
  if (signals.length === 0) return NOT_SCORED;

  if (current.ipHash && priors.some((p) => p.ipHash === current.ipHash)) add("connection");
  if (priors.length >= 2) add("repeat");

  const score = Math.min(100, signals.reduce((sum, s) => sum + s.points, 0));
  return { score, signals, flagged: score >= FAKE_SCORE_FLAG };
}

/* -----------------------------------------------------------------------------
 * FO.2 — the fake percentage on a card.
 * -------------------------------------------------------------------------- */

/**
 * How much of a person's identity changed across ALL their orders on one
 * device, as 0–95%. The score above decides IF an order is flagged; this says
 * HOW fake the whole card looks, so it is only shown on Fake orders cards.
 *
 * Each field counts how many NEW values it took after the first order:
 *
 *   phone     first new number 10, every further new number +35
 *   name      first new name   15, every further new name   +15
 *   location  first new wilaya/commune 15, every further +15
 *             (only the street changed, same commune: 5)
 *
 * plus a bonus for changing several fields: two fields +15, all three +55.
 * Capped at 95 — the device stayed the same, so it is never certain.
 *
 *   order 2, only the phone changed               10%
 *   order 3, yet another new phone                45%
 *   new phone + new name                          40%
 *   phone, name and location all changed          95%
 *   nothing changed                                0%
 */
export const FAKE_PERCENT_MAX = 95;

export function fakePercent(orders: readonly OrderIdentity[]): number {
  if (orders.length < 2) return 0;

  const phones = new Set<string>();
  const names = new Set<string>();
  const places = new Set<string>();
  const streets = new Set<string>();
  let newPhones = 0;
  let newNames = 0;
  let newPlaces = 0;
  let newStreets = 0;

  orders.forEach((o, i) => {
    const name = foldText(o.customerName);
    const place = placeOf(o);
    const street = `${place}|${foldAddress(o.address)}`;
    if (i > 0) {
      if (o.phone && !phones.has(o.phone)) newPhones++;
      if (name && !names.has(name)) newNames++;
      if (!places.has(place)) newPlaces++;
      else if (!streets.has(street)) newStreets++;
    }
    if (o.phone) phones.add(o.phone);
    if (name) names.add(name);
    places.add(place);
    streets.add(street);
  });

  const phonePts = newPhones ? 10 + 35 * (newPhones - 1) : 0;
  const namePts = newNames ? 15 + 15 * (newNames - 1) : 0;
  const locationPts = newPlaces ? 15 + 15 * (newPlaces - 1) : newStreets ? 5 : 0;

  const changedFields = [phonePts, namePts, locationPts].filter((p) => p > 0).length;
  if (changedFields === 0) return 0;
  const bonus = changedFields === 3 ? 55 : changedFields === 2 ? 15 : 0;

  return Math.min(FAKE_PERCENT_MAX, phonePts + namePts + locationPts + bonus);
}

/** Is this stored score on the Fake orders side of the line? */
export function isFlaggedScore(score: number | null | undefined): boolean {
  return typeof score === "number" && score >= FAKE_SCORE_FLAG;
}

/** Read stored signals back, dropping anything this version does not know. */
export function signalsFrom(value: unknown): FakeSignal[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (s): s is FakeSignal =>
      Boolean(s) &&
      typeof s === "object" &&
      typeof (s as FakeSignal).code === "string" &&
      (s as FakeSignal).code in FAKE_POINTS &&
      typeof (s as FakeSignal).points === "number",
  );
}

/* -----------------------------------------------------------------------------
 * The one read.
 * -------------------------------------------------------------------------- */

/**
 * This device's earlier orders OF THE SAME PRODUCT inside the look-back,
 * oldest first (FO.3: other products are never compared).
 *
 * Runs on the caller's tenant-bound client (row-level security decides what
 * "this tenant's orders" means) and rides SEC.12's existing
 * `[tenantId, deviceToken, createdAt]` index. Phones are folded by the caller's
 * `fold` so stored "0555 12 34 56" and "0555123456" compare equal.
 */
export async function loadDevicePriors(
  db: TenantDb,
  deviceToken: string,
  landingPageId: string,
  fold: (phone: string) => string,
  now: Date = new Date(),
): Promise<OrderIdentity[]> {
  const since = new Date(now.getTime() - FAKE_LOOKBACK_DAYS * 86_400_000);
  const rows: Array<{
    customerName: string;
    phone: string;
    wilaya: string;
    baladia: string;
    address: string;
    ipHash: string | null;
  }> = await (db as any).salesOrder.findMany({
    where: { deviceToken, landingPageId, createdAt: { gte: since } },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { customerName: true, phone: true, wilaya: true, baladia: true, address: true, ipHash: true },
  });
  return rows.map((r) => ({ ...r, phone: fold(r.phone) || r.phone }));
}
