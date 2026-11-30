"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";

import { useApiAction, ActionError, ActionButton } from "@/components/console/api-action";
import type { ActionErrors } from "@/lib/console/action-errors";

/* =============================================================================
 * "Analyze this page" — BH.3's one control (on-demand only; there is no
 * scheduled analysis anywhere, by design).
 *
 * A refresh, not a client render of the result: the recommendations the POST
 * returns are the same rows the screen's server pass reads, and useApiAction
 * already refreshes on success — so this component renders nothing of the
 * answer itself.
 *
 * IR.1 — the button can always be pressed again. The route regenerates when
 * the page was edited or its numbers moved; only when NOTHING changed does it
 * re-show the stored analysis (`cached: true`). That case would otherwise
 * look like a button that did nothing, so it says so, once, under the button.
 * ========================================================================== */

export function AnalyzePageButton({
  landingPageId,
  labels,
  errors,
}: {
  readonly landingPageId: string;
  readonly labels: { analyze: string; analyzing: string; unchanged: string };
  readonly errors: ActionErrors;
}) {
  const { run, pending, error } = useApiAction(errors);
  const [unchanged, setUnchanged] = useState(false);

  const onAnalyze = async () => {
    setUnchanged(false);
    const res = await run("POST", `/api/builder/landings/${landingPageId}/analyze`, {});
    setUnchanged(res.ok && (res.data as { cached?: boolean } | null)?.cached === true);
  };

  return (
    <div className="space-y-2">
      <ActionButton
        type="button"
        onClick={onAnalyze}
        pending={pending}
        pendingLabel={labels.analyzing}
        data-testid={`analyze-page-${landingPageId}`}
      >
        <Sparkles className="h-4 w-4" aria-hidden />
        {labels.analyze}
      </ActionButton>
      {unchanged && (
        <p
          className="max-w-xs text-xs text-muted-foreground"
          role="status"
          data-testid={`analyze-unchanged-${landingPageId}`}
        >
          {labels.unchanged}
        </p>
      )}
      <ActionError message={error} />
    </div>
  );
}
