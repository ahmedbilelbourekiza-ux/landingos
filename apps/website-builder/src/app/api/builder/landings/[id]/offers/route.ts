import { z } from "zod";
import { apiOk, apiError } from "@/lib/api/route";
import { landingWriteRoute } from "@/lib/api/landing-write";
import { tenantRoute } from "@/lib/api/route";

export const dynamic = "force-dynamic";
type Params = { id: string };

/* =============================================================================
 * OFF.1 — a page's offers: upsells, downsells and bundles.
 *
 * SET SEMANTICS, like `variants` and `delivery-prices` before it: the editor
 * sends the whole list and this replaces it. Reconciling row by row would need
 * stable identities these rows do not have from the client, and every other
 * owned-collection editor in this builder already works this way.
 *
 * `landingWriteRoute`, not `tenantRoute`, for the PUT — LB.14b's rule. Offers
 * are part of what a page IS, so changing them is a page edit and owes the
 * editing session a checkpoint. (The version snapshot's relation lists are
 * asserted against the schema by `builder-versions.test.ts`, so adding this
 * relation without deciding where it belongs would fail the suite rather than
 * pass silently — which is exactly what that test is for.)
 * ========================================================================== */

const Item = z.object({
  kind: z.enum(["UPSELL", "DOWNSELL", "BUNDLE"]),
  /* ON_FORM only, for now. AFTER_ORDER is the post-purchase step (OFF.2) and
   * accepting it here would let the editor configure something the storefront
   * cannot yet show — a control the API can store and nothing can honour. */
  trigger: z.enum(["ON_FORM", "ON_DECLINE"]).default("ON_FORM"),
  targetPageId: z.string().trim().min(1).max(64).optional().nullable(),
  targetTitle: z.string().trim().min(1).max(200),
  headline: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  image: z.string().trim().max(2000).optional().nullable(),
  price: z.coerce.number().min(0),
  compareAtPrice: z.coerce.number().min(0).optional().nullable(),
  /** The merchant's per-offer choice — one parcel, or its own order. */
  fulfilment: z.enum(["SAME_ORDER", "OWN_ORDER"]).default("SAME_ORDER"),
  /* The separate parcel's delivery fee (OWN_ORDER only). Omitted/null = the
   * same fee as the main order; a number = that fixed fee, 0 included. */
  ownParcelDeliveryFee: z.coerce.number().min(0).max(1_000_000).optional().nullable(),
  isActive: z.boolean().default(true),
});

const Body = z.object({ items: z.array(Item).max(20) });

export const GET = tenantRoute<Params>("website-builder:read", async ({ db, params }) => {
  const items = await (db as any).landingOffer.findMany({
    where: { landingPageId: params.id },
    orderBy: { displayOrder: "asc" },
  });
  return apiOk({ items });
});

export const PUT = landingWriteRoute<Params>(
  "website-builder:pages:write",
  async ({ db, req, params, session }) => {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return apiError(422, "INVALID_INPUT", parsed.error.issues[0]?.message ?? "Invalid input.");
    }

    const page = await (db as any).landingPage.findUnique({
      where: { id: params.id },
      select: { id: true },
    });
    if (!page) return apiError(404, "NOT_FOUND", "That page does not exist.");

    const items = parsed.data.items;

    /* An offer may not point at its own page. It would be a product offering
     * itself as an extra — the customer buys two of the same thing without
     * being told that is what is happening, and the ERP sees one order line
     * naming the product twice. */
    const selfRef = items.find((i) => i.targetPageId === params.id);
    if (selfRef) {
      return apiError(422, "OFFER_SELF_TARGET", "An offer cannot point at the page it is shown on.");
    }

    /* Every named target must resolve UNDER THIS TENANT's binding — the same
     * check `brands` makes on its category ids. An id from another company
     * simply does not resolve, so this is one query rather than a permission
     * test. */
    const targetIds = [...new Set(items.map((i) => i.targetPageId).filter(Boolean))] as string[];
    if (targetIds.length) {
      const found = await (db as any).landingPage.findMany({
        where: { id: { in: targetIds } },
        select: { id: true },
      });
      if (found.length !== targetIds.length) {
        return apiError(422, "UNKNOWN_TARGET", "One of the offered products does not exist.");
      }
    }

    const rows = items.map((item, index) => ({
      tenantId: session.auth!.tenantId,
      landingPageId: params.id,
      kind: item.kind,
      trigger: item.trigger,
      targetPageId: item.targetPageId ?? null,
      targetTitle: item.targetTitle,
      headline: item.headline ?? null,
      description: item.description ?? null,
      image: item.image ?? null,
      price: item.price,
      compareAtPrice: item.compareAtPrice ?? null,
      fulfilment: item.fulfilment,
      /* Same parcel, no extra fee — so nothing is stored that could later be
       * misread as one. A merchant toggling an offer back to SAME_ORDER loses
       * the figure rather than keeping a dormant charge on the row. */
      ownParcelDeliveryFee:
        item.fulfilment === "OWN_ORDER" ? (item.ownParcelDeliveryFee ?? null) : null,
      isActive: item.isActive,
      // Array order IS display order, as every other owned collection here.
      displayOrder: index,
    }));

    /* Sequential, NOT `$transaction`: `withTenant` already opened one and
     * Prisma does not nest them, so these are already atomic — a failure rolls
     * the whole request back. The variants route says the same thing. */
    await (db as any).landingOffer.deleteMany({ where: { landingPageId: params.id } });
    if (rows.length) await (db as any).landingOffer.createMany({ data: rows });

    return apiOk({ id: params.id, count: rows.length });
  },
);
