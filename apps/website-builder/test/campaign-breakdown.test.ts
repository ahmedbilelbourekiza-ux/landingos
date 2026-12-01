import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeCampaignGroups,
  CAMPAIGN_ROWS_MAX,
  CAMPAIGN_ADS_MAX,
} from '../src/lib/builder/analytics.ts';
import {
  adSpendPanel,
  campaignCostPerOrder,
  campaignNameKey,
} from '../src/lib/builder/ad-spend-panel.ts';

/* =============================================================================
 * test/campaign-breakdown.test.ts — UTM.1.
 *
 * The campaign table answers "which campaign, and which ad inside it, sold".
 * The merge and the spend join are pure, so they are pinned here without a
 * database: a row that names the wrong campaign moves real budget.
 * ========================================================================== */

const g = (utmCampaign: string | null, utmContent: string | null, n: number) => ({
  utmCampaign,
  utmContent,
  _count: { _all: n },
});

describe('mergeCampaignGroups', () => {
  test('views and orders meet on the same campaign/ad pair', () => {
    const rows = mergeCampaignGroups(
      [g('Summer', 'Video A', 100), g('Summer', 'Video B', 50), g('Winter', null, 30)],
      [g('Summer', 'Video B', 4), g('Summer', 'Video A', 1)],
    );
    assert.equal(rows.length, 2);
    const summer = rows[0]!;
    assert.equal(summer.campaign, 'Summer');
    assert.equal(summer.views, 150);
    assert.equal(summer.orders, 5);
    assert.deepEqual(
      summer.ads.map((a) => [a.ad, a.views, a.orders]),
      [['Video B', 50, 4], ['Video A', 100, 1]],
      'ads rank by orders first — what the table is read for',
    );
    assert.deepEqual(rows[1], {
      campaign: 'Winter', views: 30, orders: 0, ads: [{ ad: null, views: 30, orders: 0 }],
    });
  });

  test('an order whose campaign had no counted view still gets its row', () => {
    const rows = mergeCampaignGroups([], [g('Retarget', 'Carousel', 2)]);
    assert.equal(rows[0]!.campaign, 'Retarget');
    assert.equal(rows[0]!.views, 0);
    assert.equal(rows[0]!.orders, 2);
  });

  test('untagged and blank campaigns never form a row', () => {
    const rows = mergeCampaignGroups([g(null, 'x', 9), g('   ', null, 3)], [g(null, null, 5)]);
    assert.deepEqual(rows, []);
  });

  test('blank utm_content folds into the no-ad-tag bucket; whitespace is trimmed', () => {
    const rows = mergeCampaignGroups([g(' Summer ', '', 2), g('Summer', null, 3)], []);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0]!.ads, [{ ad: null, views: 5, orders: 0 }]);
  });

  test('anonymous URLs cannot grow the table without bound', () => {
    const views = Array.from({ length: CAMPAIGN_ROWS_MAX + 10 }, (_, i) => g(`c${i}`, null, 1));
    const ads = Array.from({ length: CAMPAIGN_ADS_MAX + 10 }, (_, i) => g('big', `ad${i}`, 1));
    const rows = mergeCampaignGroups([...views, ...ads], []);
    assert.equal(rows.length, CAMPAIGN_ROWS_MAX);
    const big = rows.find((r) => r.campaign === 'big')!;
    assert.equal(big.ads.length, CAMPAIGN_ADS_MAX);
    assert.equal(big.views, CAMPAIGN_ADS_MAX + 10, 'the campaign total counts every ad, shown or not');
  });
});

describe('campaign spend join', () => {
  test('names meet case- and whitespace-insensitively', () => {
    assert.equal(campaignNameKey('  Summer   Sale '), campaignNameKey('summer sale'));
  });

  test('cost per order is spend / orders, null with no orders', () => {
    assert.equal(campaignCostPerOrder('30.00', 4), '7.50');
    assert.equal(campaignCostPerOrder('30.00', 0), null);
  });

  test('the panel exposes EVERY campaign\'s spend by name, beyond the top six', async () => {
    const campaigns = Array.from({ length: 8 }, (_, i) => ({
      campaignId: `id${i}`, campaignName: `Camp ${i}`, spend: `${i + 1}.00`, clicks: 1,
    }));
    // Two Meta campaigns sharing one name sum: a link cannot tell them apart.
    campaigns.push({ campaignId: 'dup', campaignName: 'camp 0', spend: '2.50', clicks: 1 });
    const db = {
      adAccount: {
        findFirst: async () => ({
          id: 'a1', name: 'Acct', accountId: 'act_1', currency: 'USD',
          lastSyncedAt: new Date('2026-08-20T09:00:00Z'), reach: null, frequency: null, reachDays: null,
        }),
      },
      adSpendDaily: { findMany: async () => [] },
      adSpendCampaignDaily: {
        findMany: async () => campaigns.map((c) => ({ ...c, spend: { toString: () => c.spend } })),
      },
      salesOrder: { count: async () => 0 },
    };
    const panel = await adSpendPanel(
      db as never,
      { days: 7, since: new Date('2026-08-14T00:00:00Z'), until: new Date('2026-08-21T00:00:00Z') },
      'DZD',
    );
    assert.equal(panel.state, 'ready');
    if (panel.state !== 'ready') return;
    assert.equal(panel.campaigns.length, 6, 'the spend list stays a top six');
    assert.equal(Object.keys(panel.spendByCampaignName).length, 8);
    assert.equal(panel.spendByCampaignName[campaignNameKey('Camp 7')], '8.00');
    assert.equal(panel.spendByCampaignName[campaignNameKey('Camp 0')], '3.50');
  });
});
