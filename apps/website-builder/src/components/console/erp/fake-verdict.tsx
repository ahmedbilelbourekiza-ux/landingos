"use client";

import { useApiAction, ActionError, ActionButton } from "@/components/console/api-action";
import type { ActionErrors } from "@/lib/console/action-errors";

/* =============================================================================
 * FO.1 — the two answers on a Fake orders card.
 *
 * On success the hook refreshes the screen, and the answered card is gone from
 * it — the server is the only one who decides what is still waiting.
 * ========================================================================== */

export interface FakeVerdictStrings {
  readonly saving: string;
  readonly real: string;
  readonly fake: string;
}

export function FakeVerdictButtons({
  deviceToken,
  errors,
  s,
}: {
  readonly deviceToken: string;
  readonly errors: ActionErrors;
  readonly s: FakeVerdictStrings;
}) {
  const { run, pending, error } = useApiAction(errors);
  const send = (verdict: "real" | "fake") =>
    void run("POST", "/api/erp/fake-orders/verdict", { deviceToken, verdict });

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap gap-2">
        <ActionButton
          data-testid="fake-verdict-real"
          pending={pending}
          pendingLabel={s.saving}
          size="sm"
          onClick={() => send("real")}
        >
          {s.real}
        </ActionButton>
        <ActionButton
          data-testid="fake-verdict-fake"
          pending={pending}
          pendingLabel={s.saving}
          size="sm"
          variant="danger"
          onClick={() => send("fake")}
        >
          {s.fake}
        </ActionButton>
      </div>
      <ActionError message={error} />
    </div>
  );
}
