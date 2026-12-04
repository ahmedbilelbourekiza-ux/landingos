import { toneVars } from "@landingos/ui";

/**
 * FO.2 / FO.3 — the fake percentage pill. One look on the Fake orders card,
 * the order list and the order page, so the same number reads the same way.
 * 60% and up is red; below, amber.
 */
export function FakePercentBadge({
  percent,
  label,
  testId = "fake-percent",
}: {
  readonly percent: number;
  /** Already translated: "Fake 85%". */
  readonly label: string;
  readonly testId?: string;
}) {
  return (
    <span
      className="inline-block rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums"
      style={toneVars(percent >= 60 ? "danger" : "warning")}
      data-testid={testId}
      data-percent={String(percent)}
    >
      {label}
    </span>
  );
}
