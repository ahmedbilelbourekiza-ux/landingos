import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const { BrandSiteSchema, parseBrandSite, brandLandingTheme } = await import(
  '../src/lib/brand-site/schema.ts'
);

/* -----------------------------------------------------------------------------
 * BS.1 — a brand's website document (Brand.site).
 *
 * Two different contracts on purpose: the WRITE path (brands PATCH) is strict,
 * so a stored document is valid; the READ path (every storefront render) is
 * tolerant, so one bad section a hand-edit slipped in costs that section and
 * never the shop.
 * -------------------------------------------------------------------------- */

describe('BS.1 brand site document', () => {
  test('an empty document reads as the default look, with no sections', () => {
    const site = parseBrandSite({});
    assert.ok(site);
    assert.equal(site.theme.base, '#141110');
    assert.equal(site.theme.gold, '#C9A24A');
    assert.equal(site.theme.font, 'cairo');
    assert.deepEqual(site.sections, []);
    assert.deepEqual(site.cards, []);
  });

  test('null / non-object reads as "no site"', () => {
    assert.equal(parseBrandSite(null), null);
    assert.equal(parseBrandSite('x'), null);
  });

  test('the read path drops a broken section and keeps the rest', () => {
    const site = parseBrandSite({
      slogan: 'دايمن شوف التحاليل قبل ما تشري',
      sections: [
        { type: 'faq', items: [{ q: 'كيفاش نخلص؟', a: 'الدفع عند الاستلام.' }] },
        { type: 'nonsense' },
        { type: 'lab', rows: [{ name: 'عسل البرتقال', color: 'orange' }] }, // bad hex
      ],
      cards: [{ slug: 'a', color: '#A6461A' }, { slug: 'b', color: 'not-a-colour' }],
    });
    assert.ok(site);
    assert.equal(site.slogan, 'دايمن شوف التحاليل قبل ما تشري');
    assert.deepEqual(site.sections.map((s: { type: string }) => s.type), ['faq']);
    assert.deepEqual(site.cards.map((c: { slug: string }) => c.slug), ['a']);
  });

  test('the write path refuses what the read path would drop', () => {
    const bad = BrandSiteSchema.safeParse({ sections: [{ type: 'lab', rows: [{ name: 'x', color: 'red' }] }] });
    assert.equal(bad.success, false);
    const good = BrandSiteSchema.safeParse({ sections: [{ type: 'products' }] });
    assert.equal(good.success, true);
  });

  test("a brand's product pages wear its palette: cream paper, deep buttons, gold accent", () => {
    const site = parseBrandSite({ theme: { deep: '#5A1420', cream: '#F6EEDC', gold: '#C9A24A' } });
    const theme = brandLandingTheme(site!, 'b1');
    assert.equal(theme.background, '#F6EEDC');
    assert.equal(theme.primary, '#5A1420');
    assert.equal(theme.accent, '#C9A24A');
    assert.equal(theme.id, 'brand-b1');
  });
});

describe('BS.4 lab report photographs', () => {
  const lab = (extra: Record<string, unknown>) => ({
    sections: [{ type: 'lab', rows: [{ name: 'عسل البرتقال', ...extra }] }],
  });

  test('a lab row without photographs reads as an empty list, and so does the gallery', () => {
    const site = BrandSiteSchema.parse(lab({}));
    const s = site.sections[0];
    assert.equal(s.type, 'lab');
    assert.deepEqual(s.rows[0].images, []);
    assert.deepEqual(s.documents, []);
  });

  test('an uploaded photograph and an https address are kept, in order', () => {
    const site = BrandSiteSchema.parse(
      lab({ images: ['/uploads/t/a.webp', 'https://cdn.example.com/b.jpg'] }),
    );
    assert.deepEqual((site.sections[0] as any).rows[0].images, ['/uploads/t/a.webp', 'https://cdn.example.com/b.jpg']);
  });

  test('a photograph the shopper can open is never a script or another site by //', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x.png', 'uploads/a.webp']) {
      assert.equal(BrandSiteSchema.safeParse(lab({ images: [bad] })).success, false, bad);
      assert.equal(
        BrandSiteSchema.safeParse({ sections: [{ type: 'lab', rows: [], documents: [{ url: bad }] }] }).success,
        false,
        bad,
      );
    }
  });

  test('documents keep their caption', () => {
    const site = BrandSiteSchema.parse({
      sections: [{ type: 'lab', rows: [], documents: [{ url: '/uploads/t/r.webp', caption: 'تقرير N° 1234' }] }],
    });
    assert.deepEqual((site.sections[0] as any).documents, [{ url: '/uploads/t/r.webp', caption: 'تقرير N° 1234' }]);
  });
});

/* -----------------------------------------------------------------------------
 * BS.7 — the «label» look: a brand can wear its jar label as its home page.
 * Brands that never chose stay classic; a broken look setting drops itself.
 * -------------------------------------------------------------------------- */

const { splitStat } = await import('../src/lib/brand-site/stat.ts');

describe('BS.7 label look', () => {
  test('a site that never chose a look is classic, with no badges or medallion', () => {
    const site = parseBrandSite({});
    assert.equal(site!.style, 'classic');
    assert.deepEqual(site!.badges, []);
    assert.equal(site!.medallion, undefined);
  });

  test('the label look keeps its medallion, badges and each honey\'s art', () => {
    const site = parseBrandSite({
      style: 'label',
      medallion: '/uploads/t/m.webp',
      badges: ['طبيعي 100%', 'أصيل', 'بدون إضافات'],
      sections: [{ type: 'lab', rows: [{ name: 'عسل السدر', color: '#5A1420', medallion: '/uploads/t/s.webp', art: '/uploads/t/a.webp' }] }],
    });
    assert.equal(site!.style, 'label');
    assert.equal(site!.medallion, '/uploads/t/m.webp');
    assert.equal(site!.badges.length, 3);
    const lab = site!.sections[0] as { rows: Array<{ medallion?: string; art?: string }> };
    assert.equal(lab.rows[0].medallion, '/uploads/t/s.webp');
    assert.equal(lab.rows[0].art, '/uploads/t/a.webp');
  });

  test('a broken look, medallion or badge list drops itself, not the site', () => {
    const site = parseBrandSite({
      style: 'neon',
      medallion: 'javascript:alert(1)',
      badges: ['a', 'b', 'c', 'd', 'e'],
      slogan: 'دايمن شوف التحاليل قبل ما تشري',
      sections: [{ type: 'faq', items: [{ q: 'كيفاش نخلص؟', a: 'الدفع عند الاستلام.' }] }],
    });
    assert.equal(site!.style, 'classic');
    assert.equal(site!.medallion, undefined);
    assert.deepEqual(site!.badges, []);
    assert.equal(site!.slogan, 'دايمن شوف التحاليل قبل ما تشري');
    assert.equal(site!.sections.length, 1);
  });

  test('the write path refuses a medallion that is not a web address or an upload', () => {
    assert.equal(BrandSiteSchema.safeParse({ medallion: 'javascript:alert(1)' }).success, false);
    assert.equal(BrandSiteSchema.safeParse({ sections: [{ type: 'lab', rows: [{ name: 'x', art: 'data:x' }] }] }).success, false);
    assert.equal(BrandSiteSchema.safeParse({ style: 'label', medallion: '/uploads/t/m.webp' }).success, true);
  });

  test('a lab line splits into its headline number and the rest, words untouched', () => {
    assert.deepEqual(splitStat('السكروز 3.22%، والحد أقل من 5%', 'السكروز'), { big: '3.22%', rest: 'والحد أقل من 5%' });
    assert.deepEqual(splitStat('Citrus (زهر البرتقال) 75%'), { big: '75%', rest: 'Citrus (زهر البرتقال)' });
    assert.deepEqual(splitStat('ما فيهش حبوب طلع خاصة، وهذا عادي في عسل الندوة'), {
      big: null,
      rest: 'ما فيهش حبوب طلع خاصة، وهذا عادي في عسل الندوة',
    });
  });
});

describe('BS.8 fashion look', () => {
  test('keeps its look and its wide logo', () => {
    const site = parseBrandSite({ style: 'fashion', wordmark: '/uploads/t/w.png' });
    assert.equal(site!.style, 'fashion');
    assert.equal(site!.wordmark, '/uploads/t/w.png');
  });

  test('a broken wide logo drops itself, not the site; the write path refuses it', () => {
    const site = parseBrandSite({ style: 'fashion', wordmark: 'javascript:alert(1)', heroTitle: 'x' });
    assert.equal(site!.style, 'fashion');
    assert.equal(site!.wordmark, undefined);
    assert.equal(site!.heroTitle, 'x');
    assert.equal(BrandSiteSchema.safeParse({ wordmark: 'javascript:alert(1)' }).success, false);
  });

  test('its product pages are neutral; the other looks keep the warm paper', () => {
    assert.equal(brandLandingTheme(parseBrandSite({ style: 'fashion' })!, 'b').card, '#FFFFFF');
    assert.equal(brandLandingTheme(parseBrandSite({ style: 'label' })!, 'b').card, '#FFFDF7');
    assert.equal(brandLandingTheme(parseBrandSite({})!, 'b').border, '#E2D2AE');
  });
});
