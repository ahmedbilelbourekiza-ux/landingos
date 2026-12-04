import { z } from "zod";

import { tenantRoute, apiOk, apiError } from "@/lib/api/route";
import { seesWholeBook } from "@/lib/erp/scope";
import { FAKE_VERDICTS } from "@/lib/erp/fake-orders";

export const dynamic = "force-dynamic";

const Verdict = z.object({
  deviceToken: z.string().trim().min(1).max(200),
  verdict: z.enum(FAKE_VERDICTS),
});

/**
 * FO.1 — answer a Fake orders card: "Real customer" or "Confirmed fake".
 *
 * Written onto EVERY order that device placed, because the card is about the
 * person, not one order — the first order is in the card too.
 *
 * "fake" also writes the existing human verdict (`classification`, with who
 * and when), since that is what every fake-rate report already reads. "real"
 * leaves `classification` alone: clearing a fake mark somebody set by hand on
 * the order screen is not this button's call.
 *
 * Whole-book only. The card shows a device's orders across every agent's
 * queue, so an agent who could answer it would be acting on orders they
 * cannot otherwise see.
 */
export const POST = tenantRoute("erp:orders:write", async ({ db, req, session }) => {
  if (!seesWholeBook(session)) {
    return apiError(403, "FORBIDDEN", "You do not have access to this.");
  }

  const parsed = Verdict.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError(422, "INVALID_INPUT", "A device and a verdict are required.");
  }
  const { deviceToken, verdict } = parsed.data;
  const now = new Date();

  const { count } = await db.fulfillmentOrder.updateMany({
    where: { salesOrder: { is: { deviceToken } } },
    data: {
      fakeReview: verdict,
      fakeReviewedAt: now,
      ...(verdict === "fake"
        ? {
            classification: "fake",
            fakeReason: "Fake orders review",
            fakeResponsible: session.user.name || session.user.email || "",
            fakeAt: now,
          }
        : {}),
    },
  });

  if (count === 0) {
    return apiError(404, "NOT_FOUND", "No orders from this device.");
  }
  return apiOk({ deviceToken, verdict, orders: count });
});
