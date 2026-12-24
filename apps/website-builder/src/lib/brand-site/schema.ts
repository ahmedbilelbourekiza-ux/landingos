import { z } from "zod";

import type { LandingThemeData } from "../../types/theme.ts";

/* =============================================================================
 * BS.1 — A BRAND'S OWN WEBSITE, as one validated document (`Brand.site`).
 *
 * A brand used to be a NAME a page wore (LB.36). This is what makes it a
 * website: its own palette and type, its own home page made of ordered
 * sections, its own footer, socials and thank-you line. The storefront reads
 * it in three places — the brand home, every product page of the brand, and
 * the order confirmation — so a shopper who arrives from an ad on one bundle
 * and taps "home" lands on the BRAND, never on the store's other products.
 *
 * Every field is optional on read: `parseBrandSite` never throws on a stored
 * document, it keeps what validates and drops what does not, because a typo
 * in a merchant's FAQ must not take a live shop down. The WRITE path (the
 * brands PATCH route) validates strictly with the same schema, so a stored
 * document is valid unless it was written by hand.
 * ========================================================================== */

const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "a colour like #C9A24A");

const text = (max: number) => z.string().trim().max(max);
const url = z.string().trim().max(2000);
/**
 * A picture the shopper can OPEN, so it ends up in an `href` as well as a
 * `src`: only a web address or a path on this site, never `javascript:`.
 */
const imageUrl = url.regex(/^(https?:\/\/|\/(?!\/))/i, "an https:// address or an uploaded image");

export const BrandThemeSchema = z.object({
  /** The dark base of the site (header, hero, footer). */
  base: hex.default("#141110"),
  /** The second deep colour — bands, buttons. */
  deep: hex.default("#5A1420"),
  /** Lines, frames, medallion, prices. */
  gold: hex.default("#C9A24A"),
  /** Gold for TEXT on the dark base (the plain gold is too dim there). */
  goldLight: hex.default("#E3C77A"),
  /** The light sections' paper. */
  cream: hex.default("#F6EEDC"),
  /** Ink on the light sections. */
  ink: hex.default("#141110"),
  font: z.enum(["cairo", "system"]).default("cairo"),
});
export type BrandTheme = z.infer<typeof BrandThemeSchema>;

const TextSection = z.object({
  type: z.literal("text"),
  title: text(160).optional(),
  body: text(3000),
  tone: z.enum(["dark", "light"]).default("light"),
});

const ProductsSection = z.object({
  type: z.literal("products"),
  title: text(160).optional(),
  intro: text(600).optional(),
});

const StepsSection = z.object({
  type: z.literal("steps"),
  title: text(160).optional(),
  items: z.array(z.object({ title: text(120), text: text(400).optional() })).max(8),
});

const LabRow = z.object({
  name: text(80),
  nameFr: text(80).optional(),
  /** The label colour of this honey — the row's swatch. */
  color: hex.optional(),
  report: text(40).optional(),
  /** Written as the merchant wants it read, e.g. «السكروز 3.22%، والحد أقل من 5%». */
  sugar: text(160).optional(),
  pollen: text(160).optional(),
  extra: text(240).optional(),
  /**
   * BS.4 — photographs of THIS honey's actual report, page by page. The words
   * above are the brand quoting the lab; these are the lab, so a shopper can
   * check the number against the paper instead of taking the brand's word.
   */
  images: z.array(imageUrl).max(6).default([]),
  /** BS.7 — «label» look: this honey's round lid medallion (the strip of honeys under the top). */
  medallion: imageUrl.optional(),
  /** BS.7 — «label» look: the middle panel of this honey's jar label, shown at the top of its card. */
  art: imageUrl.optional(),
});

/** A lab document that belongs to no single honey — a certificate, a summary. */
const LabDocument = z.object({
  url: imageUrl,
  caption: text(200).optional(),
});

const LabSection = z.object({
  type: z.literal("lab"),
  title: text(160).optional(),
  intro: text(800).optional(),
  rows: z.array(LabRow).max(12),
  /** The lab's own conclusion word, quoted as theirs. */
  conclusion: text(240).optional(),
  footnote: text(800).optional(),
  /** BS.4 — the scanned reports shown as a gallery under the rows. */
  documents: z.array(LabDocument).max(12).default([]),
});

const FaqSection = z.object({
  type: z.literal("faq"),
  title: text(160).optional(),
  items: z.array(z.object({ q: text(240), a: text(1200) })).max(20),
});

const ImageSection = z.object({
  type: z.literal("image"),
  url: url.optional(),
  alt: text(200).optional(),
  caption: text(300).optional(),
});

export const BrandSectionSchema = z.discriminatedUnion("type", [
  TextSection,
  ProductsSection,
  StepsSection,
  LabSection,
  FaqSection,
  ImageSection,
]);
export type BrandSection = z.infer<typeof BrandSectionSchema>;

/**
 * BS.6 — a background the merchant chooses instead of the theme's fixed
 * radial glow: one colour, a gradient of 2–5 colours (optionally flowing),
 * a photo, or a muted looping video. `shade` darkens a photo/video so the
 * gold text stays readable. `scope` says where it sits: behind the top of
 * the home page only, or fixed behind the whole home page (the dark bands
 * turn see-through; the light «paper» sections stay as they are).
 */
export const BrandBackgroundSchema = z.object({
  kind: z.enum(["default", "color", "gradient", "image", "video"]).default("default"),
  scope: z.enum(["hero", "page"]).default("hero"),
  color: hex.optional(),
  colors: z.array(hex).min(2).max(5).optional(),
  angle: z.number().int().min(0).max(360).default(160),
  /** The gradient drifts slowly (off for visitors who ask for less motion). */
  flow: z.boolean().default(false),
  image: imageUrl.optional(),
  video: imageUrl.optional(),
  /** Shown while the video loads, and instead of it when it cannot play. */
  poster: imageUrl.optional(),
  /** 0–85 % black veil over a photo or video. */
  shade: z.number().int().min(0).max(85).default(35),
});
export type BrandBackground = z.infer<typeof BrandBackgroundSchema>;

/** Per product card: the honey's own label colour and a second-language line. */
const CardStyle = z.object({
  slug: text(160),
  color: hex.optional(),
  subtitle: text(120).optional(),
});

/**
 * BS.7 — the home page's look. `classic`: the BS.1–BS.6 page (cream paper
 * sections between dark bands). `label`: the jar label itself — black, thin
 * gold frames, the lid medallion as the top, each honey's lab card in its
 * label colour. The label look draws its own backgrounds, so `background`
 * and `heroImage` do not apply to it.
 * BS.8 — `fashion`: a clothing store — light paper, tall photos, hairlines, no
 * ornaments, the logo full size on a dark header and footer.
 */
export const BrandStyleSchema = z.enum(["classic", "label", "fashion"]);
const Badges = z.array(text(40)).max(4);

export const BrandSiteSchema = z.object({
  theme: BrandThemeSchema.prefault({}),
  style: BrandStyleSchema.default("classic"),
  /** BS.7 — a round medallion image (the jar's lid sticker): the top, header and footer of the label look. */
  medallion: imageUrl.optional(),
  /** BS.8 — the logo cropped to its own edges, see-through: header and footer of the fashion look. Else the brand's logo. */
  wordmark: imageUrl.optional(),
  /** BS.7 — up to four short marks under the top's text, as printed on the box («طبيعي 100%»…). */
  badges: Badges.default([]),
  /** Shown in the medallion when the brand has no logo image. */
  monogram: text(3).optional(),
  /** The line shown on EVERY page of the brand (top bar). */
  slogan: text(200).optional(),
  heroTitle: text(160).optional(),
  heroText: text(600).optional(),
  heroImage: url.optional(),
  heroCta: text(60).optional(),
  /**
   * BS.6 — how the top of the home page is laid out. `card`: the gold-framed
   * medallion card with the main photo under it. `banner`: the main photo
   * IS the top — full width, as designed (a banner that already carries the
   * logo and the words), with the button under it.
   */
  heroLayout: z.enum(["card", "banner"]).default("card"),
  background: BrandBackgroundSchema.optional(),
  sections: z.array(BrandSectionSchema).max(20).default([]),
  cards: z.array(CardStyle).max(40).default([]),
  closingLine: text(200).optional(),
  footerNote: text(300).optional(),
  /** Replaces the default confirmation sentence after an order. */
  thankYou: text(300).optional(),
  socials: z
    .object({
      whatsapp: text(40).optional(),
      instagram: url.optional(),
      facebook: url.optional(),
      tiktok: url.optional(),
      website: url.optional(),
    })
    .prefault({}),
});
export type BrandSite = z.infer<typeof BrandSiteSchema>;

/**
 * A stored document → a usable one, never throwing. Sections that fail
 * validation are dropped one by one rather than failing the whole site.
 */
export function parseBrandSite(raw: unknown): BrandSite | null {
  if (!raw || typeof raw !== "object") return null;
  const whole = BrandSiteSchema.safeParse(raw);
  if (whole.success) return whole.data;

  const r = raw as Record<string, unknown>;
  const sections = Array.isArray(r.sections)
    ? r.sections.flatMap((s) => {
        const p = BrandSectionSchema.safeParse(s);
        return p.success ? [p.data] : [];
      })
    : [];
  // BS.6 — a broken background or layout drops ITSELF, never the whole site.
  const bg = BrandBackgroundSchema.safeParse(r.background);
  const layout = z.enum(["card", "banner"]).safeParse(r.heroLayout);
  // BS.7 — the same for the look, its medallion and its badges.
  const style = BrandStyleSchema.safeParse(r.style);
  const medallion = imageUrl.safeParse(r.medallion);
  const wordmark = imageUrl.safeParse(r.wordmark);
  const badges = Badges.safeParse(r.badges);
  const rest = BrandSiteSchema.safeParse({
    ...r,
    sections: [],
    cards: [],
    background: bg.success ? bg.data : undefined,
    heroLayout: layout.success ? layout.data : undefined,
    style: style.success ? style.data : undefined,
    medallion: medallion.success ? medallion.data : undefined,
    wordmark: wordmark.success ? wordmark.data : undefined,
    badges: badges.success ? badges.data : undefined,
  });
  if (!rest.success) {
    const theme = BrandThemeSchema.safeParse(r.theme ?? {});
    return BrandSiteSchema.parse({ theme: theme.success ? theme.data : {}, sections });
  }
  const cards = Array.isArray(r.cards)
    ? r.cards.flatMap((c) => {
        const p = CardStyle.safeParse(c);
        return p.success ? [p.data] : [];
      })
    : [];
  return { ...rest.data, sections, cards };
}

/**
 * The landing-page theme a brand's PRODUCT pages wear when the page itself
 * has none chosen: cream paper, deep-colour buttons, gold accents — the gift
 * box, in the template's token vocabulary.
 */
export function brandLandingTheme(site: BrandSite, brandId: string): LandingThemeData {
  const t = site.theme;
  // BS.8 — a clothing store's pages are neutral, not the gift box's warm cream.
  const fashion = site.style === "fashion";
  return {
    id: `brand-${brandId}`,
    name: "Brand",
    primary: t.deep,
    primaryForeground: "#FFFFFF",
    accent: t.gold,
    background: t.cream,
    card: fashion ? "#FFFFFF" : "#FFFDF7",
    text: t.ink,
    muted: fashion ? "#F3F1EE" : "#EFE3C8",
    border: fashion ? "#E2DFDA" : "#E2D2AE",
    cardRadius: "1rem",
    buttonRadius: "0.75rem",
    inputRadius: "0.6rem",
    cardShadow: "0 1px 3px rgba(20,17,16,0.08), 0 1px 2px rgba(20,17,16,0.05)",
    badgeRadius: "0.5rem",
  };
}

/** The font stack a brand asked for. */
export function brandFontFamily(site: BrandSite): string {
  return site.theme.font === "cairo"
    ? "'Cairo', 'Segoe UI', Tahoma, sans-serif"
    : "system-ui, 'Segoe UI', Tahoma, sans-serif";
}
