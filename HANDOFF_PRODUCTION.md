# HANDOFF_PRODUCTION — deployment and production state

**Written:** 9 August 2026, ~19:00 UTC · **Updated:** 14 August 2026 —
**everything through LB.41 IS DEPLOYED** (`c3b1917`; see §1, newest record
first: LB.41 the settings-screen locale fix, LB.40 `robots.txt`, then LB.35b,
LB.38+LB.39, LB.37 and the LB.31–LB.36 range on 13 Aug. LB.35's migration was
applied on 13 Aug as a database action on its own; the LB.13–LB.26 deploy +
LB.20 migration are the 12 August record below) · **For:**
the next conversation/agent picking this project up. Read this FIRST for anything
touching production; `PROJECT_STATE.md` (platform history),
`BUILDER_HANDOFF.md` (product) and `UIUX_PASS.md` (the UI/UX + mobile passes)
remain the deep references.

---

## 1. CURRENT PRODUCTION STATE

> ### ✅ BS.7 IS LIVE (9–10 Dec 2026) — brand website «label» look; SELLIORA MIEL switched to it
>
> **`origin/main` = `8dd9178`** (`f3d4f66..8dd9178`: BS.7 `51a1cc4`, live
> 23:00 UTC 9 Dec, plus the spacing fix `8dd9178`). **No migration** (JSON
> fields on `Brand.site`). Other brands stay `classic` (the default) and render
> as before. SELLIORA MIEL's site was switched with one PATCH from the owner's
> console session: `style: label`, `medallion`, `badges`, `heroTitle`, and per
> lab row `medallion` + `art` (10 webp uploaded via `/api/builder/upload`).
> Backup of the site JSON before the switch, and the way back (set the look to
> «classic» in the editor): `D:/Users/HP/video edinting/selliora miel/brand
> designes/website redesign/backup_site_before_label_2026-12-09.json`.
> **Verified:** `/`, `/cresson-miel`, `/mieldoronge` 200; the home renders the
> label look at 390 px with no broken image and no sideways scroll.

> ### ✅ CAPI.2 IS LIVE (24 Oct 2026, 15:23:28 UTC) — server events name the page the shopper saw on a custom domain; one PageView per page
>
> **`origin/main` = `35cf03b`** (`e372c13..35cf03b`: the CAPI.2 commit plus
> the CAPI.1+PX.1 deploy record `274ac71`; rollback `e372c13`). **No
> migration** — zero prisma/schema files in the range, asserted before the
> push. Server events on a verified custom domain now carry
> `https://<domain>/<page>` instead of the 404 `https://<domain>/<tenant-slug>/<page>`;
> the browser loader inits each Meta pixel once and sets
> `fbq.disablePushState` (CHANGELOG §CAPI.2).
>
> **Verified:** pushed 15:20:26; CONTENT proof — the loader chunk carrying
> `disablePushState` (`1-5nx92pzrjc4.js`) appeared on `selliora1.com/dedima`
> and `/sellioratm-la-royale` at 15:23:28 (none before); storefront chunk
> fingerprint `c7877da69e14 → f2a8061a765b`. Health 200 `database: ok`,
> `isolation: rls`, `uploads: r2`; relay 204, test route 401; `/`, `/dedima`,
> `/asselelbilad`, `/sellioratm-la-royale` all 200. Pixels served:
> `/asselelbilad` → `1113261321449322` (the new dataset, ticked by the
> owner), `/dedima` and `/sellioratm-la-royale` → `1126888189501016`.
> **273 image variants re-warmed** (273/273 MISS → 273/273 HIT at 15:25:24).
>
> **Not verified live (would put test events into the merchant's dataset):**
> the corrected `event_source_url` on a real Purchase, and the single
> PageView on prod. Both verified on a local build (tracking 32/32 incl. the
> custom-domain Host-header tests; a real form checkout traced PageView +
> Purchase once each). The owner's next real order on `/asselelbilad` in
> Test events is the live proof.

> ### ✅ CAPI.1+PX.1 ARE LIVE (23 Oct 2026, 22:52:38 UTC) — Meta CAPI covers the whole funnel; a page reports only to the pixels ticked on it
>
> **`origin/main` = `e372c13`** (`e0944cc..e372c13`: the CAPI.1+PX.1 commit
> plus the IQ.1 deploy record `cb7be08`; rollback `e0944cc`). **No
> migration** — zero prisma/schema files in the range, asserted before the
> push. PX.1 changes the MEANING of `LandingPage.trackingIntegrationIds`:
> NULL (the old "All of your tracking" default) and `[]` now mean NO pixel,
> browser and server, every event (CHANGELOG §PX.1, §CAPI.1).
>
> **Deployed at the owner's instruction WITHOUT the pre-deploy pixel check.**
> The read-only prod count (pages by selection mode) was refused by the
> permission classifier; the owner chose "deploy anyway" knowing pages on
> the old default stop reporting.
>
> **Verified:** pushed 22:50:07; CONTENT proof — `POST
> /api/storefront/<t>/events` 404 → **204** at 22:52:38 (the relay exists),
> `POST /api/platform/integrations/tracking/x/test` 404 → **401**. Health
> 200 `database: ok`, `isolation: rls`, `uploads: r2`; `/`, `/dedima`,
> `/asselelbilad`, `/sellioratm-la-royale` all 200. **Pixels served per page
> after the deploy:** `/dedima` and `/sellioratm-la-royale` load Meta
> `1126888189501016` and carry the relay endpoint; **`/asselelbilad` loads NO
> pixel** (nothing ticked → stopped reporting); store home none (by design).
> The new dataset `1113261321449322` is on no live page. **273 image
> variants re-warmed** (pass 1 273/273 MISS = new instance; pass 2 273/273 HIT
> at 22:55:30).
>
> **Not verified live (would send events into the merchant's real dataset /
> needs an authed prod session):** a server-side ViewContent/Purchase reaching
> Meta, the Test events panel on prod. Both verified end to end on dev against
> a local Graph stub (tracking 30/30). **Owed, merchant's hands:** tick a pixel
> on `/asselelbilad`; connect `1113261321449322` with its token in Settings →
> Integrations and tick it on the pages that should report to it; then use the
> Test events panel.

> ### ✅ IQ.1 IS LIVE (22 Oct 2026, 13:51:54 UTC) — tall description posters keep their width
>
> **`origin/main` = `e0944cc`** (`d3613ae..e0944cc`: the IQ.1 commit plus the
> VS.1 deploy record `41e33eb`; rollback `d3613ae`). **No migration** — zero
> prisma/migration files in the range, asserted before the push. Uploads now
> cap WIDTH at 2000 and height at 12000 instead of the longest edge at 2000;
> the description image's `sizes` states its real rendered width
> (CHANGELOG §IQ.1).
>
> **Verified:** pushed 13:47:31; CONTENT proof — `selliora1.com/asselelbilad`
> flipped its description image `sizes` from `(max-width: 1024px) 100vw,
> 1152px` to `(max-width: 640px) calc(100vw - 32px), … 1104px` at 13:51:54.
> Health 200 `database: ok`, `isolation: rls`, `uploads: r2`; `/`, `/dedima`,
> `/asselelbilad`, `/sellioratm-la-royale` all 200. **273 image variants
> re-warmed** (every `/_next/image` URL on the sitemap's pages; verify pass
> 273/273 HIT at 13:53:35). Note: before the deploy the cache was already
> mostly cold (228/259 MISS) — an instance restart since 18 Oct.
>
> **Not verified live (needs an authed prod session):** an actual tall upload
> on prod (verified on a local standalone build: builder-sections IQ.1 3/3).
> **Owed, merchant's hands:** re-upload the original description poster on
> `/asselelbilad` — the stored copy is 267×2000 and cannot be repaired.

> ### ✅ VS.1 IS LIVE (18 Oct 2026, 11:56:44 UTC) — the builder variant editor shows and sets the Manager's stock
>
> **`origin/main` = `d3613ae`** (`fb55187..d3613ae`: the VS.1 commit plus the
> VP.1b deploy record `5894e5b`; rollback `fb55187`). **No migration** — zero
> `packages/db` / prisma files in the range, asserted before the push; the
> new route reads existing tables only. One-group pages linked to the Manager
> get a labelled Stock line (writes are `applyMovement` deltas, reason
> `page_editor`); two-group pages link to the Manager variant editor; unsent
> pages get a note + Send (CHANGELOG §VS.1).
>
> **Verified:** pushed 11:54:07; new instance at 11:56:44 (image variant HIT →
> MISS); CONTENT proof — chunk `1r2cbyp1o0h0f.js` (carries the Stock line)
> 404 → 200, and `PUT /api/builder/landings/x/stock` 404 → **401** (the route
> now exists and demands a session). Health 200 `database: ok`. **273 image
> variants re-warmed**, verify pass 273/273 HIT.
>
> **Not verified live (needs an authed prod session):** the Stock line on a
> real page and a real stock edit. Both verified end to end on dev. Prod
> `robe` (unpublished) still carries +20 DA add-ons — owner's call.

> ### ✅ VP.1b IS LIVE (17 Oct 2026, 23:58:25 UTC) — the variant add-on box is labelled as money
>
> **`origin/main` = `fb55187`** (`6f2347f..fb55187`, one commit; rollback
> `6f2347f`). UI-only — no migration, no env change. The merchant had read
> VP.1's greyed add-on ("+ 0") beside an own price as stock; columns are now
> named Option / Price (DA) / Add-on (DA), phones show "DA" beside the box,
> and an own-priced row explains why its add-on is unused (CHANGELOG §VP.1b).
>
> **Verified:** pushed 23:55:53; new instance detected at 23:58:25 by an
> image variant flipping HIT → MISS (the deploy wipes `/_next/image`);
> CONTENT proof — the client chunk `26ma2fbr6h97b.js`, which carries the new
> `variant-addon-unused` note, answered 404 before the push and 200 after
> (same content hash as the local build). Health 200 `database: ok`.
> **273 image variants re-warmed** (every `/_next/image` URL the four
> published pages reference; verify pass 273/273 HIT). The VP.1 docs push
> before it also re-warmed 273/273 (20:52 UTC deploy).

> ### ✅ VP.1 IS LIVE (17 Oct 2026, ~20:43:37 UTC) — a variant option can carry its own price
>
> **Deployed on the owner's go-ahead: `origin/main` = `62e0744`
> (`1761736..62e0744`, one commit; rollback `1761736`). ONE MIGRATION,
> applied BEFORE the push** — `ALTER TABLE "LandingVariant" ADD COLUMN IF NOT
> EXISTS "price" DECIMAL(65,30);` — through the Supabase connector's
> `apply_migration` (`vp1_landing_variant_price`, same path as LB.57/SEC.11/
> VAR.2) on project `fpwrvcwunypgdwndtqop`, at the owner's instruction (the
> owner-string file route was declined by the permission classifier).
>
> **Gate before the write (read-only):** prod `LandingVariant` matched the
> pre-commit Prisma DDL exactly — 9 columns (types, nullability, defaults),
> PK, FK cascade/cascade, the composite index, RLS enabled+forced with
> `tenant_isolation`; no `price` column; `landingos_app` grants are
> TABLE-level (a new column inherits them). The code-side delta was proven to
> be that single statement with a model-to-model `migrate diff` (no DB).
>
> **After the write:** `price` numeric(65,30), nullable, no default; 10
> columns; **26 rows before and after, md5 over the original 9 columns
> identical (`de66d336fbb9…`)**; 0 non-null prices; RLS true/true, 1 policy,
> 2 indexes, 2 constraints; `landingos_app` holds SELECT/INSERT/UPDATE on
> the column.
>
> **Deploy verified:** pushed 20:39:34 UTC; storefront chunk fingerprint on
> `selliora1.com/dedima` (md5 of the sorted unique `/_next/static/chunks/*`
> paths) `73984e7f3e53 → 1995a09c62fa` at 20:43:37, stable on recheck;
> CONTENT proof on the same page — every variant in the serialized page data
> now carries `"price":null` beside `extraPrice`, a field only the new mapper
> emits. Health 200 `database: ok`. Image cache NOT re-warmed yet (the deploy
> wipes `/_next/image`).
>
> **Not verified live (needs an authed session on prod):** the editor's
> Price box and an own-priced order on the real domain. Both were verified
> end to end on dev (CHANGELOG §VP.1).

> ### ✅ TR.1+TR.2+WM.1 ARE LIVE (4 Sep 2026, ~21:40:15 UTC) — the Traffic screen redesigned: verdicts, four-tier scale, customizable tiles, and the orders-by-wilaya map
>
> **Deployed on the merchant's go-ahead: `origin/main` = `16ae5c5`
> (`2c68bd6..16ae5c5`, ONE batch commit — three interleaved slices;
> rollback `2c68bd6`, which is the previous live commit). Code-only, ZERO
> migrations, zero env changes — asserted on the range before pushing
> (`git diff --name-only` shows no prisma/migration files), so the push
> was the whole deploy.** Pushed 21:37:58 UTC; the new build served ~2min17s
> later (fast — historic builds ran 7–9 min).
>
> **Deploy verified two ways, without the Render API key** (none on this
> machine): (1) the storefront's hashed-chunk fingerprint — Turbopack
> builds carry NO `/_next/static/<buildId>/` path, the build id marker of
> older records is GONE; the marker is now the md5 of the sorted
> `/_next/static/chunks/*` set in the page HTML — flipped
> `22b72ac0899d → 0cfa084013f1` and is stable across fetches; (2) a
> route-existence probe: `GET /api/builder/analytics/tiles` (a route that
> exists ONLY in 16ae5c5) answers **401 UNAUTHENTICATED** on the live host
> while the control `/api/builder/analytics/nope` answers 404. Health 200
> `database: ok`. Post-deploy: **126 image variants re-warmed** (21 media
> × deviceSizes [640,750,828,1080,1200,1920]) after the docs push below.
>
> **What shipped (the commit message on `16ae5c5` is the full record):**
> TR.1 — the Traffic screen leads with the answer: store verdict chip,
> worst-first triage alert band, per-page health chips, AI recommendations
> re-ranked by a severity derived from their grounding numbers; the
> insight prompt takes the console locale (stored rows stay Arabic until
> re-analyzed). TR.2 — one four-tier scale (`lib/console/benchmark.ts`,
> red/orange/blue/green; NO BENCHMARK, NO COLOUR — figures stay grey until
> the merchant sets thresholds), tapering percent-of-previous funnel, SVG
> donut for sources, Meta-ads tile grid, and "Customize tiles"
> (settings:write; one ProductSetting row `website-builder/trafficTiles` —
> a DATA row, not a migration). WM.1 — orders by wilaya on a vendored
> 68-shape OpenStreetMap asset (`scripts/build-wilaya-map.mjs`
> regenerates; ODbL credit on screen): OSM already carved the ten mapped
> post-2026-reform wilayas out of their parents, so all 68 real shapes
> render and each new shape keys its data to its geometry-verified parent,
> keeping the 58-name vocabulary the checkout constrains every order to;
> zero-order wilayas render OFF the colour ramp; exact-name join with an
> "unmatched" bucket printed rather than guessed.
>
> **Open by design:** the 58→69 wilaya reference upgrade (Loi 26-06) is a
> flagged follow-up, NOT silently absorbed; Part A visitor geolocation
> (visits-by-wilaya) awaits the merchant's decision — see NEXT_STEPS and
> the wilaya-geo investigation memory.

> ### ✅ FIX.VH IS LIVE (26 Aug 2026, 02:36:37 UTC) — the version-history loading loop is fixed in production
>
> **Deployed on the merchant's go-ahead: `origin/main` = `e1ecb93`
> (`22a134f..e1ecb93`, code `4dff1f9` + the overnight records; rollback
> `22a134f`). Code-only, zero migrations, zero env changes. Verified live
> on a throwaway prod tenant (swept): Version History opened THREE times →
> exactly three `GET /versions`, one per open, each 200, dialog settled
> with no flicker — where the pre-fix production measured 23+ requests in
> 8 seconds from ONE click. Build id `1L4-8TwHJ…` → `G3BrGXfmk…`, health
> 200, dedima byte-identical in size (client-only change), Render runtime
> logs 0 flagged lines, postgres 0 errors since the deploy window, 123
> image variants re-warmed. Categories decision recorded the same night:
> the sidebar page STAYS AS-IS (see NEXT_STEPS).**
>
> **The bug:** clicking "Version history" flashes loading → content →
> loading forever. Measured on the exact deployed tree with a throwaway
> tenant: ONE click = 23+ `GET /versions` requests in eight seconds, all
> 200s, never settling. It is NOT a VH.1 regression — the dialog is
> untouched since LB.14b, so this has been live since 20 Aug; VH.1 and the
> OFF.1 extraction are both innocent (the loop is client-side, in files
> neither touched).
>
> **Root cause:** `useBuilderApi()` returned a new closure every render.
> The dialog's `load` callback depends on that identity, its effect depends
> on `load`, and the effect sets state — so every render re-armed the
> effect and every effect run caused a render. Fix: the hook now returns a
> `useCallback([base])`-stable function, restoring the dependency-array
> contract for all seventeen editor components that hold it.
>
> **Proof:** `test/version-history-loop.test.ts` mounts the REAL dialog
> (happy-dom devDep + a per-file module hook for `@/`+JSX under bare node)
> and pins: stable hook identity; ONE fetch per open that SETTLES with
> content still on screen after time and parent re-renders; one fetch per
> reopen. On the pre-fix code it fails in milliseconds ("expected ONE list
> fetch, saw 9"). Live on the local build: three dialog opens → exactly
> three requests, view settled each time; fixture swept to zero. tsc 275
> unchanged. **To ship on the go-ahead:** merge/push this one commit —
> code-only, zero migrations, zero env changes.

> ### ✅ THE 25 AUG BUILDER/ERP BATCH IS LIVE (25 Aug 2026, 18:36:18 UTC) — INV.1–3, VH.1, VAR.1+VAR.2, CAT.1, BULK.1
>
> **`origin/main` = `2effc3e`** (`116acc0..2effc3e`, seven commits;
> **rollback `116acc0`**). OFF.1 is NOT in this deploy — it lives on
> `deferred/off1-full-batch` (`0dd8c71`), untouched.
>
> **Migration applied FIRST via the Supabase MCP** (named
> `var2_inventory_enforcement`): ONE additive defaulted column,
> `LandingSetting.inventoryEnforcement BOOLEAN NOT NULL DEFAULT false` —
> the range's only schema change, verified by diffing the schema across the
> whole range before applying. **Production: 64 tables, RLS 58/58,
> merchant data untouched** (Tenant 3, SalesOrder 4, LandingPage 3,
> DraftOrder 5, FulfillmentOrder 3, AdAccount 1, AdSpendDaily 30 — the
> order-table growth vs the 24 Aug record is REAL merchant traffic;
> LB.57's bridge has now fired in production).
>
> **Verified live** (build id `nUcY4Wc4…` → `_sp24nnMpPB743dBfDiNu`, health
> 200, logs clean on Render AND postgres): full functional pass on a
> throwaway signup fixture through the real console — CAT.1's Suggest
> answered with a real AI shortlist and the category mapped into the
> Manager's filter; VAR.2's send generated the matrix; a Manager-side "Vert"
> + stock edit propagated to the live storefront immediately (derived on
> read); the enforcement toggle was measured in BOTH states (OFF: 0-stock
> rows sell; ON: per-variant greying + server 409 `OUT_OF_STOCK` in the
> shop's locale, in-stock variant still buyable); INV.2's
> `FulfillmentOrder.productVariant` carried "Rouge"; BULK.1's select-all,
> bulk send and bulk archive all ran live. Fixture swept to ZERO (atomic
> block, 20 tables, counts re-checked). 123 image variants re-warmed.
> CHANGELOG §DEPLOY (25 Aug batch) is the full record.
>
> **⚠ One branch not executed live:** BULK.1's delete partial-result
> (mixed selection → "N kept because they have orders") — the automated
> browser cannot accept the native confirm(); its copy was verified and the
> branch rests on suite coverage. **⚠ Storefront-path note:** selliora1.com
> is bebezzouar's custom domain, so path-prefix tenant URLs 404 there BY
> DESIGN; use `landingos.onrender.com/<tenant>/<slug>` for fixture
> storefronts.

> ### ✅ THE OVERNIGHT BATCH IS LIVE (24 Aug 2026, 06:27:48 UTC) — FIX.ANN + ALL EIGHT TRAFFIC SLICES
>
> **`origin/main` = `c2a3c27`** (`680328e..c2a3c27`, ten commits;
> **rollback `782c9e0`** = TS.1). Migrate-then-deploy on Bilel's morning
> go: the three migrations applied to Supabase via the MCP first —
> **production is now 64 tables, RLS 58/58** (was 63/57), all 14 new
> columns present, FORCE RLS + explicit `landingos_app` GRANT on the new
> `AdSpendCampaignDaily`, merchant data untouched (Tenant 3, SalesOrder 2,
> LandingPage 3, AdSpendDaily 30) — then one push of the range.
>
> **Verified live on the public storefront:** build id
> `gFb0iew3zUcTBU0aOKYtU` → `HRZcIC3GeDX7rHjcAgmov`; health 200; **the
> announcement bug is PROVEN FIXED on the real pages** — dedima renders
> Bilel's own typed announcement (`خصم 34%…`, absent at baseline minutes
> before) with the hardcoded line gone; robe (unset) keeps the default
> line; robeelegante renders its announcement AND its distinct CTA label
> (the twin fix). Variants re-warmed across all three pages. CHANGELOG
> §FIX.ANN+batch carries the full record; each commit is a slice record.
>
> **⚠ Owed attended (Bilel, in the console):** open the redesigned
> Traffic screen + Overview widget; run one real **Refresh spend** (now
> three Meta calls — daily, campaign, reach — on the real token) to fill
> `AdSpendCampaignDaily`, link clicks and reach; optionally D3 — the
> per-page "Turn on behavior tracking" is one click on each page card.
> **Bilel's operational item:** `{{campaign.name}}` UTM tagging in Ads
> Manager (not retroactive — BH.4 captures it from the first tagged
> click). Open product one-liner: should an UNSET announcement eventually
> hide the bar instead of showing the default line?

> ### ✅ TS.1 IS LIVE (24 Aug 2026, 01:09:52 UTC) — the BH.3 analyze button is finally VISIBLE
>
> **`origin/main` = `782c9e0`** (`8f1dfb3..782c9e0`, one commit; **rollback
> `8f1dfb3`**). Code-only, zero migrations, two files. The BH.3 read surface
> (AI-recommendations section + Analyze button + the behavior table's empty
> state) no longer hangs off `behaviorByPage` — it renders per **landing
> page with traffic in the window**, the LB.6.d proposal. Prod had 0 pages
> opted in / 0 measured visits, so the deployed feature had NEVER rendered
> for anyone until this. Verified live: Render `live` = `782c9e0`, build id
> `wiuQbKFlKI6WGdg-D1LgA` → `so76o81N8Z04h4ktIREQC`, health 200, dedima 200
> at 502,330 B **byte-identical except the build id**, 83 variants
> re-warmed. Suites: builder-insights 14→17 (reverse reachability incl. a
> prod-shaped 24-view tenant), ads-routes 27, console-shell 20, tsc 275.
> CHANGELOG §TS.1 is the record; the 23 Aug design brief (artifact "Traffic
> Screen Redesign") is the plan this is slice 1 of.
> **⚠ Owed attended:** open `/console/builder/analytics` — expect the
> behavior table's empty state (it names the editor's Display toggle) + the
> AI section with the "N of 100 views" hint per page (dedima under the
> floor today). **Open decisions D2/D3 (design brief): the on-screen
> enable-tracking control was deliberately NOT built; turning tracking on
> for the two live pages is Bilel's.**

> ### ✅ PF.1c IS LIVE (24 Aug 2026) — Gemini thinking headroom + honest truncation refusal
>
> **`origin/main` = `59d930f`** (`dc5cb07..59d930f`, PF.1b preset fix +
> PF.1c runtime fix; **rollback `dc5cb07`**). Code-only. The platform
> credential stores `gemini-3.6-flash` (re-installed attended, 23 Aug ~22:59
> UTC); the adapter now sends `thinkingLevel: "low"` + 4096 thinking
> headroom over the 2048 answer budget, and truncated answers refuse as
> "cut off at its token limit" on all three adapters. Verified live via
> build-id flip → `j_naIRdgN3C6MzuJMB0w2`, health, storefront word-identity,
> 83 variants warmed. The old plaintext-key tenant AiProvider row was
> DELETED from prod (0 rows). CHANGELOG §PF.1b/§PF.1c are the records.
> **⚠ The end-to-end attended proof (one real console generate — the first
> AI-generated page on the platform) is the remaining step.**


>
> **`origin/main` = `7f6c8e8`** (`91e5020..7f6c8e8`, ref-mapped, one commit;
> **rollback `91e5020`**). Zero migrations, no env change. One operator-owned,
> encrypted `PlatformCredential` row (key `"platform-ai"`,
> `lib/platform/platform-ai.ts`) powers landing generation and behavior
> insights for every tenant; the tenant provider panel and all five
> `/api/erp/ai/providers*` routes are REMOVED (`AiProvider` table stays,
> dormant). AQ.1 per-tenant quota and SEC.8 `*:ai:spend` unchanged.
>
> **Verified live:** the five routes 404 with 401 controls on their surviving
> neighbors; build id flip `AHd1KAG5…` → `eRPRzdzzG37GlFwPUoAMC`; health 200;
> storefront text word-identical to the pre-push capture; 83 image variants
> re-warmed. CHANGELOG §PF.1 is the full record.
>
> **⚠ ONE ATTENDED STEP REMAINS — the credential install.** No row exists,
> so AI answers 501 platform-wide (as it always has in prod). Run
> `scripts/set-platform-ai-provider.ts` with PRODUCTION's `AUTH_SECRET` and
> the real Gemini key — NEXT_STEPS §PF.1 has the command; the script refuses
> a key that fails its free connection test.

> ### ✅ SEC.11 + SEC.12 ARE LIVE — migrated and deployed together (23 Aug 2026, live 17:35:25 UTC)
>
> **`origin/main` = `44627f6`** (`f9a2968..44627f6`, ref-mapped, two commits;
> **rollback `f9a2968`**). Migration applied to Supabase FIRST, then the push —
> every column additive and nullable, so the previously-deployed code ran
> against the new schema for the ~3 minutes in between.
>
> **Verified after applying:** all five columns present and nullable, all three
> indexes present under their exact Prisma names, **63 tables and RLS 60
> policies / 57 tables UNCHANGED**, merchant data untouched (Tenant 3,
> SalesOrder 2, FulfillmentOrder 1, LandingPage 2, DraftOrder 3, AdAccount 1,
> AdSpendDaily 30). Zero rows backfilled, zero flagged, zero stored abuse
> settings — the defaults live in code.
>
> **⚠ APPLIED THROUGH THE SUPABASE MCP, NOT PRISMA — a deviation worth knowing.**
> The owner credential in `C:/Users/HP/Supabase connection string.TXT` **failed
> to authenticate (P1000)**: line 1 is the IPv6-only direct host (unusable from
> this laptop), line 2 has the right shape (`postgres.<ref>` at the eu-west-2
> pooler) but its password is rejected — stale, rotated, or needing encoding.
> **Fix that file before the next migration**, or the convention-standard
> `prisma db push` + `migrate diff` route stays unavailable. The consequence
> here: the DDL was hand-written to match the `migrate diff` output captured on
> dev, so **this run has no full zero-drift proof** — only column and index
> verification. Prod was proven drift-free at the cutover and only LB.57 has
> migrated since, so the risk was accepted; **re-run `migrate diff` against
> production as soon as the credential works.**
>
> **Live-verified:** build id `-6Ztubz7tY405-tYwNAEx` → `GbfdAYLy40b3IFQXy19Ql`
> at 17:35:25 UTC. Health 200 `database: ok`, RLS role intact, uploads r2;
> storefront 200, title intact, 12 scripts; console/login 200.
> **The decisive functional proof is the localized refusal:** an empty-body POST
> to a real tenant's checkout now answers **422 in Arabic** where it previously
> said "Check the form." — the SEC.12 catalogue, live. It wrote nothing.
>
> **⚠ The storefront byte-diff is NOT the usual one-region shape, and that is
> expected.** 503,710 → 504,235 bytes, with chunk renames and Tailwind
> reordering one `font-variant-numeric` utility group — this range edits files
> Tailwind scans, and LB.50 inlines the CSS into every page. Checked rather than
> assumed: **zero console-only strings reached the storefront**
> (`Flag for review`, `Max orders per device`, `orderAbuseDeviceMode`,
> `reviewFlaggedAt`, `ipHash` all absent) and the theme markers are intact.
>
> **⚠ THE DEVICE KEY IS LIVE IN BLOCK MODE NOW.** A fourth order from one
> browser inside 24h is refused at checkout, per Bilel's decision. Network =
> flag, phone = off. `orderAbuseDeviceMode` → `flag` on the ERP settings screen
> is a per-store change needing no deploy if the first days look wrong.
>
> **✔ AND LB.57 HAS NOW FIRED FOR REAL** — found while taking the pre-migration
> baseline. `ORD-0003`, `source: storefront_abandoned`, `orderType: abandoned`,
> `status: pending`, raised from a draft at **01:30:38 UTC**, ~15 min after
> LB.57 went live. Every record above saying it had never been exercised in
> production is superseded: a real abandoned cart reached the call-centre as a
> callable lead.
>
> <details><summary>The migration as planned (kept for the record)</summary>
>
> **⚠ THE COMBINED PRODUCTION MIGRATION, in one run, BEFORE the push** (every
> column additive and nullable, so the currently-deployed code runs against the
> new schema without referencing it — the LB.57 order):
>
> | Table | Added |
> |---|---|
> | `SalesOrder` | `requestKey` + **UNIQUE `(tenantId, requestKey)`** · `deviceToken` · `ipHash` |
> | `SalesOrder` | indexes `[tenantId, deviceToken, createdAt]`, `[tenantId, ipHash, createdAt]` |
> | `FulfillmentOrder` | `reviewReason` · `reviewFlaggedAt` |
>
> **`--accept-data-loss` IS required**, for the unique index only. It is safe
> and the reason is exact: `requestKey` is a NEW column, so all 2 production
> `SalesOrder` rows take NULL, and **Postgres treats NULLs as distinct in a
> unique index** — there is nothing for it to collide with. No DROP anywhere in
> the diff; assert that before running.
>
> **No Render env change.** The rules are per-tenant `ProductSetting` rows with
> defaults in code, so production picks up device=block / network=flag /
> phone=off with nothing to configure.
>
> **⚠ WHAT GOES LIVE THE MOMENT IT DEPLOYS:** the device key defaults to
> **block**, so a fourth order from one browser inside 24h is refused at
> checkout. That is Bilel's explicit decision for deliberate sabotage. If the
> first days look wrong, `orderAbuseDeviceMode` → `flag` on the ERP settings
> screen is a per-store change needing no deploy.
>
> **Post-deploy checks worth running:** the storefront build-id flip (the range
> touches storefront bundles, so expect chunk renames as well as the id —
> [[deploy-marker-buildid]]'s corrected diff rule applies); `/api/health` 200;
> the ERP settings screen rendering the seven new controls; and one throwaway
> order confirming a refusal reads in Arabic, not English.
>
> </details>

> ### ✅ SEC.10 IS FULLY DEPLOYED — code + env var (23 Aug 2026). ONE CHECK STILL OWED, and it needs two networks
>
> **`origin/main` = `efc9341`** for the code (records on top), **and
> `TRUST_CLOUDFLARE_CLIENT_IP=1` is set in Render.** Rollback: unset the env
> var (no redeploy, instant, reverts to the safe fallback) or roll the code to
> **`9f5dbc7`**.
>
> **THE SECURITY QUESTION IS CLOSED, and better than the design assumed.** A
> forged `CF-Connecting-IP` gets **403 from Cloudflare itself** — `CF-RAY`
> present, `rndr-id` and `x-render-origin-server` absent, body `error code:
> 1000` — while the same request without the header reaches the app normally.
> Cloudflare refuses requests carrying its own control header, so the value
> cannot arrive forged at all. Stronger than "Cloudflare overwrites it".
>
> **⚠ THE ONE CHECK STILL OWED — and do not let anyone claim it from a single
> machine.** Post-env the limiter went from 20 allowed with interleaved 404s
> (several buckets) to **exactly 10, crisp, no interleaving (one bucket)**.
> That is consistent with per-customer keying, but a drop from ~2 instances to
> 1 reads identically, and every probe from the dev laptop is single-source
> (no IPv6). **This is the precise shape of the SEC.6 "blocks at 29"
> misreading; the claim is deliberately not made.** To settle it: load the
> storefront **on a phone over mobile data AND on the laptop**, place two test
> orders within five minutes. Both accepted ⇒ per-customer buckets ⇒ the flag
> is doing its job. One of them 429ing ⇒ they are still sharing a bucket.
> While you are in the dashboard, read the **real instance count** — the ~3
> assumed since SEC.6 measured as ~2 before this deploy and possibly 1 after.
>
> **The CAPI field needs no further test to be safe.** The junk value is
> unreachable by construction: `10.203.4.17` could only arrive through the
> forwarded walk with hops skipped, which now sets `isEndUser: false` and makes
> `endUserIp()` null. The only outcomes are the real customer address or no
> `ip` field. Which one is live follows from the same two-network test; to see
> it directly, read `client_ip_address` in Events Manager → Test Events after
> the first real order.
>
> **⚠ Any push to `main` redeploys production, docs included** — the docs-only
> commit `c476e53` rebuilt and flipped the build id
> (`jL4cjgSA4BJ-E_jZ6_iT4` → `wrrg_wwDrjhqOAjuLLIS_`), storefront byte-identical
> at 503,710. Confirms LB.57's observation, and it confounded the prediction
> that an env-only restart leaves the id alone — still untested.
>
> ### (superseded by the banner above) SEC.10 — code live, env var pending
>
> **`origin/main` = `efc9341`** (`9f5dbc7..efc9341`, ref-mapped; **rollback
> `9f5dbc7`**), live by **13:35:45 UTC**, ~3 min after the push. **No
> migration** — zero files under `packages/db`, asserted before pushing.
> Storefront byte-identical at 503,710 with exactly one differing region (the
> build id, `j8_Zan8GNgVa8h9V3VUnG` → `jL4cjgSA4BJ-E_jZ6_iT4`); health 200.
>
> **⏳ STEP 2 IS NOT DONE: set `TRUST_CLOUDFLARE_CLIENT_IP` = `1` in the Render
> dashboard.** Until then the limiter keys on Cloudflare's egress rather than
> the customer, and the ad platforms still receive no IP. Measured on
> production immediately after the push, flag off: 40 probe POSTs → first 429
> at request 14, **20 allowed / 20 blocked**, 404s interleaved among the 429s —
> several per-process buckets, ~10 each, so **~2 instances rather than the ~3
> assumed since SEC.6**. Confirm the real count on the dashboard.
>
> **⚠ The env edit restarts WITHOUT rebuilding, so the build id will NOT flip
> again on step 2.** That is correct, not a failed deploy — DB.1's cutover
> recorded the same thing.
>
> **⚠ FIRST CHECK AFTER THE ENV VAR, and it is a security check, not a
> formality:** the whole design rests on Cloudflare SETTING and OVERWRITING
> `CF-Connecting-IP`. That is Cloudflare's documented behaviour but it has
> never been verified on this deployment, and a front layer that passed a
> client-supplied value through would reopen SEC.6 completely. Probe: 40
> empty-body POSTs with a ROTATING forged `CF-Connecting-IP`. Blocks appearing
> at the normal threshold ⇒ Cloudflare overwrote them ⇒ safe. Near-zero blocks
> ⇒ the header is passing through ⇒ **unset the env var immediately**; the
> flag-off behaviour is the already-improved fallback, so rollback is one
> dashboard edit and needs no redeploy.
>
> **What it fixes, and how it was found.** The pre-launch ad-traffic audit
> resolved SEC.6's open note by reading `Session.ip` on production (two
> read-only aggregate `SELECT`s, no addresses returned). Every session carries
> a **three-hop** chain — `customer, Cloudflare egress, Render router
> (PRIVATE)` — so `trustedClientIp()`, which takes the last hop, has been
> returning an RFC1918 address identical for every customer. The rate limiter
> therefore had **one global bucket per endpoint** (~30 checkouts per five
> minutes for the whole internet, with drafts and the visit beacon failing
> *silently* at 204), and **Meta CAPI / TikTok have been receiving that private
> address as `client_ip_address`** since 21 Aug — the second half being a
> regression SEC.6 itself introduced. Full reasoning: CHANGELOG §SEC.10.
>
> **⚠ THE DEPLOY HAS TWO STEPS.** Push the range, AND set
> **`TRUST_CLOUDFLARE_CLIENT_IP=1`** in Render. Order does not matter. The env
> edit restarts without rebuilding, so **the build id will not flip on that
> step alone** — same behaviour DB.1's cutover recorded. Without the env var
> the range is still a strict improvement (buckets move from one global private
> address to Cloudflare's egress) but stays one hop coarse and CAPI still sends
> no IP.
>
> **Correction to a standing assumption:** `landingos.onrender.com` does NOT
> bypass Cloudflare. Measured 23 Aug — both it and `selliora1.com` answer with
> `Server: cloudflare` and a `CF-RAY`, so there is no Cloudflare-free route to
> the app for `CF-Connecting-IP` to be forged over. The flag exists because
> that is a fact about today's hosting, not a permanent one.
>
> **Forward-only, by Bilel's instruction:** no past order or draft is
> rewritten. Any retroactive repair of the junk IPs already sent is a separate
> decision, not part of this range.
>
> **Post-deploy verification to run** (the range has no storefront-visible
> marker beyond the build id, and the env step has none at all): confirm the
> live commit at the Render API `deploys` endpoint; `/api/health` 200; then the
> functional check that actually proves it — two checkouts from two different
> real devices/networks within five minutes, both accepted, where before the
> fix the second would have eaten the first's budget. The cheap public probe is
> the SEC.6 shape: POSTs with an empty body to
> `/api/storefront/<nonexistent>/orders` answer 404 while under budget and 429
> over it, and write nothing.

> ### ✅ 23 Aug 2026 — LB.57 IS LIVE: the abandoned cart now reaches the ERP
>
> **`origin/main` = `46d6c34`, live 01:15:37 UTC** (`ab06752..46d6c34`,
> ref-mapped; **rollback `ab06752`**), Bilel attending. The Supabase cutover
> banner immediately below remains the DATABASE record and is unchanged by
> this — LB.57 is the first slice deployed onto Supabase.
>
> **ONE MIGRATION, applied to Supabase BEFORE the push** (the safe order: the
> column is additive and nullable, so the old code ran against the new schema
> without ever referencing it). `FulfillmentOrder.draftOrderId TEXT NULL` +
> unique index + FK to `DraftOrder(id)` **ON DELETE SET NULL**. Verified in
> `information_schema`/`pg_constraint`: nullable YES, `confdeltype = n`.
> **63 tables and RLS 57 both UNCHANGED** (no new table, and the table already
> carried `tenant_isolation`). Merchant data untouched across both steps:
> Tenant 3, SalesOrder 2, LandingPage 2, DraftOrder 3, AdAccount 1,
> AdSpendDaily 30.
>
> **What it fixes.** `DraftOrder` had NO reader anywhere beneath `api/erp`,
> `console/erp` or `lib/erp`. Abandoned carts reached the builder's list and
> never the call-centre, while the same record from a Shopify store became a
> callable order. `fulfilmentFromDraft` is the counterpart of
> `fulfilmentFromSale` — in the capture route's own transaction, gated on
> `hasErp`, `price` forced to 0, idempotent on a UNIQUE `draftOrderId`.
> Conversion PROMOTES IN PLACE, so one customer keeps one ORD number, one
> agent and one call history. Full reasoning: CHANGELOG §LB.57.
>
> **⚠ DEPLOYED BUT NOT YET EXERCISED IN PRODUCTION.** `FulfillmentOrder` is
> still 0 — decision 2 was NO backfill, so the one existing unconverted draft
> was deliberately left alone, and no new cart has been abandoned since the
> deploy. **The first real proof will be the next abandoned cart on the live
> storefront** (or an attended fixture run, which remains available and
> unrun). Dev proof is 651 tests green, 12 of them new, including reachability
> against the RENDERED orders screen and agent queue.
>
> **Marker: build id `NSW375b1ScYbs9f4wOjiH`** on
> `https://selliora1.com/dedima` (200, 503,710 bytes).
> **⚠ CORRECTION — this record first said the range had NO public marker.**
> That was wrong, and wrong in an avoidable way: it was measured on the
> marketing root and `/console/login`, and the build id rides in STOREFRONT
> flight data, exactly as [[deploy-marker-buildid]] already documented with the
> `/dedima` command. Because no pre-push baseline was taken, the proof that
> `46d6c34` went live is the Render API `live` entry, not an id flip — capture
> the id BEFORE pushing next time. Separately measured and TRUE: the page
> checksum is NOT a marker, it varies over time within a single deploy.
>
> **The marker was then proven on the very next deploy.** The docs commit
> `c190b06` (live 01:23:21 UTC) flipped the id
> `NSW375b1ScYbs9f4wOjiH` → `lTKOPsVCC0xtpckU8VQ-7` with the storefront
> **byte-identical at 503,710** — a new build id and not one other byte
> changed, which is exactly what a docs-only commit should look like and
> confirms the id is a real, credential-free deploy marker.
>
> **Decision 1 (Bilel), and the restraint that made it safe:** storefront
> leads land `orderType: "abandoned"` + `status: "pending"` so they are
> active, queued and workable — achieved with **NO change to
> `TERMINAL_STATUSES`**. Editing that shared constant would have dragged every
> `lead-capture` row into the call queue too, and those come from an
> unauthenticated public endpoint. A test pins a `lead-capture`-shaped row OUT
> of the queue so this cannot regress.


> ### ⚡ 23 Aug 2026 — THE PRODUCTION DATABASE IS NOW SUPABASE (attended cutover, Bilel approving every phase)
>
> **`PLATFORM_DATABASE_URL` on Render now points at Supabase project
> `fpwrvcwunypgdwndtqop` (eu-west-2), session pooler
> `aws-0-eu-west-2.pooler.supabase.com:5432`, role
> `landingos_app.fpwrvcwunypgdwndtqop`, `connection_limit=10`.** The flip was
> Bilel's own dashboard edit ~22:50 UTC 22 Aug; same build, env-only restart
> (build id unchanged — that is correct, not a missed deploy).
>
> **The gate that preceded it:** schema re-synced (one drift column,
> `AdAccount.accessToken`, applied; then `migrate diff` = *No difference
> detected*), RLS re-applied **PASS 57/57 all four checks**, `landingos_app`
> rotated + verified NOBYPASSRLS, and the **full 44-file suite (1,667 tests)
> passed against Supabase** — 1,448 in one run plus every remaining file
> complete in isolation; the only failures ever seen were connection-transport
> transients, attributed via Supavisor's own logs (pool cap 15, RAISED by
> Bilel; his pool-size change's own 57P01s; laptop network blips that
> Supavisor never saw). **Data copy: 701/701 rows, 63/63 tables exact, and
> ALL 63 tables value-identical under canonical-jsonb checksums**; 13
> sequences reset; one transaction.
>
> **Live-verified after the flip:** health 200 `database: ok` from Supabase;
> storefront 200, byte-stable; **the decisive beacon — a real visit through
> the live domain landed as a `StorefrontVisit` row ON SUPABASE (identified
> by its token) while Neon stayed frozen at 5** — then swept, both sides 5/5.
> Supavisor logs clean since the flip. Sessions were copied, so operator
> logins survived.
>
> **ROLLBACK (standing):** paste the saved Neon `landingos_prod` value back
> into Render's `PLATFORM_DATABASE_URL` (Bilel holds it) — ~3–5 min restart.
> ⚠ Anything written after the flip exists only on Supabase; a late rollback
> loses it. **Neon `landingos_prod` is now a frozen snapshot (701 rows as of
> the flip) on the Launch plan — the rollback net until Bilel retires it.**
>
> **Standing rules that CHANGED:** (1) production is identified by the
> Supabase host `aws-0-eu-west-2.pooler.supabase.com` / project ref
> `fpwrvcwunypgdwndtqop` — the old "prod = ep-summer-shadow Neon" rule is
> history; (2) the direct host `db.fpwrvcwunypgdwndtqop.supabase.co` is
> IPv6-only and unreachable from the HP laptop — use the session pooler for
> everything; (3) attended prod DB work uses the owner string in
> `C:\Users\HP\Supabase connection string.txt`; the app credential lives in
> Render + `C:\Users\HP\render-platform-database-url.txt`; (4) dev is
> unchanged (`ep-gentle-sky…` Neon) and `packages/db/.env` was restored to it
> after the cutover — never leave local tooling pointed at Supabase.

> ### ✔ LB.23d IS LIVE — the disconnect button exists on the real console (22 Aug 2026, live 10:33:55 UTC)
>
> **`origin/main` is `464b6e6`** (`559aa5d..464b6e6`, ref-mapped; two commits —
> the slice `c303157` + its record). Rollback **`559aa5d`**. **NO MIGRATION** —
> zero `packages/db` files in the range, asserted before the push. Reviewed by
> Bilel before deploying (the finding was his call to close same-day).
>
> **Verified live:** build id `KIiVW8GpUe1-…` → `g1HLmM_3ngyu5j-Lvu72h` ~3.5
> min after push; storefront byte-identical (503,710 bytes, 31 scripts, the
> one 21-byte build-id region — a console-only change touching nothing
> public); health 200. **Reachability verified ON the real console** with an
> attended throwaway fixture: an OWNER of a tenant in the `never-synced`
> state got screen 200 with `disconnect-ad-account`, the connect form AND
> Refresh all rendered. Fixture swept to zero: 3 tenants, 1 AdAccount, 30
> AdSpendDaily, 2 SalesOrder, 2 LandingPage.
>
> **⚠ SWEEP LESSON, for every future prod fixture:** `tenant.delete` does
> NOT cascade `AdAccount` — builder tables carry a bare `tenantId` with no
> `Tenant` relation. The one-shot script's sweep left exactly one orphaned
> account row, caught by the script's own post-sweep counts and removed with
> a guarded targeted delete (exact accountId match + tenant-must-be-dead
> check). **Sweep with `deleteTenant()` (the delegate sweeper) or explicit
> per-table deletes — never bare `tenant.delete`.**

> ### ✔ SEC.7 + SEC.8 + SEC.9 ARE LIVE (22 Aug 2026, live 00:47 UTC)
>
> **`origin/main` is `36bf799`** (`f0e2084..36bf799`, ref-mapped push of the
> exact SHA; four commits — SEC.7 `72f89fa`, SEC.8 `304a547`, SEC.9 `796362e`,
> docs `36bf799`). Rollback **`f0e2084`**. **NO MIGRATION** — re-confirmed
> immediately before the push: zero files under `packages/db` in the range,
> zero prisma/migration paths. No DB step ran, so RLS cannot have moved.
> **No Render env change** — `OUTBOUND_PRIVATE_ALLOWLIST` stays unset in
> production (unset = fully strict; it is a TEST seam only). Full write-up:
> **`SECURITY_PASS_AUG22.md`**; CHANGELOG §SEC.7–9 is the index.
>
> **Verified live (public-HTTP, this machine):** build id flipped
> `Qix-V0xx6CxAuddPvc7yx` → `rkVOFbqYJPBhvoQzgLL0A` ~3 min after push;
> storefront byte-comparison is the cleanest yet — **identical 503,710 bytes,
> 31 scripts, exactly ONE 21-byte differing region: the build id itself** (not
> even a chunk rename). Health 200 `database: ok`. **SEC.9's
> `DELETE /ad-accounts/[id]` is publicly proven live:** it answers **401**
> unauthenticated where a missing handler answers 405/404 (both negative
> controls run). Hero `/_next/image` variants re-warmed after the cache wipe
> (w1920: 1.17s cold → 0.21s warm).
>
> **✔ THE THREE AUTHED FUNCTIONAL CHECKS RAN 22 Aug ~09:52 UTC (Bilel
> attending) — ALL PASS, on the live domain, via a throwaway tenant swept to
> zero.** (1) **SSRF, delivery-time:** an endpoint at `https://localtest.me/hook`
> (public-looking name → 127.0.0.1) was accepted at configuration (gate 1
> judges the string, by design) and **refused by the test delivery with
> `statusCode: null` — "The URL resolves to a private or internal address —
> refused."** — no connection ever made; bonus: an AI provider `baseUrl` of
> `http://169.254.169.254/…` was 422-refused at configuration, nothing stored
> (prod `AiProvider` stays 0 rows). (2) **AI spend:** MANAGER → **403
> `AI_SPEND_FORBIDDEN`** on BOTH generate and analyze (before body parsing /
> page lookup); OWNER → **422 INVALID_INPUT** on the same call — the gate
> opened and the request died at validation, zero real spend. (3)
> **Disconnect:** MANAGER → 403; OWNER → 200 `deleted: true`; repeat → 404;
> and the throwaway account's AdSpendDaily row was **already gone before the
> sweep** — the cascade is real. **RLS measured during the fixture: 57
> policy-covered tables / 63 tables — unchanged.** Sweep verified: tenants 3,
> SalesOrder 2, LandingPage 2, AdAccount 1, AdSpendDaily 30; fixture tenant,
> both users, both sessions gone. The tmp fixture/sweep scripts are deleted.
>
> **✔ THE DISCONNECT BUTTON IS NOW BUILT AND LIVE — LB.23d, reviewed and
> deployed the same day (see the banner above).** The finding
> stands as history: SEC.9's route shipped console-unreachable (nothing
> called `DELETE /ad-accounts/[id]`), the LB.23b reachability shape at the
> exit. The control renders in both account-bearing states of the analytics
> panel, gated to `platform:integrations:manage` like its route, with the
> cascade's cost in the confirm sentence. Reachability pinned: ads-routes
> 25→27 (present for owner-with-account, absent unconfigured, absent for
> VIEWER and MANAGER). CHANGELOG §LB.23d is the record. Deploying it is a
> code-only ref-mapped push, no DB step.
>
> Suite note unchanged: the test SERVER env needs
> `OUTBOUND_PRIVATE_ALLOWLIST=127.0.0.1` or every delivery/AI suite refuses
> its own 127.0.0.1 stubs.

> ### ✔ LB.23c IS LIVE — the token field exists now (21 Aug 2026, live 20:57:00 UTC)
>
> **`origin/main` is `c69d7c7`** (`e54b878..c69d7c7`, ref-mapped). Rollback
> **`e54b878`**. **NO MIGRATION** — UI only, asserted before pushing (zero
> prisma/migration/`.sql` files in the range).
>
> **What was broken:** LB.23b shipped an intake route that **nothing in the UI
> called**. A grep of `src/components` and `src/app/console` for `ad-accounts`
> returned one hit, and it was the REFRESH route. So the panel said "no
> advertising account is connected" and offered no way to connect one — a dead
> end escapable only with database access, which is how production got its
> account row. The operator found it by looking for the field and correctly
> concluding it did not exist.
>
> **Why the tests missed it, which is the durable lesson:** seventeen route
> tests, a live end-to-end run with a real token, and a production functional
> check were all green while the feature was unreachable, because every one of
> them called the route directly. **A route test cannot see that nothing
> reaches the route.** Three tests now assert REACHABILITY from the rendered
> screen instead.
>
> **Verified on production:** the connect form, token input and save button are
> each present exactly once on the real console, in Arabic, with the token
> field `type="password"` and autocomplete off. The intake route still answers
> **401** unauthenticated. Storefront unchanged (see the marker note below),
> health 200, wilayas 200, cache header intact.
>
> **⚠ STILL NO TOKEN INSTALLED — `accessToken IS NOT NULL` is 0 rows.** The
> field now exists; pasting into it is the operator's action. On the live
> console the account is in the `ready` state, so the form renders COLLAPSED —
> click "ربط حساب إعلاني" / "Connect an advertising account" to open it.

> ### ✔ LB.23b IS LIVE — the ad credential now has a door, and spend has a trigger (21 Aug 2026, live 19:44:52 UTC)
>
> **`origin/main` is `e54b878`** (`94d675c..e54b878`, ref-mapped). Rollback
> **`94d675c`**. Migration applied first as its own step: **one nullable
> column** (`AdAccount.accessToken`), zero DROP, zero CREATE TABLE — tables
> stayed **63**, RLS stayed **57/57 PASS** (a column is not a table), merchant
> data untouched, storefront byte-identical across the migration.
>
> **⚠ MARKER METHOD REFINED (LB.23c, third use).** §1 previously said the diff
> should show "exactly one differing region". That was too strict and held only
> by luck on two deploys. Chunk filenames are CONTENT HASHES, so any rebuilt
> shared module renames a chunk and that name appears in the script tag and
> several times in the flight data — LB.23c showed **8 regions, which were
> only TWO facts**: the build id, and one chunk rename repeated seven times.
> **The correct check is: every differing region is either the build id or a
> `/_next/static/chunks/` filename, AND the payload length is unchanged.**
> When a chunk does rename, confirm it is benign by fetching it and grepping
> for strings that should not be there (LB.23c: zero console-only strings in
> the storefront chunk, script count unchanged 31, payload identical).
>
> **Liveness by the build-id marker, second use:** `V7Ig1oHyFLiHyoIkFkiEB` →
> `5exkkG9g2q0v_dtdZ_npR`, with exactly one differing region in 503,276
> characters — deploy confirmation and content-regression check in one
> observation, no credential and no auth needed.
>
> **Verified functionally, not just as a 200.** All three new routes answer
> **401** unauthenticated. Authed: the list returns the real account with
> `accessToken: null` (the mask reporting absence, not a leaked value), and
> **Refresh spend answers `409 NO_CREDENTIAL`** — the correct answer for an
> account whose token has not been pasted, and proof the trigger path resolves
> end to end. The screen renders the control and still labels spend **USD**.
>
> **⚠ WHAT IS NOW POSSIBLE, AND WHAT IS STILL YOURS.** Ad spend can finally be
> refreshed from inside the product, and the credential can finally be
> installed the only way that works: **pasted into the console**, where the app
> encrypts it with its own `AUTH_SECRET`. Encrypting it anywhere else — a
> laptop, a one-off script — produces a value production cannot decrypt and
> that reads as a silent "not connected"; that mismatch is measured and real.
> **`accessToken IS NOT NULL` is 0 rows: no token is installed, deliberately.**
>
> **Still NOT built, and the UI does not imply otherwise:** a SCHEDULE.
> "Auto-refresh" is on-demand today — the button is the trigger. A cron or
> worker tick is its own slice and its own decision.

> ### ✔ LB.23 IS LIVE — real Meta ad spend is in production (21 Aug 2026, live 15:13:17 UTC)
>
> **`origin/main` is `a2c9df6`** (`63ef313..a2c9df6`, two commits: the LB.23
> build and the SEC.6 doc record), pushed REF-MAPPED. Rollback **`63ef313`**.
> **Migration ran first and separately:** tables **61 → 63**, RLS **55 → 57**,
> policies **58 → 60**, `apply-rls` **PASS 57/57**, merchant data untouched
> (`SalesOrder` 2, `LandingPage` 2, `Tenant` 3). The production preview was
> byte-identical to dev's — zero DROP — which also proved no schema drift.
> Health stayed 200 and the storefront byte-identical at 503,710 throughout.
>
> **Liveness was confirmed twice, and the second way retires a standing
> problem.** First by an AUTHED render of the production console — the
> `Session.id = sha256(rawToken)` technique — checking for the
> `analytics-ad-spend` testid, which exists only in the new code (session
> deleted afterwards).
>
> **✔ THE MISSING PUBLIC MARKER, FOUND: the Next.js BUILD ID.** §1 has said
> for several deploys that a server-only or console-only range has *no public
> marker at all*, and that cost real time on SEC.6 and again here. It is not
> true. The storefront HTML carries the build id in its flight data —
> `\"b\":\"<buildId>\"` — and it is regenerated by every build. Diffing
> `https://selliora1.com/dedima` before and after this deploy gave **exactly
> one differing region in 503,276 characters**: `R5RQ6pBjP63FLPANpERnQ` →
> `mf7t2eA8NRJlNXOR9Od5S`. That is simultaneously a deploy marker AND a
> content-regression check, it needs no credential, no fixture and no auth,
> and it works for ranges that touch no public behaviour. **Use it first from
> now on:** capture the storefront HTML before pushing, diff after.
>
> ```bash
> curl -s https://selliora1.com/dedima | grep -oE '\\\\"b\\\\":\\\\"[A-Za-z0-9_-]+' | head -1
> ```
>
> **Real data is in production:** `AdAccount` 1 row (`Atlas Accounts 6`,
> `act_730934849575452`, USD) mapped to **`bebezzouar`/selliora16**, and
> `AdSpendDaily` **30 rows totalling 470.32 USD** (September 2025), matching
> Meta's own aggregate. The last-30-days sync wrote **0 rows** — the account
> has genuinely not spent since ~22 July — so the screen's 7/30-day window
> honestly shows `0.00` / `0 days with spend`.
>
> **⚠ THE PLATFORM CANNOT REFRESH THAT DATA ITSELF.** The `meta-ads` credential
> is encrypted from `AUTH_SECRET`, and **this machine's `AUTH_SECRET` does not
> match production's** — proven by failing to decrypt a production
> `TrackingIntegration.serverToken` with the local key. A credential encrypted
> here is undecryptable there and would read as a silent "unconfigured". The 30
> rows were written by running the sync FROM this machine with the token passed
> directly (the READ path needs no credential). **Installing it in production
> is an ATTENDED step needing the production `AUTH_SECRET`** — the LB.14c.b
> dormancy shape again.
>
> **A defect was found by the functional test and fixed, NOT yet deployed.**
> The live Arabic console printed **`0.00 DZD` for a USD account**: the panel
> fell back to the STORE currency on an empty window. Fixed in **`c5d7cdb`**
> (fallback is the ad account's own currency) with the missing test added —
> **local only; production still shows the wrong label on a zero.**
>
> **Still open:** campaign-level attribution needs the ad links tagged with
> `{{campaign.name}}` macros in Ads Manager, and tagging is not retroactive.

> ### ✔ SEC.6 IS LIVE — the rate-limiter bypass is closed, proven on production (21 Aug 2026, pushed ~00:41 UTC)
>
> **`origin/main` is `63ef313`** (`c3dad4ce…` → `63ef313e456d139525994fac4207b8a4733235e8`),
> pushed REF-MAPPED (`git push origin 63ef313:main`) so local `main` never
> moved independently. **One commit, code only, NO MIGRATION** — verified
> before the push: zero `prisma`/migration/`.sql` files in the range.
> Rollback point: **`c3dad4c`**.
>
> **⚠ THE LIVE TIMESTAMP IS NOT RECORDED, and that is a tooling gap, not an
> oversight.** This machine has **no Render API key and no Render CLI**, and
> GitHub carries no Render deployment status for the commit (`state: pending`,
> zero statuses, zero check runs). SEC.6 is server-only, so it has no public
> asset marker either. Liveness was established BEHAVIOURALLY — a 429 on a
> never-before-used spoofed IP, which the old code cannot produce — and
> confirmed by 01:33 UTC. **Restoring a Render read credential is the single
> highest-value fix to this checklist:** §1's own rule is "confirm what is LIVE
> via the Render API", and tonight that rule could not be followed.
>
> **The proof, and the probe that had to be rebuilt to get it.** The owed
> re-run at its original 14 requests is now BLIND — it shows zero blocks in
> both arms and, read naively, says the fix did nothing:
>
> | 14 requests | Before | After |
> |---|---|---|
> | same spoofed IP | 10 through, 4 × 429 | 14 through, **0 × 429** |
> | rotating spoofed IP | 14 through, 0 × 429 | 14 through, **0 × 429** |
>
> **The effective bound in production is no longer 10 — it is ~30.** A same-IP
> run of 40 first blocks at request 29, and blocking above that threshold
> *alternates*, which a single bucket cannot do (`allowRequest` never re-adds
> to a full bucket). That means ~**3 instances × limit 10**, the per-process
> caveat in the limiter's own header, measured live for the first time. At 40
> requests the comparison works:
>
> | 40 requests | Result |
> |---|---|
> | same spoofed IP (control) | first block req **29** — 36 through, 4 × 429 |
> | **rotating spoofed IP** | first block req **25** — 31 through, **9 × 429** |
>
> Rotating is now indistinguishable from constant. The old code's rotating
> zero was true **by construction** (40 spoofed values = 40 buckets of 1
> against a limit of 10), so nine blocks is the bypass closed, not a
> favourable sample. All 148 probe requests used EMPTY bodies, died at the 422
> contract check, and **wrote nothing** — `SalesOrder` still 2 rows.
>
> **Two things this turned up that are NOT SEC.6's doing and are still open:**
> production is **Cloudflare → Render** (12 requests across ~10 distinct
> Cloudflare edge machines), yet **`CF-Connecting-IP` appears nowhere in
> `src/`** — the fix trusts the last `X-Forwarded-For` entry, which here is
> infrastructure, not the customer; it is stable enough that the bound holds,
> but it is not the right header for this topology. And
> **`landingos.onrender.com` answers directly**, so the Cloudflare layer is
> bypassable by address. Each deserves its own slice.
>
> **Regression after deploy:** `/api/health` 200 `database: ok` · `/dedima`
> 200, byte-identical 503,710 · title `dedima · selliora16` · wilayas 200 ·
> LB.14a's `private, max-age=60, must-revalidate` intact.
>
> **LB.23 and LB.14a.2 remain HELD** and were deliberately not part of this
> deploy — see `NEXT_STEPS.md` §LB.23 and §LB.14a.2 for both verdicts.

> ### (superseded as the tip, still the feature record) THE QUEUE IS EMPTY — all six remaining slices deployed 20 Aug 2026, 17:57–18:20 UTC
>
> **`4069dde` was the live deploy** (Render, `trigger=new_commit`, live
> **18:20:29 UTC**) and remained `origin/main` until SEC.6 above superseded it
> on 21 Aug. Every feature slice written in the three overnight sessions is in
> production. *(The "local `main` is ahead by FOUR documentation commits" note
> that stood here is now spent: those records were pushed, and as of SEC.6
> local `main` and `origin/main` are equal.)*
>
> **Production now: 61 tables · RLS 55/55/55/55 PASS · `SalesOrder` 2 rows,
> `LandingPage` 2, `Tenant` 3 — untouched throughout.**
>
> | # | Slice | Commit | Migration | Live (UTC) |
> |---|---|---|---|---|
> | 1 | **BH.3** AI behaviour analysis | `ee2efcb` | `LandingInsight` (51→52) | 17:57:38 |
> | 2 | **LB.56** contrast sweep | `f8d4589` | none | 18:02:53 |
> | 3 | **LB.36** Brands | `1a6a12b` | `Brand`+`BrandCategory`+`brandId` (52→54) | 18:07:46 |
> | 4 | **LB.14c.b** domain automation (dormant) | `cbfd17b` | `PlatformCredential`(unscoped)+3 `TenantDomain` cols | 18:12:35 |
> | 5 | **LB.6.d** duplicate-drift fix | `2065f80` | none | 18:15:58 |
> | 6 | **LB.14b** page version history | `4069dde` | `LandingPageVersion` (54→55) | 18:20:29 |
>
> **Every step ran the same cycle**: pre-flight health + RLS baseline → diff
> asserted against expectation (**every one matched exactly; zero DROP
> statements across all six**) → rollback script captured → `db push` from the
> COMMIT's schema with `--skip-generate` (datasource read back as
> `landingos_prod` every time, `--accept-data-loss` never passed or requested)
> → `apply-rls` → post-apply `migrate diff` = *"No difference detected."* →
> **ref-mapped push scoped to that commit only** → Render API confirms live →
> post-deploy verification with a REAL functional test → fixture swept to zero.
>
> **The functional tests — what was actually proven, not assumed:**
> - **BH.3** — analyze route answered **422 `INSUFFICIENT_DATA` (0 of 100
>   views)**, not a 500: the route is live, the `LandingInsight` cooldown query
>   and the summary builder both ran, and the data floor refused correctly.
> - **LB.56** — the marker flipped absent → **`--theme-primary-foreground-muted:#eadbd2`**
>   on the live page, and that shipped value measures **4.55:1 (AA PASS)** on
>   dedima's real `#905228` primary where the OLD approach measured **3.57:1
>   (FAIL)**. A real defect on the real store, fixed and measured.
> - **LB.36** — a fixture page's storefront `<title>` flipped
>   **`Fixture Page · Fixture …` → `Fixture Page · Nour Élégance`**: the brand
>   REPLACED the store identity live. Brands screen 200. Deleting the brand
>   left the page alive with `brandId=NULL` — `onDelete: SetNull` holds.
> - **LB.14c.b — DORMANT, AS REQUIRED.** `PlatformCredential` **0 rows before
>   and after; no credential was created and no Render API call was ever
>   made.** A verified domain marked primary returned **200** and
>   `renderState` stayed **NULL** — the merchant action succeeded while the
>   automation stayed silent, which is the designed unconfigured behaviour.
>   **Activating it live remains a separate, attended decision.**
> - **LB.6.d** — a duplicate now carries **both** settings the old route
>   silently dropped (`brandId` kept, `behaviorTracking` still true), landing
>   as DRAFT.
> - **LB.14b** — first write took a snapshot (**1 version**); a second write in
>   the SAME sitting added **none** (one version per editing session, the
>   user's decision); deleting the page cascaded its versions away.
>
> **Regression sweep after all six:** health **200** `database: ok` · dedima
> **200** · robe **200** · store home **200** · robots **200** · sitemap
> **200** · platform root **307** · console login **200** + `noindex, nofollow`
> · erp/ai unauthed **307** · wilayas-404 `private, no-store` · **AN.1 beacon
> still 204**. Every production fixture created during testing was swept to
> zero remnants; production is back to exactly **3 real tenants** each time.
>
> **Rollback:** each slice's reverse script was captured before applying (in
> the session scratchpad). Code rollback point for the whole batch is
> `0dd2214`; per-slice points are each previous commit in the table above.
>
> **Two transient classes seen and correctly NOT treated as failures:** Neon
> **direct-endpoint cold starts** (`Can't reach database server`, fine on
> retry, while pooled `/api/health` stayed green throughout) and **two
> github.com:443 connection failures** that succeeded on retry within a
> minute. Both are documented; neither is an outage.

> ### ✔ AQ.1 IS DEPLOYED — 20 Aug 2026, live 17:32:16 UTC
>
> **`origin/main` is `971811c`, and `971811c` is the live deploy.** Render
> `trigger=new_commit`, **live 17:32:16 UTC**, the previous `0dd2214` deploy
> now `deactivated`. Range **`0dd2214..971811c`, ONE commit.**
> **Rollback point: `0dd2214`.** Its table was applied first at 17:23 UTC.
>
> **Pushed REF-MAPPED — `git push origin 971811c…:main`** — a clean 1-commit
> fast-forward whose parent IS the previous tip. Local `main` was not moved.
>
> **⚠ THE MIGRATION-RECORD COMMIT COULD NOT SHIP WITH IT, and the reason is
> worth keeping.** AQ.1's record commit (`4abd71b`) sits at local HEAD with
> **NINE commits between it and `971811c`** — every unreviewed slice (BH.3,
> LB.56, LB.36, LB.14c.b, LB.6.d, LB.14b). Including it would have shipped
> all six. It is **docs-only** (2 Markdown files, zero code), so excluding it
> changes nothing at runtime; it stays local exactly as the analytics
> migration/deploy records did. **A record commit written after later work
> cannot be deployed with the slice it documents — write it, but never assume
> it is adjacent.**
>
> **THIS RANGE HAS NO PUBLIC MARKER** — every changed surface is either
> authenticated console or server-only (the SEC.1–5 situation again), so
> liveness was settled at the **Render API**, not guessed. Worth recording:
> the status walk observed was `build_in_progress → update_in_progress →
> live`, and traffic switches during **update_in_progress** — which is why
> this morning a public marker flipped ~1 minute before the API said `live`.
> The two were never in conflict.
>
> **Verified after:**
> - `/api/health` **200** `database: ok`, 58 wilayas, `isolation: rls`
> - `selliora1.com/dedima` **200** and **byte-identical** (503,362 B, same
>   `landing-fade-up`, script count and beacon reference) · `/robe` **200** ·
>   platform root **307** · `/console/erp/ai` unauthed **307** to login
> - **The screen that reads the ledger unconditionally WORKS.** Every query
>   `readAiUsage` issues was run bound to each of the three real ERP tenants
>   (`alaa`, `bebezzouar`, `union`) — all succeeded, all `used=0 failed=0`,
>   no per-tenant limit override, so the default 200 applies. Then the screen
>   itself was RENDERED through a throwaway production fixture (tenant + user
>   + membership + subscription + session, the LB.42/LB.46 pattern):
>   **HTTP 200**, `data-testid="ai-usage"` present, showing *"استُخدم 0 من 200
>   نداءً للنموذج · 0 فشلت. تتجدد في 01/09/2026"* — 0 of 200 calls used,
>   resetting 1 Sep. **Fixture swept to zero remnants**; production back to
>   its 3 real tenants.
> - `AiUsageEvent` still **0 rows** — nothing spends, because production has
>   **0 `AiProvider` rows**. The quota ships as a ceiling waiting for a key.
>
> *Check-design note:* the fixture probe's "error boundary" test reported
> true and is a **false positive** — `somethingWentWrong` is an i18n KEY
> present in every console page's message catalogue. A 200 plus a rendered
> usage card is the real evidence. Grep rendered TEXT, not catalogue keys
> (the same trap LB.42's `Label` grep recorded).
>
> **Two transients seen this session, both recorded so neither is misread as
> an outage:** a direct-endpoint Neon query failed with *"Can't reach database
> server"* twice and succeeded on retry while `/api/health` (pooled) stayed
> green — scale-to-zero cold start. And the first `git push` failed with
> *"Failed to connect to github.com:443"*; GitHub answered 200 seconds later
> and the retry pushed cleanly. **Retry before concluding anything is down.**

> ### ✔ AQ.1's MIGRATION IS APPLIED — 20 Aug 2026, 17:23 UTC (`AiUsageEvent`)
>
> **The schema half of AQ.1 (the AI spend quota) is in `landingos_prod`.
> Applied from commit `971811c` with explicit user go-ahead. THE CODE IS NOT
> DEPLOYED — `origin/main` is still `0dd2214`.**
>
> | | Before | After |
> |---|---|---|
> | tables | 55 | **56** |
> | RLS (scoped/enabled/FORCE/policy/WITH CHECK) | 50/50/50/50 | **51/51/51/51 PASS** |
> | `AiUsageEvent` | absent | **present, 0 rows** |
> | `StorefrontVisit` / `SalesOrder` | 0 / 2 rows | **0 / 2 rows — untouched** |
>
> **The delta was exactly one table and one index**, re-asserted against the
> approved preview immediately before applying (14 assertions: 1 CREATE TABLE,
> 1 CREATE INDEX, zero ALTER, zero DROP, zero foreign keys, and zero mention
> of any still-undeployed table or column). `db push` at **17:23:10 UTC** read
> its datasource back as **`landingos_prod` at `ep-summer-shadow-a2ks6nf8`**;
> no `--accept-data-loss` was passed and none was requested. `apply-rls` at
> **17:23:17 UTC**. Post-apply `migrate diff` → **"No difference detected."**
>
> `AiUsageEvent` as built: `id, tenantId, kind, provider?, model?, status
> (default 'pending'), promptTokens?, completionTokens?, createdAt` + the
> `(tenantId, createdAt)` index the monthly quota count reads.
> **Rollback: `DROP TABLE "public"."AiUsageEvent";`** (saved before applying).
>
> **Live after, unchanged:** `/api/health` 200 `database: ok` · `/dedima` 200
> and **byte-identical** to before (503,362 B, same markers) · `/robe` 200 ·
> platform root 307. Additive only.
>
> **⚠ ORDER MATTERS FOR THE CODE STEP, and it is not optional.** AQ.1's usage
> card on `/console/erp/ai` reads this ledger **unguarded** on every load, and
> all three production tenants (`alaa`, `bebezzouar`, `union`) hold
> `product.erp`, so that screen is reachable for each. Shipping the code
> before this table existed would have 500'd it. The table now exists, so the
> code deploy is unblocked — it remains a SEPARATE approval.
>
> *Operational note worth keeping:* the first baseline query of this session
> failed with `Can't reach database server` on the **direct** endpoint, then
> succeeded on retry seconds later while `/api/health` (which uses the POOLED
> endpoint) stayed green throughout. That is Neon **scale-to-zero cold start**
> on the direct endpoint, not an outage. **Never read a single failed direct
> connection as production being down — retry, and cross-check the pooled
> path.**

> ### ✔ AN.1 + AN.2 + BH.1 + BH.2 ARE DEPLOYED — 20 Aug 2026, live 17:01:16 UTC
>
> **`origin/main` is `0dd2214`, and `0dd2214` is the live deploy.** Render
> deploy `trigger=new_commit`, created 16:58:02 UTC, **live 17:01:16 UTC**
> (build 3m14s), confirmed at the Render API with both previous `12d805e`
> deploys now `deactivated`. Range **`12d805e..0dd2214`, EIGHT commits**:
> LB.55, AN.1, JS.1, the 18 Aug records, AN.2, the §BH scoping, BH.1+BH.2,
> the 19 Aug records. **Rollback point: `12d805e`.**
>
> **Pushed with a REF-MAPPED push — `git push origin 0dd2214:main`** — a clean
> fast-forward (`merge-base --is-ancestor` verified first, no force). A plain
> `git push origin main` would have shipped local HEAD and five un-approved
> slices; it was deliberately not run. **Local `main` was not moved.**
>
> **The migration went FIRST** (16:49 UTC, the ✔ block below), so the code
> arrived to a schema that already had its columns — the LB.20/LB.35 order.
>
> | Marker on `selliora1.com/dedima` | Before (`d26074c`) | After (`0dd2214`) |
> |---|---|---|
> | `POST /api/storefront/bebezzouar/visits` | **404** (route absent) | **204** (AN.1's silent beacon) |
> | served HTML | 586,327 B | **503,362 B** (−83 KB — JS.1) |
> | `<script` tags | 35 | **31** (JS.1) |
> | visit-beacon reference in page | 0 | **1** |
> | `landing-fade-up` / `theme-text-muted` / title / canonical | intact | **unchanged** |
>
> **THE POINT OF THE WHOLE DAY, VERIFIED END TO END:** a real beacon POST
> against the live custom domain **wrote a `StorefrontVisit` row** —
> `pageKind=landing`, correct `tenantId`/`landingPageId`, BH.1's `viewId`
> stored, behaviour columns NULL ("not measured", never zero). A second
> beacon carrying `fbclid` derived **`sourceChannel=facebook`,
> `sourceDetail=fbclid` SERVER-SIDE** (AN.1 attribution) and honoured
> `isReturning=true` (AN.2). **Both synthetic rows were then SWEPT** —
> `StorefrontVisit` is back to **0 rows**, so no fake visitor sits in the
> merchant's real numbers.
>
> *One honest note on that test:* the first attempt wrote nothing and
> returned 204. The cause was MINE — the id scraped from the HTML was the
> TENANT id, not the page id — and the route's `if (!page) return` guard
> refusing an unknown page id silently is **correct behaviour**, not a
> defect. With dedima's real id (`cmsv363a8…`) the row wrote immediately.
> **A 204-on-every-refusal beacon can only be judged against the DATABASE,
> never against its status code.**
>
> **Regression sweep, all intact:** `/api/health` **200** `database: ok`,
> 58 wilayas, `isolation: rls` · `/robe` **200** · robots **200** · sitemap
> **200** · store home **200** · platform root **307** · console login **200**
> with `noindex, nofollow` (LB.37) · wilayas-404 `private, no-store` (LB.14a)
> · **RLS 50/50** · **`SalesOrder` still 2 rows** — additive only, nothing
> existing changed behaviour.
>
> ### ⚠ LOCAL `main` IS DELIBERATELY AHEAD OF `origin/main` — AND MUST STAY THERE UNTIL REVIEWED
>
> **Measured, not counted from a table** (`git rev-list --count
> origin/main..HEAD`): **10 commits.** NOT deployed, by design:
> **AQ.1** (AI spend quota), **BH.3** (AI behaviour analysis), **LB.36**
> (Brands), **LB.14c.b** (Render domain automation, stubbed), **LB.14b**
> (page version history), plus **LB.56** (contrast sweep), **LB.6.d**
> (duplicate drift fixes) and the records commits.
>
> **Five of them read tables production does NOT have** — `AiUsageEvent`,
> `LandingInsight`, `Brand`/`BrandCategory`, `PlatformCredential`,
> `LandingPageVersion`. **Deploying HEAD as-is would 500**, LB.14b worst
> (its checkpoint runs before every landing-page write route). Each needs
> its own approved migration BEFORE its code ships.

> ### ✔ THE ANALYTICS MIGRATION IS APPLIED — 20 Aug 2026, 16:49 UTC (AN.1 + AN.2 + BH.1/BH.2 schema)
>
> **Applied to `landingos_prod` with explicit user go-ahead, from the
> APPROVED TREE `0dd2214` (schema-identical to `be020b0`) — NOT from HEAD.**
> Neon compute was restored first (Launch plan); Render is on Starter. The
> outage block below is CLOSED.
>
> | Step | Result |
> |---|---|
> | Pre-flight health | `/api/health` **200** — `database: ok`, 58 wilayas, `isolation: rls`, `uploads: r2`; `/dedima` **200** |
> | Pre-flight diff | Re-run and **asserted identical to the approved preview** — 1 CREATE TABLE, 1 unique + 2 plain indexes, 1 FK, 3 ADD COLUMN, **zero DROP**, zero drift tables |
> | Rollback reference | Reverse diff captured BEFORE applying (drop FK → drop `behaviorTracking` → drop the two `SalesOrder` columns → drop `StorefrontVisit`) |
> | Apply, 16:49:22 UTC | `prisma db push --schema <approved tree> --skip-generate`, datasource read back from its own output: **`landingos_prod` at `ep-summer-shadow-a2ks6nf8`**. No `--accept-data-loss` was passed and none was requested. 2.50s |
> | `apply-rls`, 16:49:41 UTC | **49 → 50**, all four checks **PASS 50/50** (enabled, FORCE, policy, WITH CHECK). 55 tables, 5 expected-unscoped |
> | Post-apply drift | `migrate diff` against the approved tree: **"No difference detected."** |
>
> **What the database looks like after:** 55 tables (was 54) ·
> `StorefrontVisit` present, **0 rows**, 4 indexes (pkey + `viewId` unique +
> the two composite) · **`SalesOrder` 2 rows PRESERVED**, `sourceChannel`
> non-null on **0** of them · `LandingSetting` 2 rows, `behaviorTracking`
> false on both (the opt-in default held) · **none of the six un-approved
> drift tables exist** (`AiUsageEvent`, `Brand`, `BrandCategory`,
> `LandingInsight`, `LandingPageVersion`, `PlatformCredential`).
>
> **Live after:** `/api/health` **200** `database: ok` · `selliora1.com/dedima`
> **200** with its landing markers intact (`landing-fade-up`, the order form,
> `<title>dedima · selliora16</title>`) · platform root **307**. Additive-only,
> and nothing existing changed behaviour.
>
> **⚠ THE CODE IS NOT DEPLOYED. `origin/main` is unchanged** — production
> still runs `d26074c`, which does not read any of these columns. That is the
> safe direction (schema ahead of code, the LB.35 precedent). **The code
> deploy is a SEPARATE user approval, and it carries a trap:** HEAD also
> contains AQ.1, BH.3, LB.36, LB.14c.b and LB.14b, each of which reads a
> table this migration did NOT create. Deploying HEAD against this database
> would 500 — LB.14b worst, since its checkpoint runs before every
> landing-page write. Pin the deploy to the approved commit point, or approve
> the remaining migrations first.

> ### 🛑 READ FIRST — 17 Aug 2026: DEV MOVED TO A SEPARATE NEON PROJECT, AND BOTH DATABASES ARE NAMED `neondb`
>
> **All local development, testing and audit work now goes to a NEW Neon
> project. The old project — which holds `landingos_prod` — is SUSPENDED ON
> ITS COMPUTE QUOTA and is off-limits to development activity, by the user's
> explicit instruction.**
>
> | | Host prefix | Database | Use |
> |---|---|---|---|
> | **DEV** | `ep-gentle-sky-b1rahhl0` (direct) / `-pooler` (pooled) | `neondb` | Everything local: suites, fixtures, audits |
> | **PROD — do not connect** | `ep-summer-shadow-a2ks6nf8` | `landingos_prod` (and the old dev `neondb`) | Production only; quota-suspended |
>
> **⚠️ The database NAME no longer distinguishes them — the old dev database
> and the new dev database are both called `neondb`. Identify by HOST, always.**
> Any older note in this file or in `PROJECT_STATE.md` saying "`neondb` is dev"
> predates the split and is ambiguous; it means the OLD project's `neondb`.
>
> **The new dev database was set up fresh on 17 Aug** by the documented recipe
> (`apps/website-builder/DEPLOY.md` §"Preparing a database"): `setup:roles` →
> `push` → `rls` → `seed:reference`. Verified: **RLS 49/49** (enabled + FORCE +
> policy + WITH CHECK, 5 expected unscoped tables), 58 wilayas / 537 baladias,
> the full isolation preflight all-PASS, and local `/api/health` green with
> `isolation: rls`. **It contains 0 tenants and 0 users — `seed:demo` was
> deliberately NOT run**, so `owner@demo.test` and the `acme` tenant do not
> exist there; build a fixture or run `seed:demo` before anything needing a
> signed-in user. Production was confirmed healthy and unaffected at the time
> of the switch (`database: ok`, 58 wilayas, `isolation: rls`, storefront 200).
>
> **Consequence for §1's outstanding live verifications:** the phone-dedup
> order test, the two console-screen checks, and the identity of the page that
> carried `/0` all require `landingos_prod`, which is now off-limits. They are
> **closed-unverified**, not pending.

> ### ✔ CLOSED 20 Aug — (historical) 19 Aug 2026: PRODUCTION WAS DOWN, Neon compute quota exhausted; the migration was prepared and ON HOLD
>
> **RESOLVED: the Neon project is on the Launch plan, compute is restored, and the migration above was applied 20 Aug 16:49 UTC. Kept for the record.**
>
> **Discovered ~00:45 UTC+1 on 19 Aug while starting the approved migration
> (step 1 of the deploy).** The OLD Neon project (`ep-summer-shadow…`,
> which holds `landingos_prod`) refuses ALL connections — owner included —
> with: *"Your account or project has exceeded the compute time quota.
> Upgrade your plan to increase limits."* Verified consequences: health
> times out on both hosts, `robots.txt` times out (the entrypoint's DB
> probe blocks boot — the app is not answering at all), and
> **`selliora1.com/dedima` times out: customers cannot load storefronts or
> place orders.** TCP to Render and Neon both accept — the failure is the
> compute-quota refusal, nothing network. Tonight's dev work did not spend
> this quota (every dev action was verified against `ep-gentle-sky`); the
> 17 Aug split existed because this quota was near its edge, and
> production's own usage since finished it.
>
> **THE FIX IS DASHBOARD-ONLY, the user's hands:** Neon → old project →
> upgrade the plan (immediate) or wait for the quota reset (days —
> unacceptable for a live store). After compute returns, the app recovers
> as traffic arrives (worst case: manual Render restart); confirm with
> `/api/health` green.
>
> **⚠ 19 Aug (overnight, AFTER the block below was written): the LOCAL
> schema has moved past the approved delta.** The overnight session added
> dev-only migrations on local `main` (AQ.1's `AiUsageEvent`; LB.36's
> `Brand` + `BrandCategory`; BH.3's `LandingInsight`; LB.14c.b's
> `PlatformCredential`; and — added 19 Aug, LB.14b — **`LandingPageVersion`**).
> Dev (`ep-gentle-sky`) carries them; production does NOT and the APPROVED
> batch does not include them. **Consequence for the resume checklist's
> step 1: run the `migrate diff` preview FROM THE APPROVED TREE
> (`be020b0` / `0dd2214` — check out or `git worktree` it), not from
> tonight's head — a diff from the current head will show the extra
> tables and the "anything else = drift, stop" rule would false-alarm.
> Alternatively, re-approve the LARGER delta deliberately.** The
> apply-rls expectation for the approved batch stays **49 → 50**; each
> additional table shipped later moves it by one more.
>
> **⚠ 19 Aug, LB.14b adds a SECOND, SEPARATE migration production owes.**
> `LandingPageVersion` (one additive table, one index, one FK — previewed
> and applied to DEV ONLY, dev RLS 54 → 55). It is **not** in the approved
> AN.1+AN.2+BH.1 delta, and approving that batch does not approve this one.
> **The LB.14b CODE must not deploy without its table**: the checkpoint runs
> before every landing-page write handler, so the twelve wrapped routes and
> the editor's history control would 500 against a database that lacks it.
>
> **MIGRATION STATE (historical, now SUPERSEDED — applied 20 Aug 16:49 UTC, see the ✔ block at the top of §1): NOT APPLIED, ZERO WRITES MADE.** The one connection
> attempted was the read-only `migrate diff` preview, refused at the door.
> The owner credential was provided 19 Aug as a gitignored local file
> (location in the project memory, the neon-dev precedent) and VALIDATED:
> owner role, direct endpoint, `landingos_prod`. **Resume checklist, in
> order, once health is green:** (1) preview `migrate diff --from-url
> <prod owner> --to-schema-datamodel` — expect EXACTLY: CREATE
> `StorefrontVisit` (incl. `viewId @unique`, `isReturning`, ten nullable
> behavior columns, two indexes), ALTER `SalesOrder` + nullable
> `sourceChannel`/`sourceDetail`, ALTER `LandingSetting` +
> `behaviorTracking BOOLEAN NOT NULL DEFAULT false`; anything else =
> drift, stop; (2) rollback reference: `db pull` introspection + reverse
> diff script + RLS counts (expect 49/49 before); (3) `db push` with the
> datasource confirmed `landingos_prod` in output; (4) `apply-rls` →
> **49 → 50** all four checks; (5) report before/after; **the CODE deploy
> stays a separate user approval after that.**
>
> ### ✔ SUPERSEDED 20 Aug — (historical) SIXTEEN LOCAL COMMITS QUEUED (19 Aug, third session)
>
> **Eight of those sixteen shipped 20 Aug as `12d805e..0dd2214`. For the live
> count see the ✔ deploy block at the top of §1 — and measure it, never
> read it off a table.**
>
> **`main` is SIXTEEN commits ahead of `origin/main` (`12d805e..`), all
> local, per every session's explicit no-push instruction. The push/deploy
> decision is the user's.**
>
> **⚠ CORRECTION — the "THIRTEEN" this block said before was wrong, and
> wrong in a way this file has been wrong before** (see the commit-count
> entry in the project memory's builder-launch-state). Thirteen was the
> count of FEATURE/SCOPING slices; it was written as "commits ahead of
> `origin/main`", which was already FIFTEEN, because two of the queued
> commits are records-only (`f24f094` 18 Aug, `4c31a18` 19 Aug). **Verify
> with `git rev-list --count origin/main..HEAD`, never by counting the
> tables below.** As of LB.14b: **16 commits ahead = 14 slices + 2
> records-only commits.**
>
> A third 19 Aug session added LB.14b on top of the thirteen slices below
> (its schema is DEV-ONLY — **dev `apply-rls` is now 55/55**, was 49/49 at
> the last deploy; the resume-checklist consequence is the 🛑 note above):
>
> | Commit (19 Aug, third session) | What |
> |---|---|
> | `LB.14b` | **Page version history** — closes BUILDER_AUDIT M-02 /
> CAPABILITY_AUDIT B7, to the user's three decisions: one version per EDITING
> SESSION (session id + 30-min idle gap, because auth sessions live 14 days),
> past orders untouched (they already snapshot their own prices), restore
> lands as a DRAFT (LB.34 precedent). ONE hook (`landingWriteRoute`) over
> twelve write routes rather than twelve hooks; scalars swept from Prisma
> DMMF so no column is named; two drift guards verified to BITE. **Migration
> `LandingPageVersion` — DEV ONLY, dev RLS 54 → 55.** Suite
> `builder-versions` 28/28 |
>
> The six from the second session:
>
> | Commit (19 Aug) | What |
> |---|---|
> | `971811c` | **AQ.1** — the AI spend quota (calls/UTC-month, default 200, platform-set override, reserve→settle ledger `AiUsageEvent`, 429 refusal, usage on the create screen + `/console/erp/ai`). Unblocks BH.3; answers LB.24 §open-1 |
> | `ee2efcb` | **BH.3** — the AI behavior analysis (aggregates only — no PII by construction; every recommendation must cite its exact metric or is dropped; 24h cooldown re-shown; 100-view floor; `LandingInsight`; the Traffic screen's recommendations section) |
> | `f8d4589` | **LB.56** — the preset-wide contrast sweep: 4 fixes (variant-chip hint 2.98–4.07 on 4/6 palettes; shipping-toggle price 3.39–3.81 on 3/6; announcement-bar hardcoded white; benefit-description opacity), `mutedInkOn` + `--theme-primary-foreground-muted`; theme-contrast suite 10→21 |
> | `1a6a12b` | **LB.36** — Brands, to the user's decisions: replaces the store name EVERYWHERE (title/og/favicon-context/footer/thank-you/preview), MULTI-category join; screen + picker + routes; public listing page still deliberately unbuilt |
> | `cbfd17b` | **LB.14c.b** — Render domain automation STUBBED: encrypted `PlatformCredential`, verified+primary trigger, bounded cert poll, recorded state. **NO live call ever made, NO real credential exists — installing it + one live test are the user's attended steps (NEXT_STEPS §LB.14c has the command)** |
> | `2065f80` | **LB.6.d** — the bug-hunt: duplicate's copy list caught up (brandId + behaviorTracking — the LB.20/LB.35 drift class again), demo-merchant drive clean, one analyze-button reachability proposal recorded |
>
> Suites at the 19 Aug final tree, all green on the rebuilt standalone
> server: **builder-versions 28 (new, LB.14b)** · builder-ai 29 ·
> builder-insights 13 · builder-brands 13 · render-automation 7 ·
> theme-contrast 21 · builder-api 49 · builder-sections 75 · storefront 95 ·
> console-shell 20 · hardening 13 · erp/ai 31 · erp/screens 172 ·
> platform/domains 14 · product-registry 36 · i18n 22.
>
> **⚠ ONE SUITE IS RED AT HEAD AND HAS BEEN SINCE 18–19 AUG:**
> `npm test --workspace @landingos/db` is **31 pass / 4 fail**. It is NOT in
> the list above because no session had been running it — that is the gap
> worth noting. Confirmed pre-existing on 19 Aug by stashing all working-tree
> changes and re-running at HEAD. All four are MISSING ALLOW-LIST ENTRIES in
> `packages/db/test/constraints.test.ts`, not defects in the tables:
> `PlatformCredential` (LB.14c.b) is absent from `NOT_TENANT_SCOPED`, from the
> tenantId-index list and from the layer-3 expected-unscoped list — although
> `apply-rls.ts` already carries it in its OWN `EXPECTED_UNSCOPED` with a
> written reason — and `StorefrontVisit.viewId` (AN.1) is a bare `@unique`
> never added to `GLOBAL_UNIQUES`. The convention is to add each with its
> reason in `packages/db/CONSTRAINTS.md`. **Deliberately left for its own
> commit** so LB.14b stayed one subject. `apply-rls` itself is green (55/55). (The 18 Aug session's original seven, in order:)
>
> | Commit | What |
> |---|---|
> | `00d446a` | **LB.55** — the muted surface/ink pair, chosen by WCAG arithmetic (the four live contrast failures: 2.47/3.98/3.93 → 7.16/12.11/9.46, verified on a dedima-palette fixture). Expect **a11y 100 on a WARM run** after deploy. No migration |
> | `7b57bcd` | **AN.1** — first-party page views + traffic-source attribution (beacon → server-derived channel → order snapshot → the console "Traffic" screen). Optional env `VISIT_RATE_LIMIT` (default 120/5min/IP) |
> | `85ba416` | **JS.1** — the storefront stops shipping next-intl/ICU, both toasters and next-themes (they moved to `console/layout.tsx`); dead `category-product-grid.tsx` deleted. **Modern-phone payload 296→261KB gz, HTML 565→481KB.** No migration |
> | `f24f094` | The night's records + the **LB.14a.2 proposal** (front-door split, linchpin proven empirically — NEXT_STEPS §LB.14a.2; deliberately not built, decision is the user's) |
> | `3da5b55` | **AN.2** — the user's decisions on AN.1's open questions: 30-day visit retention (amortised on writes + on the Traffic-screen read + the worker tick) and unique/returning visitors (localStorage id, session-scoped verdict, raw COUNT(DISTINCT)). Funnel + utm_campaign approved-not-urgent, recorded in NEXT_STEPS §AN.1 |
> | `5d81b0f` | **§BH scoping** — deep in-page behavior tracking + AI recommendations, measured and proposed at the user's request (NEXT_STEPS §BH) |
> | *(BH.1+2)* | **BH.1+BH.2** — the user's §BH decisions built: per-page opt-in behavior capture (viewId + ten nullable columns on the visit row, `LandingSetting.behaviorTracking`, the collector + exit beacon, server-enforced opt-in) and the computed behavior table on the Traffic screen. WhatsApp taps are NOT conversions. **BH.3 (the AI slice) is BLOCKED on a spend-quota system by the user's decision** — the quota is now a shared need with LB.24's generator, worth scoping as its own piece |
>
> **⚠ THE ONE MIGRATION, for AN.1+AN.2+BH.1 TOGETHER** (nothing has reached
> production, so the three slices are one schema delta): production
> `db push` (preview with `migrate diff` first — expect `StorefrontVisit`
> incl. `isReturning`, `viewId @unique` and the ten behavior columns; 2
> nullable `SalesOrder` columns; `LandingSetting.behaviorTracking`) →
> `apply-rls` (RLS **49 → 50** — BH.1 adds no table) → the app deploy, in
> the LB.20 order, each step user-approved. Applied to DEV in full (host
> `ep-gentle-sky` confirmed in every push output; dev RLS 50/50). The
> `--accept-data-loss` prompt dev raised is the generic nullable-unique
> warning on an EXISTING table — production creates the table whole and
> will not prompt.
>
> Suites at the final tree: storefront **90** · builder-sections **75** ·
> console-shell **20** · erp/screens **172** · tracking **16** · i18n **22**
> · theme-contrast **10** (new) · traffic-source **14** (new). The dev DB
> now holds the seeded `demo` tenant (`seed:demo` run 18 Aug — the fresh
> project had no users; `owner@demo.test`/devpassword123 works again) plus
> a published `demo-landing` page as permanent dev furniture. **The "216
> historical test tenants" cleanup item is CLOSED-IMPOSSIBLE:** they live
> only in the old quota-suspended project (off-limits); the new dev DB was
> measured at exactly 1 tenant (`demo`) after the night's suite runs — the
> LB.27 hooks are doing their job.
>
> ### ✔ SEC.1–SEC.5 + SA.1 ARE DEPLOYED — 17 Aug 2026: the security-audit fixes, confirmed at Render on 18 Aug
>
> **`origin/main` is `d26074c`**, and **`d26074c` is the live deploy** —
> Render deploy `dep-da1hn3u1egvs73a8digg`, created 14:32:47 UTC, **live
> 14:35:35 UTC on 17 Aug 2026** (build 2m48s, trigger `new_commit`), with
> every earlier deploy `deactivated`. Range **`c3d911d..d26074c`, six
> commits**, 25 files. **Rollback point: `c3d911d`.** The local checkout's
> HEAD is byte-identical to the deployed SHA (`d26074c1a0e164…`).
>
> **No migration**: zero `.prisma` diffs across the range. ⚠️ The
> authoritative check — `prisma migrate diff` drift against the deployed
> database — **was NOT run**, because `landingos_prod` is now off-limits
> (see the block above). The file-level check plus the previous deploy's
> verified-empty state is the basis for this claim; treat it as strong but
> not the drift proof the last three records carried.
>
> **How liveness was established, and why it took the Render API.** This
> range has **no publicly observable marker**: every one of the six commits
> touches either a server-only module (`lib/digits.ts`, `lib/erp/phone.ts`,
> `lib/tracking/events.ts`, `lib/storefront/delivery.ts`) or an
> authenticated console surface (the create form, the notification stream,
> the four builder write routes). No storefront chunk, header, or public
> response differs between `c3d911d` and `d26074c`, and `/api/health`
> reports only `version: 0.1.0` with no commit SHA. Chunk-hash comparison,
> the free-shipping quote probe, and the notification-stream probe were all
> tried and all fail for that structural reason. **Settled read-only via
> `GET /v1/services/srv-d9jn1kkm0tmc73bb8nt0/deploys` with the user's
> explicit permission.**
>
> **What is DEPLOYED but NOT verified end to end, and now cannot be here:**
> the SEC.1 phone-dedup check (two orders, same number in two numeral
> systems, confirming ONE `Client` row) is covered by unit tests but was
> never run against a live page; the SEC.4 create-screen notice and the
> SA.1 Arabic-title refusal are authenticated-console checks. All three
> need `landingos_prod`. **Closed-unverified, not pending.**

> ### ✔ LB.24 + LB.54 ARE DEPLOYED — 16 Aug 2026 (night): the AI landing generator and the digit-only-slug fix
>
> **`origin/main` is `c722050`** (`1dbe119..c722050`, five commits —
> LB.24's three fast-forwarded, LB.54's two rebased on top with doc
> conflicts resolved keep-both — **no migration**: zero `.prisma` diffs
> in the range AND `prisma migrate diff` re-run against the deployed
> tree's datamodels answered "empty migration" for BOTH schemas).
> **Rollback point: `1dbe119`.** Pushed 23:36 UTC, user-approved.
>
> **Pre-push baselines** (captured from the deployed tree — this
> environment has had no route to production all day, egress 403):
> `ai-generate-panel`/`ai-generate-unavailable` testids: **zero
> occurrences** in the deployed source; the letter rule on slugs:
> **absent** (a digit-only slug was accepted — the /0 mechanism was
> reproduced end to end earlier this session on the local production
> build behind a verified fixture domain, including the domain sitemap
> emitting `/0`).
>
> **The full battery on the exact merged tree, all green — sixteen
> suites, 475 tests, every count at its recorded value:** storefront 76
> · builder-sections 74 · builder-api **49** (was 42 — the digit-slug
> refusals) · builder-ai **19** (new — includes the 16.5s slow-model
> transaction test) · tracking 15 · console-shell 20 · hardening 13 ·
> webhooks 10 · calc 28 · platform/domains 14 · platform/team 63 ·
> platform/workspace 4 · platform/sessions 2 · erp/ai 31 · i18n 22 ·
> packages/db 35. Local Postgres verified online at both ends of the
> run (it had been reaped mid-battery once; that run was discarded and
> re-run, not patched). Fixtures swept to zero tenants.
>
> **LIVE verification owed (whoever first has a browser on the domain):**
> 1. `/console/builder/pages/new` shows the AI section — expect the
>    `ai-generate-unavailable` notice, NOT the panel: production has no
>    `AiProvider` row, so the generate route answers 501
>    `NO_AI_PROVIDER` and **zero API spend is possible** until a key is
>    deliberately configured at `/console/erp/ai`. No real generation
>    was attempted anywhere — the suites exercise a local stub.
> 2. Create a page titled Arabic + digit (e.g. «ساعة برو 0») leaving the
>    address blank — expect the refusal message asking for an address
>    with at least one letter, NOT a silent page at `/0`.
> 3. Which real page carried the digit slug historically, and the
>    already-distributed `/0` links decision (redirect slice vs
>    re-pointing ads) — NEXT_STEPS §LB.54.
> 4. Still owed from the afternoon: warm PSI after-numbers for
>    LB.51–LB.53 (the API quota answered 429 all session, ~220 attempts).
>
> ### ✔ LB.51 + LB.52 + LB.53 ARE DEPLOYED — 16 Aug 2026 (afternoon): the TTFB census, the gallery-warming trade, the price contrast
>
> **`origin/main` is `d915c77`** (`831c48d..d915c77`, six commits — five
> feature commits fast-forwarded from `claude/perf-ttfb-images-2otrah`
> plus that branch's records commit — **no migration**: the range's only
> schema diff is the `relationJoins` generator preview flag, re-verified
> before the push). **Rollback point: `831c48d`.** Pushed 13:28 UTC.
>
> **What WAS verified, honestly.** The deploy-session environment could
> not reach production (egress 403 on `selliora1.com`/`onrender.com` —
> the same policy that boxed in the build session), and the PageSpeed
> API's shared-IP anonymous quota answered 429 on every attempt, before
> and after the push. So this deploy's verification is: **all nine suites
> green at recorded counts on the exact deployed tree** (storefront 76 ·
> builder-sections 74 · tracking 15 · builder-api 42 · console-shell 20 ·
> hardening 13 · platform/domains 14 · platform/team 63 · packages/db
> 35), in a harness built from scratch in that container (local Postgres
> 16, both databases, RLS roles verified NOBYPASSRLS, reference seed, the
> standalone production build — the same artifact Render runs). Suite
> reds along the way were harness knobs the code documents
> (`CHECKOUT_RATE_LIMIT`, the tracking stub bases), not regressions.
>
> **What is OWED, live (first session that can reach PSI or the page):**
> warm PSI runs on `selliora1.com/dedima` — expect image-delivery
> ~226KiB → ~113KiB (ONE deliberate forward warm remains), **accessibility
> 100** (this marker only exists on the new build — it doubles as the
> deploy-liveness check), `server-response-time` shedding ≈12 × the
> Render↔Neon RTT; judge WARM runs only (a deploy wipes the
> image-optimizer cache — LB.48's discovery). Plus the LB.35b page-subset
> behaviour re-checked live once (tracking resolution moved into the
> page's own transaction — same functions, new call path) and one checkout
> end to end. The pre-push baseline of record is the LB.48–50 block below
> (same build, same morning). The three hosting-layer TTFB questions
> (Render spin-down, Neon scale-to-zero, region pairing) remain the
> user's — NEXT_STEPS §LB.51.
>
> ### ✔ LB.48 + LB.49 + LB.50 ARE DEPLOYED — 16 Aug 2026: the perf trio
>
> **`origin/main` is `1067984`** (`cf5c554..1067984`, three commits, **no
> migration**). **Rollback point: `cf5c554`.** Live 2m48s after the push.
> Markers all PUBLIC on `selliora1.com/dedima`, baselines captured BEFORE:
>
> | Marker | Before | After |
> |---|---|---|
> | stylesheet links / inline `<style>` (LB.50) | 2 / 0 | **0 / 1** |
> | gallery CSS-fade div + framer `AnimatePresence` in served chunks (LB.49) | 0 / present | **1 / ZERO across every chunk** |
> | `href="/__domain__"` brand link (LB.48) | 1 | **0** (brand links `/`) |
>
> **Live interactions verified in a real browser on the domain:** the
> gallery neighbours' full-size images fetched with ZERO interaction
> (lookahead working), the description image warmed post-load, and a
> thumbnail click swapped the hero within 350ms from cache.
>
> **The Lighthouse story, honestly:** TBT 1,380 → **520–850ms** and SI 2.8
> → **2.4–2.5s** across warm runs (the framer + inlineCss wins are real);
> perf 68–77 vs 69 before, LCP 3.3–3.8s vs 3.0 — LCP on this page is
> dominated by the Render dyno's TTFB (0.9–1.8s between runs), not by
> anything the template does.
>
> **⚠ OPERATIONAL DISCOVERY, record-worthy: a deploy WIPES the
> image-optimizer cache.** The first Lighthouse run after this deploy
> scored **47 with LCP 10.6s — Load Time 8.8s on the hero** — because
> every `/_next/image` variant re-transforms cold on the new container
> (sharp over an 882KB source on a shared CPU), and warm reruns
> immediately returned to 77/3.3s. **This is almost certainly what the
> user's original PSI report (66/6.5s/10.2s) measured** — PSI runs once,
> often shortly after a deploy. Judge production perf only on WARM runs,
> and consider warming the real store's hero variants after each deploy.
>
> Regression sweep intact: absolute canonical + og:image on the domain ·
> bare robots sitemap · platform host untouched · wilayas-404 `no-store` ·
> root 307 · health green.
>
> ### ✔ LB.47 IS DEPLOYED — 16 Aug 2026: metadata URLs are absolute, og:image stops naming localhost
>
> **`origin/main` is `933f95b`** (`9acaf00..933f95b`, one commit, **no
> migration**). **Rollback point: `9acaf00`.** Live 2m49s after the push.
> All markers PUBLIC, baselines captured on the REAL page BEFORE pushing:
>
> | Marker on `selliora1.com/dedima` | Before | After |
> |---|---|---|
> | canonical | relative `/dedima` (PSI: invalid) | **`https://selliora1.com/dedima`** |
> | `og:image` | **`http://localhost:10000/uploads/...`** (imageless social previews since LB.37) | **`https://selliora1.com/uploads/...`**; twitter:image absolute too |
> | `localhost:10000` refs in served HTML | **4** | **0** |
>
> The platform host flipped identically (`https://landingos.onrender.com/bebezzouar/dedima`
> canonical, zero localhost). **Regression sweep intact:** landing markers on
> dedima and robe · bare robots sitemap + sitemap locs on the custom domain ·
> console `noindex` · root 307 · wilayas-404 `no-store` · health green. No
> fixture was needed anywhere.
>
> **The same slice's investigation, recorded in CHANGELOG §LB.47:** the PSI
> 66/6.5s/10.2s report on dedima is the harness, not a regression — same
> page, controlled method: dedima 69/LCP 3.0s ≈ robe 69/3.6s, LB.44 intact,
> TTFB equal across hosts. Real residuals: the JS-diet backlog (§5.4) and
> `force-dynamic` TTFB (LB.14a.2). Meta description: mechanism complete,
> dedima's three source fields all null — merchant data.
>
> ### ✔ LB.46 IS DEPLOYED — 16 Aug 2026: View and Copy Link speak the tenant's domain
>
> **`origin/main` is `da971fb`** (`a8f871e..da971fb`, one commit, **no
> migration**). **Rollback point: `a8f871e`.** Live 2m28s after the push.
> The marker is AUTHED, so two throwaway prod fixtures carried it, baselines
> captured BEFORE pushing:
>
> | Fixture | Before | After |
> |---|---|---|
> | W — verified PRIMARY fake domain, published page | View href = platform path, domain href **0** | View href = **`https://<domain>/marker-page`**, platform href **0**; the editor's payload carries the same URL as `publicPath` |
> | N — no domain, published page | platform path | **platform path, unchanged**, zero domain leakage |
>
> **Regression sweep intact:** `selliora1.com/robe` still the landing page ·
> its robots still names the bare sitemap · platform `/bebezzouar/robe`
> landing page · root 307 · wilayas-404 `no-store` · health green. Both
> fixtures swept to zero remnants across all six row kinds; the three real
> tenants and the one real domain row (`selliora1.com`, primary) untouched.
>
> The real store's console now shows View → `https://selliora1.com/robe`
> and Copy Link copies the same — the user can see it directly.
>
> ### ✔ LB.45 IS DEPLOYED — 16 Aug 2026: the first custom domain works end to end
>
> **`origin/main` is `0aa0eae`** (`cc87b0b..0aa0eae`, one commit, **no
> migration** — no schema path in the range). **Rollback point: `cc87b0b`.**
> Live 2m28s after the push. Baselines captured on the REAL custom domain
> BEFORE pushing — the first deploy verifiable on a merchant's own hostname:
>
> | Marker on `selliora1.com` | Before | After |
> |---|---|---|
> | `/robe` | store-home markup, `landing-fade-up` **0** | **the landing page** — `landing-fade-up` 1, canonical `/robe`, title `robe · selliora16`, order form (inputs + wilaya select + submit) |
> | `/category/watches` | **404** | **200** (empty listing — correct: `robe.categoryId` is null; the merchant never assigned it. Clickable cards are pinned by the suite's fixture test, and the HOME's card links `/robe`) |
> | `/` | **307 → `/bebezzouar`** | **200**, home, 1 bare `/robe` card link, 0 platform-shaped links |
> | `robots.txt` Sitemap | `…/bebezzouar/sitemap.xml` | **`https://selliora1.com/sitemap.xml`** |
> | `/sitemap.xml` | (would 404) | **200**, bare absolute `<loc>`s |
>
> **Platform-host regression sweep after, all nine intact:** `/bebezzouar/robe`
> still the landing page · bare `/robe` still 404 · root 307 → console ·
> platform robots zero Sitemap lines + console Disallow · wilayas-404
> `no-store` · console login 200 + `noindex` · the platform sitemap still
> emits the PREFIXED shape (`storefrontHref` per host, as designed) · a
> forged `X-Forwarded-Host` still cannot put a sitemap on the platform
> robots · health green.
>
> No fixture was needed on production — every marker is public on the real
> domain. (A local `manual-cd.test` fixture domain in `neondb` was created
> and removed during diagnosis.)
>
> ### ✔ LB.42 + LB.43 + LB.44 ARE DEPLOYED — 15 Aug 2026 (evening)
>
> **`origin/main` is `4742554`** (`3fc1ade..4742554`, five commits: LB.42 the
> write-panel i18n + its record, the LB.11-closure record, LB.43
> `event_source_url`, LB.44 the storefront LCP fix — **no migration**, proven
> by `migrate diff` against `landingos_prod` returning *"This is an empty
> migration."* before the push). **Rollback point: `3fc1ade`.** Live 2m08s
> after the push.
>
> **LB.44, verified on the REAL public page `/bebezzouar/robe`, baseline
> captured BEFORE pushing:**
>
> | Marker | Before | After |
> |---|---|---|
> | `style="opacity:0"` wrappers in served HTML | **2** | **0** |
> | `<link rel="preload" as="image">` | **2** (hero + competing description image) | **1** (hero only) |
> | `fetchpriority="high"` | **0** | **2** (preload + img) |
> | `landing-fade-up` | **0** | **1** |
>
> **The real before/after Lighthouse run (same page, same machine, same
> method):** performance **50 → 75**, LCP **5.8s → 3.4s**, TBT **1,770 →
> 460ms** — and the phase the fix targeted, **Render Delay: 2,479ms (43%) →
> 34ms (1%)**. What remains of LCP is TTFB (1.5s on this run — the
> `force-dynamic` + Render dyno problem LB.14a.2 owns) and simulated network
> Load Time; both documented open items, not regressions.
>
> **LB.42, verified with a throwaway prod fixture (session cookie +
> `locale=fr`) on `/console/settings/integrations`:** `Signing secret` 1→**0**,
> `Confirmer la suppression` 0→**4**, `Envoyer un test` 0→**2**, `Libellé`
> 5→**10**, `Send test` 0 throughout; **`Pixel ID` ×1 and `Conversions API
> access token` ×1 REMAIN, deliberately** (Meta's own dashboard terms). A bare
> `Label` grep is the WRONG check — it counts camelCase prop names
> (`pendingLabel`) in the RSC flight payload, which grew BECAUSE the panels
> now take words as props. Grep visible strings, not substrings.
>
> **LB.43 has no public marker by design** — pinned by the tracking suite's
> four stub assertions; its live proof arrives with the next real order's
> event in Meta showing `event_source_url`.
>
> **Regression sweep after, all intact:** health green · wilayas-404
> `no-store` (LB.14a) · pixel config `no-store` · robots.txt Disallow
> console/api with zero Sitemap lines (LB.40) · `/bebezzouar/sitemap.xml` 200
> xml, 3 URLs (LB.39) · root 307 → console · console `noindex` + storefront
> `robe · selliora16` with `index, follow` (LB.37) · LB.41's fr settings
> screens (`Nom de la boutique` ×3, zero `Store name`, `Géré par` intact).
>
> Cleanup: fixture swept to **zero remnants** (sessions, membership,
> subscription cascaded with the tenant; user deleted separately), the three
> real tenants (`bebezzouar`, `alaa`, `union`) untouched, health green.
>
> **Same session, before the deploy: LB.11 closed and the image pipeline
> confirmed.** The user's real pixel + CAPI token on `bebezzouar` delivered
> Purchase ×2 / Lead ×2 to Meta (CHANGELOG §LB.11). The upload pipeline was
> measured end-to-end: a 13.9MB file refused with `FILE_TOO_LARGE` BEFORE any
> processing, a 3000×3000 upload stored at exactly 2000×2000 (q82, original
> format kept for alpha), gallery and description images share the one
> `storeImage` + serve-time `/_next/image` WebP path — **no code change was
> needed.** One user-side action remains open: the pixel's **Traffic
> Permissions allow-list blocks `landingos.onrender.com`**, so browser pixel
> events are dropped on every device (Meta's own console warning names it);
> the user must allow the domain in Events Manager.
>
> ### ✔ LB.41 IS DEPLOYED — 14 Aug 2026
>
> **`origin/main` is `c3b1917`** (`ce883f1..c3b1917`, three commits — the
> locale fix plus its two doc records, **no migration**). Live 2m50s after the
> push. Baseline captured on a throwaway production fixture BEFORE pushing,
> using a FRENCH session against an Arabic-default tenant:
>
> | Marker | Before | After |
> |---|---|---|
> | `Store name` (English leaking onto a French account) | **1** | **0** |
> | `Nom de la boutique` | **0** | **1** |
> | integrations header `Managed by` → `Géré par` | **0** | **1** |
>
> All three locales verified on the live screens: fr *Nom de la boutique /
> Enregistrer*, ar *اسم المتجر / حفظ*, en unchanged; integrations headings and
> status cells translated in fr and ar.
>
> **One `Managed by` remains in the served HTML and it is EXPECTED** — the
> `<th>` is now `Géré par`; the leftover is the `<label>` inside the create
> panel (`components/console/platform/tracking-write.tsx`), one of the six
> strings §LB.41 records as deliberately not fixed. Check the `<th>`, not a
> bare grep, before concluding the deploy missed something.
>
> **Regression sweep after:** health green · LB.40's robots.txt unchanged ·
> LB.14a's wilayas `no-store` · LB.37's console `noindex` · root 307 ·
> `/console/settings/store` and `/console/settings/integrations` both 200 with
> the form still rendering · `/console`, builder pages, team, profile and
> domains all 200. Fixture swept with `deleteTenant` (3 rows, 2 passes); the
> three real tenants untouched.
>
> ### ✔ LB.40 IS DEPLOYED — 14 Aug 2026
>
> **`origin/main` is `0286f99`** (`c89b19b..0286f99`, two commits, **no
> migration**). Live 2m45s after the push. Baseline captured on a throwaway
> production fixture BEFORE pushing:
>
> | Marker | Before | After |
> |---|---|---|
> | `Googlebot` in `/robots.txt` | **1** (the old static file) | **0** |
> | `Bingbot` / `Twitterbot` / `facebookexternalhit` | present | **0** |
> | `Disallow: /console/` | **0** | **1** |
> | `Disallow: /api/` | **0** | **1** |
> | `Sitemap:` on the platform host | absent | **absent** (correct — naming one would be the tenant roster) |
>
> A forged `X-Forwarded-Host` was re-checked against production and still adds
> no `Sitemap` line. **The custom-domain branch could NOT be exercised in
> production and that is expected, not a gap:** Render answers 403 at the edge
> for any hostname not configured on the service, so a verified custom domain
> cannot reach the app at all yet (LB.14c). It is covered by tests locally,
> both the verified and the unverified case.
>
> **Full regression sweep after the deploy, all intact:** health green on four
> checks · LB.14a's five cache paths unchanged (`no-store` on the quote and
> thank-you, `max-age=60` on the public page, console and root untouched) ·
> LB.37's console `noindex` and a storefront serving `index, follow` with the
> merchant's own `<title>` · LB.39's sitemap listing home + visible category +
> published page · LB.38's Delete control offered on the order-free page ·
> LB.35b's `tracking-mode-all` present in the editor.
>
> ### ✔ LB.35b IS DEPLOYED — 13 Aug 2026 (late night)
>
> **`origin/main` is `407854a`** (`2c75c3c..407854a`, two commits, **no
> migration**). Live 2m30s after the push. Baseline captured on a throwaway
> production fixture BEFORE pushing:
>
> | Marker | Before | After |
> |---|---|---|
> | `tracking-mode-all` in the editor | **0** | **1** |
> | `tracking-mode-choose` | **0** | **1** |
> | Integrations description | *"Tracking pixels and webhooks."* | *"Which of your tracking pixels report this page."* |
>
> **Then driven for real in the production editor**, not just read out of the
> markup: switched to "choose" (both active pixels arrived pre-ticked, the
> inactive one listed and marked `inactif`), unticked TikTok Oran, saved. The
> production database stored `["<Compte Alger id>"]`, and **the production
> storefront then served that pixel and not the other** — the inactive one
> stayed out throughout, since the resolver filters `isActive` first.
>
> **One thing checked because it looked wrong and was not.** The Arabic phrase
> "the whole workspace" still appears after the deploy. It is NOT the deleted
> signpost — `integrationsBody` is gone from the payload entirely. The match is
> `settings.integrationsHint`, a different key on the settings screen, which
> should stay. Worth knowing before someone greps for it and concludes the
> deletion failed.
>
> Cleanup: `deleteTenant` swept 6 rows in 2 passes, fixture user removed
> separately, both real tenants untouched, storefront and sitemap now 404.
> Health green; LB.14a's wilayas marker, LB.37's console `noindex` and LB.39's
> sitemap route all re-checked and intact.
>
> ### ✔ LB.38 + LB.39 ARE DEPLOYED — 13 Aug 2026 (late night)
>
> **`origin/main` is `964755b`** (`2f009aa..964755b`, four commits, **no
> migration** — nothing under `packages/db/prisma` in the range). Live 3m10s
> after the push. Three baselines were captured on a throwaway fixture BEFORE
> pushing, and all three flipped:
>
> | Marker | Before | After |
> |---|---|---|
> | `/{tenant}/sitemap.xml` | **404** (no route) | **200** `application/xml`, 4 URLs |
> | `page-delete` in the pages list | **0** | **3** — the three order-free rows |
> | `HAS_ORDERS` in the error map | **unmapped** | **mapped** |
>
> **LB.39 on production:** absolute `https://` URLs on the real host; home,
> visible category and published pages listed; **hidden-cat, secret-draft,
> retired-item, the `published:true`+`status:DRAFT` half-state, and thank-you
> all absent**; `Cache-Control: private, max-age=60, must-revalidate`
> inherited from LB.14a's rule exactly as the route's comment says it should
> be; unknown tenant 404.
>
> **LB.38 on production, per row:** Half State (0 orders) delete YES · Secret
> Draft (0) YES · **BBB Has Orders (1) delete NO, archive YES** · AAA Never
> Sold (0) YES. Then exercised both paths for real: `DELETE` on the order-free
> page **succeeded and removed it from the DATABASE** (state afterwards lists
> four pages, none of them it — not an archived fifth), and `DELETE` on the
> page with an order **refused 409 `HAS_ORDERS`** naming Archive.
>
> **The two slices agree with each other, which is the check worth keeping:**
> the sitemap re-fetched straight after the delete had dropped that page,
> because both read the same publication predicate rather than two copies of
> it.
>
> Cleanup: `deleteTenant` swept 9 rows in 2 passes, fixture user removed
> separately, 0 landing pages left, both real tenants untouched, storefront
> and its sitemap now 404. Health green; LB.14a's wilayas marker and LB.37's
> console `noindex` both re-checked and intact.
>
> ### ✔ LB.37 IS DEPLOYED TOO — 13 Aug 2026 (late night)
>
> **`origin/main` is `ab24466`.** The storefront `<head>` fix shipped and was
> confirmed on the SAME throwaway fixture measured before and after the push —
> the cleanest form of this check, because the only variable is the build.
>
> | Page | Before | After |
> |---|---|---|
> | store home | *"LandingOS — Internal tool…"* · `noindex, nofollow` | **"Boutique Nour Élégance"** · `index, follow` · canonical |
> | product | *"Montre en cuir · LandingOS"* · `index, follow` | **"Montre en cuir · Boutique Nour Élégance"** · `index, follow` |
> | category | *"LandingOS — Internal tool…"* · `noindex, nofollow` | **"Montres · Boutique Nour Élégance"** · `index, follow` · canonical |
> | thank-you | platform tagline · `noindex` (inherited) | store name · **`noindex` (declared)** |
> | `/console/login` | platform tagline · `noindex` | **unchanged** |
>
> **The console row is the one that matters most.** It is unchanged, which is
> what proves the fix was applied at the storefront layer rather than by
> weakening the root's fail-closed default — the failure mode a `robots` fix
> invites. Live 2m50s after the push. No migration.
>
> LB.14a's cache markers were re-checked afterwards and are all intact, health
> stayed green, and the fixture was swept with `deleteTenant` (4 rows, 2
> passes; both real tenants untouched). A checkout against that fixture
> correctly answered `UNDELIVERABLE` — it had no delivery prices, and
> "an unpriced wilaya is undeliverable, not free" is a pinned rule.
>
> ### ✔ EVERYTHING BEFORE IT IS DEPLOYED — 13 Aug 2026 (late night)
>
> **`origin/main` is `d6a56b1` and that is what production serves.** The range
> that had been held back, `bd6d664..d6a56b1`, was pushed and verified live;
> the details are in the deploy record below and in CHANGELOG's top entry.
> **No migration pending**, RLS **49/49**.
>
> **`d6a56b1` is the APPLICATION TREE production serves.** This deploy's own
> record commits were pushed on top of it afterwards, so `origin/main`'s head
> is a documentation commit, not the app tree — the two are different things
> and this file has now been wrong about it three times by trying to pin a
> hash. **The invariant, which does not go stale:**
> `git diff origin/main master -- apps packages` returns **empty**, and the
> last commit that changed anything under `apps/` or `packages/` is the
> deployed app tree. Derive both; do not trust a hash typed here.
>
> Pushing docs does trigger a Render rebuild. It was done deliberately and
> watched: 18 checks over 6 minutes, **zero blips** — health green and every
> cache marker intact throughout, which is what a byte-identical app tree
> should look like.
>
> ### ✔ LB.35's MIGRATION WAS APPLIED FIRST — 13 Aug 2026 (night)
>
> **The database and the code moved separately, on purpose** — the column went
> first, alone, and the app code followed in the deploy below. The user
> approved each as its own action.
>
> **Applied to `landingos_prod`:**
>
> ```sql
> ALTER TABLE "LandingPage" ADD COLUMN "trackingIntegrationIds" JSONB;
> ```
>
> **How, in the LB.20 order — and the order is what made it safe:**
> 1. `prisma migrate diff --from-url <prod owner> --to-schema-datamodel` FIRST.
>    It rendered exactly that one statement and nothing else, which is also how
>    we know no other drift had accumulated between the schema and production.
> 2. `prisma db push`, with `Datasource "db": PostgreSQL database
>    "landingos_prod"` read back out of the push's own output — the target is
>    confirmed, never assumed.
> 3. Read back afterwards: `jsonb`, `is_nullable = YES`; the one existing
>    `LandingPage` row holds NULL, which MEANS "fire all of the tenant's active
>    integrations" — what every page did before the column existed.
> 4. `migrate diff` again → *"This is an empty migration."*
>
> **No `apply-rls` run, and the numbers are the evidence:** 49 tables with
> policies, 49 with `relrowsecurity`, before and after. No table was added.
> (That is the one way this differed from LB.20, which moved 48→49.)
>
> Overrides were shell-env only; `packages/db/.env` still names `neondb`. The
> read-only verification script was deleted after use. Health stayed green
> throughout.
>
> ### ✔ THAT RANGE IS NOW DEPLOYED — and two things the old note got wrong
>
> **`origin/main` is `d6a56b1`.** The range was `bd6d664..d6a56b1`:
>
> | Range | What |
> |---|---|
> | `bd6d664..790e4ae` | **LB.31–LB.36** (the six-slice range) + its merge record |
> | `790e4ae..ca1e9b3` | **LB.15** money inputs, **LB.14a** storefront caching, **LB.14b** the duplicate-completeness fix, **LB.14c** the domain-refusal messages, the dev-tenant sweep record, and the deploy/migration records for all of it |
> | `ca1e9b3..d6a56b1` | two documentation commits written after the count below was made |
>
> **CORRECTION 1 — it was EIGHTEEN commits, not sixteen.** This document said
> sixteen and named `ca1e9b3` as master's head; two more doc commits landed
> afterwards. A count written into a handoff goes stale the moment the next
> commit lands — **verify `git rev-parse master` against `origin/main`, never
> trust a number written here.**
>
> **CORRECTION 2 — the range DOES touch `packages/db/prisma`.** This document
> said "nothing in `790e4ae..ca1e9b3` touches `packages/db/prisma` at all",
> which is true of that sub-range but NOT of the full range: `a234d48` (LB.35)
> changes `schema/builder.prisma`. The conclusion still held, but only because
> the column was already applied — and **file paths are the wrong check
> anyway.** The check that settles it is drift:
> `prisma migrate diff --from-url <prod> --to-schema-datamodel` → **"This is
> an empty migration."** Run that, not a `git diff --name-only`.
>
> **NO MIGRATION REMAINS.** RLS **49/49**, verified before and after.
>
> **The marker that confirmed this deploy, kept because it needs no fixture.**
> LB.14a sets `NEVER_CACHE` on the wilayas route's **404** branch, so
> `curl -D - https://landingos.onrender.com/api/storefront/<anything>/wilayas`
> is a complete unauthenticated test of the new code with no tenant, no login
> and no production data: **no header at all** before, `private, no-store,
> max-age=0, must-revalidate` after. It went live 2m38s after the push.
> *Rule reinforced: the best marker is one whose baseline you captured BEFORE
> pushing — take it first, every time.*
>
> ### One local trap this uncovered
>
> `npm run builder:build` regenerates the APP's Prisma client through its own
> prebuild but **not** `packages/db/prisma/client` — a second generated client
> the storefront path uses. After the LB.35 merge it still had no
> `trackingIntegrationIds`, and every published-page render 500'd with
> `PrismaClientValidationError`, showing up as one unrelated-looking red test.
> **After any schema change run `npm run generate --workspace @landingos/db`
> as well.**

- **Deployed commit: `d6a56b1`** (13 Aug 2026, late night, user-approved —
  the range `bd6d664..d6a56b1`, eighteen commits: **LB.31** storefront
  branding, **LB.32** the editor's sticky-header offset, **LB.33** checkout
  field labels, **LB.34** archive/restore, **LB.35** per-page pixel selection,
  **LB.36** the brand scoping note, **LB.15** money inputs, **LB.14a**
  storefront caching, **LB.14b** duplicate completeness, **LB.14c** the
  domain-refusal messages, plus the sweep and record commits).
  **Rollback point: `bd6d6643eab892ad0619fe861eb0a86a48dbdbfb`.**
  **No migration** — proven by `migrate diff` returning an empty migration
  against `landingos_prod`, not by inspecting changed paths (see the
  correction above). Fast-forward, no rebase, no conflicts.
- **Confirmed by a definitive PUBLIC marker that needs no production data:**
  the wilayas 404 `Cache-Control` flip described above, baseline captured
  before the push. Four further header paths moved exactly as
  `next.config.ts` intends — including `/<tenant>/thank-you` answering
  `no-store` rather than the broad rule's `max-age=60`, and the bare root `/`
  keeping the framework default, which are the two traps LB.14a's own commit
  message says it fixed. `/console/*` and `/_next/static` unchanged.
- **Live verification (13 Aug, late night), throwaway tenant
  `lb-dep-check-msrk9u03` on the real domain** — store "Boutique Nour
  Élégance", published page at **2990.50 DZD**, Adrar page-level override
  500/300, an explicit ONE-integration subset against two active
  integrations. **LB.15:** zero `type="number"` across all 34 editor inputs;
  **two ArrowUp presses left 2990.50 unchanged** (the defect stored 2992);
  French `2990,75` previewed `DA 2,990.75`, saved, read back as Decimal
  **2990.75**; an ambiguous value refused, not guessed. **LB.14b:** the copy
  made through the real route carries BOTH `deliveryPrices` and the
  `trackingIntegrationIds` subset. **LB.31:** header and footer name the
  merchant and link to its own root; zero platform strings in the body.
  **LB.32:** header band `[0,56]` at every scroll position, anchored scroll
  lands a card at **96px, 40px clearance** (was −24px). **LB.33:** labels
  wire to stable ids, not ids derived from Arabic text. **LB.34:** archiving
  404s the storefront and the checkout refuses it, **while the order already
  sold survived** (2990.5 + 500 = 3490.5); restore lands on DRAFT.
  **Checkout end-to-end:** a REAL production order totalled **3490.5**,
  priced server-side. **Cleanup with `deleteTenant`:** 12 rows in 2 passes as
  the RLS-scoped `landingos_app` role, fixture user removed separately, every
  scoped count read back **0**, both real tenants untouched, health green.
- **A PRE-EXISTING issue found during this deploy — since FIXED as LB.37,
  which is NOT yet deployed.** A storefront page's `<title>` read
  `<page> · LandingOS` and the storefront inherited the root layout's
  `robots: { index: false, follow: false }` — byte-identical in `bd6d664` and
  `d6a56b1`, so not a regression and outside LB.31's SiteNav/SiteFooter scope.
  **The note first written here was wrong in one way worth keeping:** it
  implied the product page was noindexed. It was not — it had set
  `index: true` since it was written. The pages actually excluded from search
  were the store HOME and every CATEGORY. The claim came from reading the root
  layout and inferring inheritance instead of reading the response, which is
  LB.14a's rule a second time. Fixed in `fcbd1e5` (see CHANGELOG §LB.37).
- *(historical — the state this deploy replaced)* **Deployed commit:
  `4f1b599`** (13 Aug 2026, night, user-approved —
  **LB.30**: the store home, category and thank-you pages wear the store's
  theme instead of the visitor's dark mode; the thank-you inherits the theme
  of the landing page its order came from). **Rollback point: `0f6d743`**
  (the state this deploy replaced). **No migration.** The commit is
  `e940f06` REBASED onto `0f6d743`: the worktree branch and `master` had
  diverged by one commit each (the LB.27–29 deploy-record landed after the
  branch was cut), so the predicted fast-forward was impossible — stopped
  and reported per instruction, then rebased on approval. The conflicts
  were confined to the three shared handoff docs (both sides kept); the
  four code/test files merged clean, so the app tree is byte-identical to
  the one verified locally (storefront 36/36, live-checked both ways).
- **Confirmed by a definitive PUBLIC content marker** — applying the rule
  the last deploy taught (one method, on a page that contains the changed
  code): a real tenant's public store home flipped from no
  `data-landing-theme` in its HTML (baseline read before the push) to
  serving the scope div with `background-color:#FAF9F6`,
  `--background:#FAF9F6` and `color-scheme:light` inline — markup only
  LB.30's code emits on a store home, checked with a single method
  end-to-end. No authed probe was needed: the changed pages are public.
- **Live verification (13 Aug, night), throwaway tenant `lb30-check-*` on
  the real domain:** fixtures created by prod-DB script (subscription +
  a `#141414` "Merchant Night" theme + a themed and an unthemed published
  page + category + Adrar delivery 500/300), then **two REAL orders
  through the production checkout API** (each priced server-side
  **3,400** = 2,900 + 500). Under an emulated dark-OS visitor at 375px:
  the themed order's thank-you wears the MERCHANT's theme
  (`data-landing-theme` = the theme row's id, canvas `rgb(20,20,20)`,
  text `#FAFAFA`) — inherited, not bled; store home and category hold
  `#FAF9F6` with the default scope; the unthemed order's thank-you falls
  back to the default cleanly; the landing page itself still carries
  exactly ONE scope (LB.26 intact), and it visually matches the thank-you
  its checkout lands on. **Cleanup with `deleteTenant`:** 6 rows in 2
  passes (the orders and their status history cascaded with their pages),
  tenant row gone, every scoped count read back **0**.
- *(historical — the 13 Aug morning state this deploy replaced)*
  **Deployed commit: `08e386d`** (13 Aug 2026, user-approved — the range
  `e3939e9..08e386d`: the 12-Aug deploy record commit plus **LB.27** the
  tenant-deletion sweep, **LB.28** the `rtl:` correction, **LB.29** the Sheet
  logical close edge). **Rollback point:
  `e3939e98e6de58ebfada4a9bb38f9764fe1a4031`.** **No migration** — verified
  before pushing that nothing in the batch touches `packages/db/prisma`.
- **How this deploy was confirmed, and the trap it re-taught.** An unauthed
  chunk-fingerprint marker was USELESS here and briefly gave a false
  positive (two different hashing methods compared against each other).
  Recomputed consistently it never changed — correctly, because none of
  these commits touch code reachable from the login page, so its
  content-hashed chunks are byte-identical. Same shape as `90f3d43` in §5.
  **Build identity was proven by CONTENT on an authed page instead:** the
  editor's back arrow carries `rtl:-scale-x-100` and the Sheet close button
  `top-4 end-4`, classes no earlier build emits. *Rule: one method per
  marker, and pick a page that contains the changed code.*
- **Live verification (13 Aug), throwaway tenant on the real domain:** Arabic
  back arrow computes `scale: -1 1`; drawer close button at x 17–33 (inline
  end) at 375 px; checkout end-to-end **3,400** = 2,900 + 500 quoted and
  charged; merged Finances screen (المالية) carries calculator + history +
  charge list + add panel with `/console/erp/finance` 404; orders, products,
  clients 200; health green. **Fixture removed with `deleteTenant` itself** —
  9 product-domain rows swept in 2 passes, zero rows behind, its first real
  production use.
- *(resolved the same night)* The "**⚠ NOT deployed: LB.30**" warning that
  stood here is CLOSED — the user approved the merge with the branch
  situation in view, `e940f06` was rebased onto `0f6d743` as `4f1b599` and
  deployed; see the current-state bullets above. The near-black thank-you
  measured on production that morning is the exact page verified themed
  that night.
- *(historical — the 12 Aug state this deploy replaced)* **Deployed commit:**
  `e3939e9` (12 Aug 2026, evening — the full local range
  `b767928..e3939e9`, 20 commits: LB.13 editor i18n, LB.16–LB.22 the feature
  pass incl. per-product delivery pricing, LB.25 the Finances/Calculator
  merge, LB.26 the storefront theme-bleed fix). **The commit REPLACED was
  `b7679284bfd71ea666a5f3d13973a9b769ba828f`** — the rollback point if one is
  ever needed (a rollback past it also needs the older apply-rls, per the
  §5 coupling note).
- **The LB.20 migration WAS APPLIED to production first, in order:** the DDL
  was previewed with `prisma migrate diff` against `landingos_prod` (exactly
  the one `LandingDeliveryPrice` table, no other drift), pushed via the owner
  role on the direct endpoint (`Datasource … "landingos_prod"` confirmed in
  the push output), then `apply-rls` — **49/49 on all four checks** (was
  48/48) — and the table confirmed present with **0 rows** before the app
  push. The env overrides were shell-only; `packages/db/.env` still points at
  `neondb`.
- **Deploy verified from outside, then in a real browser** (12 Aug): the
  unauthed marker `/console/erp/finance` flipped 307-to-login → **404**
  (LB.25 deleted the page; only the new build answers that) with
  `/console/erp/calculator` still 307; health green
  (`database ok · 58 wilayas · isolation rls · uploads r2`). Then a
  throwaway tenant (`dv-aug12-check`) driven through the REAL journey on the
  live domain: signup → page published → tenant delivery price (Adrar
  500/300) → checkout **3,400** (2,900 + the tenant default) → a per-page
  override of 900 set in the editor's Shipping section → quote **3,800** =
  charge **3,800** on the stored order (D-LB.20.1 live in production) → the
  LB.26 check with an emulated dark-OS visitor (page holds its theme;
  `html.dark` stamped and ignored inside the scope) → the merged Finances
  screen 200 with history + charge list, orders present, category control on
  products, client-detail breadcrumb. **All fixtures deleted after**,
  including an orphan sweep (see the finding below).
- **Finding from the cleanup, worth its own slice:** `tenant.delete` cascades
  platform rows but NOT product-domain rows — they carry `tenantId` as an
  RLS-scoped column, not an FK to Tenant — so deleting the throwaway tenant
  left its LandingPage/SalesOrder/Client/… rows orphaned until swept by
  tenantId across all 49 scoped tables. Any future tenant-deletion feature
  (or test cleanup) must do the same sweep; the dev harness's
  `tenant.deleteMany` has been leaving the same orphans in `neondb`.
- *(historical — the 10 Aug state this deploy replaced)* Deployed commit
  `86a4e90`, verified by the domains-screen marker flips; the
  `tenant_isolation_verified` policy applied to `landingos_prod` (48/48) and
  proven both ways with a throwaway tenant, fixture deleted after.
- **Production URL:** `https://landingos.onrender.com` (Render, Docker,
  auto-deploys from `origin/main`). The bare domain root 307-redirects to
  `/console`.
- **Health** (fresh curl, 9 Aug 18:57 UTC):
  `{"database":"ok","referenceData":"58 wilayas","isolation":"rls","uploads":"r2"}`
  — all four checks green. `isolation: "rls"` means the runtime role is
  RLS-scoped; the entrypoint additionally REFUSES to boot on a bypassing role.
- **Mobile language switcher:** deployed and verified — the `locale-mobile`
  control was confirmed in the authed production shell HTML, and the full
  behavior (drawer switcher visible at 360px, dropdown-only switch ar↔fr with
  correct RTL/LTR both ways, desktop header switcher unchanged) was verified
  in the browser against the exact build that was then deployed.
- **Mobile bulk-actions bar:** deployed — the `md:sticky` class confirmed in
  production's served orders HTML. Behavior (static + scrolls away at 360px
  in LTR and RTL; still pinned at 64px on desktop) verified in the browser
  against the same build locally.
- **Stale-tenant/session fixes:** deployed in the same commit (they compile
  into the same bundle the marker proves). Covered by three regression tests
  that ran green against this build (console-shell ×2, team ×1).

## 2. RECENT COMMITS / DEPLOYMENTS (all on `main`, all deployed, oldest first)

> **Everything in this table IS deployed, and as of 13 Aug 2026 (late night)
> nothing is waiting.** `origin/main` = local `master` = `d6a56b1`.

| Commit | What it is |
|---|---|
| `a8f871e..da971fb` | **16 Aug 2026: LB.46** — the console's View and Copy Link speak the tenant's verified primary domain (`isPrimary` finally gets its reader; `lib/console/public-page-url.ts`). One commit, no migration. Verified with two prod fixtures: the with-domain screen flipped to the domain href (editor payload included), the no-domain screen unchanged, zero cross-tenant leakage |
| `cc87b0b..0aa0eae` | **16 Aug 2026: LB.45** — a custom domain's paths are the shop's own (host-conditioned rewrites inserting a `__domain__` sentinel; sitemap + robots speak the bare shape via `storefrontHref`). One commit, no migration. Verified on the REAL domain `selliora1.com`: `/robe` flipped from store-home to the landing page with the order form, `/category/watches` 404→200, root 307→200, robots naming the bare sitemap; nine platform-host regression checks intact |
| `3fc1ade..4742554` | **15 Aug 2026 (evening): LB.42 + LB.43 + LB.44** — write-panel i18n (+two guard fixes), server events carry `event_source_url`, and the storefront LCP fix (the whole-page framer fade deleted; CSS entrance; `fetchPriority="high"` hero; description images all lazy). Five commits, fast-forward, no migration (empty `migrate diff` against `landingos_prod` before the push). Verified by the PUBLIC LB.44 marker flips on the real page + a throwaway-fixture authed check of LB.42 + a real Lighthouse before/after (50→75, LCP 5.8→3.4s, Render Delay 2,479→34ms) |
| `bd6d664..d6a56b1` | **13 Aug 2026 (late night): LB.31–LB.36 + LB.15 + LB.14a/b/c** — storefront branding, the editor's sticky-header offset, checkout field labels, archive/restore, per-page pixel selection, the brand scoping note, money inputs, storefront caching, duplicate completeness, the domain-refusal messages. Eighteen commits, fast-forward, no migration (proven by an empty `migrate diff` against `landingos_prod`). Confirmed by a public `Cache-Control` flip on the wilayas 404 — a marker needing no fixture — plus a throwaway tenant driven through the editor, a duplicate, an archive/restore and a real checkout |
| `0f6d743..4f1b599` | **13 Aug 2026 (night): LB.30** — the store home, category and thank-you pages wear the store's theme (thank-you inherits its order's landing-page theme; home/category wear the default — a store-level theme field stays an open product decision). `e940f06` rebased onto the deploy-record commit; docs-only conflicts. No migration. Verified by a public content marker (the theme scope appearing on a real tenant's store home) + a throwaway tenant with two real API orders, themed and unthemed, under an emulated dark OS |
| `e3939e9..08e386d` | **13 Aug 2026: LB.27–LB.29** — the `deleteTenant` sweep (a tenant delete used to orphan every product-domain row; 73,267 of them had accumulated in dev), the `rtl:` record correction + editor back-arrow flip, and the Sheet's logical close edge. No migration. Verified by authed content markers + a full throwaway-tenant journey |
| `b767928..e3939e9` | **12 Aug 2026 (evening): the LB.13–LB.26 range** — editor i18n (LB.13), dead-component deletion (LB.16), ERP detail back-nav (LB.17), the finance module switch (LB.18), product categories (LB.19), **per-product delivery pricing (LB.20, with its production migration applied first)**, catalogue publishing (LB.21), image-derived themes (LB.22), the Finances/Calculator merge (LB.25), the storefront theme-bleed fix (LB.26) |
| `5ac85b0` | The UI/UX pass: builder overview rebuilt, table headers, editor variant-label + unsaved-state fixes, ERP order summary strip, notification timestamps, locale switcher auto-submit (~60 i18n keys) |
| `4470c50` | Mobile UX fixes (filter-bar mobile collapse, orders-table mobile columns, strip static on phones, tap targets, storefront select sizing) + the **RLS boot/health guard** |
| `8c23746` | Mobile drawer + toast portals — the header's `backdrop-blur` made it the containing block for `fixed` descendants; the drawer was pinned to a 55px box |
| `acbc96a` | Bare domain root `/` → 307 `/console`; a verified custom domain's root goes to its own storefront |
| `a42676b` | Mobile language switcher (drawer instance, `id="locale-mobile"`) + bulk bar `md:sticky` + the five stale-tenant session fixes with regression tests |

## 3. IMPORTANT PRODUCTION INFRASTRUCTURE STATE

- **Database (since 10 Aug 2026):** production uses the DEDICATED
  `landingos_prod` database on the same Neon cluster
  (`ep-summer-shadow-…`, eu-central-1), connected as `landingos_app` via the
  pooler. **Local dev and the contract suites stay on `neondb`** — the shared
  fixture/dev database no longer serves production. `neondb` was left
  untouched (rollback = revert Render's `DATABASE_URL` path to `/neondb`).
- **The RLS incident (9 Aug), fixed:** Render's `DATABASE_URL` originally
  carried the owner credential (`neondb_owner`, BYPASSRLS) — with the app
  deliberately writing no `where: {tenantId}`, production served **every
  tenant's rows to every tenant** (60 tenants' ORD-0001 in one list; 6.4MB /
  8.7s order pages). The user corrected the Render env var to the
  `landingos_app` role. Two guards now make the misconfiguration
  unrepeatable: the entrypoint refuses to boot on a BYPASSRLS role (probe
  proven both ways against the live cluster) and `/api/health` reports
  `isolation` and goes unhealthy on bypass (pinned test).
- **Env-var note:** Render has only `DATABASE_URL` (no `PLATFORM_DATABASE_URL`).
  That is valid — the entrypoint normalizes either name into both, and
  `packages/db/src/tenant-client.ts` prefers `PLATFORM_DATABASE_URL` then
  falls back. **`DATABASE_URL` is the effective runtime credential in Render.**
- **Legacy service:** `erp-serveur.onrender.com` (the pre-platform ERP) still
  exists and is **NOT decommissioned**. It answers `Cannot GET /api/health`.
  Decommissioning is a Render-dashboard action (recommended: Suspend first,
  check its own old database for anything worth archiving, Delete later).
- **No Render/Neon API credentials exist on the dev machine.** All dashboard
  changes are the user's; deployments are verified from outside (health shape
  + authed markers).
- **Not deployed:** `services/worker` — no scheduled ERP jobs (follow-up
  escalation, overdue sweep, carrier polling) run in production.

## 4. SEPARATE PRODUCTION DATABASE (EXECUTED 10 Aug 2026 — clean start)

**This section's plan was carried out on 10 August 2026 with the user's
explicit approval, using the clean-start option.** What happened, in order:

1. `_provision-prod-db.ts` ran: `landingos_prod` created on the same cluster,
   `landingos_app` granted on existing + future objects, role verified
   NOBYPASSRLS/NOSUPERUSER. The script was deleted afterwards, per its own
   "throwaway (deleted after use)" contract (its content survives in the
   9–10 Aug session records).
2. `prisma db push` (exit 0, datasource confirmed `landingos_prod`), then
   `apply-rls` (48/48 tenant-scoped tables, USING + WITH CHECK, FORCE; the 5
   expected unscoped tables), then `seed:reference` (58 wilayas / 537
   baladias). **No `seed:demo` — the database started clean.**
3. The full isolation preflight ran against the new database with the real
   role split — every check PASS (deny-by-default, per-transaction scoping,
   writes constrained, no connection leakage), scratch schema dropped.
4. Final state read as the app role itself: `landingos_app@landingos_prod`,
   0 tenants, 0 users, 58/537 reference rows.
5. The user changed Render's `DATABASE_URL` path from `/neondb` to
   `/landingos_prod` (credential, host, params unchanged). A startup hiccup
   during the switch was resolved by the user; the end state was then
   verified from outside (§6).
6. **Post-switch verification:** health green incl. `isolation: rls`; root
   `/` → 307 `/console`; unauthed `/console` → login; login + signup pages
   200 with the full form; signup API validates (422 on empty body, writes
   nothing); `ar`→RTL / `fr`→LTR served correctly; and the database-identity
   proof — `/acme` and `/demo`, both previously-live storefronts, now 404.

**Consequence of clean start:** the demo/acme tenants and every account that
existed in `neondb` do NOT exist in production. Real tenants enter through
`/console/signup`. Nothing was migrated and nothing was deleted from `neondb`.

The original rationale and preparation notes are kept below for the record.

### (historical) The original proposal, as prepared on 9 Aug

**Why it was proposed.** Three independent reasons, all observed:
1. **Fixture pollution** — the shared DB holds hundreds of contract-test
   tenants/orders/pages; before the RLS fix these rendered inside production
   screens, and they still inflate anything unscoped (and any future
   cross-tenant aggregate).
2. **Contention** — suites, local dev and production share one Neon endpoint;
   the audit recorded repeated transient `P1001 Can't reach database server`
   failures under combined load (they hit test runs today; they would hit
   real customers tomorrow).
3. **Blast radius** — a test bug or a `seed:demo` run can currently write
   into the database production reads.

**Current vs dedicated.** Today: one `neondb` database serving dev + tests +
production. Dedicated: a `landingos_prod` database on the same Neon cluster
(same host, same `landingos_app` role — roles are cluster-wide), containing
only schema, RLS policies, reference data (58 wilayas / 537 baladias) and
real tenants.

**Already prepared:**
- A reviewed, additive-only provisioning script:
  `packages/db/scripts/_provision-prod-db.ts` (UNTRACKED, deliberately never
  committed). It creates `landingos_prod`, grants the existing app role on
  current and future objects, and verifies NOBYPASSRLS. It prints no secrets.
- The full runbook (also in the 9-Aug conversation): after the script, run
  `prisma db push`, `npm run rls`, `npm run seed:reference` — each with
  `MIGRATE_DATABASE_URL`/`DATABASE_URL` overridden IN THE SHELL to the
  new-database owner URL (never by editing `packages/db/.env`, and
  deliberately **no** `seed:demo`). Then Render's `DATABASE_URL` changes to
  the pooled `landingos_app` URL with `/landingos_prod` as the database.

**(historical)** At the time of the 9-Aug writing, none of this had run and
the instruction was to wait for explicit approval plus the migrate-or-clean
decision. On 10 Aug the user gave both (approval + **clean start**), and the
plan above was executed exactly as written.

## 5. REMAINING WORK (in rough priority order)

**10 Aug (overnight session): `CAPABILITY_AUDIT.md` was written and its
queue executed — LB.12 Benefits/FAQ, the display toggles, categories UI,
tenant storefront identity, custom domains, workspace defaults, sessions
screen — eight local commits (`ee896b4..6f3a1b4`), each measure→fix→test→
live-verify→commit. NONE of it is deployed (deploys were off-limits).
SHIPPED 10 Aug ~01:45 UTC with the user's explicit go-ahead: pushed
`1cd499e..86a4e90`, deploy verified by marker flips, then `npm run rls`
against `landingos_prod` (TenantDomain line + 48/48), then the both-ways
storefront-resolution probe with a throwaway tenant. The audit's §2
removals and §4 decisions (incl. B7 version history, which DOES need a new
table + prod `db push`+RLS run) remain open and user-owned. One
observation from the probe, recorded for the hardening queue: Render's
edge passes a CLIENT-sent `X-Forwarded-Host` through to the app, and
`currentHost()` trusts it.**

> ### ⚠ PRODUCTION IS ONE COMMIT BEHIND ON RLS — read before any domain work
>
> The host-trust fix (committed locally, NOT deployed) also corrects a defect
> in the `tenant_isolation_verified` policy that **was applied to
> `landingos_prod` on 10 Aug**. The first version,
> `USING ("verifiedAt" IS NOT NULL)`, has no binding guard — and because
> Postgres ORs permissive policies, it adds every verified domain row to what
> **every tenant-bound read** returns, not just the pre-tenant lookup. A
> tenant owning nothing saw another tenant's hostname (measured in dev).
>
> **Actual production exposure today: none** — `landingos_prod` holds 1
> tenant and 0 TenantDomain rows, so there is nothing to leak, and the
> console's domains screen has no rows to widen. The window closes the moment
> anyone links a second domain.
>
> **CLOSED 10 Aug (user-approved):** `90f3d43` pushed to `origin/main`, and
> `npm run rls` re-run against `landingos_prod`. The live policy is now
> `USING (("verifiedAt" IS NOT NULL) AND (current_setting('app.domain_lookup',
> true) = 'on'))`, verified by reading `pg_policies` from production, and the
> behaviour was proven there with throwaway tenants (stranger's bound read
> `[]`, owner still sees its own row, pre-tenant lookup still resolves).
> Nothing had leaked: production held **0 verified rows** throughout, and the
> policy only ever opened verified ones.
>
> ### ⚠ ONE COUPLING THE NEXT SESSION MUST KNOW
> The guarded policy and the new build are a **matched pair**. The policy
> opens a verified row only inside `withVerifiedDomains()`, which exists only
> in `90f3d43`. If a build older than that is ever served (rollback, failed
> deploy), custom domains resolve to NOTHING — safe, but silently dead.
> **A rollback past `90f3d43` therefore requires re-running the previous
> apply-rls too, or custom domains break.**
>
> The deploy of `90f3d43` could NOT be confirmed by external probe, and the
> reason is worth recording: every change in it is server-side (client bundle
> byte-identical), and the corrected policy independently produces the same
> answer to the spoof probe that the fixed build does. The definitive check
> is the first real verified custom domain — if it serves its storefront, the
> build is current.

1. ~~Separate production database~~ — **DONE 10 Aug 2026** (§4, clean start).
2. **Decommission `erp-serveur`** — user's dashboard; suspend → verify
   nothing breaks → delete.
3. **Route-level loading states (UI.6)** — DONE locally 10 Aug
   (`UIUX_PASS.md` §15): shell into segment layouts + a client-driven pending
   skeleton (deliberately NOT `loading.tsx`, which would stream every
   screen-level `notFound()` into a 200 — a pinned information-disclosure
   contract). Product layouts gate entitlement; a new console-shell test pins
   the chrome-free 404 body (suite 20/20); skeleton verified live in LTR and
   RTL (geometry measured). Committed locally; deployed only when the repo
   history says so.
4. **Storefront JS diet** — the public landing page ships ~1.29MB of JS
   (more than the console); framer-motion and the template bundle are the
   suspects. This is the customer-facing surface on Algerian mobile networks.
5. **Deploy `services/worker`** when scheduled ERP jobs are wanted in
   production (needs `WORKER_SECRET` on both sides).
6. **Editor i18n (LB.13) — DONE 11 Aug, DEPLOYED 12 Aug (evening).** Seven
   commits (`43b55c6..` through the guard). `EDITOR_I18N.md` is the full
   record: the corrected measurement, a per-slice log with the live evidence,
   and §3's four open decisions. Suites green per file (i18n 22/22 including a
   new guard that fails on any hardcoded editor string, builder-sections
   58/58, console-shell 20/20, storefront 32/32); verified in `ar` and `fr`
   against the running app; **nothing written to the database.**
   Two things a deployer should know: it edits `packages/i18n` (shared by
   every screen) and `components/ui/{dialog,sheet}` (shared by every dialog),
   and it touches the storefront's `purchase-form.tsx` — two Arabic labels now
   read from one shared constant, covered by storefront 32/32.
   **LB.16 (12 Aug) deleted the ten dead legacy components** LB.13's
   measurement found — `EDITOR_I18N.md` §4. Every builder screen re-verified
   live at 200; all eight builder suites green.
7. **Feature pass (12 Aug) — DEPLOYED 12 Aug 2026 (evening), user-approved.**
   `FEATURE_PASS_AUG12.md` is the record: seven slices (LB.16–LB.22), nine
   defects found and fixed on the way, and the two requested features
   deliberately NOT built, with the reasons.

   > ### ✔ LB.20's MIGRATION WAS EXECUTED — 12 Aug 2026, user-approved
   >
   > **The hold was lifted by explicit approval and the migration ran against
   > `landingos_prod` BEFORE the app deploy, in the documented order:** DDL
   > previewed with `migrate diff` (exactly the one table, no other drift),
   > `prisma db push` with the datasource confirmed `landingos_prod` in its
   > output, then `apply-rls` — **49/49 on all four checks**, as predicted —
   > and `LandingDeliveryPrice` confirmed present and EMPTY before the push
   > to `origin/main`. Overrides were shell-env only; `packages/db/.env`
   > still names `neondb`. The quote=charge property was then verified in
   > production with a real order (§1).

   **LB.25 (a later 12 Aug session — DEPLOYED 12 Aug, evening):** the
   Finances screen merged into the Calculator — `/console/erp/finance`
   deleted (it 404s in production now, and is the deploy's marker),
   `/console/erp/calculator` is the finance module's one screen, titled
   Finances, carrying the one-off expense form + list and the
   current/superseded marker. Record: CHANGELOG §LB.25.

   **LB.26 (same session — DEPLOYED 12 Aug, evening):** the theme-bleed fix —
   a published landing page rendered the VISITOR's OS dark mode instead of
   its own theme. Verified in production with an emulated dark-OS visitor on
   a real published page. Record: CHANGELOG §LB.26.

8. **Decided but NOT started, both waiting on something (12 Aug decisions):**
   - **LB.23 — Facebook Ads linking.** Decided to build REAL ad-spend
     attribution via a Meta app + OAuth, not merely store an account id.
     **Blocked on the user creating a Meta Developer App:** Marketing API
     product, App ID/Secret, redirect URI, `ads_read`, possibly App Review /
     Business verification. Untestable here by construction — the same gate
     LB.11 records. Full scoping: `FEATURE_PASS_AUG12.md` §5.
   - **LB.24 — AI landing page generator.** Deliberately on hold, not started.
     The `AiProvider`/`AiAgent` infrastructure exists and `ai/chat` is a
     deliberate 501; the shape it would take is recorded in
     `FEATURE_PASS_AUG12.md` §5.

9. From the audits, still open: notification write-time i18n, analytics
   comparisons (PM.10), builder list pagination, UI.7 settings i18n
   residue, calculator step structure (UI.8), bulk-bar mobile collapse (it
   scrolls away now but is still a tall card when reached), and the three
   decisions in `EDITOR_I18N.md` §3 (the dead `rtl:` Tailwind variant,
   `ui/sheet.tsx`'s physical close-button edge, the redundant French shipping
   gloss). **Benefits/FAQ (LB.12) is DONE** — it was left on this list in
   error and is removed here. **LB.11 is CLOSED (15 Aug):** the user's real
   pixel + CAPI token on the real store (`selliora16`), two live checkout
   orders, and Meta's dataset stats recording **Purchase ×2, Lead ×2**
   server-side — CHANGELOG §LB.11 has the record, including why the user's
   own manual check looked like a failure (no test code → Test events tab
   empty; stats lag ~35 min; their browser's pixel blocked).

10. **Added 13 Aug (late night), all measured this session, none started:**
    - **LB.14a.2 — one front door per tenant identity.** The only way to make
      storefront pages genuinely cacheable. Today a custom domain wins over a
      path prefix, so every render reads the `Host` header and ISR is
      structurally unavailable — `revalidate` on those routes is INERT while
      looking deliberate (measured: the build still emits `ƒ (Dynamic)`, no
      warning). Scoped in `NEXT_STEPS.md` §LB.14a.
    - **`TenantDomain.isPrimary` is a writer with no functional reader.** The
      editor's Copy Link builds from `window.location.origin` — the CONSOLE's
      host — so a merchant with a verified primary domain still copies a
      platform link. **Deliberately NOT fixed**: until a hostname actually
      reaches Render, pointing Copy Link at it swaps a working link for a 403.
    - **The builder's money routes still parse with `z.coerce.number()`.** A
      latent D-06 violation rather than a live defect (every typeable price
      round-trips a double exactly, and server-side arithmetic is already
      Decimal). Changing it needs every caller measured — checkout, catalogue
      publish, webhooks, CSV import.
    - **`apps/website-builder/prisma/schema.prisma` is a drifted 570-line
      legacy schema** whose generated client is imported for TYPES only
      (`lib/landing/mappers.ts`), and `ignoreBuildErrors` means the drift
      cannot fail a build. Deleting it is a small slice that touches the
      prebuild and LB.9's Docker client-generation step.
    - **216 historical test tenants in `neondb`** (dev only, 2–10 Aug,
      pre-LB.27 hooks, zero orphans). Count and command in `NEXT_STEPS.md`.

## 6. TESTING STATUS

**Re-run per file against the FINAL local build, 13 Aug 2026 (late night) —
all green:** builder-sections **74** · storefront **48** · builder-api **35** ·
hardening **13** · calc **28** · console-shell **20** · tracking **15** ·
webhooks **10** · platform/domains **14** · platform/team **63** ·
platform/workspace **4** · platform/sessions **2** · i18n **22** ·
packages/db **35**. (ERP suites untouched this session: erp/screens 172,
erp/finance 44, erp/catalog 75, erp/access 205, erp/ai 31,
product-registry 36.)

Two reds re-verified green, both the documented Neon transient — `packages/db`
2/35 and `platform/team` 1/63, each passing alone. **One red was NOT
transient and is the rule to remember:** builder-sections failed a
published-page render with `PrismaClientValidationError: Unknown field
trackingIntegrationIds`, because `builder:build` regenerates the app's Prisma
client and **not** `packages/db/prisma/client`. Run
`npm run generate --workspace @landingos/db` after any schema change.

*(historical, kept for the record)*

**Tested locally (green, per file, against the a42676b build):**
console-shell **19/19** · platform/team **63/63** · erp/screens **173/173** ·
erp/notifications **48/48** · builder-sections **50/50** · builder-api
**23/23** · hardening **12/12** · i18n **20/20**. (Local reruns absorbed
several documented Neon P1001 transients — judge suites per file, rerun
before believing a red.)

**Verified in production, 13 Aug (late night), on the `d6a56b1` build:**
the wilayas-404 `Cache-Control` flip (baseline captured pre-push) · four more
header paths incl. thank-you `no-store` and the bare root keeping the framework
default · a real published page at `private, max-age=60` · **zero
`type="number"` across 34 editor inputs; two ArrowUp presses leaving 2990.50
intact; `2990,75` saved and read back as Decimal 2990.75** · a duplicate
carrying both `deliveryPrices` and `trackingIntegrationIds` · storefront brand
naming the merchant with zero platform strings in the body · editor header band
`[0,56]` with 40px anchored-scroll clearance · checkout labels wired to stable
ids · archive 404ing the storefront and refusing checkout while its existing
order survived · a REAL order at **3490.5** priced server-side · `deleteTenant`
sweeping 12 rows in 2 passes to zero, both real tenants untouched.

**Verified in production (from outside, with evidence):**
health shape incl. `isolation: rls` · deployed-commit identity via authed
`locale-mobile` marker · bulk-bar `md:sticky` class in served HTML · Arabic
RTL (`<html lang="ar" dir="rtl">` served) · tenant scoping (pages list
104,892B ≈ local scoped render; only acme's own order references) · root
redirect `/ → 307 → /console` · drawer full-viewport at 390px (browser-driven
against production) · storefront + checkout pages 200.

**Not yet verified:**
- The stale-tenant self-heal exercised against PRODUCTION traffic (covered by
  local suites over HTTP; the production build is the same code).
- The mobile language switcher on the user's REAL device (browser-verified at
  emulated widths; the user's phone has caught things emulation missed).
- Anything involving the worker, Web Push on a real device, or real carrier
  endpoints — unchanged from BUILDER_HANDOFF §11's honest list. **Real
  tracking credentials are NO LONGER on this list:** LB.11 closed 15 Aug —
  the user's real Meta pixel + CAPI token on `selliora16`, Purchase ×2 and
  Lead ×2 confirmed received by Meta's dataset stats (CHANGELOG §LB.11).

## 7. CRITICAL INSTRUCTIONS FOR THE NEXT CONVERSATION

1. **Never assume something is deployed because it exists locally.** This
   session shipped a stale build once because a piped `npm run build | tail`
   masked a failure. Read real exit codes; confirm `BUILD_ID` changed; verify
   the deploy by a marker only the new build can serve.
2. **There is no Render or Neon dashboard/API access.** Env vars, service
   settings and decommissioning are the user's hands. Verify configuration
   BEHAVIORALLY (health shape, markers, scoping) and say exactly what the
   user should change — never claim to have checked a dashboard.
3. **Never print secrets** — no connection strings with passwords, no
   AUTH_SECRET, no tokens in chat or logs. Point at where they live
   (`packages/db/.env`) and describe shapes with the password masked. Do not
   paste credentials into any dashboard yourself.
4. **Do not provision or migrate the production database without explicit
   approval** — and surface the migrate-or-clean decision (§4) before any
   switch.
5. **The dev loop is documented and earns its keep:** stop node → build
   (unpiped, check exit) → start; suites per file with `ERP_CONTRACT=strict`;
   rerun a red once before believing it (shared Neon); a server restart
   mid-suite invalidates the run; shells parked inside `.next` break the next
   build (EBUSY); the browser pane never composites screenshots, so OPEN
   interactive elements and measure them — presence is not correctness.
6. **Read this file, then `PROJECT_STATE.md`'s "Read this first", before
   changing anything.**

---

## Next Conversation Starting Point

The exact first steps, in order:

1. **Read this document**, then `PROJECT_STATE.md` §"Read this first", then
   `UIUX_PASS.md` for the UI/mobile history.
2. **Verify production is still healthy before trusting anything here:**
   `curl -s https://landingos.onrender.com/api/health` — expect
   `database: ok`, `referenceData: 58 wilayas`, `isolation: rls`,
   `uploads: r2`. If `isolation` is missing, an old build is serving; if
   `BYPASSED`, stop everything and tell the user to fix Render's
   `DATABASE_URL` (see §3).
3. **Confirm `origin/main` still equals `d26074c`** (`git fetch && git log
   --oneline origin/main -1`) — if it moved, someone else deployed; re-read
   the situation before assuming this document's state. **The check that
   tells you whether anything is waiting:
   `git diff origin/main <your local branch> -- apps packages`. Empty means no
   application code is queued; non-empty means something is.** Do not trust the commit
   COUNT any
   handoff quotes — this one said "sixteen" and the real answer was eighteen
   by the time it was read. Derive it: `git rev-list --count origin/main..main`.
   **The local branch is now `main`, tracking `origin/main`** (renamed from
   `master` on 17 Aug, so a plain `git pull` works — older notes here saying
   `master` predate that).
   **To confirm what is actually LIVE rather than merely pushed**, the
   authority is the Render API, read-only:
   `GET https://api.render.com/v1/services/srv-d9jn1kkm0tmc73bb8nt0/deploys?limit=5`
   with `Authorization: Bearer <render key>` — the entry whose `status` is
   `live` carries the deployed `commit.id`. **Use this whenever the range has
   no public marker**, which is the normal case for server-only or
   console-only work; `/api/health` cannot answer the question (no SHA).
   The stale worktree at `.claude/worktrees/interesting-herschel-ceeb8f` sits
   at `fecc4ff`, an ancestor of master — fully merged, and it still holds its
   own stale copies of these docs saying "not deployed". It can be removed.
4. **SEVEN LOCAL COMMITS ARE QUEUED as of 18 Aug — see the ⚠ block at the
   top of §1: LB.55, AN.1, JS.1, the night's docs, AN.2, the §BH scoping,
   and BH.1+BH.2. ⚠ ONE migration for the batch (AN.1+AN.2+BH.1
   together): db push + apply-rls 49→50 BEFORE the app deploy. BH.3 is
   blocked on a spend-quota system by the user's decision. The push is
   the user's decision.** Before that batch: SEC.1–SEC.5 + SA.1
   DEPLOYED 17 Aug as
   `c3d911d..d26074c`, live 14:35:35 UTC, confirmed at Render on 18 Aug
   (§1's top block has the full record, including the three checks that are
   now closed-UNVERIFIED because `landingos_prod` is off-limits).
   LB.24+LB.54 DEPLOYED 16 Aug (night) as
   `1dbe119..c722050` (§1's top block has the record and the owed live
   checks), LB.51+LB.52+LB.53 earlier the same day (afternoon) as
   `831c48d..d915c77`; §1's top block has the record, including what is
   still OWED live (warm PSI after-numbers, the LB.35b subset re-check, a
   checkout e2e) because that deploy session had no route to production.
   LB.48+LB.49+LB.50 went the same morning as `cf5c554..1067984`; that
   record holds the operational discovery that a deploy wipes the
   image-optimizer cache (judge production Lighthouse only on WARM runs —
   the cold first run after that deploy scored 47/LCP 10.6s and the warm
   rerun 77/3.3s, which is also the likely explanation of the user's
   original PSI 66/6.5s report).**
   Everything LB.42–LB.50 shipped over the 15–16 Aug weekend; §1 has each
   record. `git diff origin/main master -- apps packages` is the check
   that nothing is waiting; no migration is pending. LB.45
   went earlier the same day (`cc87b0b..0aa0eae`), LB.42–LB.44 the evening
   before (`3fc1ade..4742554`). `git diff origin/main master -- apps
   packages` is the check that nothing is waiting; no migration is
   pending. One data note for the user: `/category/watches` lists empty
   because the `robe` page has `categoryId: null` — assigning the page to
   the category in the editor fills the listing; not a defect.

   **LB.41** (`94b6a40`) shipped on 14 Aug as `ce883f1..c3b1917`, and **LB.40** (`f1e38bf`) earlier the same day as
   `c89b19b..0286f99`. Neither carries a migration; both verified live — §1 has the records.

   **LB.35b** (`dd4edac`) shipped on 13 Aug
   (late night) as `2c75c3c..407854a`, no migration, verified live — §1 has
   the record.

   **LB.38** (`a70f588`) and **LB.39** (`dbe1cf0`) shipped together on 13 Aug
   (late night) as `2f009aa..964755b`, no migration, verified live — §1 has
   the record. Everything before them shipped earlier the same night
   — LB.31–LB.36 + LB.15 + LB.14a/b/c (`bd6d664..d6a56b1`) and LB.37
   (`fcbd1e5`). §1 has the records, the markers and the corrections they
   produced. No migration is pending; RLS is 49/49.
5. **Know the decisions owned by the user**, none of which may be started
   unprompted:
   - the `erp-serveur` decommission (dashboard action);
   - **custom domains: they are complete in the app and INERT in production**
     until each hostname is added to the Render service so it issues a
     certificate — three options written up in `NEXT_STEPS.md` §LB.14c, with
     a recommendation. `landingos_prod` holds 0 `TenantDomain` rows, so
     nobody is affected yet;
   - **page version history** (`NEXT_STEPS.md` §LB.14b) — needs one additive
     table, so RLS 49 → 50, and three product decisions;
   - LB.36 brands, LB.23 Facebook Ads (blocked on a Meta app), LB.24 AI
     generator;
   - the 216 historical test tenants still in `neondb` (dev only) — the count
     and the one command are in `NEXT_STEPS.md`.
6. The most valuable next engineering work, if the user asks "what now":
   the storefront JS diet (~1.29MB on customer phones, §5.4) or **LB.14a.2,
   "one front door per tenant identity"** — the front-door split that would
   make storefront pages genuinely cacheable. LB.14a measured that ISR is
   *structurally unavailable* today, not merely unconfigured: a custom domain
   wins over a path prefix, so every storefront render reads the `Host`
   header, and a `revalidate` export on those routes is inert while looking
   deliberate.
6. The demo login for local browser work is documented in the project memory
   (`owner@demo.test`, demo tenant) — it exists in `neondb` (dev/tests) ONLY;
   production (`landingos_prod`) has no demo accounts and must stay that way.
   Never seed demo/test fixtures into `landingos_prod`; local fixtures in
   `neondb` still get cleaned up after scripted checks.
