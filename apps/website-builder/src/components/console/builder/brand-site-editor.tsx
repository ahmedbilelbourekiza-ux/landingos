"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { useApiAction, ActionError } from "@/components/console/api-action";
import type { ActionErrors } from "@/lib/console/action-errors";
import { button, control, select, textarea, surface, surfacePad, sectionTitle, hint } from "@/components/console/ui/styles";
import type { BrandBackground, BrandSection, BrandSite } from "@/lib/brand-site/schema";
import type { BrandSiteLabels } from "@/lib/brand-site/labels";
import { ImageInput, type ImageInputStrings } from "@/components/console/erp/image-input";

/* =============================================================================
 * BS.1 — the brand website editor. One form over the whole `Brand.site`
 * document plus the brand's name/logo/description, saved in one PATCH (the
 * route validates strictly with the same schema the storefront reads with).
 *
 * The domain control is separate and immediate: pointing a hostname at a
 * website is its own decision (and its own permission), not part of "save".
 * ========================================================================== */

type StepItem = Extract<BrandSection, { type: "steps" }>["items"][number];
type LabRowData = Extract<BrandSection, { type: "lab" }>["rows"][number];
type LabDoc = Extract<BrandSection, { type: "lab" }>["documents"][number];

const EMPTY_SITE: BrandSite = {
  theme: {
    base: "#141110", deep: "#5A1420", gold: "#C9A24A", goldLight: "#E3C77A",
    cream: "#F6EEDC", ink: "#141110", font: "cairo",
  },
  heroLayout: "card",
  style: "classic",
  badges: [],
  sections: [{ type: "products" }],
  cards: [],
  socials: {},
};

const NEW_SECTION: Record<BrandSection["type"], BrandSection> = {
  text: { type: "text", body: "", tone: "light" },
  products: { type: "products" },
  steps: { type: "steps", items: [{ title: "" }] },
  lab: { type: "lab", rows: [{ name: "", images: [] }], documents: [] },
  faq: { type: "faq", items: [{ q: "", a: "" }] },
  image: { type: "image" },
};

/** Drops empty strings so optional fields stay absent rather than "". */
function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === "string" && v.trim() === "") continue;
      out[k] = clean(v);
    }
    return out as T;
  }
  return value;
}

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function Text({
  label, value, onChange, area = false, dir, placeholder,
}: {
  label: string; value: string | undefined; onChange: (v: string) => void;
  area?: boolean; dir?: "ltr" | "rtl"; placeholder?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      {area ? (
        <textarea className={textarea} rows={3} value={value ?? ""} dir={dir} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={control} value={value ?? ""} dir={dir} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

function Color({ label, value, onChange }: { label: string; value: string | undefined; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <span className="flex items-center gap-2">
        <input type="color" value={value || "#000000"} onChange={(e) => onChange(e.target.value)} className="h-9 w-11 cursor-pointer rounded border border-border bg-transparent" />
        <input className={`${control} w-28 font-mono`} dir="ltr" value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="#RRGGBB" />
      </span>
    </label>
  );
}

function Box({ title, children, actions }: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className={`${surface} ${surfacePad} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={sectionTitle}>{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function BrandSiteEditor({
  brand,
  site: initialSite,
  pages,
  domains,
  publicUrl,
  labels: L,
  errors,
}: {
  readonly brand: { id: string; name: string; logo: string | null; description: string | null };
  readonly site: BrandSite | null;
  readonly pages: ReadonlyArray<{ slug: string; title: string; published: boolean }>;
  /** Null when the person may not manage domains — the control is hidden. */
  readonly domains: ReadonlyArray<{ id: string; domain: string; verified: boolean; brandId: string | null; brandName: string | null }> | null;
  readonly publicUrl: string | null;
  readonly labels: BrandSiteLabels;
  readonly errors: ActionErrors;
}) {
  const { run, pending, error } = useApiAction(errors);
  const domainAction = useApiAction(errors);
  const router = useRouter();
  const [name, setName] = React.useState(brand.name);
  const [logo, setLogo] = React.useState(brand.logo ?? "");
  const [description, setDescription] = React.useState(brand.description ?? "");
  const [site, setSite] = React.useState<BrandSite>(initialSite ?? EMPTY_SITE);
  const [savedAt, setSavedAt] = React.useState<number | null>(null);
  const [newType, setNewType] = React.useState<BrandSection["type"]>("text");

  const patch = (p: Partial<BrandSite>) => setSite((s) => ({ ...s, ...p }));
  const theme = (k: keyof BrandSite["theme"], v: string) => setSite((s) => ({ ...s, theme: { ...s.theme, [k]: v } }));
  const social = (k: keyof BrandSite["socials"], v: string) => setSite((s) => ({ ...s, socials: { ...s.socials, [k]: v } }));
  const setSection = (i: number, next: BrandSection) =>
    setSite((s) => ({ ...s, sections: s.sections.map((x, j) => (j === i ? next : x)) }));

  /* Cards follow the brand's PAGES: every page of the brand gets a row, in
   * the stored order first, then any page not yet styled. */
  const cardRows = React.useMemo(() => {
    const known = new Map(site.cards.map((c) => [c.slug, c]));
    const ordered = site.cards.filter((c) => pages.some((p) => p.slug === c.slug));
    for (const p of pages) if (!known.has(p.slug)) ordered.push({ slug: p.slug });
    return ordered;
  }, [site.cards, pages]);
  const setCard = (slug: string, p: { color?: string; subtitle?: string }) =>
    patch({ cards: cardRows.map((c) => (c.slug === slug ? { ...c, ...p } : c)) });

  // BS.6 — one upload control's strings, for the logo / main photo / background.
  const media = (label: string): ImageInputStrings => ({
    label, upload: L.upload, uploading: L.uploading, remove: L.remove, urlHint: L.urlHint, failed: L.uploadFailed,
  });
  const bg: BrandBackground = site.background ?? {
    kind: "default", scope: "hero", angle: 160, flow: false, shade: 35,
  };
  const setBg = (p: Partial<BrandBackground>) => patch({ background: { ...bg, ...p } });

  const save = async () => {
    const body = {
      name: name.trim(),
      logo: logo.trim() || null,
      description: description.trim() || null,
      site: clean({
        ...site,
        // BS.7 — empty badge boxes are not badges.
        badges: (site.badges ?? []).map((b) => b.trim()).filter(Boolean),
        cards: cardRows.filter((c) => c.color || c.subtitle || site.cards.some((x) => x.slug === c.slug)),
      }),
    };
    const { ok } = await run("PATCH", `/api/builder/brands/${brand.id}`, body);
    if (ok) {
      setSavedAt(Date.now());
      router.refresh();
    }
  };

  const bindDomain = async (domainId: string, bind: boolean) => {
    const { ok } = await domainAction.run("PUT", `/api/platform/domains/${domainId}/brand`, { brandId: bind ? brand.id : null });
    if (ok) router.refresh();
  };

  const sectionLabel: Record<BrandSection["type"], string> = {
    text: L.sectionText, products: L.sectionProducts, steps: L.sectionSteps,
    lab: L.sectionLab, faq: L.sectionFaq, image: L.sectionImage,
  };

  return (
    <div className="space-y-5" data-testid="brand-site-editor">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={button("primary")} onClick={save} disabled={pending} data-testid="brand-site-save">
          {pending ? "…" : L.save}
        </button>
        {publicUrl ? (
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" className={button("default")}>
            {L.view}
          </a>
        ) : null}
        {savedAt ? <span className={hint} data-testid="brand-site-saved">{L.saved}</span> : null}
        <ActionError message={error} />
      </div>

      {domains ? (
        <Box title={L.domain}>
          <p className={hint}>{L.domainHint}</p>
          {domains.length === 0 ? (
            <p className={hint}>{L.domainNone}</p>
          ) : (
            <ul className="space-y-2">
              {domains.map((d) => {
                const mine = d.brandId === brand.id;
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 text-sm" data-domain={d.domain}>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={mine}
                        disabled={domainAction.pending || !d.verified}
                        onChange={(e) => bindDomain(d.id, e.target.checked)}
                      />
                      <span className="font-mono" dir="ltr">{d.domain}</span>
                    </label>
                    {!d.verified ? <span className={hint}>{L.domainUnverified}</span> : null}
                    {d.brandId && !mine ? <span className={hint}>{L.domainOther} {d.brandName ?? "—"}</span> : null}
                  </li>
                );
              })}
            </ul>
          )}
          <ActionError message={domainAction.error} />
        </Box>
      ) : null}

      <Box title={L.identity}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label={L.name} value={name} onChange={setName} />
          <Text label={L.monogram} value={site.monogram} onChange={(v) => patch({ monogram: v.slice(0, 3) })} />
          <Text label={L.description} value={description} onChange={setDescription} />
        </div>
        {/* BS.6 — upload from the computer, or paste a link: either works. */}
        <ImageInput endpoint="/api/builder/upload" value={logo} onChange={setLogo} s={media(L.logo)} testId="brand-logo" />
        <p className={hint}>{L.logoHint}</p>
        <Text label={L.slogan} value={site.slogan} onChange={(v) => patch({ slogan: v })} />
        <p className={hint}>{L.sloganHint}</p>
      </Box>

      <Box title={L.look}>
        {/* BS.7 — the whole page's look: classic, or the jar label itself. */}
        <label className="flex max-w-md flex-col gap-1 text-xs text-muted-foreground">
          {L.style}
          <select
            className={select}
            value={site.style ?? "classic"}
            onChange={(e) => patch({ style: e.target.value as BrandSite["style"] })}
            data-testid="brand-style"
          >
            <option value="classic">{L.styleClassic}</option>
            <option value="label">{L.styleLabel}</option>
            <option value="fashion">{L.styleFashion}</option>
          </select>
        </label>
        <p className={hint}>{L.styleHint}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Color label={L.base} value={site.theme.base} onChange={(v) => theme("base", v)} />
          <Color label={L.deep} value={site.theme.deep} onChange={(v) => theme("deep", v)} />
          <Color label={L.gold} value={site.theme.gold} onChange={(v) => theme("gold", v)} />
          <Color label={L.goldLight} value={site.theme.goldLight} onChange={(v) => theme("goldLight", v)} />
          <Color label={L.cream} value={site.theme.cream} onChange={(v) => theme("cream", v)} />
          <Color label={L.ink} value={site.theme.ink} onChange={(v) => theme("ink", v)} />
        </div>
        <label className="flex max-w-xs flex-col gap-1 text-xs text-muted-foreground">
          {L.font}
          <select className={select} value={site.theme.font} onChange={(e) => theme("font", e.target.value)}>
            <option value="cairo">{L.fontCairo}</option>
            <option value="system">{L.fontSystem}</option>
          </select>
        </label>
      </Box>

      <Box title={L.hero}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label={L.heroTitle} value={site.heroTitle} onChange={(v) => patch({ heroTitle: v })} />
          <Text label={L.heroCta} value={site.heroCta} onChange={(v) => patch({ heroCta: v })} />
        </div>
        <Text label={L.heroText} value={site.heroText} onChange={(v) => patch({ heroText: v })} area />
        <ImageInput
          endpoint="/api/builder/upload"
          value={site.heroImage ?? ""}
          onChange={(v) => patch({ heroImage: v })}
          s={media(L.heroImage)}
          size="lg"
          testId="brand-hero-image"
        />
        {/* BS.7 — the label look's top: the lid medallion and the box's marks. */}
        <ImageInput
          endpoint="/api/builder/upload"
          value={site.medallion ?? ""}
          onChange={(v) => patch({ medallion: v })}
          s={media(L.medallion)}
          testId="brand-medallion"
        />
        <p className={hint}>{L.medallionHint}</p>
        {/* BS.8 — the fashion look's header and footer logo. */}
        <ImageInput
          endpoint="/api/builder/upload"
          value={site.wordmark ?? ""}
          onChange={(v) => patch({ wordmark: v })}
          s={media(L.wordmark)}
          testId="brand-wordmark"
        />
        <p className={hint}>{L.wordmarkHint}</p>
        <div className="grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Text
              key={i}
              label={`${L.badges} ${i + 1}`}
              value={site.badges?.[i]}
              onChange={(v) => {
                const next = [...(site.badges ?? [])];
                while (next.length <= i) next.push("");
                next[i] = v.slice(0, 40);
                patch({ badges: next });
              }}
            />
          ))}
        </div>
        <p className={hint}>{L.badgesHint}</p>
        <label className="flex max-w-md flex-col gap-1 text-xs text-muted-foreground">
          {L.heroLayout}
          <select
            className={select}
            value={site.heroLayout ?? "card"}
            onChange={(e) => patch({ heroLayout: e.target.value as "card" | "banner" })}
            data-testid="brand-hero-layout"
          >
            <option value="card">{L.heroLayoutCard}</option>
            <option value="banner">{L.heroLayoutBanner}</option>
          </select>
        </label>
      </Box>

      {/* BS.6 — the background: a colour, a gradient, a photo or a video. */}
      <Box title={L.background}>
        <p className={hint}>{L.backgroundHint}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {L.bgKind}
            <select
              className={select}
              value={bg.kind}
              onChange={(e) => {
                const kind = e.target.value as BrandBackground["kind"];
                setBg({
                  kind,
                  ...(kind === "gradient" && !bg.colors ? { colors: [site.theme.base, site.theme.deep, site.theme.gold] } : {}),
                  ...(kind === "color" && !bg.color ? { color: site.theme.base } : {}),
                });
              }}
              data-testid="brand-bg-kind"
            >
              <option value="default">{L.bgDefault}</option>
              <option value="color">{L.bgColor}</option>
              <option value="gradient">{L.bgGradient}</option>
              <option value="image">{L.bgImage}</option>
              <option value="video">{L.bgVideo}</option>
            </select>
          </label>
          {bg.kind !== "default" ? (
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {L.bgScope}
              <select className={select} value={bg.scope} onChange={(e) => setBg({ scope: e.target.value as "hero" | "page" })} data-testid="brand-bg-scope">
                <option value="hero">{L.bgScopeHero}</option>
                <option value="page">{L.bgScopePage}</option>
              </select>
            </label>
          ) : null}
        </div>

        {bg.kind === "color" ? <Color label={L.bgColor} value={bg.color} onChange={(v) => setBg({ color: v })} /> : null}

        {bg.kind === "gradient" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              {(bg.colors ?? []).map((c, i, all) => (
                <span key={i} className="flex items-end gap-1">
                  <Color label={`${L.bgColors} ${i + 1}`} value={c} onChange={(v) => setBg({ colors: all.map((x, j) => (j === i ? v : x)) })} />
                  {all.length > 2 ? (
                    <button type="button" className={button("ghost", "sm")} onClick={() => setBg({ colors: all.filter((_, j) => j !== i) })} aria-label={L.remove}>
                      ×
                    </button>
                  ) : null}
                </span>
              ))}
              {(bg.colors ?? []).length < 5 ? (
                <button type="button" className={button("default", "sm")} onClick={() => setBg({ colors: [...(bg.colors ?? []), site.theme.gold] })}>
                  {L.bgAddColor}
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {L.bgAngle}
                <input type="range" min={0} max={360} value={bg.angle} onChange={(e) => setBg({ angle: Number(e.target.value) })} />
                <span className="w-10 tabular-nums">{bg.angle}°</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={bg.flow} onChange={(e) => setBg({ flow: e.target.checked })} />
                {L.bgFlow}
              </label>
            </div>
            <div
              aria-hidden="true"
              className="h-16 rounded border border-border"
              style={{ background: `linear-gradient(${bg.angle}deg, ${(bg.colors ?? []).join(", ")})` }}
            />
          </div>
        ) : null}

        {bg.kind === "image" ? (
          <ImageInput endpoint="/api/builder/upload" value={bg.image ?? ""} onChange={(v) => setBg({ image: v })} s={media(L.bgImage)} size="lg" testId="brand-bg-image" />
        ) : null}

        {bg.kind === "video" ? (
          <div className="space-y-3">
            <p className={hint}>{L.bgVideoHint}</p>
            <ImageInput
              endpoint="/api/builder/upload"
              value={bg.video ?? ""}
              onChange={(v) => setBg({ video: v })}
              s={{ ...media(L.bgVideo), upload: L.uploadVideo }}
              accept="video/mp4,video/webm"
              video
              testId="brand-bg-video"
            />
            <ImageInput endpoint="/api/builder/upload" value={bg.poster ?? ""} onChange={(v) => setBg({ poster: v })} s={media(L.bgPoster)} testId="brand-bg-poster" />
          </div>
        ) : null}

        {bg.kind === "image" || bg.kind === "video" ? (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            {L.bgShade}
            <input type="range" min={0} max={85} value={bg.shade} onChange={(e) => setBg({ shade: Number(e.target.value) })} />
            <span className="w-10 tabular-nums">{bg.shade}%</span>
          </label>
        ) : null}
      </Box>

      <Box title={L.cards}>
        <p className={hint}>{L.cardsHint}</p>
        {cardRows.length === 0 ? (
          <p className={hint}>{L.noPages}</p>
        ) : (
          <ul className="space-y-3">
            {cardRows.map((c, i) => {
              const page = pages.find((p) => p.slug === c.slug);
              return (
                <li key={c.slug} className="flex flex-wrap items-end gap-3 border-b border-border pb-3" data-card={c.slug}>
                  <span className="min-w-40 flex-1 text-sm">
                    <span className="font-medium">{page?.title ?? c.slug}</span>
                    <span className="block font-mono text-xs text-muted-foreground" dir="ltr">/{c.slug}{page && !page.published ? ` · ${L.draft}` : ""}</span>
                  </span>
                  <Color label={L.cardColor} value={c.color} onChange={(v) => setCard(c.slug, { color: v })} />
                  <Text label={L.cardSubtitle} value={c.subtitle} onChange={(v) => setCard(c.slug, { subtitle: v })} dir="ltr" />
                  <span className="flex gap-1">
                    <button type="button" className={button("ghost", "sm")} onClick={() => patch({ cards: move(cardRows, i, -1) })} aria-label={L.moveUp}>↑</button>
                    <button type="button" className={button("ghost", "sm")} onClick={() => patch({ cards: move(cardRows, i, 1) })} aria-label={L.moveDown}>↓</button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Box>

      <Box
        title={L.sections}
        actions={
          <span className="flex items-center gap-2">
            <select className={select} value={newType} onChange={(e) => setNewType(e.target.value as BrandSection["type"])}>
              {(Object.keys(NEW_SECTION) as BrandSection["type"][]).map((k) => (
                <option key={k} value={k}>{sectionLabel[k]}</option>
              ))}
            </select>
            <button type="button" className={button("default", "sm")} onClick={() => patch({ sections: [...site.sections, structuredClone(NEW_SECTION[newType])] })}>
              {L.addSection}
            </button>
          </span>
        }
      >
        <ol className="space-y-4">
          {site.sections.map((s, i) => (
            <li key={i} className="space-y-3 rounded-md border border-border p-3" data-section-type={s.type}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">{i + 1}. {sectionLabel[s.type]}</span>
                <span className="flex gap-1">
                  <button type="button" className={button("ghost", "sm")} onClick={() => patch({ sections: move(site.sections, i, -1) })} aria-label={L.moveUp}>↑</button>
                  <button type="button" className={button("ghost", "sm")} onClick={() => patch({ sections: move(site.sections, i, 1) })} aria-label={L.moveDown}>↓</button>
                  <button type="button" className={button("danger", "sm")} onClick={() => patch({ sections: site.sections.filter((_, j) => j !== i) })}>{L.remove}</button>
                </span>
              </div>
              <SectionFields section={s} onChange={(next) => setSection(i, next)} L={L} />
            </li>
          ))}
        </ol>
      </Box>

      <Box title={L.footer}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label={L.closingLine} value={site.closingLine} onChange={(v) => patch({ closingLine: v })} />
          <Text label={L.footerNote} value={site.footerNote} onChange={(v) => patch({ footerNote: v })} />
        </div>
        <Text label={L.thankYou} value={site.thankYou} onChange={(v) => patch({ thankYou: v })} />
        <p className={hint}>{L.thankYouHint}</p>
      </Box>

      <Box title={L.socials}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Text label={L.whatsapp} value={site.socials.whatsapp} onChange={(v) => social("whatsapp", v)} dir="ltr" placeholder="213…" />
          <Text label={L.instagram} value={site.socials.instagram} onChange={(v) => social("instagram", v)} dir="ltr" placeholder="https://…" />
          <Text label={L.facebook} value={site.socials.facebook} onChange={(v) => social("facebook", v)} dir="ltr" placeholder="https://…" />
          <Text label={L.tiktok} value={site.socials.tiktok} onChange={(v) => social("tiktok", v)} dir="ltr" placeholder="https://…" />
          <Text label={L.website} value={site.socials.website} onChange={(v) => social("website", v)} dir="ltr" placeholder="https://…" />
        </div>
      </Box>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={button("primary")} onClick={save} disabled={pending}>
          {pending ? "…" : L.save}
        </button>
        {savedAt ? <span className={hint}>{L.saved}</span> : null}
        <ActionError message={error} />
      </div>
    </div>
  );
}

function ItemList<T>({
  items, onChange, make, render, L,
}: {
  items: T[]; onChange: (next: T[]) => void; make: () => T;
  render: (item: T, set: (next: T) => void) => React.ReactNode; L: BrandSiteLabels;
}) {
  return (
    <div className="space-y-2">
      <span className="text-xs text-muted-foreground">{L.items}</span>
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-start gap-2 rounded border border-dashed border-border p-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">{render(it, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}</div>
          <span className="flex gap-1">
            <button type="button" className={button("ghost", "sm")} onClick={() => onChange(move(items, i, -1))} aria-label={L.moveUp}>↑</button>
            <button type="button" className={button("ghost", "sm")} onClick={() => onChange(move(items, i, 1))} aria-label={L.moveDown}>↓</button>
            <button type="button" className={button("ghost", "sm")} onClick={() => onChange(items.filter((_, j) => j !== i))}>{L.remove}</button>
          </span>
        </div>
      ))}
      <button type="button" className={button("default", "sm")} onClick={() => onChange([...items, make()])}>{L.addItem}</button>
    </div>
  );
}

/* BS.4 — photographs of the lab's own reports. An entry exists only once a
   file is uploaded, so the list never holds an empty address for the schema to
   refuse on save. */
function Photos({
  L, label, help, items, onChange, max, captions = false,
}: {
  L: BrandSiteLabels; label: string; help: string; items: LabDoc[];
  onChange: (next: LabDoc[]) => void; max: number; captions?: boolean;
}) {
  const strings: ImageInputStrings = {
    label, upload: L.upload, uploading: L.uploading, remove: L.remove, urlHint: "https://…", failed: L.uploadFailed,
  };
  return (
    <div className="space-y-2 rounded border border-border p-2">
      <div>
        <span className="text-xs font-semibold">{label}</span>
        <p className={hint}>{help}</p>
      </div>
      {items.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((d, i) => (
            <li key={`${d.url}-${i}`} className="flex gap-2 rounded border border-dashed border-border p-2">
              <a href={d.url} target="_blank" rel="noopener" className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.url} alt={d.caption ?? ""} className="h-24 w-[4.5rem] rounded bg-white object-cover object-top" />
              </a>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                {captions ? (
                  <Text label={L.labDocCaption} value={d.caption} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, caption: v } : x)))} />
                ) : null}
                <span className="flex flex-wrap gap-1">
                  <button type="button" className={button("ghost", "sm")} onClick={() => onChange(move(items, i, -1))} aria-label={L.moveUp}>↑</button>
                  <button type="button" className={button("ghost", "sm")} onClick={() => onChange(move(items, i, 1))} aria-label={L.moveDown}>↓</button>
                  <button type="button" className={button("ghost", "sm")} onClick={() => onChange(items.filter((_, j) => j !== i))}>{L.remove}</button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {items.length < max ? (
        <ImageInput
          buttonOnly
          endpoint="/api/builder/upload"
          value=""
          s={strings}
          onChange={(url) => {
            if (url) onChange([...items, { url }]);
          }}
        />
      ) : null}
    </div>
  );
}

function SectionFields({ section: s, onChange, L }: { section: BrandSection; onChange: (s: BrandSection) => void; L: BrandSiteLabels }) {
  switch (s.type) {
    case "text":
      return (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <Text label={L.title} value={s.title} onChange={(v) => onChange({ ...s, title: v })} />
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {L.tone}
              <select className={select} value={s.tone} onChange={(e) => onChange({ ...s, tone: e.target.value as "dark" | "light" })}>
                <option value="light">{L.toneLight}</option>
                <option value="dark">{L.toneDark}</option>
              </select>
            </label>
          </div>
          <Text label={L.body} value={s.body} onChange={(v) => onChange({ ...s, body: v })} area />
        </div>
      );
    case "products":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <Text label={L.title} value={s.title} onChange={(v) => onChange({ ...s, title: v })} />
          <Text label={L.intro} value={s.intro} onChange={(v) => onChange({ ...s, intro: v })} />
        </div>
      );
    case "steps":
      return (
        <div className="space-y-2">
          <Text label={L.title} value={s.title} onChange={(v) => onChange({ ...s, title: v })} />
          <ItemList<StepItem> L={L} items={s.items} make={() => ({ title: "" })} onChange={(items) => onChange({ ...s, items })}
            render={(it, set) => (
              <>
                <Text label={L.stepTitle} value={it.title} onChange={(v) => set({ ...it, title: v })} />
                <Text label={L.stepText} value={it.text} onChange={(v) => set({ ...it, text: v })} />
              </>
            )}
          />
        </div>
      );
    case "lab":
      return (
        <div className="space-y-2">
          <Text label={L.title} value={s.title} onChange={(v) => onChange({ ...s, title: v })} />
          <Text label={L.intro} value={s.intro} onChange={(v) => onChange({ ...s, intro: v })} area />
          <ItemList<LabRowData> L={L} items={s.rows} make={() => ({ name: "", images: [] })} onChange={(rows) => onChange({ ...s, rows })}
            render={(r, set) => (
              <>
                <Text label={L.labName} value={r.name} onChange={(v) => set({ ...r, name: v })} />
                <Text label={L.labNameFr} value={r.nameFr} onChange={(v) => set({ ...r, nameFr: v })} dir="ltr" />
                <Color label={L.labColor} value={r.color} onChange={(v) => set({ ...r, color: v })} />
                <Text label={L.labReport} value={r.report} onChange={(v) => set({ ...r, report: v })} dir="ltr" />
                <Text label={L.labSugar} value={r.sugar} onChange={(v) => set({ ...r, sugar: v })} />
                <Text label={L.labPollen} value={r.pollen} onChange={(v) => set({ ...r, pollen: v })} />
                <Text label={L.labExtra} value={r.extra} onChange={(v) => set({ ...r, extra: v })} />
                {/* BS.7 — the label look: this honey's medallion and label panel. */}
                <ImageInput
                  endpoint="/api/builder/upload"
                  value={r.medallion ?? ""}
                  onChange={(v) => set({ ...r, medallion: v })}
                  s={{ label: L.labMedallion, upload: L.upload, uploading: L.uploading, remove: L.remove, urlHint: L.urlHint, failed: L.uploadFailed }}
                />
                <ImageInput
                  endpoint="/api/builder/upload"
                  value={r.art ?? ""}
                  onChange={(v) => set({ ...r, art: v })}
                  s={{ label: L.labArt, upload: L.upload, uploading: L.uploading, remove: L.remove, urlHint: L.urlHint, failed: L.uploadFailed }}
                />
                <div className="sm:col-span-2">
                  <Photos
                    L={L}
                    label={L.labImages}
                    help={L.labImagesHint}
                    max={6}
                    items={(r.images ?? []).map((url) => ({ url }))}
                    onChange={(next) => set({ ...r, images: next.map((d) => d.url) })}
                  />
                </div>
              </>
            )}
          />
          <Text label={L.conclusion} value={s.conclusion} onChange={(v) => onChange({ ...s, conclusion: v })} />
          <Photos
            L={L}
            label={L.labDocuments}
            help={L.labDocumentsHint}
            max={12}
            captions
            items={s.documents ?? []}
            onChange={(documents) => onChange({ ...s, documents })}
          />
          <Text label={L.footnote} value={s.footnote} onChange={(v) => onChange({ ...s, footnote: v })} area />
        </div>
      );
    case "faq":
      return (
        <div className="space-y-2">
          <Text label={L.title} value={s.title} onChange={(v) => onChange({ ...s, title: v })} />
          <ItemList L={L} items={s.items} make={() => ({ q: "", a: "" })} onChange={(items) => onChange({ ...s, items })}
            render={(it, set) => (
              <>
                <Text label={L.question} value={it.q} onChange={(v) => set({ ...it, q: v })} />
                <Text label={L.answer} value={it.a} onChange={(v) => set({ ...it, a: v })} area />
              </>
            )}
          />
        </div>
      );
    case "image":
      return (
        <div className="grid gap-2 sm:grid-cols-3">
          <Text label={L.imageUrl} value={s.url} onChange={(v) => onChange({ ...s, url: v })} dir="ltr" placeholder="https://…" />
          <Text label={L.imageAlt} value={s.alt} onChange={(v) => onChange({ ...s, alt: v })} />
          <Text label={L.imageCaption} value={s.caption} onChange={(v) => onChange({ ...s, caption: v })} />
        </div>
      );
  }
}
