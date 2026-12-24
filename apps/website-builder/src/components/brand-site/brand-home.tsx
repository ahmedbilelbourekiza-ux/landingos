import Link from "next/link";

import type { Locale } from "@landingos/i18n";

import {
  parseBrandSite,
  type BrandBackground,
  type BrandSection,
  type BrandSite,
} from "@/lib/brand-site/schema";
import type { StorefrontBrand } from "@/lib/storefront/brand";
import { brandCairo, brandCinzel, brandMessiri, BRAND_CAIRO_STACK } from "./font";
import { brandPrice } from "./price";
import { BrandHomeLabel } from "./brand-home-label";
import { BrandHomeFashion } from "./brand-home-fashion";

/* =============================================================================
 * BS.1 — a brand's home page: the brand's own website, nothing else.
 *
 * Server-rendered and JavaScript-free on purpose — the LB.44/LB.49 rule for
 * the storefront: nothing between the HTML and the first paint may depend on
 * a bundle, and a phone on a weak connection from a Facebook ad is the
 * expected visitor. The FAQ is <details>, the motion is one CSS fade that
 * honours prefers-reduced-motion.
 *
 * Every colour comes from the brand's theme (Brand.site.theme), every word
 * from its site document or its products — the component invents no copy
 * beyond structural labels, so a brand's words stay the brand's.
 *
 * Ornament vocabulary is deliberately narrow: thin gold rules, round
 * medallions, a honey drop, a mountain line, a leaf sprig. No crossing
 * strokes, no star or cross glyphs, no honeycomb pattern.
 * ========================================================================== */


export interface BrandHomeProduct {
  id: string;
  title: string;
  slug: string;
  price: unknown;
  currency: string;
  href: string;
  image: { url: string; altText: string | null } | null;
}

/* ---------------------------------------------------------------- ornaments */

function Drop({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size * 1.35} viewBox="0 0 20 27" aria-hidden="true">
      <path d="M10 0C10 0 0 12 0 17.5A10 9.5 0 0 0 20 17.5C20 12 10 0 10 0Z" fill={color} />
    </svg>
  );
}

function Mountains({ color, width = 180 }: { color: string; width?: number }) {
  return (
    <svg width={width} height={width * 0.22} viewBox="0 0 200 44" fill="none" aria-hidden="true">
      <path
        d="M2 42 L48 14 L66 26 L98 4 L128 30 L146 18 L198 42"
        stroke={color}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M86 12 L98 4 L108 13" stroke={color} strokeWidth="1.2" />
      <path d="M2 42 H198" stroke={color} strokeWidth="1" />
    </svg>
  );
}

function Sprig({ color, flip = false }: { color: string; flip?: boolean }) {
  return (
    <svg
      width="70"
      height="46"
      viewBox="0 0 70 46"
      fill="none"
      aria-hidden="true"
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d="M4 42 C22 34 40 22 66 6" stroke={color} strokeWidth="1.3" />
      <path d="M20 35 C16 26 20 20 26 18 C27 25 25 31 20 35Z" stroke={color} strokeWidth="1" />
      <path d="M34 27 C31 18 35 12 41 11 C42 18 39 24 34 27Z" stroke={color} strokeWidth="1" />
      <path d="M48 18 C46 11 50 6 55 5 C55 11 53 15 48 18Z" stroke={color} strokeWidth="1" />
      <path d="M24 32 C31 33 37 30 40 25 C33 24 28 27 24 32Z" stroke={color} strokeWidth="1" />
    </svg>
  );
}

function GoldRule({ gold }: { gold: string }) {
  return (
    <div className="flex items-center justify-center gap-3" aria-hidden="true">
      <span className="h-px w-16 sm:w-24" style={{ background: `linear-gradient(to left, ${gold}, transparent)` }} />
      <Drop color={gold} size={10} />
      <span className="h-px w-16 sm:w-24" style={{ background: `linear-gradient(to right, ${gold}, transparent)` }} />
    </div>
  );
}

function Medallion({
  brand,
  site,
  size = 112,
}: {
  brand: StorefrontBrand;
  site: BrandSite;
  size?: number;
}) {
  const t = site.theme;
  const letter = site.monogram || brand.name.trim().charAt(0).toUpperCase();
  return (
    <div
      className="relative grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 50% 40%, ${t.deep}, ${t.base} 75%)`,
        boxShadow: `0 0 0 2px ${t.gold}, 0 0 0 5px ${t.base}, 0 0 0 6px ${t.gold}`,
      }}
    >
      {brand.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo} alt={brand.name} className="h-3/4 w-3/4 rounded-full object-contain" />
      ) : (
        <span
          className="leading-none"
          style={{
            color: t.goldLight,
            fontFamily: "'Times New Roman', Georgia, serif",
            fontSize: size * 0.52,
            textShadow: "0 1px 0 rgba(0,0,0,0.35)",
          }}
        >
          {letter}
        </span>
      )}
    </div>
  );
}

function PhotoPlaceholder({ label, gold, tone }: { label: string; gold: string; tone: string }) {
  return (
    <div
      className="grid aspect-[4/3] w-full place-items-center rounded-xl p-4 text-center"
      style={{ border: `1.5px dashed ${gold}`, background: tone }}
      data-placeholder="photo"
    >
      <div className="space-y-2">
        <Mountains color={gold} width={120} />
        <p className="text-sm font-semibold" style={{ color: gold }}>
          {label}
        </p>
        <p className="text-xs tracking-widest opacity-70" style={{ color: gold }}>
          PLACEHOLDER
        </p>
      </div>
    </div>
  );
}

function SectionTitle({ title, gold, ink }: { title?: string; gold: string; ink: string }) {
  if (!title) return null;
  return (
    <div className="mb-8 space-y-3 text-center">
      <h2 className="text-2xl font-extrabold sm:text-3xl" style={{ color: ink }}>
        {title}
      </h2>
      <GoldRule gold={gold} />
    </div>
  );
}

/* ----------------------------------------------------------------- sections */

function ProductsBlock({
  section,
  site,
  products,
  locale,
}: {
  section: Extract<BrandSection, { type: "products" }>;
  site: BrandSite;
  products: BrandHomeProduct[];
  locale: Locale;
}) {
  const t = site.theme;
  const style = new Map(site.cards.map((c) => [c.slug, c]));
  return (
    <section id="products" className="px-4 py-14" style={{ background: t.cream, color: t.ink }}>
      <div className="mx-auto max-w-5xl">
        <SectionTitle title={section.title} gold={t.gold} ink={t.ink} />
        {section.intro ? (
          <p className="mx-auto -mt-3 mb-8 max-w-2xl text-center text-lg leading-loose opacity-85">
            {section.intro}
          </p>
        ) : null}
        {products.length === 0 ? (
          <p className="text-center text-lg opacity-75">قريباً</p>
        ) : (
          // BS.6 — centred: one or two boxes sat against the right edge of a
          // three-column grid, leaving the rest of the row empty.
          <ul className="flex flex-wrap justify-center gap-6" data-testid="brand-products">
            {products.map((p) => {
              const card = style.get(p.slug);
              const color = card?.color ?? t.deep;
              return (
                <li key={p.id} className="brand-fade w-full sm:w-[calc(50%-0.75rem)] lg:w-[calc(33.333%-1rem)]">
                  <Link
                    href={p.href}
                    data-product-slug={p.slug}
                    className="group block overflow-hidden rounded-2xl transition-transform duration-300 hover:-translate-y-0.5"
                    style={{
                      background: `linear-gradient(160deg, ${color}, ${t.base})`,
                      boxShadow: `0 0 0 1px ${t.gold}, 0 10px 30px -12px rgba(20,17,16,0.55)`,
                    }}
                  >
                    <div className="p-3">
                      <div className="overflow-hidden rounded-xl" style={{ boxShadow: `0 0 0 1px ${t.gold}` }}>
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image.url}
                            alt={p.image.altText ?? p.title}
                            className="aspect-square w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <PhotoPlaceholder label="صورة العلبة قريباً" gold={t.goldLight} tone="rgba(0,0,0,0.18)" />
                        )}
                      </div>
                    </div>
                    <div className="space-y-2 px-5 pb-6 pt-2 text-center">
                      <h3 className="text-xl font-extrabold leading-snug" style={{ color: t.goldLight }}>
                        {p.title}
                      </h3>
                      {card?.subtitle ? (
                        <p className="text-xs tracking-[0.2em]" style={{ color: t.goldLight, opacity: 0.8 }} dir="ltr">
                          {card.subtitle}
                        </p>
                      ) : null}
                      <p className="pt-1 text-3xl font-extrabold tabular-nums" style={{ color: "#FFF7E3" }}>
                        {brandPrice(p.price, p.currency, locale)}
                      </p>
                      <span
                        className="mt-3 inline-block rounded-full px-6 py-2.5 text-base font-semibold"
                        style={{ background: t.gold, color: t.base }}
                      >
                        شوف التفاصيل
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function TextBlock({ section, site, band }: { section: Extract<BrandSection, { type: "text" }>; site: BrandSite; band?: string }) {
  const t = site.theme;
  const dark = section.tone === "dark";
  const ink = dark ? t.goldLight : t.ink;
  return (
    <section className="px-4 py-14" style={{ background: dark ? (band ?? t.base) : t.cream, color: ink }}>
      <div className="mx-auto max-w-3xl text-center">
        <SectionTitle title={section.title} gold={t.gold} ink={ink} />
        <p className="whitespace-pre-line text-lg leading-loose" style={{ color: dark ? "#F3E6C8" : t.ink }}>
          {section.body}
        </p>
      </div>
    </section>
  );
}

function StepsBlock({ section, site, band }: { section: Extract<BrandSection, { type: "steps" }>; site: BrandSite; band?: string }) {
  const t = site.theme;
  return (
    <section className="px-4 py-14" style={{ background: band ?? t.base }}>
      <div className="mx-auto max-w-5xl">
        <SectionTitle title={section.title} gold={t.gold} ink={t.goldLight} />
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {section.items.map((s, i) => (
            <li
              key={i}
              className="brand-fade rounded-2xl p-6 text-center"
              style={{ boxShadow: `inset 0 0 0 1px ${t.gold}55`, background: `${t.deep}55` }}
            >
              <span
                className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full text-xl font-extrabold"
                style={{ boxShadow: `0 0 0 1.5px ${t.gold}`, color: t.goldLight }}
              >
                {i + 1}
              </span>
              <h3 className="text-lg font-bold" style={{ color: t.goldLight }}>
                {s.title}
              </h3>
              {s.text ? (
                <p className="mt-2 text-base leading-relaxed" style={{ color: "#EADBB9" }}>
                  {s.text}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* BS.4 — the lab's own paper. Every photograph is a thumbnail that opens full
   screen through `:target`, so it needs no JavaScript, keeps the shopper on the
   page (an in-app browser from an ad loses its place on a new tab), and the
   phone's back button closes it. The full-size file is one more tap away for
   pinching in on a number. */
function LabPhoto({ id, src, alt, t }: { id: string; src: string; alt: string; t: BrandSite["theme"] }) {
  return (
    <a
      href={`#${id}`}
      className="group block overflow-hidden rounded-lg bg-white"
      style={{ boxShadow: `0 0 0 1px ${t.gold}` }}
      aria-label={alt || undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" className="aspect-[3/4] w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]" />
    </a>
  );
}

function LabOverlay({ id, src, alt, back, t }: { id: string; src: string; alt: string; back: string; t: BrandSite["theme"] }) {
  return (
    <div id={id} className="brand-lightbox" role="dialog" aria-label={alt}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} loading="lazy" className="max-h-[78vh] w-auto max-w-full rounded-lg bg-white object-contain" />
      {alt ? <p className="max-w-xl text-center text-sm" style={{ color: t.goldLight }}>{alt}</p> : null}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <a href={src} target="_blank" rel="noopener" className="rounded-full px-4 py-2 text-sm font-semibold" style={{ background: t.gold, color: t.base }}>
          افتح الصورة كاملة
        </a>
        <a href={back} className="rounded-full px-4 py-2 text-sm font-semibold" style={{ boxShadow: `inset 0 0 0 1px ${t.gold}`, color: t.goldLight }}>
          رجوع
        </a>
      </div>
    </div>
  );
}

function LabBlock({ section, site, index }: { section: Extract<BrandSection, { type: "lab" }>; site: BrandSite; index: number }) {
  const t = site.theme;
  type Photo = { id: string; src: string; alt: string; back: string };
  const rowPhotos: Photo[][] = section.rows.map((r, i) =>
    (r.images ?? []).map((src, j, all) => ({
      id: `labimg-${index}-${i}-${j}`,
      src,
      alt: `${r.name}${r.report ? ` — N° ${r.report}` : ""}${all.length > 1 ? ` (${j + 1}/${all.length})` : ""}`,
      back: `#lab-${index}-${i}`,
    })),
  );
  const docs = section.documents ?? [];
  const docPhotos: Photo[] = docs.map((d, j) => ({
    id: `labdoc-${index}-${j}`,
    src: d.url,
    alt: d.caption ?? "",
    back: `#lab-docs-${index}`,
  }));
  const overlays = [...rowPhotos.flat(), ...docPhotos];
  return (
    <section id="lab" className="px-4 py-14" style={{ background: t.cream, color: t.ink }}>
      <div className="mx-auto max-w-5xl">
        <SectionTitle title={section.title} gold={t.gold} ink={t.ink} />
        {section.intro ? (
          <p className="mx-auto -mt-3 mb-8 max-w-3xl whitespace-pre-line text-center text-lg leading-loose">
            {section.intro}
          </p>
        ) : null}
        <ul className="grid gap-4 md:grid-cols-2">
          {section.rows.map((r, i) => (
            <li
              key={i}
              id={`lab-${index}-${i}`}
              className="brand-fade scroll-mt-24 overflow-hidden rounded-2xl bg-[#FFFDF7]"
              style={{ boxShadow: `0 0 0 1px ${t.gold}88` }}
            >
              <div
                className="flex items-center justify-between gap-3 px-5 py-3"
                style={{ background: r.color ?? t.deep }}
              >
                <div>
                  <h3 className="text-lg font-extrabold" style={{ color: t.goldLight }}>
                    {r.name}
                  </h3>
                  {r.nameFr ? (
                    <p className="text-[11px] tracking-[0.18em]" style={{ color: t.goldLight, opacity: 0.85 }} dir="ltr">
                      {r.nameFr}
                    </p>
                  ) : null}
                </div>
                {r.report ? (
                  <span className="rounded-full px-3 py-1 text-xs tabular-nums" style={{ boxShadow: `0 0 0 1px ${t.gold}`, color: t.goldLight }} dir="ltr">
                    N° {r.report}
                  </span>
                ) : null}
              </div>
              <div className="space-y-2 px-5 py-4 text-base leading-relaxed">
                {/* The sugar line is written whole by the brand («السكروز 3.22%،
                    والحد أقل من 5%»), so it carries no label of its own. */}
                {r.sugar ? <p className="font-semibold">{r.sugar}</p> : null}
                {r.pollen ? (
                  <div className="flex gap-2">
                    <span className="shrink-0 font-bold">حبوب الطلع:</span>
                    <span>{r.pollen}</span>
                  </div>
                ) : null}
                {r.extra ? <p className="text-sm opacity-80">{r.extra}</p> : null}
                {rowPhotos[i].length ? (
                  <div className="pt-2">
                    <p className="mb-2 text-sm font-bold" style={{ color: t.deep }}>ورقة التحليل</p>
                    <div className="grid grid-cols-3 gap-2">
                      {rowPhotos[i].map((ph) => (
                        <LabPhoto key={ph.id} id={ph.id} src={ph.src} alt={ph.alt} t={t} />
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {section.conclusion ? (
          <p className="mx-auto mt-8 max-w-3xl rounded-xl px-5 py-4 text-center text-lg" style={{ boxShadow: `inset 0 0 0 1px ${t.gold}`, background: "#FFF9EA" }}>
            {section.conclusion}
          </p>
        ) : null}
        {docs.length ? (
          <div id={`lab-docs-${index}`} className="mx-auto mt-10 max-w-5xl scroll-mt-24">
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
              {docPhotos.map((ph) => (
                <li key={ph.id} className="brand-fade">
                  <LabPhoto id={ph.id} src={ph.src} alt={ph.alt} t={t} />
                  {ph.alt ? <p className="mt-2 text-center text-sm leading-snug">{ph.alt}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {section.footnote ? (
          <p className="mx-auto mt-4 max-w-3xl whitespace-pre-line text-center text-sm leading-relaxed opacity-75">
            {section.footnote}
          </p>
        ) : null}
      </div>
      {overlays.map((o) => (
        <LabOverlay key={o.id} {...o} t={t} />
      ))}
    </section>
  );
}

function FaqBlock({ section, site, band }: { section: Extract<BrandSection, { type: "faq" }>; site: BrandSite; band?: string }) {
  const t = site.theme;
  return (
    <section id="faq" className="px-4 py-14" style={{ background: band ?? t.base }}>
      <div className="mx-auto max-w-3xl">
        <SectionTitle title={section.title} gold={t.gold} ink={t.goldLight} />
        <div className="space-y-3">
          {section.items.map((f, i) => (
            <details
              key={i}
              className="group rounded-xl px-5 py-4"
              style={{ boxShadow: `inset 0 0 0 1px ${t.gold}66`, background: `${t.deep}40` }}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold" style={{ color: t.goldLight }}>
                <span>{f.q}</span>
                <span className="transition-transform duration-300 group-open:rotate-180" aria-hidden="true">
                  <svg width="14" height="9" viewBox="0 0 14 9" fill="none">
                    <path d="M1 1l6 6 6-6" stroke={t.gold} strokeWidth="1.6" />
                  </svg>
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-line text-base leading-loose" style={{ color: "#EFE2C4" }}>
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function ImageBlock({ section, site }: { section: Extract<BrandSection, { type: "image" }>; site: BrandSite }) {
  const t = site.theme;
  return (
    <section className="px-4 py-12" style={{ background: t.cream }}>
      <figure className="mx-auto max-w-3xl">
        <div className="overflow-hidden rounded-2xl p-2" style={{ boxShadow: `0 0 0 1px ${t.gold}` }}>
          {section.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={section.url} alt={section.alt ?? ""} className="w-full rounded-xl object-cover" loading="lazy" />
          ) : (
            <PhotoPlaceholder label={section.alt || "صورة قريباً"} gold={t.gold} tone="#FFF9EA" />
          )}
        </div>
        {section.caption ? (
          <figcaption className="mt-3 text-center text-base" style={{ color: t.ink }}>
            {section.caption}
          </figcaption>
        ) : null}
      </figure>
    </section>
  );
}

/* ------------------------------------------------------------------- frame */

export function BrandSlogan({ site }: { site: BrandSite }) {
  if (!site.slogan) return null;
  const t = site.theme;
  return (
    <div
      className="px-4 py-2.5 text-center text-base font-semibold"
      style={{ background: t.deep, color: t.goldLight, borderBottom: `1px solid ${t.gold}` }}
      data-testid="brand-slogan"
    >
      «{site.slogan}»
    </div>
  );
}

function SocialLinks({ site }: { site: BrandSite }) {
  const s = site.socials;
  const t = site.theme;
  const links = [
    s.whatsapp ? { label: "واتساب", href: `https://wa.me/${s.whatsapp.replace(/[^\d]/g, "")}` } : null,
    s.instagram ? { label: "إنستغرام", href: s.instagram } : null,
    s.facebook ? { label: "فيسبوك", href: s.facebook } : null,
    s.tiktok ? { label: "تيك توك", href: s.tiktok } : null,
    s.website ? { label: "روابطنا", href: s.website } : null,
  ].filter((x): x is { label: string; href: string } => Boolean(x));
  if (!links.length) return null;
  return (
    <ul className="flex flex-wrap items-center justify-center gap-3">
      {links.map((l) => (
        <li key={l.label}>
          <a
            href={l.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-full px-4 py-2 text-sm font-semibold"
            style={{ boxShadow: `inset 0 0 0 1px ${t.gold}`, color: t.goldLight }}
          >
            {l.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function BrandFooter({ brand, site, band }: { brand: StorefrontBrand; site: BrandSite; band?: string }) {
  const t = site.theme;
  return (
    <footer className="px-4 pb-10 pt-12 text-center" style={{ background: band ?? t.base, borderTop: `1px solid ${t.gold}66` }}>
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-5">
        <Medallion brand={brand} site={site} size={72} />
        <p className="text-lg tracking-[0.3em]" style={{ color: t.goldLight, fontFamily: "'Times New Roman', Georgia, serif" }} dir="ltr">
          {brand.name.toUpperCase()}
        </p>
        {site.closingLine ? (
          <p className="text-2xl font-extrabold" style={{ color: t.goldLight }}>
            {site.closingLine}
          </p>
        ) : null}
        {site.footerNote ? (
          <p className="text-base" style={{ color: "#E9DAB6" }}>
            {site.footerNote}
          </p>
        ) : null}
        <SocialLinks site={site} />
        <Mountains color={t.gold} width={150} />
        <p className="text-xs" style={{ color: "#B9A57A" }}>
          © {new Date().getFullYear()} {brand.name}
        </p>
      </div>
    </footer>
  );
}

/* -------------------------------------------------------------------- page */

const FADE_CSS = `
@keyframes brand-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.brand-fade { animation: brand-fade-in .7s ease-out both; }
@media (prefers-reduced-motion: reduce) { .brand-fade { animation: none; } }
.brand-lightbox { position: fixed; inset: 0; z-index: 60; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 16px; background: rgba(20,17,16,.985); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); overflow-y: auto; }
.brand-lightbox:target { display: flex; }
@keyframes brand-flow { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
.brand-flow { background-size: 300% 300% !important; animation: brand-flow 18s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .brand-flow { animation: none; } .brand-video { display: none; } }
`;

/* ---------------------------------------------------------- BS.6 backdrop */

/** True when the merchant chose a background other than the theme's glow. */
function hasCustomBackground(bg: BrandBackground | undefined): bg is BrandBackground {
  if (!bg || bg.kind === "default") return false;
  if (bg.kind === "color") return Boolean(bg.color);
  if (bg.kind === "gradient") return Boolean(bg.colors && bg.colors.length >= 2);
  if (bg.kind === "image") return Boolean(bg.image);
  return Boolean(bg.video);
}

/**
 * The chosen background as one layer: `absolute` behind the top of the page,
 * or `fixed` behind the whole page. JavaScript-free like the rest of the
 * page: a muted, looping, inline <video> autoplays on phones, and visitors
 * who ask for less motion get the still poster and a still gradient.
 */
function Backdrop({ bg, fixed }: { bg: BrandBackground; fixed: boolean }) {
  // -z-10 inside an isolated parent: above its background, below its content.
  const place = `${fixed ? "fixed" : "absolute"} inset-0 -z-10 pointer-events-none`;
  if (bg.kind === "color") return <div aria-hidden="true" className={place} style={{ background: bg.color }} />;
  if (bg.kind === "gradient") {
    return (
      <div
        aria-hidden="true"
        className={`${place} ${bg.flow ? "brand-flow" : ""}`}
        style={{ background: `linear-gradient(${bg.angle}deg, ${(bg.colors ?? []).join(", ")})` }}
      />
    );
  }
  const veil = bg.shade > 0 ? <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${bg.shade / 100})` }} /> : null;
  if (bg.kind === "image") {
    return (
      <div aria-hidden="true" className={`${place} overflow-hidden`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg.image} alt="" className="h-full w-full object-cover" fetchPriority="high" />
        {veil}
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`${place} overflow-hidden`}
      style={bg.poster ? { background: `center / cover no-repeat url("${bg.poster}")` } : undefined}
    >
      <video className="brand-video h-full w-full object-cover" autoPlay muted loop playsInline preload="auto" poster={bg.poster}>
        <source src={bg.video} type={bg.video?.endsWith(".webm") ? "video/webm" : "video/mp4"} />
      </video>
      {veil}
    </div>
  );
}

export function BrandHome({
  brand,
  products,
  locale,
  homeHref,
}: {
  brand: StorefrontBrand;
  products: BrandHomeProduct[];
  locale: Locale;
  homeHref: string;
}) {
  const site = brand.site ?? parseBrandSite({})!;
  // BS.7 — the «label» look is its own page; the classic one below is untouched.
  if (site.style === "label") {
    return (
      <BrandHomeLabel
        brand={brand}
        site={site}
        products={products}
        locale={locale}
        homeHref={homeHref}
        fontClass={`${brandCairo.variable} ${brandCinzel.variable} ${brandMessiri.variable}`}
      />
    );
  }
  // BS.8 — so is the «fashion» look.
  if (site.style === "fashion") {
    return (
      <BrandHomeFashion
        brand={brand}
        site={site}
        products={products}
        locale={locale}
        homeHref={homeHref}
        fontClass={`${brandCairo.variable} ${brandCinzel.variable} ${brandMessiri.variable}`}
        renderLab={(section, index) => <LabBlock section={section} site={site} index={index} />}
      />
    );
  }
  const t = site.theme;
  // A site with no sections still shows its products — the minimum a brand
  // home owes a shopper.
  const sections: BrandSection[] = site.sections.some((s) => s.type === "products")
    ? site.sections
    : [{ type: "products", title: undefined, intro: undefined }, ...site.sections];
  // BS.6 — the merchant's background, and where it sits.
  const bg = hasCustomBackground(site.background) ? site.background : null;
  const pageBg = bg?.scope === "page";
  // Behind the whole page, the dark bands go see-through so it shows; the
  // light «paper» sections keep their colour so text stays readable.
  const band = pageBg ? "transparent" : undefined;
  const banner = site.heroLayout === "banner" && Boolean(site.heroImage);

  return (
    <div
      className={`${brandCairo.variable} min-h-screen`}
      dir="rtl"
      lang="ar"
      data-brand={brand.slug}
      style={{ fontFamily: t.font === "cairo" ? BRAND_CAIRO_STACK : undefined, background: t.base, colorScheme: "light", position: "relative", isolation: "isolate" }}
    >
      <style dangerouslySetInnerHTML={{ __html: FADE_CSS }} />
      {pageBg && bg ? <Backdrop bg={bg} fixed /> : null}
      <BrandSlogan site={site} />

      <header className="sticky top-0 z-20 px-4 py-3" style={{ background: `${t.base}${pageBg ? "B8" : "F2"}`, borderBottom: `1px solid ${t.gold}55`, backdropFilter: "blur(6px)" }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <Link href={homeHref} className="flex items-center gap-3">
            <Medallion brand={brand} site={site} size={40} />
            <span className="text-base tracking-[0.25em]" style={{ color: t.goldLight, fontFamily: "'Times New Roman', Georgia, serif" }} dir="ltr">
              {brand.name.toUpperCase()}
            </span>
          </Link>
          <a href="#products" className="rounded-full px-4 py-2 text-sm font-semibold" style={{ background: t.gold, color: t.base }}>
            {site.heroCta || "اطلب الآن"}
          </a>
        </div>
      </header>

      <main>
        {/* HERO — the gift box, in light. */}
        <section
          className={`relative isolate overflow-hidden text-center ${banner ? "px-3 pb-12 pt-6 sm:px-4" : "px-4 pb-14 pt-12"}`}
          style={{
            background: pageBg
              ? "transparent"
              : bg
                ? t.base
                : `radial-gradient(ellipse at 50% 0%, ${t.deep} 0%, ${t.base} 70%)`,
          }}
        >
          {bg && !pageBg ? <Backdrop bg={bg} fixed={false} /> : null}
          {banner ? (
            /* BS.6 — the main photo IS the top: a designed banner already
               carries the logo and the words, so the medallion card would
               only repeat it. */
            <div className="brand-fade mx-auto flex max-w-6xl flex-col items-center gap-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={site.heroImage}
                alt={site.heroTitle || brand.name}
                className="w-full rounded-2xl"
                style={{ boxShadow: `0 0 0 1px ${t.gold}, 0 24px 60px -24px rgba(0,0,0,0.75)` }}
                fetchPriority="high"
              />
              {site.heroTitle ? (
                <h1 className="text-3xl font-extrabold leading-snug sm:text-4xl" style={{ color: "#FFF4DA" }}>
                  {site.heroTitle}
                </h1>
              ) : (
                <h1 className="sr-only">{brand.name}</h1>
              )}
              <a
                href="#products"
                className="rounded-full px-8 py-3.5 text-lg font-extrabold"
                style={{ background: `linear-gradient(180deg, ${t.goldLight}, ${t.gold})`, color: t.base, boxShadow: `0 8px 24px -10px ${t.gold}` }}
              >
                {site.heroCta || "اطلب الآن"}
              </a>
            </div>
          ) : (
          <>
          <div
            className="brand-fade mx-auto flex max-w-3xl flex-col items-center gap-5 rounded-[2rem] px-5 py-10"
            style={{ boxShadow: `inset 0 0 0 1px ${t.gold}, inset 0 0 0 6px ${t.base}00, inset 0 0 0 7px ${t.gold}55` }}
          >
            <div className="flex items-end justify-center gap-2">
              <Sprig color={t.gold} />
              <Medallion brand={brand} site={site} />
              <Sprig color={t.gold} flip />
            </div>
            <p className="text-2xl tracking-[0.35em] sm:text-3xl" style={{ color: t.goldLight, fontFamily: "'Times New Roman', Georgia, serif" }} dir="ltr">
              {brand.name.toUpperCase()}
            </p>
            <Mountains color={t.gold} />
            {site.heroTitle ? (
              <h1 className="text-3xl font-extrabold leading-snug sm:text-4xl" style={{ color: "#FFF4DA" }}>
                {site.heroTitle}
              </h1>
            ) : (
              <h1 className="sr-only">{brand.name}</h1>
            )}
            {site.heroText || brand.description ? (
              <p className="max-w-xl text-lg leading-loose" style={{ color: "#EFE0BE" }}>
                {site.heroText || brand.description}
              </p>
            ) : null}
            <a
              href="#products"
              className="mt-2 rounded-full px-8 py-3.5 text-lg font-extrabold"
              style={{ background: `linear-gradient(180deg, ${t.goldLight}, ${t.gold})`, color: t.base, boxShadow: `0 8px 24px -10px ${t.gold}` }}
            >
              {site.heroCta || "اطلب الآن"}
            </a>
          </div>
          <div className="mx-auto mt-8 max-w-2xl">
            <div className="rounded-2xl p-2" style={{ boxShadow: `0 0 0 1px ${t.gold}` }}>
              {site.heroImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={site.heroImage} alt={brand.name} className="w-full rounded-xl object-cover" fetchPriority="high" />
              ) : (
                <PhotoPlaceholder label="صورة علبة الهدية قريباً" gold={t.goldLight} tone="rgba(255,255,255,0.03)" />
              )}
            </div>
          </div>
          </>
          )}
        </section>

        {sections.map((s, i) => {
          switch (s.type) {
            case "products":
              return <ProductsBlock key={i} section={s} site={site} products={products} locale={locale} />;
            case "text":
              return <TextBlock key={i} section={s} site={site} band={band} />;
            case "steps":
              return <StepsBlock key={i} section={s} site={site} band={band} />;
            case "lab":
              return <LabBlock key={i} index={i} section={s} site={site} />;
            case "faq":
              return <FaqBlock key={i} section={s} site={site} band={band} />;
            case "image":
              return <ImageBlock key={i} section={s} site={site} />;
          }
        })}
      </main>

      <BrandFooter brand={brand} site={site} band={band} />
    </div>
  );
}
