import { Cairo } from "next/font/google";

/* BS.1 — the brand sites' Arabic face. One instance for the whole app (a
 * next/font call per module would ship the face twice). Self-hosted by Next at
 * build time, so a shopper's phone never calls Google. */
export const brandCairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "800"],
  display: "swap",
  variable: "--font-brand-cairo",
});

export const BRAND_CAIRO_STACK = "var(--font-brand-cairo), 'Cairo', 'Segoe UI', Tahoma, sans-serif";
