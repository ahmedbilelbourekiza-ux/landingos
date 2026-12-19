import "server-only";

import type { TenantDb } from "@landingos/db";

import type { ServerTrackingEvent } from "@/lib/tracking/events";
import { dispatchTrackingEvent } from "@/lib/tracking/dispatch";
import {
  mergeDraftTracking,
  abandonedOrderValue,
  type PricedVariant,
} from "@/lib/tracking/draft-tracking";


/* =============================================================================
 * CAPI.3 — a confirmed abandoned cart is reported to Meta as a Purchase.
 *
 * WHY. A visitor who fills the form and leaves never reaches the thank-you
 * page, so neither the pixel nor the checkout route ever sends a Purchase for
 * them. When the call-centre rings that visitor and they say yes, the order is
 * real, but Meta never hears of it: on 18 Dec the store's one confirmed order
 * came from an abandoned form on ad L1A, and Ads Manager showed that ad set
 * with zero sales. The campaign was learning from the orders it saw and blind
 * to the one that counted.
 *
 * WHAT IT DOES NOT CHANGE. A NORMAL checkout keeps sending its Purchase at
 * form submit, with the fake-order and repeat rules (FO.1, FO.2) exactly as
 * before. Only the abandoned path, which sent nothing, now sends one, and only
 * once a human has confirmed it by phone, which is itself the fake filter.
 *
 * THE BROWSER IDENTIFIERS. The Purchase happens in the console, hours after the
 * visit, so the request that confirms it knows nothing about the visitor's
 * browser. The capture route therefore keeps `{ fbc, fbp, ip, userAgent, url }`
 * on the draft (`DraftOrder.trackingContext`), and this sends them. Meta
 * requires a user agent and a source URL for a website event; a draft captured
 * before CAPI.3 has neither, so it is logged and skipped, not sent half-blind.
 *
 * DEDUP. The event id is `abandoned-<fulfilment id>`: there is no browser twin
 * to share an id with, and a stable id means a confirm -> cancel -> confirm
 * sequence is one Purchase in Meta, not two.
 * ========================================================================== */

/** A Purchase decided inside the confirming transaction, sent after it commits. */
export interface PendingPurchase {
  readonly event: ServerTrackingEvent;
  readonly pageSelection: unknown;
}

/**
 * Decide, inside the confirming transaction, whether this confirmation owes
 * Meta a Purchase. Null when it does not:
 *
 *   - not a storefront abandoned cart (a sale already sent its own Purchase,
 *     and Shopify or imported rows are not this store's pixel's business);
 *   - promoted to a sale, or the draft was converted at checkout (the checkout
 *     sent the Purchase; a second would double the sale);
 *   - collapsed as a repeat of another order (FO.2's rule, kept);
 *   - no browser data kept (captured before CAPI.3).
 *
 * Never throws: a tracking decision must not fail a confirmation an agent has
 * just made. A failure is logged and reads as "no Purchase".
 */
export async function abandonedPurchaseOnConfirm(
  db: TenantDb,
  orderId: string,
): Promise<PendingPurchase | null> {
  try {
    const order = await (db as any).fulfillmentOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true, reference: true, source: true, salesOrderId: true, repeatCollapsed: true,
        client: true, phone: true, wilaya: true, commune: true, quantity: true, price: true,
        draftOrder: {
          select: {
            id: true, convertedOrderId: true, landingPageId: true, variants: true,
            trackingContext: true,
            landingPage: {
              select: {
                title: true, price: true, currency: true, trackingIntegrationIds: true,
                variants: {
                  select: { name: true, value: true, price: true, extraPrice: true, displayOrder: true },
                },
              },
            },
          },
        },
      },
    });

    if (!order || order.source !== "storefront_abandoned") return null;
    const draft = order.draftOrder;
    if (!draft || order.salesOrderId || draft.convertedOrderId || order.repeatCollapsed) return null;

    const ctx = mergeDraftTracking(draft.trackingContext, {});
    if (!ctx.userAgent || !ctx.url) {
      console.info(
        `[tracking] ${order.reference}: confirmed abandoned order has no stored browser data ` +
          `(captured before CAPI.3); no Purchase sent`,
      );
      return null;
    }

    const page = draft.landingPage;
    const quantity = Math.max(1, Number(order.quantity) || 1);
    const value = abandonedOrderValue({
      price: order.price,
      quantity,
      pagePrice: page?.price,
      pageVariants: (page?.variants ?? []) as PricedVariant[],
      chosen: draft.variants,
    });

    return {
      pageSelection: page?.trackingIntegrationIds as unknown,
      event: {
        name: "Purchase",
        eventId: `abandoned-${order.id}`,
        ...(value > 0 ? { value } : {}),
        currency: (page?.currency as string) ?? "DZD",
        contentId: draft.landingPageId as string,
        contentName: (page?.title as string) ?? undefined,
        quantity,
        customer: {
          // The call-centre's copy: an agent who corrected a name or wilaya on
          // the phone made the match keys better, not worse.
          name: order.client || null,
          phone: order.phone || null,
          city: order.commune || null,
          state: order.wilaya || null,
        },
        context: {
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          fbc: ctx.fbc,
          fbp: ctx.fbp,
          url: ctx.url,
        },
      },
    };
  } catch (error) {
    console.error(`[tracking] abandoned Purchase decision failed for order ${orderId}`, error);
    return null;
  }
}

/** Send what `abandonedPurchaseOnConfirm` decided. Call AFTER the commit. */
export function sendAbandonedPurchase(tenantId: string, pending: PendingPurchase | null): void {
  if (!pending) return;
  dispatchTrackingEvent(tenantId, pending.event, { pageSelection: pending.pageSelection });
}
