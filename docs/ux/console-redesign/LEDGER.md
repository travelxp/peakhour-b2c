# Peakhour Console redesign: build ledger (branch `feature-1`)

The owner asked on 2026-12-05 for the redesigned B2C Console to be built end to end on `feature-1`.

**Sources of truth:**
- The Console Prototype: https://claude.ai/artifact/MfvzkqNS9RotoeUDmnXVv5
- The Console Blueprint: https://claude.ai/artifact/Hde72fS2jiNw1V49Gfxzrv

`feature-1` was recreated from `master` at f5939092. The old branch had no commits of its own.

**Scope** is `peakhour-b2c` only: no api, mongodb or Shopify changes. Where the design needs an endpoint that does not exist, the page shows an honest "not available yet" state, never fixture numbers. The gap is listed under API gaps below.

**Status:** `todo`, `building`, `merged`, `audited` (re-audit passed), or `fix` (re-audit found gaps).

## Phase 0: Foundation

| Row | What | Lane | Status | Commit |
|---|---|---|---|---|
| F0.1 | Theme: `font-display`, pillar colour aliases | F0 | merged | c16812c3 |
| F0.2 | Sidebar: 4 groups (Today, Grow, Store, Account), sub-items for the active pillar, badges | F0 | merged | c16812c3 |
| F0.3 | Header: crumb, Ask box (⌘K), Needs you · N (0 and ? states), Peaks chip, business switcher, account chip; floating Ask removed | F0 | merged | c16812c3 |
| F0.4 | Mobile: title row, icon bar, bottom bar (Home, Inbox, Content, Growth or Store, More); "Shop" label removed | F0 | merged | c16812c3 |
| F0.5 | Shared parts in `src/components/console/`: Tile, TileGrid, WindowPicker (`?window=`), TrendChart, BreakdownTable, NeedsYouList, WorkLog, QueueSplit, PriceButton, Confirm, page states, TabsStrip (`?tab=`), ChannelLogo + channel catalogue | F0 | merged | c16812c3 |
| F0.6 | `useNeedsYou()` and `useWorkLog()` adapters over the existing endpoints | F0 | merged | c16812c3 |
| F0.7 | Nav data registers all 53 target routes; template lint test | F0 | merged | c16812c3 |

## Phase 1: Pillar lanes (in parallel after F0)

| Row | Pages (prototype ids) | Lane | Status | Commit |
|---|---|---|---|---|
| L1 | home, ask | Home + Ask | merged | 99146b0e |
| L2 | inbox-conversations, inbox-asks, inbox-results, leads, leads-companies | Inbox + Leads | merged | be2b7e89 |
| L3 | content-home, content-results, content-plan, content-create, content-needs-ok, content-comments, content-calendar, content-channel | Content | merged | d446bc33 |
| L4 | studio-make, studio-shortlist, studio-learned, acct-drive | Studio + Drive | merged | 46763145 |
| L5 | growth-overview, growth-decisions, growth-campaigns, growth-working, growth-goals | Growth core | merged | 6d17ed05 |
| L6 | growth-new, growth-plan, growth-started, growth-campaign-edit, growth-audiences, growth-creatives, growth-tracking | Campaign builder | merged | b00daa3a |
| L7 | commerce-overview, products, stock, pricing, reviews, assistant, carts, promos | Commerce | merged | 583a523f |
| L8 | presence-overview, listing, reviews, requests, web-traffic, web-search, web-pages | Presence + Website | merged | c0104250 |
| L9 | activity, acct-accounts, acct-peaks, acct-general, acct-team, acct-autonomy, acct-billing | Account + Autonomy | merged | 8e9e89d2 |

## Phase 2: Re-audit

| Row | What | Status |
|---|---|---|
| R1 | Every page checked against its prototype section, its template and Blueprint rules E1–E15. 84 findings: 16 bugs, 40 design, 28 polish (shell, Home and Account 29; Inbox, Leads and Content 27; Studio and Growth 13; Commerce, Presence and Website 15) | done |
| R2 | Gates on the merged branch (4c9a4a3c): tsc clean; lint 0 errors; build passes; vitest 10184/10189, where 4 failures are on master too (they read sibling repos) and 1 was a folder-count test, fixed in f5b50182 | done |
| R3 | Fixes from R1 and R2: four fix lanes, all merged. FA (66c9fcb6) fixed 28 of 29; Activity stays as cards. FB (fb79e2b8) fixed 26 of 27; the Facebook and Instagram hide or delete tab stays, because Comments cannot hide or delete. FC (76c1a822) fixed 13 of 13. FD (c75a2f68) fixed 14 of 15; the Commerce home card cannot use the one-verb `NeedsYouList`. Remaining old-route links were repointed in 77550a50 | merged |
| R4 | Final gates (c049c07f): tsc clean; lint 0 errors; build passes; vitest 10146/10151, where the 4 failures fail on master too (they read sibling repos) and one stale test was fixed. The bundle budget failed (dashboard floor 1357KB against 905KB) and was fixed in R5 | done |
| R5 | Bundle floor won back (FE, 84827dca): 1357KB → 885KB against a 905KB budget, with no route violations and no budget or baseline edits. Ask and Feedback are lazy again, 92 files import console parts per file instead of through the barrel, and the heavy tabs on Studio, Facebook, Instagram and Shopper assistant are lazy. After this, tsc, lint, build and budget pass, and vitest is 10147/10151 (the 4 failures are on master too) | done |

## Phase 3: Make every page live (owner, 2026-12-05)

The owner asked for the API gaps below to be finished on `feature-1` too. This phase adds `feature-1` branches in peakhour-api and peakhour-mongodb, both cut from master on 2026-12-05 (api 0b72a9aaf, mongodb 8058f58d). Each lane builds the endpoint, adds any migration, and wires its pillar's B2C blocks. The feature-1 migrations are numbered 1500–1609, with a block per lane. Recheck those numbers against master before feature-1 merges.

| Row | Gaps closed | Migrations | Status | Commits (api / mongodb / b2c) |
|---|---|---|---|---|
| A1 | Needs you endpoint (CB-2), work log (CB-3), Home sales split and deltas, test-lead setup step, Ask switch card | 1500–1509 | building | |
| A2 | Leads (test lead, web form, reply, assign, value), By person, Companies, Messenger logo | 1510–1519 | building | |
| A3 | Content credit per post, follower series, X and Beehiiv views, ranking, the L3 leftovers | 1520–1529 | building | |
| A4 | Studio why, privacy switches, Studio marker, Plan ideas, preview count | 1530–1539 | building | |
| A5 | Growth sales value, 28d and Custom windows, channels without a plan | 1540–1549 | building | |
| A6 | CA-1 drafts, CA-2 sentence to plan, CA-4 profit guard, CA-6 forecast, CA-3 start with rollback, `?channel=` | 1550–1559 | building | |
| A7 | CA-10..14 settings writes, CA-15 change log and 24h undo, batched save | 1560–1569 | building | |
| A8 | Tracking status, creatives (previews, tired, traits, write new), customer-list audiences | 1570–1579 | building | |
| A9 | Commerce: all L7 gaps | 1580–1589 | building | |
| A10 | Presence and Website: all L8 gaps | 1590–1599 | building | |
| A11 | Autonomy dials and limits, per-agent budgets, support rules, failed jobs, Team Areas, billing, address | 1600–1609 | building | |

**Rule for later work:** import `@/components/console/<file>`, never the `@/components/console` barrel, because each barrel import costs bytes on its route.

## API gaps (need peakhour-api work before the page shows real data)

- **Needs you (CB-2):** CLOSED (phase 3, lane a1). `useNeedsYou` reads `GET /v1/needs-you`: the api merges the rail, attention and needs-ok, and counts Inbox conversations, leads and Google reviews waiting. A queue with no source is null with its reason.
- **Work log (CB-3):** CLOSED (lane a1). `useWorkLog` reads `GET /v1/work-log`: ledger, jobs and one row per thing done, paged by a cursor, with a pillar filter.
- **Logos:** `public/brands/messenger.svg` is a stand-in glyph and must be swapped for the official Messenger file. Email has no official asset and uses the lucide `Mail` glyph.
- **Commerce (L7):**
  - Overview: sales by owner.
  - Windowed and prior-period reads on Overview, Reviews, Carts and Assistant.
  - Products: fix listing, Shopify re-sync, and sold, category and stock per product.
  - Stock: supplier lead time.
  - Pricing: stop a test, "Not now" on a suggestion, per-product margin, and the tests-at-once limit.
  - Reviews: publish a reply, and Done.
  - Assistant: answered and handed-to-team counts.
  - Carts: weekly recovered chart and the by-reminder table.
  - Promos: drafts, "Send a test to me", and rewrite.
- **Account and Autonomy (L9):**
  - Growth ads dial: Growth autonomy is earned, so the dial is read-only; setting it needs an endpoint.
  - No daily ad spend limit or "largest budget change" field.
  - No per-agent monthly Peaks budget for Pricing, Merchandising, Shopper assistant or Inbox replies.
  - No hand-to-Support rules and no never-promise list.
  - Content dial: derived and read-only.
  - Failed jobs: the failure reason is dropped by `projectJobForUser`, there is no charge field, and there is no job retry endpoint.
  - Team Areas are not stored.
  - Billing: no Cancel subscription and no replace-payment-method flow.
- **Studio and Drive (L4):**
  - There is no per-preview "why" reason.
  - There are no separate privacy switches for hearts and finals.
  - Files carry no Studio marker, so the filter uses `source=ai_generated`.
  - There is no Content Plan ideas feed into Make.
  - The preview count is limited to 3 or 4 by the api.
- **Home and Ask (L1):** CLOSED (lane a1) except the Posts part of the sales split.
  - Sales split and prior-window deltas: `GET /v1/home/tiles` (store, ads credited from order verdicts, leads). Posts stays "Not available yet": no order carries a post credit (lane a3 owns per-post credit).
  - Setup step "test lead delivered": `GET /v1/home/setup-checks` (a lead row flagged `lead.testLead` or `test`).
  - Ask "Switch to <business>": the `switch_business` tool (workspace engine) returns the card's result.
- **Presence and Website (L8):**
  - Reviews: no all-time star distribution, and no "ask in delivery email" toggle.
  - Traffic: no orders matched to visits, and no window or compare parameter on analytics-insights.
  - Search: no Top searches table, and no window parameter.
  - Web pages: no published or sent-back lists with visits.
  - Home: no "How customers found you" meters.
- **Content (L3):**
  - No endpoint gives sales, leads or site visits credited to a post.
  - LinkedIn and Facebook have no follower series.
  - X and Beehiiv have no views.
  - No endpoint ranks posts across channels.
  - Not done: the Beehiiv T4 frame, the Calendar "This week" and "Gaps" cards, and the Comments category chips.
- **Inbox and Leads (L2):**
  - Leads: no "Send a test lead" endpoint, no website form leads, no lead reply or draft endpoint, no owner assignment, and no lead value.
  - Support results: no By person breakdown.
  - Companies: no employer grouping and no "Start a lead".
  - No needs-you count for Inbox.
- **Growth core (L5):**
  - No sales-value KPI: "Sales from ads" is return times spend.
  - No per-campaign sales value.
  - The window supports only 7d, month and 90d, so 28d and Custom read "this month".
  - The channels api refuses without a Growth plan (NO_MANDATE), so the table shows Not available yet and manual campaigns are reached through the manage panels.
- **Campaign builder (L6):**
  - Plan-draft endpoint (CA-1): drafts are saved on the device only.
  - Plan drafts are per device and Start creates nothing yet (CA-3), so `/campaigns/[id]/started` is reached only by address: known, do not re-report.
  - "Draft the plan" reads `free` because drafting runs in the browser; when CA-1 lands its price must come from `usePeaksQuote` / `useCreditsRateCard`.
  - Sentence-to-plan (CA-2).
  - Profit-guard limit per order (CA-4).
  - Forecast (CA-6).
  - Create on every channel with rollback (CA-3): Start shows Not available yet.
  - Per-channel start result.
  - Write endpoints for the other settings (CA-10..15).
  - Change log with 24-hour undo (CA-15).
  - Tracking: order-attribution summary, Shopify click-capture status and per-channel tag status.
  - Creatives: placement previews, the "Getting tired" signal, the common traits of the best ads, and "Write new ads".
  - Audiences: customer-list upload with consent and hashing.
- **From the fixes:**
  - Settings General: the org API holds no business address.
  - Billing: the payment method shows only the gateway and status, not the card.
  - New campaign does not yet read `?channel=` (from LinkedIn boost).
  - "Draft the plan" is free because drafting runs in the browser (CA-1).
  - Plan drafts are kept per device, and Start creates nothing (CA-3).
