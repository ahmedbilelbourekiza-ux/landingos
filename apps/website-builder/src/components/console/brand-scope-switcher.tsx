"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";

/* =============================================================================
 * BS.2 — the console's brand selector. Picking a brand here scopes EVERY
 * module (orders, products, inventory, finance, pages, …) to that brand until
 * it is changed back to "All brands" — see lib/console/brand-scope.ts.
 *
 * It writes the cookie and refreshes: the screens are server components that
 * read the cookie themselves, so nothing here knows what a module shows.
 * ========================================================================== */

const COOKIE = "los_brand";

export function BrandScopeSwitcher({
  brands,
  activeId,
  labels,
}: {
  readonly brands: ReadonlyArray<{ id: string; name: string }>;
  readonly activeId: string | null;
  readonly labels: { label: string; all: string };
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [value, setValue] = React.useState(activeId ?? "");

  const choose = (id: string) => {
    setValue(id);
    document.cookie = id
      ? `${COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`
      : `${COOKIE}=; path=/; max-age=0; samesite=lax`;
    startTransition(() => router.refresh());
  };

  const scoped = Boolean(value);
  return (
    <label className="flex min-w-0 items-center" data-testid="brand-scope">
      <span className="sr-only">{labels.label}</span>
      <select
        value={value}
        onChange={(e) => choose(e.target.value)}
        aria-label={labels.label}
        title={labels.label}
        disabled={pending}
        data-brand-scope={value || "all"}
        className={cn(
          "ui-control tap h-9 max-w-[9.5rem] truncate py-1 text-sm sm:max-w-[13rem]",
          scoped && "border-primary bg-primary/10 font-semibold text-foreground",
        )}
      >
        <option value="">{labels.all}</option>
        {brands.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}
