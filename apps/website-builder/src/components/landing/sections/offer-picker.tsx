"use client";

import * as React from "react";
import { Check, Package, PackagePlus } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/landing/format";
import { STOREFRONT_COPY } from "@/lib/landing/mock-order-form";
import { offerParcelFee, type OfferStep, type StorefrontOffer } from "@/lib/landing/offer-quote";

/* =============================================================================
 * OFF.1 — the offers on the order form.
 *
 * Each offer is one tick box, and its DELIVERY LINE is printed on the card
 * itself, before the box is ticked — the customer learns what a separate
 * parcel costs before agreeing to it, not after:
 *   same parcel               → no extra delivery fee
 *   separate parcel, fixed    → that fee, or "free" at 0
 *   separate parcel, main fee → the fee of the wilaya + method already chosen;
 *                               until one is chosen, the card says the fee
 *                               appears with the wilaya (the summary and the
 *                               button only ever add a KNOWN fee, and the form
 *                               cannot be sent without a wilaya).
 *
 * THE DECLINE STEP: an offer with a fallback (an ON_DECLINE offer after it in
 * the merchant's list) carries a "no thanks" button. Pressing it replaces the
 * card with the fallback, so one card of a chain is on screen at a time and
 * the customer can only ever accept one of them, which is what the checkout
 * honours too (`acceptedOffers`). An offer with no fallback has no button:
 * leaving its box unticked already says no.
 *
 * Arabic and right-to-left like the rest of the storefront form, whose copy is
 * fixed Arabic (`STOREFRONT_COPY`), not the console's catalogue.
 * ========================================================================== */

export const OFFER_COPY = {
  heading: "عروض خاصة مع طلبك",
  add: "أضف إلى طلبي",
  sameParcel: "يصلك في نفس الطرد — بدون رسوم توصيل إضافية",
  ownParcelFee: (fee: string) => `يصلك في طرد منفصل — رسوم توصيل إضافية: ${fee}`,
  ownParcelFree: "يصلك في طرد منفصل — توصيله مجاني",
  ownParcelPending: "يصلك في طرد منفصل — برسوم توصيل إضافية تظهر بعد اختيار الولاية",
  summaryFee: (title: string) => `توصيل الطرد المنفصل (${title})`,
  decline: "لا شكراً",
} as const;

/** The delivery line printed on an offer's card. */
export function offerDeliveryLine(
  offer: Pick<StorefrontOffer, "fulfilment" | "ownParcelDeliveryFee">,
  mainShipping: number | null,
  currency: string,
): string {
  if (offer.fulfilment !== "OWN_ORDER") return OFFER_COPY.sameParcel;
  const fee = offerParcelFee(offer, mainShipping);
  if (fee === null) return OFFER_COPY.ownParcelPending;
  if (fee === 0) return OFFER_COPY.ownParcelFree;
  return OFFER_COPY.ownParcelFee(formatPrice(fee, currency));
}

export function OfferPicker({
  steps,
  accepted,
  onToggle,
  onDecline,
  mainShipping,
  currency,
}: {
  /** One step per chain: the offer on screen now (`visibleOfferSteps`). */
  steps: readonly OfferStep[];
  accepted: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
  /** "No thanks" on a step with a fallback: show the next offer in its place. */
  onDecline: (id: string) => void;
  mainShipping: number | null;
  currency: string;
}) {
  if (steps.length === 0) return null;
  return (
    <fieldset className="flex flex-col gap-2" dir="rtl" data-testid="offer-picker">
      <legend className="mb-1.5 text-sm font-semibold">{OFFER_COPY.heading}</legend>
      {steps.map(({ offer, hasFallback }) => {
        const on = accepted.has(offer.id);
        const own = offer.fulfilment === "OWN_ORDER";
        const DeliveryIcon = own ? PackagePlus : Package;
        const inputId = `offer-${offer.id}`;
        return (
          // Keyed by chain, not offer: the fallback takes the declined card's
          // place, rather than a new card appearing somewhere else.
          <div key={offer.chainId} className="flex flex-col gap-1">
          <label
            htmlFor={inputId}
            data-offer-id={offer.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 border p-3 transition-colors",
              on ? "border-transparent" : "border-input hover:bg-accent/40",
            )}
            style={{
              borderRadius: "var(--theme-input-radius)",
              ...(on ? { boxShadow: "0 0 0 2px var(--theme-primary)" } : {}),
            }}
          >
            <input
              id={inputId}
              type="checkbox"
              className="peer sr-only"
              checked={on}
              onChange={(e) => onToggle(offer.id, e.target.checked)}
            />
            {/* The visible box. The real input is visually hidden but stays
                focusable, so the keyboard and a screen reader get a native
                checkbox; the ring follows its focus. */}
            <span
              aria-hidden
              className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
              style={
                on
                  ? {
                      backgroundColor: "var(--theme-primary)",
                      borderColor: "var(--theme-primary)",
                      color: "var(--theme-primary-foreground)",
                    }
                  : { borderColor: "var(--theme-border)" }
              }
            >
              {on && <Check className="size-3.5" />}
            </span>

            {offer.image && (
              // eslint-disable-next-line @next/next/no-img-element -- merchant URLs, any host
              <img
                src={offer.image}
                alt=""
                loading="lazy"
                className="size-14 shrink-0 rounded-md object-cover"
              />
            )}

            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-semibold">{offer.headline || offer.title}</span>
                <span className="flex items-baseline gap-1.5 tabular-nums">
                  {offer.compareAtPrice !== null && offer.compareAtPrice > offer.price && (
                    <s className="text-xs" style={{ color: "var(--theme-text-muted)" }}>
                      {formatPrice(offer.compareAtPrice, currency)}
                    </s>
                  )}
                  <span className="font-bold">{formatPrice(offer.price, currency)}</span>
                </span>
              </span>
              {offer.headline && offer.headline !== offer.title && (
                <span className="text-xs" style={{ color: "var(--theme-text-muted)" }}>
                  {offer.title}
                </span>
              )}
              {offer.description && (
                <span className="text-xs leading-relaxed" style={{ color: "var(--theme-text-muted)" }}>
                  {offer.description}
                </span>
              )}
              <span
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium"
                data-testid="offer-delivery"
              >
                <DeliveryIcon className="size-3.5 shrink-0" style={{ color: "var(--theme-accent)" }} aria-hidden />
                {offerDeliveryLine(offer, mainShipping, currency)}
              </span>
              <span className="sr-only">{OFFER_COPY.add}</span>
            </span>
          </label>
          {hasFallback && !on && (
            // Outside the label, so pressing it never ticks the box.
            <button
              type="button"
              className="self-start px-1 text-xs underline underline-offset-2"
              style={{ color: "var(--theme-text-muted)" }}
              onClick={() => onDecline(offer.id)}
              data-testid="offer-decline"
            >
              {OFFER_COPY.decline}
            </button>
          )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** The summary rows an accepted offer adds: its price, and its parcel's fee. */
export function OfferSummaryRows({
  lines,
  currency,
}: {
  lines: readonly { id: string; title: string; price: number; fulfilment: string; fee: number | null }[];
  currency: string;
}) {
  return (
    <>
      {lines.map((line) => (
        <React.Fragment key={line.id}>
          <div className="flex justify-between" data-testid="summary-offer">
            <span className="text-muted-foreground">{line.title}</span>
            <span className="tabular-nums">{formatPrice(line.price, currency)}</span>
          </div>
          {line.fulfilment === "OWN_ORDER" && (
            <div className="flex justify-between" data-testid="summary-offer-fee">
              <span className="text-muted-foreground">{OFFER_COPY.summaryFee(line.title)}</span>
              <span className="tabular-nums">
                {line.fee === null
                  ? "—"
                  : line.fee === 0
                    ? STOREFRONT_COPY.freeShippingValue
                    : formatPrice(line.fee, currency)}
              </span>
            </div>
          )}
        </React.Fragment>
      ))}
    </>
  );
}
