-- OFF.1 — upsells, downsells and bundles (the PRE-PURCHASE slice).
--
-- Additive throughout: one new table, three new enums, and one JSONB column on
-- `SalesOrder` with a default. Old code running against this schema is safe —
-- nothing reads `offerLines` until the deploy that introduces it, and every
-- existing order gets `[]`, which is "no offers accepted", exactly what those
-- orders mean today.
--
-- `SalesOrder` KEEPS its single-product columns. That model's header calls it
-- "the IMMUTABLE commercial event", and turning it into a line-items array
-- would rewrite the meaning of every order ever taken in order to add a
-- feature to new ones. The primary line stays; accepted offers are additional.
--
-- 15 Dec 2026: `ownParcelDeliveryFee` (nullable, no default) added to the
-- table below — the per-offer second delivery fee. Additive like the rest.
--
-- WARNING: THIS ONE ADDS A TABLE, so it also adds a POLICY. `LandingOffer`
-- carries a `tenantId` and must be covered before it holds a single row. The
-- statements below are exactly what `scripts/apply-rls.ts` emits for a scoped
-- table: ENABLE, then FORCE (ENABLE alone leaves the table owner exempt; the
-- app role is a non-owner, so FORCE is a second independent reason the policy
-- holds). Running `npm run rls --workspace @landingos/db` after this migration
-- does the same thing and re-verifies the whole set; expect 58 -> 59.

-- CreateEnum
CREATE TYPE "LandingOfferKind" AS ENUM ('UPSELL', 'DOWNSELL', 'BUNDLE');

-- CreateEnum
CREATE TYPE "LandingOfferTrigger" AS ENUM ('ON_FORM', 'AFTER_ORDER', 'ON_DECLINE');

-- CreateEnum
CREATE TYPE "LandingOfferFulfilment" AS ENUM ('SAME_ORDER', 'OWN_ORDER');

-- AlterTable
ALTER TABLE "SalesOrder" ADD COLUMN     "offerLines" JSONB NOT NULL DEFAULT '[]';

-- CreateTable
CREATE TABLE "LandingOffer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "landingPageId" TEXT NOT NULL,
    "kind" "LandingOfferKind" NOT NULL,
    "trigger" "LandingOfferTrigger" NOT NULL DEFAULT 'ON_FORM',
    "targetPageId" TEXT,
    "targetTitle" TEXT NOT NULL,
    "headline" TEXT,
    "description" TEXT,
    "image" TEXT,
    "price" DECIMAL(65,30) NOT NULL,
    "compareAtPrice" DECIMAL(65,30),
    "fulfilment" "LandingOfferFulfilment" NOT NULL DEFAULT 'SAME_ORDER',
    "ownParcelDeliveryFee" DECIMAL(65,30),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandingOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LandingOffer_tenantId_landingPageId_displayOrder_idx" ON "LandingOffer"("tenantId", "landingPageId", "displayOrder");

-- AddForeignKey
ALTER TABLE "LandingOffer" ADD CONSTRAINT "LandingOffer_landingPageId_fkey" FOREIGN KEY ("landingPageId") REFERENCES "LandingPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LandingOffer" ADD CONSTRAINT "LandingOffer_targetPageId_fkey" FOREIGN KEY ("targetPageId") REFERENCES "LandingPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Row-level security for the new table (apply-rls.ts's exact shape)
-- ---------------------------------------------------------------------------
ALTER TABLE "LandingOffer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LandingOffer" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "LandingOffer";
CREATE POLICY tenant_isolation ON "LandingOffer"
  FOR ALL
  USING      ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

-- The app role owns nothing, so it needs the grant explicitly. Default
-- privileges are per-creating-role, which is why ME.C had to say this too.
GRANT SELECT, INSERT, UPDATE, DELETE ON "LandingOffer" TO landingos_app;
