import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { adSpendPanel, META_ORDER_CHANNELS } from '../src/lib/builder/ad-spend-panel.ts';

/* -----------------------------------------------------------------------------
 * LB.23 read side — the four states, and why they must stay four.
 *
 * "No account connected", "connected but never synced", "synced and the
 * account spent nothing", and a real figure are FOUR different facts. A screen
 * that renders 0.00 for all of them teaches a merchant to distrust the one
 * number that is real, so each is asserted separately here.
 *
 * The loader takes its database client as an interface precisely so this can
 * run with a stub — no database, no network.
 * -------------------------------------------------------------------------- */

const RANGE = { days: 7, since: new Date('2026-08-14T00:00:00.000Z'), until: new Date('2026-08-21T00:00:00.000Z') };

function client(opts: {
  account?: { id: string; name: string; currency?: string; lastSyncedAt: Date | null } | null;
  spend?: { date: string; spend: string; currency: string; impressions: number; clicks: number }[];
  campaigns?: { campaignId: string; campaignName: string; spend: string; clicks: number }[];
  orders?: number;
}) {
  const captured: { orderWhere?: any } = {};
  return {
    captured,
    db: {
      adAccount: {
        findFirst: async () =>
          opts.account ? { currency: 'USD', ...opts.account } : null,
      },
      adSpendDaily: {
        findMany: async () =>
          (opts.spend ?? []).map((r) => ({
            date: new Date(`${r.date}T00:00:00.000Z`),
            spend: { toString: () => r.spend },
            currency: r.currency,
            impressions: r.impressions,
            clicks: r.clicks,
          })),
      },
      adSpendCampaignDaily: {
        findMany: async () =>
          (opts.campaigns ?? []).map((c) => ({ ...c, spend: { toString: () => c.spend } })),
      },
      salesOrder: {
        count: async (args: any) => {
          captured.orderWhere = args?.where;
          return opts.orders ?? 0;
        },
      },
    },
  };
}

const day = (date: string, spend: string) => ({
  date, spend, currency: 'USD', impressions: 100, clicks: 5,
});

describe('adSpendPanel — four states, never one zero', () => {
  test('no account connected', async () => {
    const { db } = client({ account: null });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD');
    assert.equal(panel.state, 'unconfigured');
  });

  test('connected but NEVER synced is its own state, not zero spend', async () => {
    // One is our job to fix; the other is a true fact about the account.
    const { db } = client({ account: { id: 'a1', name: 'Atlas Accounts 6', lastSyncedAt: null } });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD');
    assert.equal(panel.state, 'never-synced');
    assert.equal((panel as { accountName: string }).accountName, 'Atlas Accounts 6');
  });

  test('synced with nothing to report is READY with a real zero', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'Atlas Accounts 6', lastSyncedAt: new Date('2026-08-20T09:00:00Z') },
      spend: [],
      orders: 0,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.equal(panel.state, 'ready');
    assert.equal(panel.spend, '0.00');
    assert.equal(panel.days, 0);
    // Unanswerable, not "0.00 per order".
    assert.equal(panel.costPerOrder, null);
  });

  test('a real window reports spend, cost per order, and the SPEND currency', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'Atlas Accounts 6', lastSyncedAt: new Date('2026-08-20T09:00:00Z') },
      spend: [day('2026-08-15', '10.00'), day('2026-08-16', '30.00')],
      orders: 8,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.equal(panel.spend, '40.00');
    assert.equal(panel.currency, 'USD', 'the AD ACCOUNT currency, not the store currency');
    assert.equal(panel.days, 2);
    assert.equal(panel.impressions, 200);
    assert.equal(panel.clicks, 10);
    assert.equal(panel.orders, 8);
    assert.equal(panel.costPerOrder, '5.00');
    /* ME.A — the derived trio ride the same ready state, formatted. The
     * fixture's two days: spend 40.00, impressions 200, clicks 10. */
    assert.equal(panel.ctr, '5.00'); // 10 of 200
    assert.equal(panel.costPerClick, '4.00'); // 40 / 10
    assert.equal(panel.cpmPerMille, '200.00'); // 40 / 0.2 thousand
    /* ME.B — rows that never reported the link/attribution fields answer
     * null at the panel too: null is "never asked", not zero. */
    assert.equal(panel.linkClicks, null);
    assert.equal(panel.linkCtr, null);
    assert.equal(panel.metaPurchases, null);
    assert.equal(panel.metaRoas, null);
    assert.equal(panel.reach, null);
  });

  test('ME.C — campaigns aggregate by ID across days, rename keeps the identity, ranked by spend', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'A6', lastSyncedAt: new Date('2026-08-20T09:00:00Z') },
      spend: [day('2026-08-15', '10.00')],
      campaigns: [
        { campaignId: 'c1', campaignName: 'Summer X', spend: '6.00', clicks: 30 },
        { campaignId: 'c1', campaignName: 'Summer X v2', spend: '4.00', clicks: 20 },
        { campaignId: 'c2', campaignName: 'Retarget', spend: '2.50', clicks: 5 },
      ],
      orders: 1,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.equal(panel.campaigns.length, 2, 'two identities, not three rows');
    assert.equal(panel.campaigns[0].name, 'Summer X v2', 'the LATEST name labels the identity');
    assert.equal(panel.campaigns[0].spend, '10.00');
    assert.equal(panel.campaigns[0].clicks, 50);
    assert.equal(panel.campaigns[0].share, 100, 'the leader reads full width');
    assert.equal(panel.campaigns[1].spend, '2.50');
    assert.equal(panel.campaigns[1].clicks, 5);
    assert.ok(panel.campaigns[1].share > 0 && panel.campaigns[1].share < 30);
  });

  test('ME.A — a synced-but-empty window derives nothing, and none of it renders as zero', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'Atlas Accounts 6', lastSyncedAt: new Date('2026-08-20T09:00:00Z') },
      spend: [],
      orders: 0,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.equal(panel.state, 'ready');
    assert.equal(panel.ctr, null);
    assert.equal(panel.costPerClick, null);
    assert.equal(panel.cpmPerMille, null);
  });
});

describe('the currency boundary the screen must not cross', () => {
  test("an EMPTY window falls back to the ACCOUNT currency, never the store's", async () => {
    // Caught on the live production screen, not here: a USD account with no
    // spend in the window rendered "0.00 DZD" — a spend figure under the wrong
    // label, the exact failure this module exists to prevent. No test had an
    // empty window on a foreign-currency account.
    const { db } = client({
      account: { id: 'a1', name: 'Atlas Accounts 6', currency: 'USD', lastSyncedAt: new Date() },
      spend: [],
      orders: 0,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.equal(panel.spend, '0.00');
    assert.equal(panel.currency, 'USD', 'must NOT borrow the store currency');
    assert.ok(panel.ratioRefusal, 'and the refusal still applies across USD/DZD');
  });

  test('USD spend against a DZD store yields a refusal, never a ratio', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'A6', lastSyncedAt: new Date() },
      spend: [day('2026-08-15', '10.00')],
      orders: 2,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'DZD') as any;
    assert.ok(panel.ratioRefusal, 'a refusal must be present for the screen to show');
    assert.match(panel.ratioRefusal, /no rate is stored here/);
    // And the cost-per-order that IS produced is in USD, not DZD.
    assert.equal(panel.currency, 'USD');
  });

  test('a USD store needs no refusal', async () => {
    const { db } = client({
      account: { id: 'a1', name: 'A6', lastSyncedAt: new Date() },
      spend: [day('2026-08-15', '10.00')],
      orders: 2,
    });
    const panel = await adSpendPanel(db as never, RANGE, 'USD') as any;
    assert.equal(panel.ratioRefusal, null);
  });
});

describe('the order side counts BOTH Meta placements', () => {
  test('facebook AND instagram, because one ad account bills for both', async () => {
    // Counting only `facebook` against an account that also bought Instagram
    // placements overstates cost-per-order on one and invents a free channel
    // on the other.
    assert.deepEqual([...META_ORDER_CHANNELS], ['facebook', 'instagram']);

    const c = client({
      account: { id: 'a1', name: 'A6', lastSyncedAt: new Date() },
      spend: [day('2026-08-15', '10.00')],
      orders: 3,
    });
    await adSpendPanel(c.db as never, RANGE, 'DZD');
    assert.deepEqual(c.captured.orderWhere.sourceChannel, { in: ['facebook', 'instagram'] });
    // And the window must match the spend window, or the ratio compares
    // different periods.
    assert.deepEqual(c.captured.orderWhere.createdAt, { gte: RANGE.since, lt: RANGE.until });
  });
});

/* -----------------------------------------------------------------------------
 * SP.1 — the window reaches the DATE columns as the local days it covers.
 *
 * Instants handed to a `@db.Date` filter were cast to UTC dates: an open
 * window's end (now+1ms) became `date < today`, so today's spend never
 * showed, and east of UTC the start slid back a day. These pin the bounds as
 * calendar days, whatever zone the suite runs in.
 * -------------------------------------------------------------------------- */
describe('SP.1 — spend windows are calendar days', async () => {
  const { spendDateWindow } = await import('../src/lib/builder/ad-spend-panel.ts');
  const { analyticsRange } = await import('../src/lib/builder/analytics.ts');
  // 00:30 local on 1 Dec: the hour where local and UTC dates disagree in UTC+1.
  const now = new Date(2026, 11, 1, 0, 30);
  const iso = (d: Date) => d.toISOString();

  test('today INCLUDES today — the open end is the current day, not before it', () => {
    const w = spendDateWindow(analyticsRange({ range: 'today' }, now));
    assert.equal(iso(w.gte), '2026-12-01T00:00:00.000Z');
    assert.equal(iso(w.lte), '2026-12-01T00:00:00.000Z');
  });

  test('yesterday is exactly one day, never the day before it as well', () => {
    const w = spendDateWindow(analyticsRange({ range: 'yesterday' }, now));
    assert.equal(iso(w.gte), '2026-11-30T00:00:00.000Z');
    assert.equal(iso(w.lte), '2026-11-30T00:00:00.000Z');
  });

  test('a week is seven calendar days ending today', () => {
    const w = spendDateWindow(analyticsRange({ range: 'week' }, now));
    assert.equal(iso(w.gte), '2026-11-25T00:00:00.000Z');
    assert.equal(iso(w.lte), '2026-12-01T00:00:00.000Z');
  });

  test('a custom range keeps both picked days', () => {
    const w = spendDateWindow(analyticsRange({ range: 'custom', from: '2026-11-20', to: '2026-11-22' }, now));
    assert.equal(iso(w.gte), '2026-11-20T00:00:00.000Z');
    assert.equal(iso(w.lte), '2026-11-22T00:00:00.000Z');
  });

  test('the panel filters BOTH spend tables with the day bounds', async () => {
    const wheres: any[] = [];
    const db = {
      adAccount: {
        findFirst: async () => ({
          id: 'a1', name: 'Acct', accountId: 'act_1', currency: 'USD',
          lastSyncedAt: new Date(), reach: null, frequency: null, reachDays: null,
        }),
      },
      adSpendDaily: { findMany: async (a: any) => { wheres.push(a.where); return []; } },
      adSpendCampaignDaily: { findMany: async (a: any) => { wheres.push(a.where); return []; } },
      salesOrder: { count: async () => 0 },
    };
    const range = analyticsRange({ range: 'today' }, now);
    await adSpendPanel(db as never, range, 'DZD');
    assert.equal(wheres.length, 2);
    for (const w of wheres) assert.deepEqual(w.date, spendDateWindow(range));
  });
});
