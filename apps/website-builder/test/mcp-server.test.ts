import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { handleMcpMessage, toJsonSafe, ToolInputError, type McpTool } from "../src/lib/mcp/protocol.ts";
import {
  LANDINGOS_TOOLS,
  anonymousId,
  localTime,
  longRange,
  maskPhone,
  resolveStore,
  type LandingosMcpCtx,
  type McpStore,
} from "../src/lib/mcp/tools.ts";

/* =============================================================================
 * MCP.1 — the LandingOS MCP server.
 *
 * Pure half: the protocol dispatch, argument handling, masking and the
 * ad-spend join run against stubs (no DB, no server). DB half: proves the
 * connection's transaction is READ ONLY at the database — skipped when no
 * database is configured.
 * ========================================================================== */

const STORE_A: McpStore = { id: "t_a", slug: "shop-a", name: "Shop A", currency: "DZD", timezone: "Africa/Algiers" };
const STORE_B: McpStore = { id: "t_b", slug: "shop-b", name: "Shop B", currency: "DZD", timezone: "Africa/Algiers" };

const echoTool: McpTool<null> = {
  name: "echo",
  title: "Echo",
  description: "test",
  inputSchema: { type: "object" },
  run: async (args) => {
    if (args.bad) throw new ToolInputError("bad argument");
    if (args.boom) throw new Error("SELECT secret FROM somewhere — connection postgres://user:pw@host");
    return { got: args, n: 1n, when: new Date("2026-12-01T00:00:00Z") };
  },
};

const rpc = (method: string, params?: unknown, id: number | "notification" = 1) =>
  id === "notification" ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id, method, params };

describe("MCP.1 protocol", () => {
  test("initialize echoes a supported version and falls back to the newest otherwise", async () => {
    const a = await handleMcpMessage(rpc("initialize", { protocolVersion: "2025-06-18" }), [echoTool], null);
    assert.equal((a!.result as any).protocolVersion, "2025-06-18");
    assert.deepEqual((a!.result as any).capabilities, { tools: { listChanged: false } });
    const b = await handleMcpMessage(rpc("initialize", { protocolVersion: "1999-01-01" }), [echoTool], null);
    assert.equal((b!.result as any).protocolVersion, "2025-11-25");
  });

  test("notifications get no answer; unknown methods get -32601", async () => {
    assert.equal(await handleMcpMessage(rpc("notifications/initialized", {}, "notification"), [echoTool], null), null);
    const r = await handleMcpMessage(rpc("resources/list"), [echoTool], null);
    assert.equal(r!.error!.code, -32601);
  });

  test("tools/list marks every tool read-only", async () => {
    const r = await handleMcpMessage(rpc("tools/list"), LANDINGOS_TOOLS, null as never);
    const tools = (r!.result as any).tools;
    assert.deepEqual(
      tools.map((t: any) => t.name),
      ["list_stores", "list_pages", "traffic_report", "page_report", "orders_report", "list_orders", "ad_spend_report"],
    );
    for (const t of tools) assert.equal(t.annotations.readOnlyHint, true, t.name);
  });

  test("tool output is JSON-safe; input errors are shown, internal errors are not", async () => {
    const ok = await handleMcpMessage(rpc("tools/call", { name: "echo", arguments: { x: 1 } }), [echoTool], null);
    assert.deepEqual(JSON.parse((ok!.result as any).content[0].text), {
      got: { x: 1 },
      n: 1,
      when: "2026-12-01T00:00:00.000Z",
    });
    const bad = await handleMcpMessage(rpc("tools/call", { name: "echo", arguments: { bad: true } }), [echoTool], null);
    assert.equal((bad!.result as any).isError, true);
    assert.equal((bad!.result as any).content[0].text, "bad argument");
    const logged: string[] = [];
    const boom = await handleMcpMessage(
      rpc("tools/call", { name: "echo", arguments: { boom: true } }),
      [echoTool],
      null,
      (l) => logged.push(l),
    );
    const text = (boom!.result as any).content[0].text as string;
    assert.equal((boom!.result as any).isError, true);
    assert.doesNotMatch(text, /postgres|SELECT/);
    assert.match(logged.join("\n"), /SELECT secret/);
  });

  test("toJsonSafe turns Decimal-likes into numbers (a stringify replacer would see strings)", () => {
    const decimal = { d: [123], toNumber: () => 1234.5, toFixed: () => "1234.50", toJSON: () => "1234.5" };
    assert.deepEqual(toJsonSafe({ price: decimal, list: [decimal], none: null, gone: undefined }), {
      price: 1234.5,
      list: [1234.5],
      none: null,
    });
  });
});

describe("MCP.1 arguments and privacy", () => {
  const ctx = (stores: McpStore[]): LandingosMcpCtx => ({ stores, read: async () => assert.fail("no DB here") });

  test("store is optional with one store and required with several", () => {
    assert.equal(resolveStore(ctx([STORE_A]), undefined), STORE_A);
    assert.equal(resolveStore(ctx([STORE_A, STORE_B]), "shop-b"), STORE_B);
    assert.throws(() => resolveStore(ctx([STORE_A, STORE_B]), undefined), /shop-a, shop-b/);
    assert.throws(() => resolveStore(ctx([STORE_A]), "shop-b"), ToolInputError);
  });

  test("phones are masked to their first and last two digits", () => {
    assert.equal(maskPhone("0551234567"), "05••••••67");
    assert.equal(maskPhone("+213 551 23 45 67"), "21••••••••67");
    assert.equal(maskPhone("123"), "•••");
    assert.equal(maskPhone(null), null);
  });

  test("order windows reach past the 30-day traffic clamp, up to a year", () => {
    const now = new Date(2026, 11, 3, 12, 0, 0);
    const r90 = longRange({ period: "90d" }, now);
    assert.equal(r90.days, 90);
    assert.equal(r90.since.getTime(), new Date(2026, 8, 5).getTime());
    const custom = longRange({ period: "custom", from: "2026-01-01", to: "2026-03-31" }, now);
    assert.equal(custom.days, 90);
    assert.equal(custom.until.getTime(), new Date(2026, 3, 1).getTime());
    assert.throws(() => longRange({ period: "custom", from: "2024-01-01", to: "2026-01-01" }, now), /366/);
    assert.throws(() => longRange({ period: "custom" }, now), ToolInputError);
    assert.throws(() => longRange({ period: "forever" }, now), ToolInputError);
  });

  test("list_orders never returns a name, a raw phone, an address or a device marker", async () => {
    const row = {
      id: "ckorder0000000000abcdefgh",
      createdAt: new Date("2026-12-01T10:00:00Z"),
      status: "NEW",
      phone: "0551234567",
      deviceToken: "dev-1",
      wilaya: "Alger",
      baladia: "Bab Ezzouar",
      quantity: 1,
      variants: [],
      productPrice: 3000,
      shippingPrice: 500,
      totalPrice: 3500,
      shippingMethod: "HOME",
      sourceChannel: "facebook",
      sourceDetail: "facebook",
      utmCampaign: "c1",
      utmContent: "ad-1",
      landingPage: { title: "Miel" },
    };
    // Same phone again, and a DIFFERENT phone that masks identically.
    const again = { ...row, id: "ckorder0000000000bbbbbbbb", deviceToken: null };
    const lookalike = { ...row, id: "ckorder0000000000cccccccc", phone: "0559999967", deviceToken: "dev-2" };
    let selected: any;
    const db = {
      landingPage: { findFirst: async () => null },
      salesOrder: {
        findMany: async (args: any) => ((selected = args.select), [row, again, lookalike]),
        groupBy: async (args: any) =>
          args.by[0] === "phone"
            ? [
                { phone: "0551234567", _count: { _all: 3 } },
                { phone: "0559999967", _count: { _all: 1 } },
              ]
            : [
                { deviceToken: "dev-1", _count: { _all: 2 } },
                { deviceToken: "dev-2", _count: { _all: 1 } },
              ],
      },
    };
    const tool = LANDINGOS_TOOLS.find((t) => t.name === "list_orders")!;
    const out: any = await tool.run({ period: "week" }, { stores: [STORE_A], read: async (_id, work) => work(db) });
    assert.equal(selected.customerName, undefined, "name is not even selected");
    assert.equal(selected.address, undefined, "address is not even selected");
    const text = JSON.stringify(out);
    assert.doesNotMatch(text, /0551234567|0559999967|dev-1|dev-2/);
    const [a, b, c] = out.orders;
    assert.equal(a.phoneMasked, "05••••••67");
    assert.equal(a.ordersFromThisPhone, 3);
    assert.equal(a.ordersFromThisDevice, 2);
    assert.equal(a.ref, "abcdefgh");
    // Anonymous labels group what the mask cannot.
    assert.match(a.phoneId, /^P-[0-9a-f]{8}$/);
    assert.match(a.deviceId, /^D-[0-9a-f]{8}$/);
    assert.equal(b.phoneId, a.phoneId, "same phone, same label");
    assert.equal(b.deviceId, null);
    assert.equal(c.phoneMasked, a.phoneMasked, "the masks collide…");
    assert.notEqual(c.phoneId, a.phoneId, "…the labels do not");
    // Times in the merchant's zone (Algiers is UTC+1, no DST), zone named.
    assert.equal(out.timezone, "Africa/Algiers");
    assert.equal(a.createdAtLocal, "2026-12-01 11:00:00");
    assert.equal(a.createdAt, undefined, "no unlabelled UTC field");
  });

  test("local times follow the store's zone, DST included; ids never link stores", () => {
    const at = new Date("2026-10-17T20:14:05Z");
    assert.equal(localTime(at, "Africa/Algiers"), "2026-10-17 21:14:05");
    assert.equal(localTime(new Date("2026-07-01T22:30:00Z"), "Europe/Paris"), "2026-07-02 00:30:00");
    assert.equal(localTime(new Date("2026-12-31T23:30:00Z"), "Africa/Algiers"), "2027-01-01 00:30:00");
    assert.equal(anonymousId("phone", "t_a", "0551234567"), anonymousId("phone", "t_a", "0551234567"));
    assert.notEqual(anonymousId("phone", "t_a", "0551234567"), anonymousId("phone", "t_b", "0551234567"));
    assert.notEqual(anonymousId("phone", "t_a", "x"), anonymousId("device", "t_a", "x"));
    assert.equal(anonymousId("phone", "t_a", null), null);
  });
});

describe("MCP.1 ad spend", () => {
  test("campaign spend is joined to the store's own orders by utm_campaign name", async () => {
    const dec = (s: string) => ({ toString: () => s });
    const db = {
      adAccount: {
        findFirst: async () => ({
          id: "acc1",
          name: "Main",
          accountId: "act_1",
          currency: "USD",
          lastSyncedAt: new Date("2026-12-03T00:00:00Z"),
          reach: null,
          frequency: null,
          reachDays: null,
        }),
      },
      adSpendDaily: {
        findMany: async () => [
          {
            date: new Date("2026-12-01T00:00:00Z"),
            spend: dec("10.00"),
            currency: "USD",
            impressions: 1000,
            clicks: 50,
            linkClicks: 40,
            metaPurchases: 2,
            metaPurchaseValue: dec("30.00"),
          },
        ],
      },
      adSpendCampaignDaily: {
        findMany: async () => [
          { campaignId: "c1", campaignName: "Honey  Winter", spend: dec("6.00"), clicks: 30 },
          { campaignId: "c2", campaignName: "Retarget", spend: dec("4.00"), clicks: 20 },
        ],
      },
      salesOrder: {
        count: async () => 5,
        groupBy: async () => [
          { utmCampaign: "honey winter", _count: { _all: 3 } },
          { utmCampaign: "HONEY WINTER ", _count: { _all: 1 } },
        ],
      },
    };
    const tool = LANDINGOS_TOOLS.find((t) => t.name === "ad_spend_report")!;
    const out: any = await tool.run(
      { period: "week" },
      { stores: [STORE_A], read: async (_id, work) => work(db), now: () => new Date(2026, 11, 3, 12) },
    );
    assert.equal(out.spend.state, "ready");
    assert.equal(out.spend.currency, "USD");
    const honey = out.spend.campaigns.find((c: any) => c.name === "Honey  Winter");
    assert.equal(honey.storeOrders, 4, "name match ignores case and spacing");
    assert.equal(honey.costPerStoreOrder, "1.50");
    const retarget = out.spend.campaigns.find((c: any) => c.name === "Retarget");
    assert.equal(retarget.storeOrders, 0);
    assert.equal(retarget.costPerStoreOrder, null);
    assert.deepEqual(out.daily[0], {
      day: "2026-12-01",
      spend: out.daily[0].spend,
      impressions: 1000,
      clicks: 50,
      linkClicks: 40,
      metaPurchases: 2,
    });
    assert.equal(out.spend.spendByCampaignName, undefined, "internal join map is not exposed");
  });
});

describe("MCP.1 database guarantees", { skip: !process.env.PLATFORM_DATABASE_URL && !process.env.DATABASE_URL }, () => {
  test("the connection's transaction refuses writes at the database", async () => {
    const { readOnly, loadStores } = await import("../src/lib/mcp/context.ts");
    const { disconnect } = await import("@landingos/db");
    try {
      const [store] = await loadStores("*");
      assert.ok(store, "dev has at least one active store");
      await assert.rejects(
        readOnly(store.id, (db) => db.$executeRawUnsafe(`UPDATE "LandingPage" SET "title" = "title" WHERE false`)),
        /read-only transaction/,
      );
      // …while reads in the same kind of transaction work.
      const n = await readOnly(store.id, (db) => db.landingPage.count());
      assert.equal(typeof n, "number");
    } finally {
      await disconnect();
    }
  });
});
