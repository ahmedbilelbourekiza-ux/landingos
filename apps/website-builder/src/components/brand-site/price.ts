import { formatMoney, type Locale } from "@landingos/i18n";

/** «8 900 دج» — whole dinars, the way the jars and the ads write a price.
 *  Other currencies keep the platform's formatter. Shared by both brand-home
 *  looks (BS.7 moved it out of brand-home.tsx unchanged). */
export function brandPrice(price: unknown, currency: string, locale: Locale): string {
  if (currency !== "DZD") return formatMoney(String(price), locale, currency);
  const n = Math.round(Number(price));
  // BS.6 — the number is ISOLATED left-to-right (U+2066 … U+2069). Inside an
  // Arabic line, «9 900» is two numbers split by a space, and the browser laid
  // them out right to left: the live card read «900 9 دج».
  const grouped = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n).replace(/[  ]/g, " ");
  return `⁦${grouped}⁩ دج`;
}
