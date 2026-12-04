import { createHash } from "crypto";

import type { TenantDb } from "@landingos/db";

import { foldText } from "./fake-score.ts";

/* =============================================================================
 * FO.2 — identical repeats: one customer placing the same order again.
 *
 * Not suspicious (the fake score gives it 0) and not removed: the order list
 * just shows them as ONE entry with a count, the newest on top and the earlier
 * ones opening out beneath it. Only the FIRST order of a group is reported to
 * the ad platforms; a repeat's Purchase is held back (server and thank-you
 * pixel), so one purchase is never counted twice.
 *
 * "Identical" means the same name, phone, wilaya, commune and street address,
 * all folded the way the fake score folds them, AND the same product with the
 * same options. Quantity is left out, so ordering 2 after ordering 1 still
 * groups. A different product is a different sale and stays its own row.
 *
 * Grouping only reaches back REPEAT_WINDOW_HOURS (FO.4: was 30 days). An
 * identical order within a day is the same purchase placed twice — a double
 * tap, a retry, an impatient second click. An identical order days later is a
 * RETURNING customer (honey finished, reordered), a real sale that must reach
 * the ad platforms and stay its own row.
 *
 * No `server-only`, and the phone arrives already folded, for the same reason
 * as fake-score.ts: the suite tests the key without a server.
 * ========================================================================== */

export const REPEAT_WINDOW_HOURS = 24;

export interface RepeatIdentity {
  readonly customerName: string;
  /** Already folded by `normalizePhone`. */
  readonly phone: string;
  readonly wilaya: string;
  readonly baladia: string;
  readonly address: string;
  readonly landingPageId: string;
  /** The chosen options, in definition order. */
  readonly variants: readonly { name: string; value: string }[];
}

/** A stable hash of everything that makes two orders "the same order". */
export function repeatKeyOf(o: RepeatIdentity): string {
  const parts = [
    foldText(o.customerName),
    o.phone.trim(),
    foldText(o.wilaya),
    foldText(o.baladia),
    foldText(o.address).replace(/\s+/g, ""),
    o.landingPageId,
    o.variants.map((v) => `${foldText(v.name)}=${foldText(v.value)}`).join(","),
  ];
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
}

/**
 * Write the key onto a just-created ERP order and, when an identical order is
 * already on the books, join it to that group as the newest member.
 *
 * Runs inside the checkout transaction, on the tenant-bound client. The
 * earlier members are collapsed in one statement; the new order is the one
 * left showing.
 */
export async function groupRepeat(
  db: TenantDb,
  fulfilmentId: string,
  key: string,
  now: Date = new Date(),
): Promise<{ groupId: string | null }> {
  const since = new Date(now.getTime() - REPEAT_WINDOW_HOURS * 3_600_000);

  const prior: { id: string; repeatGroupId: string | null } | null =
    await (db as any).fulfillmentOrder.findFirst({
      where: { repeatKey: key, id: { not: fulfilmentId }, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: { id: true, repeatGroupId: true },
    });

  if (!prior) {
    await (db as any).fulfillmentOrder.update({
      where: { id: fulfilmentId },
      data: { repeatKey: key },
    });
    return { groupId: null };
  }

  const groupId = prior.repeatGroupId ?? prior.id;
  // The prior may be the group's first member and not carry the id yet.
  await (db as any).fulfillmentOrder.update({
    where: { id: prior.id },
    data: { repeatGroupId: groupId },
  });
  await (db as any).fulfillmentOrder.updateMany({
    where: { repeatGroupId: groupId, repeatCollapsed: false },
    data: { repeatCollapsed: true },
  });
  await (db as any).fulfillmentOrder.update({
    where: { id: fulfilmentId },
    data: { repeatKey: key, repeatGroupId: groupId, repeatCollapsed: false },
  });
  return { groupId };
}
