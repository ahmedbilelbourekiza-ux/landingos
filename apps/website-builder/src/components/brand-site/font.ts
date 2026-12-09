import { Cairo, Cinzel } from "next/font/google";
import localFont from "next/font/local";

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

/* BS.7 — the «label» look's two extra faces: Cinzel for the brand name (the
 * engraved capitals of the jar label) and El Messiri for Arabic headings.
 * Declared here once like Cairo; a browser only downloads a face a page
 * actually uses, so the classic look costs nothing. */
export const brandCinzel = Cinzel({
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
  variable: "--font-brand-cinzel",
});

// Bundled with the app (SIL OFL 1.1, fonts/ElMessiri-OFL.txt) instead of
// next/font/google: Turbopack's Google loader fails on this face
// ("next/font/google queries have exactly one entry").
export const brandMessiri = localFont({
  src: "./fonts/ElMessiri-wght.woff",
  weight: "400 700",
  display: "swap",
  variable: "--font-brand-messiri",
});
