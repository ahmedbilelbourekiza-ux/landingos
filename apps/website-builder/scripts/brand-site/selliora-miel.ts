/* =============================================================================
 * BS.3 — set up the SELLIORA MIEL brand website on one tenant.
 *
 *   node --env-file=.env --experimental-strip-types \
 *     scripts/brand-site/selliora-miel.ts <tenant-slug> [--with-orange-page]
 *
 * Idempotent: the brand is found by slug and its site document REPLACED with
 * the one below; the orange bundle page is created only if no page with its
 * slug exists (a page the merchant already edited is never overwritten).
 *
 * EVERY WORD BELOW COMES FROM THE OWNER'S BRIEF (website prompt v2). Nothing is
 * invented: no region, no review, no delivery amount, no medical claim. What
 * the brief marks PLACEHOLDER (bundle 2–6 prices, the mix's three honeys, the
 * honeydew origin, photos, WhatsApp/Instagram/Facebook/TikTok links) is left
 * out, so the site shows a marked photo frame or simply nothing.
 * ========================================================================== */
import { asPlatform, withTenant } from "@landingos/db";

import { BrandSiteSchema } from "../../src/lib/brand-site/schema.ts";

const tenantSlug = process.argv[2];
const withOrangePage = process.argv.includes("--with-orange-page");
if (!tenantSlug) {
  console.error("usage: selliora-miel.ts <tenant-slug> [--with-orange-page]");
  process.exit(2);
}

const BRAND = {
  name: "SELLIORA MIEL",
  slug: "selliora-miel",
  description: "عسل جزائري فاخر من مناطق طبيعية نقية، بجودة عالية ونكهة أصيلة.",
};

// The label colours (jar labels, v2 agreed print files).
const C = {
  black: "#1B1714",
  burgundy: "#5A1420",
  orange: "#A6461A",
  purple: "#4B2266",
  green: "#0F5A3C",
};

const ORANGE_SLUG = "selliora-orange";

const SITE = {
  theme: {
    base: "#141110",
    deep: "#5A1420",
    gold: "#C9A24A",
    goldLight: "#E3C77A",
    cream: "#F6EEDC",
    ink: "#141110",
    font: "cairo",
  },
  monogram: "M",
  slogan: "دايمن شوف التحاليل قبل ما تشري",
  heroTitle: "3 كيلو عسل في علبة هدية",
  heroText: "عسل جزائري فاخر من مناطق طبيعية نقية، بجودة عالية ونكهة أصيلة.",
  heroCta: "شوف العلب",
  sections: [
    {
      type: "products",
      title: "علب الهدية",
      intro:
        "في كل علبة: 3 بوكالات عسل، كل بوكال 1 كغ، وبوكال صغير هدية. لون العلبة تختارو انت: أحمر ولا أكحل، نفس القد ونفس المحتوى.",
    },
    {
      type: "text",
      tone: "dark",
      title: "علاش نوريولك التحاليل قبل؟",
      body:
        "العلبة تجيك مسكّرة، وما تقدرش تحلها قبل ما تخلص.\nعلى هاذ الشي نوريولك نتائج المخبر قبل ما تشري.\nالعسل خاضع للتحاليل المخبرية.",
    },
    {
      type: "lab",
      title: "نتائج التحاليل",
      intro:
        "المخبر: SARL ESAFAA HAMEL، بومرداس.\nأخذ العينات 17/11/2026 · التحليل 18/11/2026 · صدور التقارير 22/11/2026.\nتحليل السكروز بطريقة Bertrand، والحد أقل من 5%.",
      rows: [
        {
          name: "عسل البرتقال", nameFr: "MIEL D'ORANGER", color: C.orange, report: "2087/2026",
          sugar: "السكروز 3.22%، والحد أقل من 5%", pollen: "Citrus (زهر البرتقال) 75%",
        },
        {
          name: "عسل السدر", nameFr: "MIEL DE JUJUBIER (SIDR)", color: C.burgundy, report: "2086/2026",
          sugar: "السكروز 1.80%، والحد أقل من 5%", pollen: "Ziziphus lotus (السدر) 70%",
        },
        {
          name: "عسل الجرجير", nameFr: "MIEL DE ROQUETTE", color: C.green, report: "2088/2026",
          sugar: "السكروز 3.82%، والحد أقل من 5%", pollen: "Brassicaceae 65%",
        },
        {
          name: "عسل شوك الإبل", nameFr: "MIEL DE CHARDON", color: C.purple, report: "2090/2026",
          sugar: "السكروز 2.48%، والحد أقل من 5%", pollen: "Thistle (chardon) 80%",
        },
        {
          name: "عسل الندوة العسلية الأسود", nameFr: "MIEL DE MIELLAT", color: C.black, report: "2089/2026",
          sugar: "السكروز 2.82%، والحد أقل من 5%",
          pollen: "ما فيهش حبوب طلع خاصة، وهذا عادي في عسل الندوة",
          extra: "الناقلية 0.86 mS/cm · pH 4.77 · المخبر يخلص بلي هو عسل ندوة عسلية (miellat).",
        },
      ],
      conclusion: "كلمة المخبر: «conforme» لـ CODEX STAN 12-1981، في التحاليل اللي دارها.",
      footnote:
        "تحلّل السكروز وحبوب الطلع، وزيد الناقلية وpH لعسل الندوة.\nالتقرير الكامل يتنشر قريباً.",
    },
    {
      type: "steps",
      title: "كيفاش تطلب",
      items: [
        { title: "تختار العلبة", text: "واللون: أحمر ولا أكحل" },
        { title: "تعمّر الطلبية", text: "رسوم التوصيل تبان كي تختار الولاية" },
        { title: "نعيطولك", text: "باش نأكدو الطلب، ومن بعد نبعثوها" },
        { title: "تخلص كي تستلم", text: "الدفع عند الاستلام" },
      ],
    },
    {
      type: "faq",
      title: "أسئلة متكررة",
      items: [
        { q: "كيفاش نخلص؟", a: "الدفع عند الاستلام." },
        { q: "شحال التوصيل؟", a: "يتبدل على حساب الولاية. تشوف الثمن قبل ما تأكد الطلب." },
        { q: "وين توصلو؟", a: "69 ولاية، للدار ولا للمكتب (stop desk)." },
        {
          q: "نقدر نحل العلبة قبل ما نخلص؟",
          a: "لا، العلبة مسكّرة. على هاذ الشي نوريولك التحاليل قبل ما تشري.",
        },
        {
          q: "العسل فيه السكر؟",
          a: "العسل في طبيعتو سكريات. التحليل يقيس السكروز: البرتقال 3.22%، السدر 1.80%، الجرجير 3.82%، شوك الإبل 2.48%، الندوة العسلية 2.82%. والحد أقل من 5%.",
        },
        {
          q: "علاش حبوب الطلع ماشي كاملة من نوارة وحدة؟",
          a: "النحل يدور على بزاف النوار، على هاذ الشي حتى عسل ما يجي من نوارة وحدة برك. المخبر يعطي نسبة النوارة الرئيسية.",
        },
        { q: "العلبة الحمرا ولا الكحلة؟", a: "كيما تحب. نفس القد ونفس المحتوى." },
      ],
    },
  ],
  cards: [{ slug: ORANGE_SLUG, color: C.orange, subtitle: "MIEL D'ORANGER" }],
  closingLine: "شكراً لثقتكم",
  footerNote: "العسل خاضع للتحاليل المخبرية",
  thankYou: "شكراً لثقتكم، نتصلو بيك قريب باش نأكدو الطلب",
  socials: { website: "https://selliora-miel.netlify.app" },
};

// The same strict validation the brands PATCH route applies.
const checked = BrandSiteSchema.safeParse(SITE);
if (!checked.success) {
  console.error("site document invalid:", JSON.stringify(checked.error.issues, null, 2));
  process.exit(1);
}

const tenant = await asPlatform().tenant.findUnique({ where: { slug: tenantSlug } });
if (!tenant) {
  console.error(`no tenant ${tenantSlug}`);
  process.exit(1);
}

const result = await withTenant(tenant.id, async (db: any) => {
  const existing = await db.brand.findFirst({ where: { slug: BRAND.slug }, select: { id: true } });
  const brand = existing
    ? await db.brand.update({
        where: { id: existing.id },
        data: { name: BRAND.name, description: BRAND.description, site: SITE, isVisible: true },
        select: { id: true },
      })
    : await db.brand.create({
        data: { tenantId: tenant.id, ...BRAND, site: SITE, isVisible: true },
        select: { id: true },
      });

  let page: string = "skipped";
  if (withOrangePage) {
    const had = await db.landingPage.findFirst({ where: { slug: ORANGE_SLUG }, select: { id: true } });
    if (had) {
      await db.landingPage.update({ where: { id: had.id }, data: { brandId: brand.id } });
      page = "exists (brand linked, content untouched)";
    } else {
      const t = tenant.id;
      const created = await db.landingPage.create({
        data: {
          tenantId: t,
          title: "علبة عسل البرتقال",
          slug: ORANGE_SLUG,
          status: "PUBLISHED",
          published: true,
          price: "8900",
          currency: "DZD",
          brandId: brand.id,
          description:
            "عسل البرتقال (MIEL D'ORANGER): خفيف وحلو، رقيق في المغرفة. ريحتو ريحة قشرة البرتقال، ويخلي سخانة خفيفة في الحلق. لونو ذهبي. يتاكل مع الأتاي، المسمن، الرفيس، الكسرة والكسكسي.",
          buttonText: "اطلب الآن",
          // The storefront appends the brand name itself.
          seoTitle: "علبة عسل البرتقال",
          seoDescription: "3 × 1 كغ عسل البرتقال + قطعة شهد + هدية. الدفع عند الاستلام.",
          variants: {
            create: [
              { tenantId: t, name: "لون العلبة", value: "أحمر", displayOrder: 0 },
              { tenantId: t, name: "لون العلبة", value: "أكحل", displayOrder: 1 },
            ],
          },
          features: {
            create: [
              { tenantId: t, icon: "package", title: "3 × 1 كغ عسل البرتقال", description: "في علبة الهدية", displayOrder: 0 },
              { tenantId: t, icon: "droplet", title: "قطعة شهد عسل البرتقال", description: "في علبة شفافة", displayOrder: 1 },
              { tenantId: t, icon: "sparkles", title: "هدية: حبوب الطلع", description: "في البوكال الصغير", displayOrder: 2 },
              { tenantId: t, icon: "wallet", title: "الدفع عند الاستلام", description: "رسوم التوصيل تبان كي تختار الولاية", displayOrder: 3 },
              { tenantId: t, icon: "shield", title: "السكروز 3.22%،", description: "والحد أقل من 5%", displayOrder: 4 },
              { tenantId: t, icon: "leaf", title: "حبوب الطلع 75%", description: "Citrus (زهر البرتقال)", displayOrder: 5 },
              { tenantId: t, icon: "award", title: "كلمة المخبر: «conforme»", description: "CODEX STAN 12-1981 · تقرير 2087/2026", displayOrder: 6 },
              { tenantId: t, icon: "truck", title: "69 ولاية", description: "للدار ولا للمكتب (stop desk)", displayOrder: 7 },
            ],
          },
          faqs: {
            create: [
              { tenantId: t, question: "شحال التوصيل؟", answer: "يتبدل على حساب الولاية. تشوف الثمن قبل ما تأكد الطلب.", displayOrder: 0 },
              { tenantId: t, question: "نقدر نحل العلبة قبل ما نخلص؟", answer: "لا، العلبة مسكّرة. على هاذ الشي نوريولك التحاليل قبل ما تشري. التقرير الكامل يتنشر قريباً.", displayOrder: 1 },
              { tenantId: t, question: "العلبة الحمرا ولا الكحلة؟", answer: "كيما تحب. نفس القد ونفس المحتوى.", displayOrder: 2 },
              { tenantId: t, question: "واش كاين في البوكال الصغير؟", answer: "هدية، ماشي عسل. في هاذ العلبة: حبوب الطلع.", displayOrder: 3 },
            ],
          },
          setting: {
            create: {
              tenantId: t,
              showReviews: false,
              showFAQ: true,
              showFeatures: true,
              stickyBuyButton: true,
              freeShipping: false,
              homeDeliveryEnabled: true,
              stopDeskEnabled: true,
            },
          },
        },
        select: { id: true },
      });
      page = `created ${created.id}`;
    }
  }
  return { brandId: brand.id, page };
});

console.log(JSON.stringify({ tenant: tenant.slug, ...result }));
process.exit(0);
