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
