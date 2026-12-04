import { notFound } from "next/navigation";

import { can } from "@landingos/auth";
import { forTenant } from "@landingos/db";
import { formatDate, isLocale, DEFAULT_LOCALE } from "@landingos/i18n";

import { readAiUsage } from "@/lib/erp/ai-quota";
import { readPlatformAiProvider } from "@/lib/platform/platform-ai";
import { requireProduct } from "@/lib/console/product-page";
import { actionErrors } from "@/lib/console/action-errors";
import { PageHeader, PageBody } from "@/components/console/ui/primitives";
import { NewLandingForm } from "@/components/console/builder/new-landing-form";
import { GenerateLandingPanel } from "@/components/console/builder/generate-landing-panel";

export const dynamic = "force-dynamic";

/* =============================================================================
 * Create a landing page.
 *
 * Deliberately minimal: a title, an address and a price. Everything else is
 * edited afterwards in the editor, where there is room to do it properly — a
 * long creation form is a wall between someone and the thing they came to make.
 *
 * The form posts to POST /api/builder/landings through NewLandingForm — the
 * server action it replaces was a second write path (D-06.1) that fired no
 * `product.created` webhook, so a page created here was invisible to every
 * subscribed CRM (LB.10).
 * ========================================================================== */

export default async function NewLandingPage() {
  const { session, locale: rawLocale, t } = await requireProduct("website-builder", "/console/builder/pages/new");
  if (!can(session.auth!, "website-builder:pages:write")) notFound();
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  // SEC.8 — generation bills the tenant's own AI key, and that is its own
  // permission now (`*:ai:spend` is SENSITIVE: OWNER/ADMIN by role, everyone
  // else by name). Without it neither the panel NOR the configure pointer
  // renders — the reachability rule cuts both ways: a control must exist for
  // whoever may use it, and must not dangle for whoever may not.
  const maySpendOnAi = can(session.auth!, "website-builder:ai:spend");

  // LB.24/PF.1 — the AI panel renders only when the PLATFORM's provider is
  // configured (one operator-owned credential for every tenant); without it
  // the screen says AI is unavailable instead of offering a button that can
  // only answer NO_AI_PROVIDER. Nothing here is the tenant's to configure.
  const db = forTenant(session.auth!.tenantId);
  const aiConfigured = maySpendOnAi && Boolean(await readPlatformAiProvider());
  // AQ.1 — the same numbers the generate route's gate reads, shown BEFORE the
  // merchant fills a whole form a 429 would then refuse.
  const usage = aiConfigured ? await readAiUsage(db) : null;

  const errors = actionErrors(t);
  // SLUG_TAKEN is this route's own refusal; said specifically rather than as
  // the generic invalid-input message, because it names the fix.
  errors.SLUG_TAKEN = t("builder.newPage.slugTaken");
  errors.NO_AI_PROVIDER = t("builder.newPage.ai.noProvider");
  errors.AI_UPSTREAM_ERROR = t("builder.newPage.ai.upstreamFailed");
  errors.AI_PROVIDER_BUSY = t("builder.newPage.ai.providerBusy");
  errors.AI_EMPTY_ANSWER = t("builder.newPage.ai.upstreamFailed");
  errors.AI_INVALID_OUTPUT = t("builder.newPage.ai.invalidOutput");
  errors.IMAGE_NOT_OWNED = t("builder.newPage.ai.imageNotOwned");
  errors.AI_QUOTA_EXCEEDED = t("builder.newPage.ai.quotaExceeded");

  return (
    <>
      <PageBody>
      <PageHeader
        title={t("builder.newPage.title")}
        breadcrumb={[
          { label: t("builder.nav.pages"), href: "/console/builder/pages" },
          { label: t("builder.newPage.title") },
        ]}
      />

      <NewLandingForm
        labels={{
          title: t("builder.newPage.titleLabel"),
          slug: t("builder.newPage.slugLabel"),
          slugHint: t("builder.newPage.slugHint"),
          price: t("builder.newPage.priceLabel"),
          submit: t("common.create"),
        }}
        messages={{
          title: t("builder.newPage.titleRequired"),
          price: t("builder.newPage.priceInvalid"),
          slug: t("builder.newPage.slugInvalid"),
          taken: t("builder.newPage.slugTaken"),
        }}
        errors={errors}
      />

      {aiConfigured ? (
        <GenerateLandingPanel
          usageLine={
            usage
              ? t("builder.newPage.ai.usageLine", { used: usage.used, limit: usage.limit })
              : null
          }
          quotaExhausted={
            usage && usage.remaining === 0
              ? t("builder.newPage.ai.quotaExhausted", {
                  used: usage.used,
                  limit: usage.limit,
                  date: formatDate(usage.resetsAt, locale),
                })
              : null
          }
          labels={{
            heading: t("builder.newPage.ai.heading"),
            intro: t("builder.newPage.ai.intro"),
            productName: t("builder.newPage.ai.productName"),
            price: t("builder.newPage.priceLabel"),
            oldPrice: t("builder.newPage.ai.oldPrice"),
            oldPriceHint: t("builder.newPage.ai.oldPriceHint"),
            sellingPoints: t("builder.newPage.ai.sellingPoints"),
            sellingPointsHint: t("builder.newPage.ai.sellingPointsHint"),
            photos: t("builder.newPage.ai.photos"),
            photosHint: t("builder.newPage.ai.photosHint"),
            removePhoto: t("builder.newPage.ai.removePhoto"),
            submit: t("builder.newPage.ai.generate"),
            generating: t("builder.newPage.ai.generating"),
          }}
          messages={{
            productName: t("builder.newPage.titleRequired"),
            price: t("builder.newPage.priceInvalid"),
            oldPrice: t("builder.newPage.ai.oldPriceInvalid"),
            sellingPoints: t("builder.newPage.ai.sellingPointsRequired"),
            uploadFailed: t("builder.newPage.ai.uploadFailed"),
            photosLimit: t("builder.newPage.ai.photosLimit"),
          }}
          errors={errors}
        />
      ) : maySpendOnAi ? (
        <div
          data-testid="ai-generate-unavailable"
          className="mt-6 max-w-lg rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground"
        >
          {/* PF.1 — no configure pointer: the provider is platform-level and
              there is no tenant control to point at (the reachability rule
              cuts both ways). */}
          <p>{t("builder.newPage.ai.notConfigured")}</p>
        </div>
      ) : null}
      </PageBody>
    </>
  );
}
