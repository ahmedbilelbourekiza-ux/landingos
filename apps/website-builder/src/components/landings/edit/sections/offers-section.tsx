"use client";

import * as React from "react";
import { AlertCircle, ArrowDown, ArrowUp, Gift, Info, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  SectionShell,
  useSectionState,
  refuseIfFailed,
  ApiRefusal,
} from "@/components/landings/edit/section";
import { useBuilderApi } from "@/lib/builder/api-base";

/* =============================================================================
 * OFF.1 — the merchant's offers editor: upsells, bundles, downsells, and for
 * each one the delivery choice the checkout and the fulfilment bridge already
 * honour.
 *
 * THE DELIVERY CHOICE is the reason this screen exists now. Per offer:
 *   - SAME PARCEL  → the offer rides in the customer's box; no extra fee.
 *   - SEPARATE     → its own order, its own shipment, its own fee, which is
 *       either the SAME FEE AS THE MAIN ORDER (stored as null — the checkout
 *       works it out for the customer's wilaya and method at order time) or a
 *       FIXED FEE (a number; 0 = the merchant pays the delivery).
 * Those are exactly the three states `ownParcelDeliveryFee` can hold, so the
 * control maps one-to-one onto the column and cannot express a fourth.
 *
 * SET SEMANTICS, like the route: the whole list is PUT back on save, array
 * order is display order. Rows keep a client-only `key` for React; the server
 * never sees it.
 *
 * READS ITS OWN DATA on mount rather than taking it from the page query: the
 * offers are not part of the preview state (the preview does not render them
 * yet), and a section that fetches is the pattern `PageDeliveryPrices`
 * already uses. One consequence is guarded explicitly — if the load FAILS,
 * the editor is not shown at all, because a Save from an empty list would
 * replace the page's real offers with nothing.
 *
 * Money is text with a decimal keypad, never `type="number"` (M-06): these are
 * Decimal columns, and a number input hands back a float.
 * ========================================================================== */

import {
  KINDS,
  TRIGGERS,
  triggerChoiceShown,
  declinedOfferIndex,
  MAX_OFFERS,
  blankOffer,
  firstOfferProblem,
  fromApi,
  toApi,
  type Kind,
  type OfferRow,
  type PageOption,
  type Trigger,
} from "@/lib/landing/offer-editor";

const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm";

/* One radio choice with a hint underneath. Native radios: a group of two is
 * all this needs, and they work with the keyboard and a screen reader without
 * a primitive. */
function Choice({
  name,
  checked,
  onSelect,
  label,
  hint,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label
      className={cn(
        "flex flex-1 cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm transition-colors",
        checked ? "border-primary bg-primary/5" : "hover:bg-muted/40",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        className="mt-0.5 accent-[var(--primary)]"
      />
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{label}</span>
        <span className="text-[11px] leading-snug text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

function OfferCard({
  row,
  index,
  count,
  replaces,
  pages,
  onChange,
  onMove,
  onRemove,
}: {
  row: OfferRow;
  index: number;
  /** ON_DECLINE only: the index of the offer this one stands in for, or null. */
  replaces: number | null;
  count: number;
  pages: readonly PageOption[];
  onChange: (key: string, patch: Partial<OfferRow>) => void;
  onMove: (key: string, by: -1 | 1) => void;
  onRemove: (key: string) => void;
}) {
  const t = useTranslations();
  const set = (patch: Partial<OfferRow>) => onChange(row.key, patch);
  const id = (field: string) => `offer-${row.key}-${field}`;
  const linkedTitle = pages.find((p) => p.id === row.targetPageId)?.title;

  const pickTarget = (pageId: string) => {
    const page = pages.find((p) => p.id === pageId) ?? null;
    const patch: Partial<OfferRow> = { targetPageId: page?.id ?? null };
    if (page) {
      // Follow the product's name unless the merchant already wrote their own.
      if (!row.targetTitle.trim() || row.targetTitle === linkedTitle) patch.targetTitle = page.title;
      // Pre-fill the price once, as a starting point; an offer is usually cheaper.
      if (!row.price.trim() && page.price !== null) patch.price = page.price;
    }
    set(patch);
  };

  return (
    <div
      className={cn("flex flex-col gap-3 rounded-xl border bg-card p-3", !row.isActive && "opacity-70")}
      data-testid="offer-card"
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">#{index + 1}</span>
        <select
          aria-label={t("builder.editor.offerKind")}
          className={cn(selectClass, "h-8 w-auto")}
          value={row.kind}
          onChange={(e) => set({ kind: e.target.value as Kind })}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`builder.editor.offerKind${k}`)}
            </option>
          ))}
        </select>
        <label className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          <Switch
            checked={row.isActive}
            onCheckedChange={(v) => set({ isActive: v })}
            aria-label={t("builder.editor.offerActive")}
          />
          {t("builder.editor.offerActive")}
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          disabled={index === 0}
          aria-label={t("builder.editor.moveOfferUp")}
          onClick={() => onMove(row.key, -1)}
        >
          <ArrowUp className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          disabled={index === count - 1}
          aria-label={t("builder.editor.moveOfferDown")}
          onClick={() => onMove(row.key, 1)}
        >
          <ArrowDown className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground hover:text-destructive"
          aria-label={t("builder.editor.removeOffer")}
          onClick={() => onRemove(row.key)}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("target")}>
          {t("builder.editor.offerProduct")}
          <select
            id={id("target")}
            className={selectClass}
            value={row.targetPageId ?? ""}
            onChange={(e) => pickTarget(e.target.value)}
          >
            <option value="">{t("builder.editor.offerProductNone")}</option>
            {/* A target this list no longer holds (deleted, or past the first
                100) stays selectable, so loading and saving never silently
                unlinks it. The route decides whether it still exists. */}
            {row.targetPageId && !pages.some((p) => p.id === row.targetPageId) && (
              <option value={row.targetPageId}>{row.targetTitle || row.targetPageId}</option>
            )}
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        {/* Not on the first offer: nothing above it to decline. */}
        {triggerChoiceShown(row, index) && (
        <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("trigger")}>
          {t("builder.editor.offerTrigger")}
          <select
            id={id("trigger")}
            className={selectClass}
            value={row.trigger}
            onChange={(e) => set({ trigger: e.target.value as Trigger })}
          >
            {TRIGGERS.map((tr) => (
              <option key={tr} value={tr}>
                {t(`builder.editor.offerTrigger${tr}`)}
              </option>
            ))}
          </select>
          {row.trigger === "ON_DECLINE" && (
            <span
              className={cn("font-normal", replaces === null ? "text-destructive" : "text-muted-foreground")}
              data-testid="offer-decline-hint"
            >
              {replaces === null
                ? t("builder.editor.offerDeclineNeedsOffer")
                : t("builder.editor.offerDeclineReplaces", { n: replaces + 1 })}
            </span>
          )}
        </label>
        )}
      </div>

      <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("title")}>
        {t("builder.editor.offerTitle")}
        <Input
          id={id("title")}
          dir="auto"
          maxLength={200}
          value={row.targetTitle}
          onChange={(e) => set({ targetTitle: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("headline")}>
        {t("builder.editor.offerHeadline")}
        <Input
          id={id("headline")}
          dir="auto"
          maxLength={200}
          value={row.headline}
          onChange={(e) => set({ headline: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("description")}>
        {t("builder.editor.offerDescription")}
        <Textarea
          id={id("description")}
          dir="auto"
          rows={2}
          maxLength={1000}
          value={row.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("price")}>
          {t("builder.editor.offerPrice")}
          <Input
            id={id("price")}
            inputMode="decimal"
            dir="ltr"
            value={row.price}
            onChange={(e) => set({ price: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium" htmlFor={id("compare")}>
          {t("builder.editor.offerCompareAt")}
          <Input
            id={id("compare")}
            inputMode="decimal"
            dir="ltr"
            value={row.compareAtPrice}
            onChange={(e) => set({ compareAtPrice: e.target.value })}
          />
        </label>
      </div>

      <fieldset className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-2.5">
        <legend className="px-1 text-xs font-semibold">{t("builder.editor.offerDelivery")}</legend>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Choice
            name={id("fulfilment")}
            checked={row.fulfilment === "SAME_ORDER"}
            onSelect={() => set({ fulfilment: "SAME_ORDER" })}
            label={t("builder.editor.offerSameParcel")}
            hint={t("builder.editor.offerSameParcelHint")}
          />
          <Choice
            name={id("fulfilment")}
            checked={row.fulfilment === "OWN_ORDER"}
            onSelect={() => set({ fulfilment: "OWN_ORDER" })}
            label={t("builder.editor.offerOwnParcel")}
            hint={t("builder.editor.offerOwnParcelHint")}
          />
        </div>

        {row.fulfilment === "OWN_ORDER" && (
          <div className="flex flex-col gap-2 border-t pt-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Choice
                name={id("fee")}
                checked={row.feeMode === "MAIN"}
                onSelect={() => set({ feeMode: "MAIN" })}
                label={t("builder.editor.offerFeeMainFee")}
                hint={t("builder.editor.offerFeeMainFeeHint")}
              />
              <Choice
                name={id("fee")}
                checked={row.feeMode === "FIXED"}
                onSelect={() => set({ feeMode: "FIXED" })}
                label={t("builder.editor.offerFeeFixed")}
                hint={t("builder.editor.offerFeeFixedHint")}
              />
            </div>
            {row.feeMode === "FIXED" && (
              <label className="flex max-w-56 flex-col gap-1 text-xs font-medium" htmlFor={id("feeAmount")}>
                {t("builder.editor.offerFeeAmount")}
                <Input
                  id={id("feeAmount")}
                  inputMode="decimal"
                  dir="ltr"
                  value={row.fee}
                  placeholder="0"
                  onChange={(e) => set({ fee: e.target.value })}
                />
              </label>
            )}
          </div>
        )}
      </fieldset>
    </div>
  );
}

export function OffersSection({ landingId }: { landingId: string }) {
  const api = useBuilderApi();
  const t = useTranslations();
  const [rows, setRows] = React.useState<OfferRow[]>([]);
  const [pages, setPages] = React.useState<PageOption[]>([]);
  const [load, setLoad] = React.useState<"loading" | "ready" | "failed">("loading");
  const [validationError, setValidationError] = React.useState<string | null>(null);
  // What Cancel returns to: the last list the server confirmed.
  const baseline = React.useRef<OfferRow[]>([]);
  const rowsRef = React.useRef(rows);
  rowsRef.current = rows;

  React.useEffect(() => {
    let live = true;
    const read = (path: string) => fetch(api(path)).then((r) => r.json());
    Promise.all([read(`/landings/${landingId}/offers`), read(`/landings?pageSize=100`)])
      .then(([offers, list]) => {
        if (!live) return;
        if (!offers?.success) throw new Error("offers");
        const loaded = (offers.data?.items ?? []).map(fromApi);
        baseline.current = loaded;
        setRows(loaded);
        /* The picker is a convenience; if the page list fails the offers
           still load and an offer can still be written by name. */
        if (list?.success && Array.isArray(list.data?.items)) {
          setPages(
            list.data.items
              // An offer may not point at its own page (the route refuses it).
              .filter((p: any) => p.id !== landingId)
              .map((p: any) => ({ id: p.id, title: p.title, price: p.price == null ? null : String(p.price) })),
          );
        }
        setLoad("ready");
      })
      .catch(() => live && setLoad("failed"));
    return () => {
      live = false;
    };
    // On mount only — `useBuilderApi()` returns a new closure per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landingId]);

  const section = useSectionState({
    /* Validation lives INSIDE save, not only in the button handler: Publish
       (BS.5) saves unsaved sections through the registry and never calls the
       button handler, so a check that lived only there would be skipped. */
    save: async () => {
      if (load !== "ready") throw new ApiRefusal("NOT_FOUND");
      const current = rowsRef.current;
      const problem = firstOfferProblem(current);
      if (problem) {
        setValidationError(t(problem));
        throw new ApiRefusal("INVALID_INPUT");
      }
      setValidationError(null);
      const res = await fetch(api(`/landings/${landingId}/offers`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: current.map(toApi) }),
      });
      refuseIfFailed(await res.json());
      baseline.current = current;
    },
  });

  const change = (key: string, patch: Partial<OfferRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    section.markDirty();
  };
  const move = (key: string, by: -1 | 1) => {
    setRows((prev) => {
      const i = prev.findIndex((r) => r.key === key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    section.markDirty();
  };
  const remove = (key: string) => {
    setRows((prev) => prev.filter((r) => r.key !== key));
    section.markDirty();
  };
  const add = () => {
    if (rows.length >= MAX_OFFERS) return;
    setRows((prev) => [...prev, blankOffer()]);
    section.markDirty();
  };
  const cancel = () => {
    setRows(baseline.current);
    setValidationError(null);
    section.reset();
  };

  return (
    <SectionShell
      id="offers"
      title={t("builder.editor.offers")}
      description={t("builder.editor.offersDesc")}
      icon={Gift}
      state={section.state}
      onSave={section.save}
      onCancel={cancel}
    >
      <div className="flex flex-col gap-3">
        <p className="flex items-start gap-1.5 rounded-lg bg-muted/40 p-2 text-[11px] text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" />
          {t("builder.editor.offersNotLive")}
        </p>

        {validationError && (
          <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert">
            <AlertCircle className="size-3.5" />
            {validationError}
          </p>
        )}

        {load === "loading" && (
          <div className="h-20 animate-pulse rounded-xl border bg-muted/30" aria-busy="true" />
        )}

        {load === "failed" && (
          <p className="flex items-center gap-1.5 text-xs text-destructive" role="alert">
            <AlertCircle className="size-3.5" />
            {t("builder.editor.offersLoadFailed")}
          </p>
        )}

        {load === "ready" && (
          <>
            {rows.length === 0 && (
              <div className="flex items-center justify-center rounded-xl border border-dashed py-8 text-sm text-muted-foreground">
                {t("builder.editor.noOffers")}
              </div>
            )}
            {rows.map((row, i) => (
              <OfferCard
                key={row.key}
                row={row}
                index={i}
                count={rows.length}
                replaces={row.trigger === "ON_DECLINE" ? declinedOfferIndex(rows, i) : null}
                pages={pages}
                onChange={change}
                onMove={move}
                onRemove={remove}
              />
            ))}
            <Button
              type="button"
              variant="outline"
              onClick={add}
              disabled={rows.length >= MAX_OFFERS}
              className="w-full"
            >
              <Plus className="size-4" />
              {t("builder.editor.addOffer")}
              <span className="ms-auto text-xs text-muted-foreground">
                {rows.length}/{MAX_OFFERS}
              </span>
            </Button>
          </>
        )}
      </div>
    </SectionShell>
  );
}
