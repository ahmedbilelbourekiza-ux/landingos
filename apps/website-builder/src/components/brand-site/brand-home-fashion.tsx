import type { ReactNode } from "react";
import Link from "next/link";

import type { Locale } from "@landingos/i18n";

import type { BrandSection, BrandSite } from "@/lib/brand-site/schema";
import type { StorefrontBrand } from "@/lib/storefront/brand";
import type { BrandHomeProduct } from "./brand-home";
import { BRAND_CAIRO_STACK } from "./font";
import { brandPrice } from "./price";

/* =============================================================================
 * BS.8 — the «fashion» look: a clothing store's home page.
 *
 * The photographs do the talking: light paper, square edges, hairlines, tall
 * 4:5 product photos two to a row on a phone, and no ornament at all — no
 * medallion ring, no drop, no mountain line. The dark base appears twice, in
 * the header and the footer, where the logo sits at its full size.
 *
 * Same rules as the other looks: server-rendered, no JavaScript, every colour
 * from the brand's theme and every word from its document.
 * ========================================================================== */

const CSS = `
.bf { background: var(--bf-paper); color: var(--bf-ink); min-height: 100vh; }
.bf a { color: inherit; text-decoration: none; }
.bf-wrap { max-width: 1200px; margin: 0 auto; padding: 0 16px; }
.bf-slogan { background: var(--bf-accent); color: #fff; text-align: center; font-size: 14px; font-weight: 600; padding: 8px 16px; }
.bf-head { position: sticky; top: 0; z-index: 20; background: var(--bf-base); color: #fff; }
.bf-head .bf-wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 76px; }
.bf-logo { display: inline-flex; align-items: center; }
.bf-logo img { display: block; height: 46px; width: auto; max-width: min(56vw, 230px); object-fit: contain; }
.bf-logo b { font-family: var(--font-brand-cinzel), 'Times New Roman', Georgia, serif; font-weight: 500; font-size: 24px; letter-spacing: .2em; color: var(--bf-gold); }
.bf-nav { display: none; gap: 36px; font-size: 15px; }
.bf-nav a { padding: 6px 0; border-bottom: 1px solid transparent; transition: border-color .2s; }
.bf-nav a:hover { border-color: var(--bf-gold); }
.bf-head-cta { border: 1px solid rgba(255,255,255,.55); padding: 9px 16px; font-size: 14px; font-weight: 600; transition: background .2s, color .2s; }
.bf .bf-head-cta:hover { background: #fff; color: var(--bf-base); }
.bf-h { font-family: var(--font-brand-messiri), var(--font-brand-cairo), 'Segoe UI', Tahoma, sans-serif; font-weight: 700; line-height: 1.35; text-wrap: balance; }
.bf-btn { display: inline-block; background: var(--bf-accent); color: #fff; padding: 15px 40px; font-size: 17px; font-weight: 700; transition: opacity .2s; }
.bf .bf-btn { color: #fff; }
.bf-btn:hover { opacity: .88; }
.bf-hero { position: relative; isolation: isolate; overflow: hidden; background: var(--bf-sand); }
.bf-hero-photo img { display: block; width: 100%; aspect-ratio: 1 / 1; object-fit: cover; object-position: 50% 12%; }
.bf-hero-copy { padding: 28px 20px 40px; text-align: center; }
.bf-hero-copy h1 { font-size: 34px; }
.bf-hero-copy p { margin: 12px auto 0; max-width: 30em; font-size: 17px; line-height: 1.9; opacity: .82; }
.bf-hero-copy .bf-btn { margin-top: 24px; }
.bf-hero.is-dark { color: #fff; }
.bf-hero.is-wide .bf-hero-photo img { aspect-ratio: auto; }
.bf-marks { border-bottom: 1px solid var(--bf-line); }
.bf-marks ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 28px; padding: 16px; margin: 0; list-style: none; font-size: 14px; font-weight: 600; }
.bf-sec { padding: 56px 0; scroll-margin-top: 76px; }
.bf-sec.is-sand { background: var(--bf-sand); }
.bf-sec.is-dark { background: var(--bf-base); color: #fff; }
.bf-title { text-align: center; margin-bottom: 32px; }
.bf-title h2 { font-size: 28px; }
.bf-title p { margin: 8px auto 0; max-width: 40em; font-size: 16px; line-height: 1.9; opacity: .72; }
.bf-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px 12px; list-style: none; margin: 0; padding: 0; }
.bf-grid.is-odd > li:first-child { grid-column: 1 / -1; }
.bf-photo { overflow: hidden; background: var(--bf-sand); aspect-ratio: 4 / 5; }
.bf-photo img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform .6s ease; }
.bf-card:hover .bf-photo img { transform: scale(1.035); }
.bf-card { display: block; text-align: center; }
.bf-card h3 { margin-top: 14px; font-size: 16px; font-weight: 600; line-height: 1.6; }
.bf-card .bf-sub { margin-top: 2px; font-size: 13px; letter-spacing: .08em; opacity: .62; }
.bf-card .bf-price { margin-top: 4px; font-size: 19px; font-weight: 800; color: var(--bf-accent); }
.bf-card .bf-more { display: inline-block; margin-top: 8px; font-size: 14px; font-weight: 600; border-bottom: 1px solid currentColor; padding-bottom: 2px; }
.bf-steps { display: grid; gap: 0; list-style: none; margin: 0; padding: 0; }
.bf-steps li { display: grid; grid-template-columns: 44px 1fr; gap: 0 12px; padding: 18px 0; border-top: 1px solid var(--bf-line); }
.bf-steps span { font-size: 28px; line-height: 1.3; font-weight: 700; color: var(--bf-accent); }
.bf-steps h3 { font-size: 18px; font-weight: 700; }
.bf-steps p { grid-column: 2; font-size: 16px; line-height: 1.8; opacity: .76; }
.bf-faq { max-width: 760px; margin: 0 auto; border-bottom: 1px solid var(--bf-line); }
.bf-faq details { border-top: 1px solid var(--bf-line); }
.bf-faq summary { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 2px; cursor: pointer; list-style: none; font-size: 17px; font-weight: 600; }
.bf-faq summary::-webkit-details-marker { display: none; }
.bf-faq summary svg { flex: none; transition: transform .25s; }
.bf-faq details[open] summary svg { transform: rotate(180deg); }
.bf-faq p { padding: 0 2px 20px; font-size: 16px; line-height: 1.95; opacity: .8; white-space: pre-line; }
.bf-text { max-width: 720px; margin: 0 auto; text-align: center; font-size: 17px; line-height: 2; white-space: pre-line; }
.bf-figure { max-width: 900px; margin: 0 auto; }
.bf-figure img { display: block; width: 100%; }
.bf-figure figcaption { margin-top: 12px; text-align: center; font-size: 15px; opacity: .75; }
.bf-foot { background: var(--bf-base); color: #fff; text-align: center; padding: 56px 16px 32px; }
.bf-foot .bf-logo img { height: auto; width: min(76vw, 320px); max-width: none; max-height: 220px; }
.bf-foot .bf-close { margin-top: 24px; font-size: 24px; }
.bf-foot .bf-note { margin-top: 8px; font-size: 15px; opacity: .78; }
.bf-foot ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 24px; list-style: none; margin: 24px 0 0; padding: 0; font-size: 15px; font-weight: 600; }
.bf-foot ul a { border-bottom: 1px solid rgba(255,255,255,.45); padding-bottom: 2px; }
.bf-foot small { display: block; margin-top: 32px; font-size: 13px; opacity: .6; }
.bf a:focus-visible, .bf summary:focus-visible { outline: 2px solid var(--bf-gold); outline-offset: 3px; }
@media (min-width: 640px) {
  .bf-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 32px; }
}
@media (min-width: 900px) {
  .bf-wrap { padding: 0 32px; }
  .bf-head .bf-wrap { min-height: 96px; }
  .bf-logo img { height: 58px; max-width: 300px; }
  .bf-nav { display: flex; }
  .bf-hero:not(.is-wide) { display: grid; grid-template-columns: 1fr 1fr; align-items: center; }
  .bf-hero:not(.is-wide) .bf-hero-photo { order: 2; }
  .bf-hero:not(.is-wide) .bf-hero-photo img { aspect-ratio: auto; height: min(680px, calc(100vh - 96px)); min-height: 460px; }
  .bf-hero:not(.is-wide) .bf-hero-copy { text-align: start; padding: 48px max(32px, calc((100vw - 1136px) / 2)); padding-inline-end: 48px; }
  .bf-hero:not(.is-wide) .bf-hero-copy p { margin-inline: 0; }
  .bf-hero-copy h1 { font-size: 54px; }
  .bf-hero-copy p { font-size: 19px; }
  .bf-marks ul { gap: 4px 64px; font-size: 15px; }
  .bf-sec { padding: 88px 0; scroll-margin-top: 96px; }
  .bf-title { margin-bottom: 44px; }
  .bf-title h2 { font-size: 38px; }
  .bf-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 48px 24px; }
  .bf-grid.is-odd > li:first-child { grid-column: auto; }
  .bf-card h3 { font-size: 18px; }
  .bf-steps { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .bf-steps li { display: block; padding: 20px 0 0; }
  .bf-steps span { font-size: 36px; }
}
@media (prefers-reduced-motion: reduce) { .bf-photo img, .bf-faq summary svg { transition: none; } .bf-card:hover .bf-photo img { transform: none; } }
`;

/** Is white text the readable one on this colour? */
function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 < 0.5;
}

/** The logo at its own shape — never inside a circle. */
function Logo({ brand, site }: { brand: StorefrontBrand; site: BrandSite }) {
  const src = site.wordmark || brand.logo;
  return (
    <span className="bf-logo">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={brand.name} />
      ) : (
        <b dir="ltr">{brand.name.toUpperCase()}</b>
      )}
    </span>
  );
}

function Title({ title, intro }: { title?: string; intro?: string }) {
  if (!title && !intro) return null;
  return (
    <div className="bf-title">
      {title ? <h2 className="bf-h">{title}</h2> : null}
      {intro ? <p>{intro}</p> : null}
    </div>
  );
}

function Products({
  section, site, products, locale,
}: {
  section: Extract<BrandSection, { type: "products" }>;
  site: BrandSite;
  products: BrandHomeProduct[];
  locale: Locale;
}) {
  const cards = new Map(site.cards.map((c) => [c.slug, c]));
  return (
    <section id="products" className="bf-sec">
      <div className="bf-wrap">
        <Title title={section.title} intro={section.intro} />
        {products.length === 0 ? (
          <p className="bf-text">قريباً</p>
        ) : (
          // An odd count opens with one large photo, so a phone's two columns
          // never end on a half-empty row.
          <ul className={`bf-grid${products.length % 2 ? " is-odd" : ""}`} data-testid="brand-products">
            {products.map((p) => {
              const subtitle = cards.get(p.slug)?.subtitle;
              return (
                <li key={p.id}>
                  <Link href={p.href} data-product-slug={p.slug} className="bf-card">
                    <div className="bf-photo">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.image.url} alt={p.title} loading="lazy" />
                      ) : null}
                    </div>
                    <h3 dir="auto">{p.title}</h3>
                    {subtitle ? <p className="bf-sub"><bdi dir="ltr">{subtitle}</bdi></p> : null}
                    <p className="bf-price">{brandPrice(p.price, p.currency, locale)}</p>
                    <span className="bf-more">شوف التفاصيل</span>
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

export function BrandHomeFashion({
  brand, site, products, locale, homeHref, fontClass, renderLab,
}: {
  brand: StorefrontBrand;
  site: BrandSite;
  products: BrandHomeProduct[];
  locale: Locale;
  homeHref: string;
  fontClass: string;
  /** Lab reports keep the classic block — this look has no version of its own. */
  renderLab: (section: Extract<BrandSection, { type: "lab" }>, index: number) => ReactNode;
}) {
  const t = site.theme;
  const sections: BrandSection[] = site.sections.some((s) => s.type === "products")
    ? site.sections
    : [{ type: "products", title: undefined, intro: undefined }, ...site.sections];
  const steps = sections.find((s) => s.type === "steps");
  const faq = sections.find((s) => s.type === "faq");
  const badges = site.badges.filter((b) => b.trim());
  const cta = site.heroCta || "تسوّق الآن";
  const lead = site.heroText || brand.description;
  const wide = site.heroLayout === "banner" && Boolean(site.heroImage);

  // This look takes a colour or a gradient behind its top; a photo or a video
  // there would fight with the main photo.
  const bg = site.background;
  const heroColors =
    bg?.kind === "color" && bg.color ? [bg.color] : bg?.kind === "gradient" && bg.colors ? bg.colors : null;
  const heroBackground = heroColors
    ? heroColors.length === 1 ? heroColors[0] : `linear-gradient(${bg!.angle}deg, ${heroColors.join(", ")})`
    : undefined;

  const s = site.socials;
  const socials = [
    s.whatsapp ? { label: "واتساب", href: `https://wa.me/${s.whatsapp.replace(/[^\d]/g, "")}` } : null,
    s.instagram ? { label: "إنستغرام", href: s.instagram } : null,
    s.facebook ? { label: "فيسبوك", href: s.facebook } : null,
    s.tiktok ? { label: "تيك توك", href: s.tiktok } : null,
    s.website ? { label: "روابطنا", href: s.website } : null,
  ].filter((x): x is { label: string; href: string } => Boolean(x));

  const vars = {
    "--bf-base": t.base,
    "--bf-accent": t.deep,
    "--bf-gold": t.goldLight,
    "--bf-paper": t.cream,
    "--bf-ink": t.ink,
    // The second paper: the brand's ink, barely there, over its own paper.
    "--bf-sand": `linear-gradient(${t.ink}0D, ${t.ink}0D), ${t.cream}`,
    "--bf-line": `${t.ink}24`,
    fontFamily: t.font === "cairo" ? BRAND_CAIRO_STACK : undefined,
    colorScheme: "light",
  } as React.CSSProperties;

  return (
    <div className={`${fontClass} bf`} dir="rtl" lang="ar" data-brand={brand.slug} data-look="fashion" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {site.slogan ? <div className="bf-slogan" data-testid="brand-slogan">{site.slogan}</div> : null}

      <header className="bf-head">
        <div className="bf-wrap">
          <Link href={homeHref}><Logo brand={brand} site={site} /></Link>
          <nav className="bf-nav">
            <a href="#products">المنتجات</a>
            {steps ? <a href="#steps">{steps.title || "كيفاش تطلب"}</a> : null}
            {faq ? <a href="#faq">{faq.title || "أسئلة متكررة"}</a> : null}
          </nav>
          <a href="#products" className="bf-head-cta">{cta}</a>
        </div>
      </header>

      <main>
        <section
          className={`bf-hero${wide ? " is-wide" : ""}${heroColors?.every(isDark) ? " is-dark" : ""}`}
          style={heroBackground ? { background: heroBackground } : undefined}
        >
          {site.heroImage ? (
            <div className="bf-hero-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={site.heroImage} alt={site.heroTitle || brand.name} fetchPriority="high" />
            </div>
          ) : null}
          <div className="bf-hero-copy">
            <h1 className="bf-h">{site.heroTitle || brand.name}</h1>
            {lead ? <p>{lead}</p> : null}
            <a href="#products" className="bf-btn">{cta}</a>
          </div>
        </section>

        {badges.length ? (
          <div className="bf-marks">
            <ul>{badges.map((b, i) => <li key={i}>{b}</li>)}</ul>
          </div>
        ) : null}

        {sections.map((x, i) => {
          switch (x.type) {
            case "products":
              return <Products key={i} section={x} site={site} products={products} locale={locale} />;
            case "steps":
              return (
                <section key={i} id="steps" className="bf-sec is-sand">
                  <div className="bf-wrap">
                    <Title title={x.title} />
                    <ol className="bf-steps">
                      {x.items.map((it, j) => (
                        <li key={j}>
                          <span aria-hidden="true">{j + 1}</span>
                          <h3>{it.title}</h3>
                          {it.text ? <p>{it.text}</p> : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                </section>
              );
            case "faq":
              return (
                <section key={i} id="faq" className="bf-sec">
                  <div className="bf-wrap">
                    <Title title={x.title} />
                    <div className="bf-faq">
                      {x.items.map((f, j) => (
                        <details key={j}>
                          <summary>
                            <span>{f.q}</span>
                            <svg width="14" height="9" viewBox="0 0 14 9" fill="none" aria-hidden="true">
                              <path d="M1 1l6 6 6-6" stroke="currentColor" strokeWidth="1.6" />
                            </svg>
                          </summary>
                          <p>{f.a}</p>
                        </details>
                      ))}
                    </div>
                  </div>
                </section>
              );
            case "text":
              return (
                <section key={i} className={`bf-sec ${x.tone === "dark" ? "is-dark" : "is-sand"}`}>
                  <div className="bf-wrap">
                    <Title title={x.title} />
                    <p className="bf-text">{x.body}</p>
                  </div>
                </section>
              );
            case "image":
              return x.url ? (
                <section key={i} className="bf-sec">
                  <figure className="bf-wrap bf-figure">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={x.url} alt={x.alt ?? ""} loading="lazy" />
                    {x.caption ? <figcaption>{x.caption}</figcaption> : null}
                  </figure>
                </section>
              ) : null;
            case "lab":
              return <div key={i}>{renderLab(x, i)}</div>;
          }
        })}
      </main>

      <footer className="bf-foot">
        <Logo brand={brand} site={site} />
        {site.closingLine ? <p className="bf-h bf-close">{site.closingLine}</p> : null}
        {site.footerNote ? <p className="bf-note">{site.footerNote}</p> : null}
        {socials.length ? (
          <ul>
            {socials.map((l) => (
              <li key={l.label}><a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a></li>
            ))}
          </ul>
        ) : null}
        <small>© {new Date().getFullYear()} {brand.name}</small>
      </footer>
    </div>
  );
}
