import { Truck, Wallet, ShieldCheck, Award } from "lucide-react";

import type { LandingFeatureData } from "@/types/landing";
import { BENEFIT_ICONS, DEFAULT_BENEFIT_ICON } from "@/lib/landing/benefit-icons";

/* The trust strip under the price — LB.12.
 *
 * DATA-DRIVEN NOW: a merchant's own benefits (LandingFeature rows, authored
 * in the editor's Benefits section) render when any exist; the four standard
 * COD badges remain as the fallback so a page with none keeps the strip that
 * has been selling for it all along. An icon key that left the curated set
 * degrades to the default icon rather than a blank. */

const DEFAULT_BENEFITS = [
  { icon: Truck, label: "توصيل سريع" },
  { icon: Wallet, label: "الدفع عند الاستلام" },
  { icon: ShieldCheck, label: "ضمان 30 يوم" },
  { icon: Award, label: "جودة عالية" },
] as const;

const itemStyle = {
  borderColor: "var(--theme-border)",
  backgroundColor: "var(--theme-card)",
  borderWidth: "1px",
  borderStyle: "solid",
  borderRadius: "var(--theme-card-radius)",
  boxShadow: "var(--theme-card-shadow)",
} as const;

export function BenefitsList({
  features = [],
  wrap = false,
}: {
  features?: LandingFeatureData[];
  /** BS.1 — wrap long lines instead of cutting them (brand pages, where a
   *  tile carries a fact such as a lab result that must be read whole). */
  wrap?: boolean;
}) {
  if (features.length > 0) {
    return (
      <ul className="grid grid-cols-2 gap-2.5">
        {features.map((f) => {
          const Icon = BENEFIT_ICONS[f.icon] ?? BENEFIT_ICONS[DEFAULT_BENEFIT_ICON];
          return (
            <li
              key={f.id}
              className="flex items-center gap-2.5 px-3 py-3 text-sm font-medium transition-shadow hover:shadow-sm"
              style={itemStyle}
            >
              <Icon className="size-4 shrink-0" style={{ color: "var(--theme-accent)" }} aria-hidden />
              <span className="min-w-0">
                <span className={wrap ? "block leading-snug" : "block truncate"}>{f.title}</span>
                {f.description && (
                  /* The derived muted ink, not opacity-70 over inherited text:
                     opacity on theme ink is the LB.53/LB.55 defect class — it
                     passes the shipped presets (6.57:1 here) and silently
                     breaks on an extracted theme whose text↔card headroom is
                     thin. The ink's guarantee travels with the theme. */
                  <span
                    className={wrap ? "block text-xs font-normal leading-snug" : "block truncate text-xs font-normal"}
                    style={{ color: "var(--theme-text-muted)" }}
                  >
                    {f.description}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-2.5">
      {DEFAULT_BENEFITS.map(({ icon: Icon, label }) => (
        <li
          key={label}
          className="flex items-center gap-2.5 px-3 py-3 text-sm font-medium transition-shadow hover:shadow-sm"
          style={itemStyle}
        >
          <Icon className="size-4 shrink-0" style={{ color: "var(--theme-accent)" }} aria-hidden />
          <span className="truncate">{label}</span>
        </li>
      ))}
    </ul>
  );
}
