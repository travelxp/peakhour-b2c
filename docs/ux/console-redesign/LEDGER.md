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

| Row | Gaps closed | Migrations | Status | Lane commits (api / mongodb / b2c) |
|---|---|---|---|---|
| A1 | Needs you endpoint (CB-2), work log (CB-3), Home sales split and deltas, test-lead setup step, Ask switch card | none | merged | 823b7df84 / none / 3d53f576 |
| A2 | Leads (test lead, web form, reply draft and send, assign, value), By person, Companies, Messenger logo | 1510, 1511 | merged | 052e36b6c / a715db76 / 1f3f731a |
| A3 | Per-post sales (Shopify, UTM), follower series, X views, Beehiiv opens and clicks, ranking, Beehiiv T4, Calendar cards, Comments chips | 1520, 1521 | merged | cce371fdb / 2db0d70f / 721acb61 |
| A4 | Studio why lines, privacy switches, Made in Studio marker, Plan ideas, 2 to 6 previews | 1530, 1531 | merged | be43e27f9 / 98a3fbf1 / 52e2fbfa |
| A5 | Sales from ads, per-campaign sales, 28d and Custom windows, channels without a plan | none | merged | 827f369a1 / none / 0195636d |
| A6 | CA-1 drafts, CA-2 plan in words, CA-4 profit guard, CA-6 forecast, CA-3 start with rollback, `?channel=` | 1550 | merged | 7dfe87068 / 832bdf0d / de242cea |
| A7 | CA-15 change log and 24h undo, batched save with relearning warning, Google settings writes | 1560 | merged | f3284b0f4 / 0a0974e7 / e7df108f |
| A8 | Tracking status, creatives (previews, tired, traits, write new), Meta customer-list audiences | 1570, 1571 | merged | 537135621 / 312fa6bc / ea0d5214 |
| A9 | Commerce: windows, sales by owner, products, lead time, pricing, reviews Done, assistant, carts, promos | 1580, 1581 | merged | da0c594bc / 7da32597 / 9bd6f99f |
| A10 | Presence and Website: star distribution, traffic window and compare, orders matched, top searches, page lists, found-by | none | merged | d2793a45a / none / e4750a4f |
| A11 | Growth dial, daily spend and budget-change limits, per-agent Peaks budgets, support rules, failed jobs, Team Areas, payment method, address | 1600, 1601 | merged | 4cd5d0235 / 8a9e5259 / 55031994 |

Coordinator fixes after merge:
- Home's test-lead step now uses the Leads page's definition (api 48b84d81a).
- The daily spend limit fails closed when it cannot be read (api c2623b835).
- a6 and a7 both closed the campaign-plan gaps, so `PLAN_API_GAPS` is now empty.

### Phase 3 re-audit and fixes

Three reviewers read the merged phase 3 code: api security (S1–S7, N1–N9), integration between lanes (X1–X6) and b2c ↔ api contracts (C1–C6). Fix lanes closed them; a second re-audit checked the fixes and found five more, closed by lane fd.

| Row | Findings | Status | Commits (api / b2c) |
|---|---|---|---|
| fa | S1 plan dates in the business time zone, a future start refused on Google and LinkedIn (`START_DATE_IN_FUTURE`); S2 no restart while a channel may be live, final write retried, `starting` released after 15 min; N4 (partly), N5, N9, X6 overrides cap, C3 Growth dial, C4 traits gating, dead 501 branches | merged | 127131b7f / 42bfbe2c |
| fb | S4 public lead form (Mongo limiter, daily cap, key check, no `ok:true` on a failed write), S5 lead draft charged via `chargedAct`, N6, N7, N8, X2 Home Posts from `postCredit`, X3 Home Ads from Growth's reader, X4 one Inbox-waiting rule, X5, C2 | merged | 650f54d91 / f2edc2cb |
| fc | S3 job retry (editor, idempotency key), S5 promo rewrite charged via `chargedAct`, S6 customer-list send (lock, 24h repeat refusal, half-made audience deleted), S7 test-send limit, N1, N2, N3, X1 tenant erase and schema facts, X6 address country, X3 Commerce label, C1, C5, C6 | merged | b101ac191 / ce742670 |
| R2 | Second re-audit: every S, N, X and C finding closed except S2 (partly) and C2 (regressed) | done | review only |
| fd | Stale `starting` claim could re-run a plan with live campaigns (start checkpoints, no re-run), `channels_live` cleared when the campaign row is paused, claim-filter race, token taken after cheap refusals, send lock outlives the function, C2 lead match by key, name or domain, `loadChannels` no fixture on 501 | merged | e48b95c52 / abd0e5b7 |

Coordinator: retired "Growth plan" copy replaced with "Set up Growth" (api f98315f25); tests that the fixes outdated updated (api 35afda717, 4682272cd).

**Final gates (2026-12-05, pushed api 4682272cd, mongodb 7f58013a, b2c abd0e5b7):** mongodb typecheck and validate pass; api tsc, typecheck:tests and all 17 lints pass; api vitest 50,752 passed with one scan test then fixed (52 of 52 on rerun); b2c tsc, lint, build and bundle budget pass; b2c vitest 10,351 passed, 7 known failures (4 read sibling main checkouts, 3 time out under load and pass alone).

**Merge order to master, when that time comes:** mongodb first, then api, then b2c. Recheck migration numbers 1510–1601 against master.

**Rule for later work:** import `@/components/console/<file>`, never the `@/components/console` barrel, because each barrel import costs bytes on its route.

## Still open after phase 3

Every gap the earlier phases listed now has an endpoint, except the ones below. Each still shows an honest state with its reason.

- **Content:**
  - Leads and site visits per post: no lead records its source post, and nothing counts visits. Channel link clicks are shown, labelled as clicks.
  - Per-post sales count only Shopify orders, and only for posts published after the api deploys.
  - TikTok posts are not ranked; TikTok is not in `soc_social_posts`.
- **Commerce:**
  - Publishing a review reply is refused with `REPLY_CHANNEL_UNSUPPORTED`, because no store accepts a reply posted by Peakhour. Done records a reply the merchant posted themselves.
  - The organic sales share is null: orders carry no organic-link field.
- **Presence and Website:**
  - "Ask in delivery email": Shopify does not let apps edit its delivery email, and Peakhour sends none.
  - Visits to pages on `pages.peakhour.ai` are not counted.
- **Campaign builder and edit:**
  - X and TikTok cannot be started or edited from Peakhour.
  - Start creates Google as a Search campaign only.
  - LinkedIn edit needs a managed id to campaign URN read.
  - Meta edits beyond name, budgets, dates, countries and ages have no channel route.
  - Ad frequency is not stored, so "Getting tired" uses the fall in clicks per view.
  - Customer lists can only be sent to Meta (`CHANNEL_NOT_BUILT` elsewhere).
  - The channel create bodies have never run against a live ad account; the first dev Start is their first real run.
- **Account and Autonomy:**
  - The Content dial stays read-only, because it is derived from the auto-write jobs.
  - Hand-to-Support is a prompt rule only; it does not open a handover itself.
  - Retry runs `content_analyse` only.
  - Razorpay and PayU give no card details or replace page.
  - Undo checks the old value against Peakhour's own logged change from the last 24 hours; it does not read the live value from the channel.
  - Google and LinkedIn take no start date, so a plan dated for later is refused there rather than scheduled.
- **Preview:** feature-1.peakhour.ai calls devapi.peakhour.ai, which runs api master. Screens that need feature-1's new endpoints error until api feature-1 is deployed and the feature-1 site points at it.
- **Studio:** the taste lines the Studio learns are not fed into the picture prompts.
- **Owner decision:** customer-list audiences add a fifth shopper-PII reader. The Shopify PCD filing text (`docs/compliance/shopify-pcd-level2-attestations.md` §2e in peakhour-api) still says four.
- **Logos:** Messenger now uses the official 2020 mark, taken from Wikimedia Commons because Meta's brand page could not be fetched. Email still uses the lucide `Mail` glyph.

## Phase 4: Ask answers everything, every campaign setting is real (owner, 2026-12-06)

The plan is in `PHASE4.md`. Every lane had an independent review, and its findings were fixed before it was merged into `feature-1`. The feature-1 migrations are numbered 1610–1877. The schema-only migrations went to mongodb master first, each in its own PR.

| Row | What it delivered | Migrations | Status | Merge into feature-1 (api / b2c) |
|---|---|---|---|---|
| MP | Role gate from master #947 ported into Commerce; "Ready to ship" restored | none | merged | none / b780d3f1 |
| C1, C1B | Inbox chats on ui-sdk; Inbox back under its bundle budget | none | merged | none / 267fc4df, a85be037 |
| K0 | Ask foundation: helper kit, engine selection, thread controls, card allowlist | 1620, 1622 | merged | 9a0567560 / 1b90ab6b |
| K9, K9I | Ask chat on ui-sdk | none | merged | 8520a0c1a / 9b468ccc |
| NQ | One row per root cause in Needs you and the work log | none | merged | 870b6c745 / 02a44f90 |
| K1–K7 | Ask helpers for commerce, content, inbox, growth, offers, account and website | 1720–1789 (persona rows) | merged | e32f1395d, 138ac6fc8, 819bb031d, 3c7587f63, fc9f01481, 48ee2e406, 6eb279bd5 / 22ba6eb2 |
| K8 | Ask across areas: numbers and search | 1790, 1791 | merged | c53291f23 / none |
| K10 | Ask acts on the page: fail-closed bridge, one charge per question, page tools | 1810 | merged | cb16efe06 / a97ff888 |
| K11 | Interactive answers: choices, forms, setting editor, progress | 1820 | merged | ec615e29f / b4c085a1 |
| G0 | Create Campaign plan foundation: channel spec in the api, plan v2, Start split, typed editors | 1610, 1611 | merged | 038a834cf / 0a274268 |
| G1a, G1b | Meta campaign, ad set, ads and formats from the plan | 1630 | merged | b9337df29, 710a849e4 / 5924b3ca |
| G2a, G2b | Google Search, Shopping, PMax and Demand Gen from the plan | 1660, 1661 | merged | eb8aee7de, ed93ae56d / none |
| G3 | LinkedIn in full from the plan | 1670 | merged | 7cce636b0 / none |
| G4 | X from the plan; live edit is safe when only part of a change lands | none | merged | 643426a2a / none |
| G5 | TikTok from the plan, with its safety paths | none | merged | 207ecfdd1 / 4160c18c |
| G6 | Automation switches: stock guard, rebalance, overlap pause, plan results | 1700, 1701 | merged | d8636704a / none |
| G7, G7B | Recommendations from data: weekly drafts, channel shares, suggestion cards | 1710, 1711 | merged | 94cfe0a04 / d4a444ff, 84567482 |
| G8 | Campaign pages after Start | none | merged | 3155606c4 / 3e6caa8e |
| SR | Spend role on every money and Start route | none | merged | e05f47a5f / none |
| MP (Meta) | Meta changes limited to the business's campaigns on record (owner, 2026-12-07) | none | merged | 93fef179b / 738506ee |

### Phase 4 security audit (SX) and fixes

| Row | What it fixed | Migrations | Merge (api / b2c) |
|---|---|---|---|
| FX-S1A, FX-S1B | Tenant scoping on WhatsApp and the crons: one business per number | 1871, 1872 | b48f4c18d / f36d4fd1, 9d2b7c86 |
| FX-S1C | A business acts only through its own Meta Page and Instagram account | 1873 | b06b73f88 / 5efe3d41 |
| FX-S3 | SSRF and webhook-target hardening; job ownership checks | none | e631105a7 / 686f92cd |
| FX-S5 | Data integrity: Start race guards, refund sweep for failed jobs, undo re-reads status | 1830 | cabee9228 / none |
| FX-ROLES | Review flow cannot be skipped; no self-approval; only admins Start | 1874 | bea1a1a0f / 148ab07f |
| FXG-START, FXG-UI | Plan Start race guards and server blockers; Create Campaign matches the artifact | 1835, 1836 | 416b963fc, 7c34f8203 / 03a5ca3d |
| FX-ASK | Ask grounding, continuation buckets, capped body | 1840–1842 | 9750184d3 / 937f44f8 |
| FX-MONEY | Money display and limits | none | none / b78e7492 |
| NYS | A new week's plan replaces the older pending drafts | 1875 | da59d0096 / none |
| REL | Replay entries, org_organizations root closed, API keys need an owner or admin creator | 1876 | 37d142a1a / none |
| PF | Home and Ask performance: parallel reads, one connections read, inbox waiting counted in the DB | none | 9e4b8ff57 / 8d541c20 |
| RG-M-08 | Meta targeting search picker | none | 00e1f10cf / 6391aac7 |
| ASKB | /dashboard/ask from 1591 KB to 1383 KB: menus, dialogs, toasts and cards load on demand | none | none / ae8d80a2..d7cda965 |
| BFIX | Approval refusals say why; stale tests follow their reviewed code; release CI test fixes | none | none / 2f5d2d90, 4d7c2d86, 878f23b3 |

### Release (2026-12-08)

- mongodb #1468 (bc0ac53f) and #1469 (7e96680b, migration 1877), api #2511 (1a47dfa0) and b2c #950 (1de5286d) are merged to master and live on dev. migrate-dev ran 991, then 1611–1877, with no errors.
- **Production is the owner's call, and must go in two steps:** migrations up to 1876, then the api deploy, then 1877.

### Still open after phase 4 (2026-12-09)

- K-EV: the 80-question Ask evaluation on Table Story, then the `ask_peakhour` reprice (lane KEV).
- The rest of the tenant-scope audit: connections loaded by a bare id, and the lint baseline (lane TSA).
- Follow-ups (lane FUP): any refusal wording BFIX left, Meta /ads nits, optimistic concurrency on the plan PUT, stale weekly drafts on WhatsApp, `planId` on every channel's campaigns.
- Live browser checks of the redesigned Console on dev.
- The Shopify side of `needs_reauth` in `isUsableState` belongs to the Shopify session.

### Offers Engine screens (queued 2026-12-10, owner review of the design pending)

Designed into the Console Prototype (`#commerce-offers` new, `#commerce-pricing`, `#commerce-products`, `#commerce-overview`, `#growth-decisions`, `#content-channel`, `#acct-peaks`) and the Blueprint section `#offers-engine-peaks`. Not built yet. When built: on `feature-1` first, previewed on feature-1.peakhour.ai, then a PR to master. One owner for the whole set, so two sessions don't build it twice. Pick it up after the items above, once the owner approves the design.

- Already merged: the Offers Engine switch on Commerce › Pricing (#952).
- OE-1 Commerce › Offers page: each offer and campaign idea shows its Peaks cost; a notice per skip reason (Peaks low, engine off, subscription ended, could not check); approve as Automatic or With a code; codes with Copy on running offers. Needs api work first: Console routes for offers (today only `/v1/shopify/embedded/offers*`), the Peaks cost on each idea, and the day's skip reason (`recordEngineSkipOutcome` is saved but not returned).
- OE-2 "Tax in your prices" card on Pricing: GET/PUT `/v1/commerce/settings/tax-rate` (exists).
- OE-3 Cost per item on Commerce › Products: column, "Cost missing" filter and banner; read-only for Shopify stores (PUT `/v1/commerce/products/:id/cost` answers 409 there). Needs `GET /v1/commerce/catalog` to return cost and a missing-cost count.
- OE-4 Peaks price on charged buttons: "Review LinkedIn ads now" (POST `/v1/growth/adjustments/run`), "Learn my voice again" (POST `/v1/content/voice-cards/generate`), plus the new rate-card rows on Account › Peaks.
