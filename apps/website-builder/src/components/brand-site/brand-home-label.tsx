import type * as React from "react";

import type { Locale } from "@landingos/i18n";

import type { BrandSection, BrandSite } from "@/lib/brand-site/schema";
import type { StorefrontBrand } from "@/lib/storefront/brand";
import type { BrandHomeProduct } from "./brand-home";
import { splitStat } from "@/lib/brand-site/stat";
import { brandPrice } from "./price";

/* =============================================================================
 * BS.7 — the «label» look of a brand home: the jar label made into a page.
 *
 * Black and gold, thin gold frames, a mountain-line divider, the lid
 * medallion (an image the merchant uploads, `site.medallion`) as the top,
 * a strip of the honeys' own medallions, and one lab card per honey in its
 * label colour with the label's middle panel (`row.art`) on top.
 *
 * Same rules as the classic look (brand-home.tsx): server-rendered and
 * JavaScript-free (the FAQ is <details>, the report viewer is `:target`),
 * every word from the brand's site document or its products — the only
 * built-in words are structural labels — and a narrow ornament vocabulary:
 * thin gold rules, round medallions, a honey drop, a mountain line. No
 * crossing strokes, no star or cross glyphs, no honeycomb pattern.
 *
 * Plain CSS scoped under `.bl` instead of utility classes, so the look is one
 * readable block and renders the same in a static preview. Fonts arrive as
 * CSS variables through `fontClass` (next/font in brand-home.tsx).
 * ========================================================================== */

const CAIRO = "var(--font-brand-cairo), 'Cairo', 'Segoe UI', Tahoma, sans-serif";
const CINZEL = "var(--font-brand-cinzel), 'Cinzel', 'Times New Roman', Georgia, serif";
const MESSIRI = "var(--font-brand-messiri), 'El Messiri', " + CAIRO;

const CSS = `
.bl{--bl-cream:#f3eadb;--bl-muted:#c9bba3;--bl-line:color-mix(in srgb,var(--bl-gold) 78%,transparent);--bl-line2:color-mix(in srgb,var(--bl-gold) 32%,transparent);
  --bl-gold-lo:color-mix(in srgb,var(--bl-gold) 72%,#000);--bl-ink2:color-mix(in srgb,var(--bl-base) 88%,#3a2a18);
  background:var(--bl-base);color:var(--bl-cream);font-family:${CAIRO};font-size:15.5px;line-height:1.75;min-height:100vh;color-scheme:dark}
.bl *{box-sizing:border-box}
.bl img{display:block;max-width:100%}
.bl a{color:inherit;text-decoration:none}
.bl h1,.bl h2,.bl h3,.bl p,.bl ol,.bl ul,.bl figure{margin:0;padding:0}
.bl-wrap{max-width:560px;margin:0 auto;padding:0 18px}
.bl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.bl-gold{background:linear-gradient(180deg,var(--bl-gold-hi) 0%,var(--bl-gold) 50%,var(--bl-gold-lo) 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.bl-latin{font-family:${CINZEL};letter-spacing:.16em}
.bl-btn{display:inline-flex;align-items:center;justify-content:center;height:50px;padding:0 28px;border-radius:999px;font:700 16px ${CAIRO};transition:transform .15s ease}
.bl-btn:active{transform:scale(.97)}
.bl-btn-gold{color:var(--bl-base);background:linear-gradient(180deg,var(--bl-gold-hi) 0%,var(--bl-gold) 60%,var(--bl-gold-lo) 100%);box-shadow:0 0 0 1px color-mix(in srgb,var(--bl-gold-hi) 80%,#fff) inset,0 8px 22px -8px color-mix(in srgb,var(--bl-gold) 65%,transparent)}
.bl-btn-line{color:var(--bl-gold-hi);border:1px solid var(--bl-line);background:color-mix(in srgb,var(--bl-base) 40%,transparent)}
.bl-btn-sm{height:38px;padding:0 18px;font-size:14px}
.bl-frame{position:relative;border:1px solid var(--bl-line);border-radius:6px}
.bl-frame::before{content:"";position:absolute;inset:5px;border:1px solid var(--bl-line2);border-radius:3px;pointer-events:none}
.bl-c{position:absolute;width:24px;height:24px;color:var(--bl-gold);pointer-events:none}
.bl-c.tr{top:9px;right:9px}.bl-c.tl{top:9px;left:9px;transform:scaleX(-1)}
.bl-c.br{bottom:9px;right:9px;transform:scaleY(-1)}.bl-c.bl2{bottom:9px;left:9px;transform:scale(-1,-1)}
.bl-divider{display:block;width:200px;height:22px;margin:14px auto 0;color:var(--bl-gold)}
.bl-ribbon{background:linear-gradient(90deg,color-mix(in srgb,var(--bl-deep) 55%,#000),var(--bl-deep),color-mix(in srgb,var(--bl-deep) 55%,#000));border-bottom:1px solid var(--bl-line);text-align:center;font:600 14px ${CAIRO};color:var(--bl-gold-hi);padding:7px 12px}
.bl-header{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--bl-base) 92%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border-bottom:1px solid var(--bl-line2)}
.bl-header .bl-wrap{display:flex;align-items:center;justify-content:space-between;gap:10px;height:62px}
.bl-brand{display:flex;align-items:center;gap:10px;min-width:0}
.bl-brand .bl-medal{width:42px;height:42px;flex:0 0 42px}
.bl-brand span{font:600 15px ${CINZEL};letter-spacing:.2em;white-space:nowrap}
.bl-medal{border-radius:50%;object-fit:cover;box-shadow:0 0 0 1px var(--bl-line)}
.bl-medal-f{display:grid;place-items:center;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 50% 40%,var(--bl-deep),var(--bl-base) 75%);box-shadow:0 0 0 2px var(--bl-gold),0 0 0 5px var(--bl-base),0 0 0 6px var(--bl-gold);color:var(--bl-gold-hi);font-family:${CINZEL}}
.bl-medal-f img{width:75%;height:75%;object-fit:contain;border-radius:50%}
.bl-hero{position:relative;text-align:center;padding:34px 0 40px;overflow:hidden;background:radial-gradient(120% 70% at 50% 18%,color-mix(in srgb,var(--bl-gold) 22%,var(--bl-base)) 0%,color-mix(in srgb,var(--bl-gold) 8%,var(--bl-base)) 42%,var(--bl-base) 75%)}
.bl-hero .bl-medal,.bl-hero .bl-medal-f{width:212px;height:212px;margin:0 auto;box-shadow:0 0 0 1px color-mix(in srgb,var(--bl-gold-hi) 55%,transparent),0 0 0 7px color-mix(in srgb,var(--bl-base) 90%,transparent),0 0 0 8px var(--bl-line2),0 24px 60px -10px rgba(0,0,0,.9),0 0 90px -10px color-mix(in srgb,var(--bl-gold) 35%,transparent)}
.bl-hero .bl-medal-f{font-size:110px}
.bl-name{font:700 34px/1.15 ${CINZEL};letter-spacing:.12em;margin-top:26px}
.bl-sub{font:600 21px/1.5 ${MESSIRI};color:var(--bl-cream);margin-top:6px}
.bl-lead{max-width:340px;margin:16px auto 0;color:var(--bl-muted)}
.bl-badges{display:flex;justify-content:center;margin:20px auto 0;max-width:340px;list-style:none}
.bl-badges li{flex:1;font:600 13px/1.4 ${CAIRO};color:var(--bl-gold-hi);padding:2px 6px}
.bl-badges li+li{border-right:1px solid var(--bl-line2)}
.bl-badges svg{width:22px;height:22px;display:block;margin:0 auto 4px;color:var(--bl-gold)}
.bl-ctas{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:26px}
.bl-strip{background:var(--bl-ink2);border-top:1px solid var(--bl-line2);border-bottom:1px solid var(--bl-line2);padding:22px 0 18px;text-align:center}
.bl-strip p{font:600 15px ${CAIRO};color:var(--bl-muted)}
.bl-strip ul{display:flex;justify-content:center;flex-wrap:wrap;gap:6px;margin-top:14px;list-style:none}
.bl-strip a{display:flex;flex-direction:column;align-items:center;width:64px}
.bl-strip img{width:58px;height:58px;border-radius:50%;box-shadow:0 0 0 1px var(--bl-line),0 6px 14px -6px #000}
.bl-strip b{font:600 12px/1.3 ${CAIRO};color:var(--bl-cream);margin-top:7px}
.bl section{padding:52px 0}
.bl-head{text-align:center;margin-bottom:26px}
.bl-head h2{font:700 29px/1.3 ${MESSIRI}}
.bl-head p{color:var(--bl-muted);margin-top:14px;white-space:pre-line}
.bl-gift{background:linear-gradient(180deg,color-mix(in srgb,var(--bl-deep) 70%,#000) 0%,var(--bl-deep) 45%,color-mix(in srgb,var(--bl-deep) 60%,#000) 100%)}
.bl-gift .bl-head p{color:#e6d3bd}
.bl-cards{display:grid;grid-template-columns:1fr 1fr;gap:12px;list-style:none}
.bl-cards.one{grid-template-columns:minmax(0,280px);justify-content:center}
.bl-card{display:flex;flex-direction:column;height:100%;background:linear-gradient(180deg,color-mix(in srgb,var(--bl-base) 85%,#3a2a18),var(--bl-base));padding:10px 10px 14px;text-align:center}
.bl-card img{border-radius:3px;aspect-ratio:3/4;object-fit:cover;width:100%}
.bl-card h3{font:700 15.5px/1.4 ${MESSIRI};margin-top:12px;color:var(--bl-cream)}
.bl-card .fr{font:500 10.5px ${CINZEL};letter-spacing:.14em;color:var(--bl-gold-hi);opacity:.85;margin-top:2px}
.bl-card .price{font:700 20px ${CINZEL};margin:4px 0 12px}
.bl-card .bl-btn{height:40px;font-size:14px;margin-top:auto;width:100%;padding:0}
.bl-panel{padding:30px 22px 26px;text-align:center;background:radial-gradient(90% 80% at 50% 0%,color-mix(in srgb,var(--bl-gold) 12%,var(--bl-base)),var(--bl-ink2) 70%)}
.bl-panel .bl-ico{width:40px;height:40px;margin:0 auto;color:var(--bl-gold)}
.bl-panel h2{font:700 24px/1.4 ${MESSIRI};margin-top:10px}
.bl-panel p{margin-top:10px;color:var(--bl-muted);white-space:pre-line}
.bl-figure{padding:10px}
.bl-figure img{width:100%;border-radius:3px}
.bl-figure figcaption{font-size:14px;color:var(--bl-muted);text-align:center;margin-top:10px}
.bl-lab{background:linear-gradient(180deg,var(--bl-base) 0%,var(--bl-ink2) 100%)}
.bl-meta{font-size:14px;color:var(--bl-muted);text-align:center;line-height:1.9;white-space:pre-line}
.bl-honeys{list-style:none}
.bl-honey{margin-top:22px;background:var(--bl-row);background:linear-gradient(180deg,var(--bl-row) 0%,color-mix(in srgb,var(--bl-row) 45%,#000) 100%);padding:12px 12px 16px;scroll-margin-top:80px}
.bl-honey .art{width:100%;border-radius:3px;box-shadow:0 0 0 1px var(--bl-line2)}
.bl-honey-head{text-align:center;padding:14px 8px 4px}
.bl-honey-head h3{font:700 22px/1.4 ${MESSIRI}}
.bl-honey-head p{font:500 11px ${CINZEL};letter-spacing:.16em;color:var(--bl-gold-hi);opacity:.85}
.bl-stats{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.bl-stats.one{grid-template-columns:1fr}
.bl-stat{background:rgba(0,0,0,.28);border:1px solid var(--bl-line2);border-radius:4px;padding:10px 10px 9px;text-align:center}
.bl-stat .k{font:600 13px ${CAIRO};color:var(--bl-gold-hi);opacity:.9}
.bl-stat .v{font:700 25px/1.25 ${CINZEL};margin-top:2px}
.bl-stat .n{font-size:12.5px;line-height:1.5;color:#efe3cf;margin-top:3px}
.bl-stat .t{font-size:13.5px;line-height:1.6;color:#efe3cf;margin-top:4px}
.bl-note{font-size:13.5px;color:#efe3cf;text-align:center;margin-top:10px;line-height:1.7}
.bl-report{display:flex;align-items:center;gap:12px;margin-top:12px;padding:8px;border-radius:4px;background:rgba(0,0,0,.3);border:1px solid var(--bl-line2)}
.bl-report .thumbs{display:flex;gap:6px}
.bl-report img{width:46px;height:62px;object-fit:cover;object-position:top;border-radius:2px;background:#fff;box-shadow:0 0 0 1px var(--bl-line2)}
.bl-report .lbl{font:700 14.5px ${CAIRO};color:var(--bl-gold-hi);flex:1}
.bl-report i{font-style:normal;color:var(--bl-gold);font-size:20px}
.bl-verdict{margin-top:26px;padding:20px 20px 18px;text-align:center;font-size:14.5px;color:var(--bl-muted)}
.bl-verdict b{display:block;font:700 17px/1.6 ${MESSIRI};color:var(--bl-gold-hi);margin-bottom:6px}
.bl-docs{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-top:22px;list-style:none}
.bl-docs img{aspect-ratio:3/4;object-fit:cover;object-position:top;width:100%;border-radius:3px;background:#fff;box-shadow:0 0 0 1px var(--bl-line)}
.bl-docs p{font-size:12.5px;text-align:center;color:var(--bl-muted);margin-top:6px}
.bl-how{background:var(--bl-ink2);border-top:1px solid var(--bl-line2)}
.bl-steps{list-style:none;position:relative;max-width:420px;margin:0 auto}
.bl-steps::before{content:"";position:absolute;top:22px;bottom:22px;right:21px;width:1px;background:linear-gradient(var(--bl-line),var(--bl-line2))}
.bl-steps li{display:flex;gap:16px;align-items:flex-start;position:relative;padding:8px 0 14px}
.bl-steps .num{flex:0 0 44px;height:44px;border-radius:50%;display:grid;place-items:center;font:700 19px ${CINZEL};color:var(--bl-base);background:linear-gradient(180deg,var(--bl-gold-hi),var(--bl-gold));box-shadow:0 0 0 4px var(--bl-ink2),0 0 0 5px var(--bl-line)}
.bl-steps h3{font:700 18px/1.4 ${MESSIRI};color:var(--bl-cream);margin-top:2px}
.bl-steps p{color:var(--bl-muted);font-size:14.5px}
.bl-faq details{border-bottom:1px solid var(--bl-line2)}
.bl-faq details:first-of-type{border-top:1px solid var(--bl-line2)}
.bl-faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 2px;font:700 16px/1.6 ${MESSIRI};color:var(--bl-cream)}
.bl-faq summary::-webkit-details-marker{display:none}
.bl-faq summary::after{content:"";flex:0 0 9px;height:9px;border-left:1.5px solid var(--bl-gold);border-bottom:1.5px solid var(--bl-gold);transform:rotate(-45deg);transition:transform .2s}
.bl-faq details[open] summary::after{transform:rotate(135deg)}
.bl-faq details p{color:var(--bl-muted);padding:0 2px 16px;font-size:14.5px;white-space:pre-line}
.bl-footer{background:linear-gradient(180deg,var(--bl-ink2),color-mix(in srgb,var(--bl-base) 60%,#000));border-top:1px solid var(--bl-line);text-align:center;padding:40px 0 30px}
.bl-footer .bl-medal,.bl-footer .bl-medal-f{width:96px;height:96px;margin:0 auto}
.bl-footer .bl-medal-f{font-size:50px}
.bl-footer .name{font:700 20px ${CINZEL};letter-spacing:.16em;margin-top:14px}
.bl-footer .thanks{font:600 22px ${MESSIRI};color:var(--bl-cream);margin-top:6px}
.bl-footer .note{color:var(--bl-muted);font-size:14px;margin-top:4px}
.bl-social{display:flex;justify-content:center;gap:10px;margin-top:22px;list-style:none}
.bl-social a{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--bl-line);color:var(--bl-gold)}
.bl-social svg{width:19px;height:19px}
.bl-footer .site{display:inline-block;margin-top:16px;color:var(--bl-gold-hi);font-weight:600;font-size:14px;border-bottom:1px solid var(--bl-line2)}
.bl-footer small{display:block;color:color-mix(in srgb,var(--bl-muted) 60%,var(--bl-base));margin-top:18px;font-size:12px}
.bl-lightbox{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;background:rgba(10,8,6,.985);overflow-y:auto}
.bl-lightbox:target{display:flex}
.bl-lightbox img{max-height:78vh;width:auto;max-width:100%;border-radius:6px;background:#fff;object-fit:contain}
.bl-lightbox p{max-width:36rem;text-align:center;font-size:14px;color:var(--bl-gold-hi)}
.bl-lightbox .row{display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
@keyframes bl-fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.bl-fade{animation:bl-fade .7s ease-out both}
@media (prefers-reduced-motion:reduce){.bl-fade{animation:none}.bl-btn{transition:none}}
@media (min-width:900px){.bl-wrap{max-width:720px}.bl-honeys{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}.bl-cards:not(.one){grid-template-columns:repeat(auto-fit,minmax(220px,280px));justify-content:center}}
`;

/* ---------------------------------------------------------------- ornaments */

function Corners() {
  return (
    <>
      {(["tr", "tl", "br", "bl2"] as const).map((p) => (
        <svg key={p} className={`bl-c ${p}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path d="M23 1H11C5.5 1 1 5.5 1 11v12" strokeWidth="1.2" />
          <path d="M23 6h-9.5C9 6 6 9 6 13.5V23" strokeWidth=".7" opacity=".7" />
          <circle cx="9.5" cy="9.5" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      ))}
    </>
  );
}

function Divider() {
  return (
    <svg className="bl-divider" viewBox="0 0 200 22" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M0 17H66" strokeWidth=".9" opacity=".7" />
      <path d="M134 17h66" strokeWidth=".9" opacity=".7" />
      <path d="M70 17l11-8 5 3.5L96 3l10 9.5 5-3.5 13 8" strokeWidth="1.3" />
      <path d="M92 8.5l4-3.5 4 3.5" strokeWidth=".8" />
    </svg>
  );
}

const ICONS: React.ReactNode[] = [
  // leaf
  <svg key="leaf" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" /><path d="M5 19l8-8" /></svg>,
  // honey drop
  <svg key="drop" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M12 3s-6 7.2-6 11a6 6 0 0 0 12 0c0-3.8-6-11-6-11z" /><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5" /></svg>,
  // flask
  <svg key="flask" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" /><path d="M7.5 15h9" /></svg>,
  // mountain
  <svg key="mountain" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true"><path d="M2 19l7-10 4 5 3-3 6 8z" /></svg>,
];

/**
 * Latin words and numbers kept left-to-right inside an Arabic line: «5%»
 * never «%5», «pH 4.77», «CODEX STAN 12-1981», «0.86 mS/cm». A run is
 * Latin letters/digits joined by spaces; punctuation at its edges stays
 * outside, so an Arabic sentence's final full stop stays at its end.
 */
const LATIN_RUN = /([A-Za-z0-9](?:[A-Za-z0-9.,/%-]*[A-Za-z0-9%])?(?: [A-Za-z0-9](?:[A-Za-z0-9.,/%-]*[A-Za-z0-9%])?)*)/;
function iso(text: string): React.ReactNode[] {
  return text.split(LATIN_RUN).map((part, i) =>
    i % 2 ? (
      // A short run never breaks across lines: split, «CODEX STAN 12-1981»
      // would put «12-1981» at the wrong end of the next line.
      <bdi key={i} dir="ltr" style={part.length <= 28 ? { whiteSpace: "nowrap" } : undefined}>
        {part}
      </bdi>
    ) : (
      part
    ),
  );
}

function Medal({ src, brand, site }: { src?: string; brand: StorefrontBrand; site: BrandSite }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="bl-medal" src={src} alt="" />;
  }
  return (
    <span className="bl-medal-f" aria-hidden="true">
      {brand.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logo} alt="" />
      ) : (
        site.monogram || brand.name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}

/* ----------------------------------------------------------------- sections */

type LabSection = Extract<BrandSection, { type: "lab" }>;

function Products({
  section, site, products, locale,
}: {
  section: Extract<BrandSection, { type: "products" }>; site: BrandSite; products: BrandHomeProduct[]; locale: Locale;
}) {
  const style = new Map(site.cards.map((c) => [c.slug, c]));
  return (
    <section id="products" className="bl-gift">
      <div className="bl-wrap">
        <div className="bl-head">
          {section.title ? <h2 className="bl-gold">{section.title}</h2> : null}
          {section.title ? <Divider /> : null}
          {section.intro ? <p>{iso(section.intro)}</p> : null}
        </div>
        {products.length === 0 ? (
          <p style={{ textAlign: "center", color: "var(--bl-muted)" }}>قريباً</p>
        ) : (
          <ul className={`bl-cards${products.length === 1 ? " one" : ""}`} data-testid="brand-products">
            {products.map((p) => {
              const card = style.get(p.slug);
              return (
                <li key={p.id} className="bl-fade">
                  <a className="bl-card bl-frame" href={p.href} data-product-slug={p.slug}>
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image.url} alt={p.image.altText ?? p.title} loading="lazy" />
                    ) : null}
                    <h3>{p.title}</h3>
                    {card?.subtitle ? <p className="fr" dir="ltr">{card.subtitle}</p> : null}
                    <p className="price bl-gold">{brandPrice(p.price, p.currency, locale)}</p>
                    <span className="bl-btn bl-btn-gold">شوف التفاصيل</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function TextPanel({ section }: { section: Extract<BrandSection, { type: "text" }> }) {
  return (
    <section>
      <div className="bl-wrap">
        <div className="bl-panel bl-frame bl-fade">
          <Corners />
          <svg className="bl-ico" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5h10M16.5 5v10L8 30a3.5 3.5 0 0 0 3 5.2h18A3.5 3.5 0 0 0 32 30l-8.5-15V5" />
            <path d="M11.5 25h17" />
          </svg>
          {section.title ? <h2 className="bl-gold">{section.title}</h2> : null}
          <p>{iso(section.body)}</p>
        </div>
      </div>
    </section>
  );
}

function Figure({ section }: { section: Extract<BrandSection, { type: "image" }> }) {
  if (!section.url) return null;
  return (
    <section style={{ paddingTop: 10, paddingBottom: 10 }}>
      <div className="bl-wrap">
        <figure className="bl-figure bl-frame bl-fade">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={section.url} alt={section.alt ?? ""} loading="lazy" />
          {section.caption ? <figcaption>{section.caption}</figcaption> : null}
        </figure>
      </div>
    </section>
  );
}

function Lab({ section, index }: { section: LabSection; index: number }) {
  type Photo = { id: string; src: string; alt: string; back: string };
  const rowPhotos: Photo[][] = section.rows.map((r, i) =>
    (r.images ?? []).map((src, j, all) => ({
      id: `labimg-${index}-${i}-${j}`,
      src,
      alt: `${r.name}${r.report ? ` — N° ${r.report}` : ""}${all.length > 1 ? ` (${j + 1}/${all.length})` : ""}`,
      back: `#lab-${index}-${i}`,
    })),
  );
  const docPhotos: Photo[] = (section.documents ?? []).map((d, j) => ({
    id: `labdoc-${index}-${j}`,
    src: d.url,
    alt: d.caption ?? "",
    back: `#lab-docs-${index}`,
  }));
  return (
    <section id="lab" className="bl-lab">
      <div className="bl-wrap">
        <div className="bl-head">
          {section.title ? <h2 className="bl-gold">{section.title}</h2> : null}
          {section.title ? <Divider /> : null}
        </div>
        {section.intro ? <p className="bl-meta">{iso(section.intro)}</p> : null}
        <ul className="bl-honeys">
          {section.rows.map((r, i) => {
            const sugar = r.sugar ? splitStat(r.sugar, "السكروز") : null;
            const pollen = r.pollen ? splitStat(r.pollen) : null;
            const stats = [
              sugar ? { k: "السكروز", ...sugar } : null,
              pollen ? { k: "حبوب الطلع", ...pollen } : null,
            ].filter((x): x is { k: string; big: string | null; rest: string } => Boolean(x));
            const photos = rowPhotos[i];
            return (
              <li
                key={i}
                id={`lab-${index}-${i}`}
                className="bl-honey bl-frame bl-fade"
                style={{ "--bl-row": r.color ?? "var(--bl-deep)" } as React.CSSProperties}
              >
                {r.art ? (
                  <>
                    <h3 className="bl-sr">{r.name}{r.nameFr ? ` — ${r.nameFr}` : ""}</h3>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="art" src={r.art} alt="" loading="lazy" />
                  </>
                ) : (
                  <div className="bl-honey-head">
                    <h3 className="bl-gold">{r.name}</h3>
                    {r.nameFr ? <p dir="ltr">{r.nameFr}</p> : null}
                  </div>
                )}
                {stats.length ? (
                  <div className={`bl-stats${stats.length === 1 ? " one" : ""}`}>
                    {stats.map((s) => (
                      <div key={s.k} className="bl-stat">
                        <div className="k">{s.k}</div>
                        {s.big ? (
                          <>
                            <div className="v bl-gold" dir="ltr">{s.big}</div>
                            {s.rest ? <div className="n" dir="auto">{iso(s.rest)}</div> : null}
                          </>
                        ) : (
                          <div className="t" dir="auto">{iso(s.rest)}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
                {r.extra ? <p className="bl-note">{iso(r.extra)}</p> : null}
                {photos.length ? (
                  <div className="bl-report">
                    <span className="thumbs">
                      {photos.map((ph) => (
                        <a key={ph.id} href={`#${ph.id}`} aria-label={ph.alt}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={ph.src} alt="" loading="lazy" />
                        </a>
                      ))}
                    </span>
                    <a className="lbl" href={`#${photos[0].id}`}>ورقة التحليل</a>
                    <i aria-hidden="true">‹</i>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {section.conclusion || section.footnote ? (
          <div className="bl-verdict bl-frame">
            <Corners />
            {section.conclusion ? <b>{iso(section.conclusion)}</b> : null}
            {section.footnote ? <span style={{ whiteSpace: "pre-line" }}>{iso(section.footnote)}</span> : null}
          </div>
        ) : null}
        {docPhotos.length ? (
          <ul id={`lab-docs-${index}`} className="bl-docs">
            {docPhotos.map((ph) => (
              <li key={ph.id}>
                <a href={`#${ph.id}`} aria-label={ph.alt || undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph.src} alt={ph.alt} loading="lazy" />
                </a>
                {ph.alt ? <p>{ph.alt}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {[...rowPhotos.flat(), ...docPhotos].map((o) => (
        <div key={o.id} id={o.id} className="bl-lightbox" role="dialog" aria-label={o.alt}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={o.src} alt={o.alt} loading="lazy" />
          {o.alt ? <p>{o.alt}</p> : null}
          <div className="row">
            <a href={o.src} target="_blank" rel="noopener" className="bl-btn bl-btn-gold bl-btn-sm">افتح الصورة كاملة</a>
            <a href={o.back} className="bl-btn bl-btn-line bl-btn-sm">رجوع</a>
          </div>
        </div>
      ))}
    </section>
  );
}

function Steps({ section }: { section: Extract<BrandSection, { type: "steps" }> }) {
  return (
    <section className="bl-how">
      <div className="bl-wrap">
        <div className="bl-head">
          {section.title ? <h2 className="bl-gold">{section.title}</h2> : null}
          {section.title ? <Divider /> : null}
        </div>
        <ol className="bl-steps">
          {section.items.map((s, i) => (
            <li key={i}>
              <span className="num">{i + 1}</span>
              <div>
                <h3>{s.title}</h3>
                {s.text ? <p>{iso(s.text)}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Faq({ section }: { section: Extract<BrandSection, { type: "faq" }> }) {
  return (
    <section id="faq" className="bl-faq">
      <div className="bl-wrap">
        <div className="bl-head">
          {section.title ? <h2 className="bl-gold">{section.title}</h2> : null}
          {section.title ? <Divider /> : null}
        </div>
        {section.items.map((f, i) => (
          <details key={i} open={i === 0}>
            <summary>{f.q}</summary>
            <p>{iso(f.a)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------- footer */

const SOCIAL_ICON: Record<string, React.ReactNode> = {
  whatsapp: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" /><path d="M9 9.5c.3 2.4 2.1 4.2 4.5 4.6l1.2-1.3 2 .9c-.3 1.4-1.4 2.1-2.7 1.9-3.5-.5-6-3-6.5-6.5-.2-1.3.5-2.4 1.9-2.7l.9 2z" /></svg>,
  instagram: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" /></svg>,
  facebook: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z" /></svg>,
  tiktok: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 3c.3 2.2 1.6 3.6 3.9 3.8v3c-1.4.1-2.6-.3-3.9-1.1v5.7c0 7.2-7.9 9.5-11.1 4.3-2-3.3-.8-9.2 5.8-9.4v3.2c-.5.1-1 .2-1.5.4-1.5.5-2.3 1.4-2.1 3 .5 3.1 6.2 4 5.8-2V3z" /></svg>,
};

function Footer({ brand, site }: { brand: StorefrontBrand; site: BrandSite }) {
  const s = site.socials;
  const links = [
    s.whatsapp ? { key: "whatsapp", label: "واتساب", href: `https://wa.me/${s.whatsapp.replace(/[^\d]/g, "")}` } : null,
    s.instagram ? { key: "instagram", label: "إنستغرام", href: s.instagram } : null,
    s.facebook ? { key: "facebook", label: "فيسبوك", href: s.facebook } : null,
    s.tiktok ? { key: "tiktok", label: "تيك توك", href: s.tiktok } : null,
  ].filter((x): x is { key: string; label: string; href: string } => Boolean(x));
  return (
    <footer className="bl-footer">
      <div className="bl-wrap">
        <Medal src={site.medallion} brand={brand} site={site} />
        <p className="name bl-gold" dir="ltr">{brand.name.toUpperCase()}</p>
        {site.closingLine ? <p className="thanks">{site.closingLine}</p> : null}
        {site.footerNote ? <p className="note">{site.footerNote}</p> : null}
        {links.length ? (
          <ul className="bl-social">
            {links.map((l) => (
              <li key={l.key}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={l.label}>
                  {SOCIAL_ICON[l.key]}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        {s.website ? (
          <a className="site" href={s.website} target="_blank" rel="noopener noreferrer">روابطنا</a>
        ) : null}
        <small><bdi dir="ltr">© {new Date().getFullYear()} {brand.name}</bdi></small>
      </div>
    </footer>
  );
}

/* --------------------------------------------------------------------- page */

export function BrandHomeLabel({
  brand,
  site,
  products,
  locale,
  homeHref,
  fontClass = "",
}: {
  brand: StorefrontBrand;
  site: BrandSite;
  products: BrandHomeProduct[];
  locale: Locale;
  homeHref: string;
  /** next/font variable classes (Cairo, Cinzel, El Messiri). */
  fontClass?: string;
}) {
  const t = site.theme;
  const name = brand.name.toUpperCase();
  const sections: BrandSection[] = site.sections.some((s) => s.type === "products")
    ? site.sections
    : [{ type: "products", title: undefined, intro: undefined }, ...site.sections];
  const labIndex = sections.findIndex((s) => s.type === "lab");
  const lab = labIndex >= 0 ? (sections[labIndex] as LabSection) : null;
  const strip = lab ? lab.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.medallion) : [];
  const badges = site.badges.filter((b) => b.trim());
  const cta = site.heroCta || "اطلب الآن";
  const vars = {
    "--bl-base": t.base,
    "--bl-deep": t.deep,
    "--bl-gold": t.gold,
    "--bl-gold-hi": t.goldLight,
  } as React.CSSProperties;

  return (
    <div className={`bl ${fontClass}`} dir="rtl" lang="ar" data-brand={brand.slug} data-look="label" style={vars}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {site.slogan ? (
        <div className="bl-ribbon" data-testid="brand-slogan">«{site.slogan}»</div>
      ) : null}

      <header className="bl-header">
        <div className="bl-wrap">
          <a className="bl-brand" href={homeHref}>
            <Medal src={site.medallion} brand={brand} site={site} />
            <span className="bl-gold" dir="ltr">{name}</span>
          </a>
          <a className="bl-btn bl-btn-gold bl-btn-sm" href="#products">{cta}</a>
        </div>
      </header>

      <main>
        <div className="bl-hero">
          <div className="bl-wrap bl-fade">
            <Medal src={site.medallion} brand={brand} site={site} />
            {site.heroTitle ? (
              <>
                <p className="bl-name bl-gold" dir="ltr">{name}</p>
                <h1 className="bl-sub">{site.heroTitle}</h1>
              </>
            ) : (
              <h1 className="bl-name bl-gold" dir="ltr">{name}</h1>
            )}
            <Divider />
            {site.heroText || brand.description ? <p className="bl-lead">{site.heroText || brand.description}</p> : null}
            {badges.length ? (
              <ul className="bl-badges">
                {badges.map((b, i) => (
                  <li key={i}>
                    {ICONS[i % ICONS.length]}
                    {iso(b)}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="bl-ctas">
              <a className="bl-btn bl-btn-gold" href="#products">{cta}</a>
              {lab ? <a className="bl-btn bl-btn-line" href="#lab">شوف التحاليل</a> : null}
            </div>
          </div>
        </div>

        {strip.length >= 2 ? (
          <nav className="bl-strip" aria-label={lab?.title || undefined}>
            <p>اختار العسل وشوف التحليل تاعو</p>
            <ul>
              {strip.map(({ r, i }) => (
                <li key={i}>
                  <a href={`#lab-${labIndex}-${i}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.medallion} alt="" />
                    <b>{r.name.replace(/^عسل\s+/, "")}</b>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        {sections.map((s, i) => {
          switch (s.type) {
            case "products":
              return <Products key={i} section={s} site={site} products={products} locale={locale} />;
            case "text":
              return <TextPanel key={i} section={s} />;
            case "image":
              return <Figure key={i} section={s} />;
            case "lab":
              return <Lab key={i} section={s} index={i} />;
            case "steps":
              return <Steps key={i} section={s} />;
            case "faq":
              return <Faq key={i} section={s} />;
          }
        })}
      </main>

      <Footer brand={brand} site={site} />
    </div>
  );
}
