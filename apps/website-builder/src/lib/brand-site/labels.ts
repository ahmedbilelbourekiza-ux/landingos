/* BS.1 — the brand website editor's label keys, under `builder.brandSite.*`.
 * A plain module (not the "use client" editor) so the server page can read the
 * list and translate it. */
export const BRAND_SITE_LABEL_KEYS = [
  "identity", "name", "logo", "logoHint", "description", "look", "base", "deep", "gold", "goldLight",
  "cream", "ink", "font", "fontCairo", "fontSystem", "monogram", "slogan", "sloganHint", "hero",
  "heroTitle", "heroText", "heroImage", "heroCta", "cards", "cardsHint", "cardColor", "cardSubtitle",
  "noPages", "sections", "addSection", "sectionText", "sectionProducts", "sectionSteps", "sectionLab",
  "sectionFaq", "sectionImage", "title", "body", "intro", "tone", "toneDark", "toneLight", "items",
  "addItem", "remove", "moveUp", "moveDown", "question", "answer", "stepTitle", "stepText",
  "labName", "labNameFr", "labColor", "labReport", "labSugar", "labPollen", "labExtra",
  "conclusion", "footnote", "imageUrl", "imageAlt", "imageCaption", "footer", "closingLine",
  "footerNote", "thankYou", "thankYouHint", "socials", "whatsapp", "instagram", "facebook",
  "tiktok", "website", "save", "saved", "view", "domain", "domainHint", "domainNone",
  "domainUnverified", "domainOther", "draft",
  "labImages", "labImagesHint", "labDocuments", "labDocumentsHint", "labDocCaption",
  "upload", "uploading", "uploadFailed",
  // BS.6 — uploads everywhere, the top's layout, and the background.
  "urlHint", "uploadVideo", "heroLayout", "heroLayoutCard", "heroLayoutBanner",
  "background", "backgroundHint", "bgKind", "bgDefault", "bgColor", "bgGradient", "bgImage", "bgVideo",
  "bgScope", "bgScopeHero", "bgScopePage", "bgColors", "bgAddColor", "bgAngle", "bgFlow", "bgPoster",
  "bgShade", "bgVideoHint",
  // BS.7 — the «label» look.
  "style", "styleClassic", "styleLabel", "styleHint", "medallion", "medallionHint", "badges", "badgesHint",
  "labMedallion", "labArt",
  // BS.8 — the «fashion» look.
  "styleFashion", "wordmark", "wordmarkHint",
] as const;
export type BrandSiteLabels = Record<(typeof BRAND_SITE_LABEL_KEYS)[number], string>;

