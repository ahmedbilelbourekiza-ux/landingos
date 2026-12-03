import { z } from "zod";

import { tenantRoute, apiOk, apiError } from "@/lib/api/route";
import { ensureRenderDomain } from "@/lib/platform/render-domains";

export const dynamic = "force-dynamic";
type Params = { id: string };

/* =============================================================================
 * BS.1 — which brand a linked domain belongs to.
 *
 * `brandId: null` gives the domain back to the whole store. A brand id makes
 * the domain that brand's own website: its root becomes the brand home and
 * only that brand's pages answer on it (lib/storefront/brand.ts).
 *
 * Domain management permission, not page-writing: pointing a hostname at a
 * different website is a domain decision. The brand must resolve under this
 * tenant's binding, so another tenant's brand id is a refusal, not a link.
 * ========================================================================== */

const Body = z.object({ brandId: z.string().min(1).max(64).nullable() });

export const PUT = tenantRoute<Params>("platform:domains:manage", async ({ db, req, params, session, afterCommit }) => {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return apiError(422, "INVALID_INPUT", "brandId must be a brand id or null.");
  const { brandId } = parsed.data;

  const row = await (db as any).tenantDomain.findUnique({
    where: { id: params.id },
    select: { id: true, domain: true, verifiedAt: true },
  });
  if (!row) return apiError(404, "NOT_FOUND", "That domain is not linked here.");

  if (brandId) {
    const brand = await (db as any).brand.findFirst({ where: { id: brandId }, select: { id: true } });
    if (!brand) return apiError(422, "INVALID_REFERENCE", "That brand does not exist.");
  }

  await (db as any).tenantDomain.updateMany({ where: { id: params.id }, data: { brandId } });

  /* A brand's domain must SERVE, and the hosting automation otherwise only
   * attaches the primary domain. Same post-commit, silent-when-unconfigured
   * call the primary switch makes. */
  if (brandId && row.verifiedAt) {
    const tenantId = session.auth!.tenantId;
    afterCommit(async () => {
      await ensureRenderDomain(tenantId, { id: row.id, domain: row.domain });
    });
  }

  return apiOk({ id: params.id, brandId });
});
