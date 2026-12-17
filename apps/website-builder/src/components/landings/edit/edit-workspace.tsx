"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import type { PreviewState } from "@/types/preview";
import type { StorefrontStoreData } from "@/types/landing";
import { EditWorkspaceHeader, type PublishStatus } from "./edit-workspace-header";
import { EditSections } from "./edit-sections";
import type {
  TrackingIntegrationOption,
  TrackingValues,
} from "./sections/tracking-section";
import { PreviewPanel } from "./preview-panel";
import { PreviewDrawer } from "./preview-drawer";
import { PublishDialog } from "./publish-dialog";
import { LeaveWarningDialog } from "./leave-warning-dialog";
import { VersionHistoryDialog } from "./version-history-dialog";
import { useBuilderApi } from "@/lib/builder/api-base";
import { SectionSaveRegistryContext, createSectionSaveRegistry } from "./section/use-section-state";
import type { VariantStockContext } from "@/lib/landing/variant-stock";

export function EditWorkspace({
  landingId,
  landingTitle,
  landingSlug,
  publicPath,
  store,
  initialPreview,
  initialStatus,
  initialSeo,
  trackingIntegrations,
  initialTracking,
  variantStock = { mode: "none" },
}: {
  landingId: string;
  landingTitle: string;
  landingSlug: string;
  /** The tenant's storefront identity, for the preview drawer's nav/footer.
   *  Resolved on the server so the preview shows the merchant their own brand
   *  rather than the platform's. */
  store: StorefrontStoreData;
  /**
   * The page's PUBLIC path on this platform, e.g. `/acme/winter-jacket`.
   * Supplied by the server mount — the legacy `/l/<slug>` this component used
   * to build is a reserved-slug 404 here, so Copy Link handed the merchant a
   * dead URL to their own page (LB.2).
   */
  publicPath: string;
  initialPreview: PreviewState;
  initialStatus: PublishStatus;
  initialSeo: { seoTitle: string; seoDescription: string };
  /** LB.35b — the company's pixels, and which of them this page reports to. */
  trackingIntegrations: readonly TrackingIntegrationOption[];
  initialTracking: TrackingValues;
  /** VS.1 — the Manager stock context for the Variants section. */
  variantStock?: VariantStockContext;
}) {
  // Where this editor sends its requests. The legacy dashboard and the
  // console mount the same components against different bases.
  const api = useBuilderApi();
  const router = useRouter();
  const t = useTranslations();
  // BS.5 — every section registers here so Publish can save them first.
  const [saveRegistry] = React.useState(createSectionSaveRegistry);
  const [publishError, setPublishError] = React.useState<string | null>(null);

  const [preview, setPreview] = React.useState<PreviewState>(initialPreview);
  const [publishStatus, setPublishStatus] = React.useState<PublishStatus>(initialStatus);
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = React.useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = React.useState(false);
  const [previewDrawerOpen, setPreviewDrawerOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);

  const publishedRef = React.useRef(initialStatus === "PUBLISHED");

  // Every section lifts its initial values to this workspace in a mount
  // effect, so the first render produces one handlePreviewChange call PER
  // SECTION before anybody has touched anything — which marked every
  // published page "Unsaved Changes" the moment it opened. Child effects run
  // before this parent effect on mount, so arming here means the mount-time
  // lifts pass through unarmed and the first REAL edit is the first one
  // counted.
  const armedRef = React.useRef(false);
  React.useEffect(() => {
    armedRef.current = true;
  }, []);

  const handlePreviewChange = React.useCallback(
    <K extends keyof PreviewState>(slice: K, values: PreviewState[K]) => {
      setPreview((prev) => ({ ...prev, [slice]: values }));
      if (armedRef.current && publishedRef.current) {
        setHasUnsavedChanges(true);
      }
    },
    [],
  );

  // --- Publish / Update ---
  const handlePublishConfirm = async () => {
    setPublishStatus("PUBLISHING");
    setPublishDialogOpen(false);
    setPublishError(null);
    try {
      // BS.5 — save every section with unsaved changes BEFORE going live.
      // Publish only flips the page live; without this, a changed Brand (or
      // anything) was dropped while the "Unsaved changes" badge cleared. A
      // section that fails keeps its own error message, and nothing goes live.
      if (!(await saveRegistry.saveUnsaved())) {
        setPublishError(t("builder.editor.publishBlockedBySave"));
        setPublishStatus(publishedRef.current ? "PUBLISHED" : "DRAFT");
        return;
      }
      const res = await fetch(api(`/landings/${landingId}/publish`), { method: "POST" });
      const json = await res.json();
      if (json.success) {
        setPublishStatus("PUBLISHED");
        setHasUnsavedChanges(false);
        publishedRef.current = true;
      } else {
        setPublishError(t("builder.editor.publishFailed"));
        setPublishStatus(publishedRef.current ? "PUBLISHED" : "DRAFT");
      }
    } catch {
      setPublishError(t("builder.editor.publishFailed"));
      setPublishStatus(publishedRef.current ? "PUBLISHED" : "DRAFT");
    }
  };

  // --- Copy Link ---
  const handleCopyLink = () => {
    // Already absolute when the tenant has a verified primary domain (LB.46)
    // — prefixing the console's own origin onto that would corrupt the link.
    const link = publicPath.startsWith("http")
      ? publicPath
      : `${typeof window !== "undefined" ? window.location.origin : ""}${publicPath}`;
    navigator.clipboard?.writeText(link);
  };

  // --- Open Landing ---
  const handleOpenLanding = () => {
    window.open(publicPath, "_blank");
  };

  // --- Back with warning ---
  const handleBack = () => {
    if (hasUnsavedChanges) {
      setLeaveDialogOpen(true);
    } else {
      // The console list — the legacy /dashboard/landings this pushed to was
      // deleted in 4.5 and now 404s as a reserved slug (LB.6).
      router.push("/console/builder/pages");
    }
  };

  const handleLeaveConfirm = () => {
    setLeaveDialogOpen(false);
    router.push("/console/builder/pages");
  };

  return (
    <SectionSaveRegistryContext.Provider value={saveRegistry}>
    <div className="flex flex-col">
      <EditWorkspaceHeader
        landingTitle={landingTitle}
        publishStatus={publishStatus}
        hasUnsavedChanges={hasUnsavedChanges}
        onPreview={() => setPreviewDrawerOpen(true)}
        onHistory={() => setHistoryOpen(true)}
        onPublish={() => setPublishDialogOpen(true)}
        onCopyLink={handleCopyLink}
        onOpenLanding={handleOpenLanding}
        onBack={handleBack}
      />

      {publishError && (
        <div role="alert" className="mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6">
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {publishError}
          </p>
        </div>
      )}

      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_320px] lg:gap-8">
          <EditSections
            preview={preview}
            onPreviewChange={handlePreviewChange}
            landingId={landingId}
            initialSeo={initialSeo}
            trackingIntegrations={trackingIntegrations}
            initialTracking={initialTracking}
            variantStock={variantStock}
          />
          <div className="hidden lg:block">
            <PreviewPanel
              preview={preview}
              landingId={landingId}
              publicPath={publicPath}
              isPublished={publishStatus === "PUBLISHED"}
            />
          </div>
        </div>
      </div>

      <PreviewDrawer
        open={previewDrawerOpen}
        onOpenChange={setPreviewDrawerOpen}
        preview={preview}
        store={store}
        landingId={landingId}
      />
      <PublishDialog
        open={publishDialogOpen}
        onOpenChange={setPublishDialogOpen}
        isPublishing={publishStatus === "PUBLISHING"}
        isUpdate={publishStatus === "PUBLISHED"}
        onConfirm={handlePublishConfirm}
      />
      <VersionHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        landingId={landingId}
      />
      <LeaveWarningDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
        onConfirm={handleLeaveConfirm}
      />
    </div>
    </SectionSaveRegistryContext.Provider>
  );
}
