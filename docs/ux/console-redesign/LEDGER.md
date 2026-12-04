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
| F0.1 | Theme: `font-display`, pillar colour aliases | F0 | todo | |
| F0.2 | Sidebar: 4 groups (Today, Grow, Store, Account), sub-items for the active pillar, badges | F0 | todo | |
| F0.3 | Header: crumb, Ask box (⌘K), Needs you · N (0 and ? states), Peaks chip, business switcher, account chip; floating Ask removed | F0 | todo | |
| F0.4 | Mobile: title row, icon bar, bottom bar (Home, Inbox, Content, Growth or Store, More); "Shop" label removed | F0 | todo | |
| F0.5 | Shared parts in `src/components/console/`: Tile, TileGrid, WindowPicker (`?window=`), TrendChart, BreakdownTable, NeedsYouList, WorkLog, QueueSplit, PriceButton, Confirm, page states, TabsStrip (`?tab=`), ChannelLogo + channel catalogue | F0 | todo | |
| F0.6 | `useNeedsYou()` and `useWorkLog()` adapters over the existing endpoints | F0 | todo | |
| F0.7 | Nav data registers all 53 target routes; template lint test | F0 | todo | |

## Phase 1: Pillar lanes (in parallel after F0)

| Row | Pages (prototype ids) | Lane | Status | Commit |
|---|---|---|---|---|
| L1 | home, ask | Home + Ask | todo | |
| L2 | inbox-conversations, inbox-asks, inbox-results, leads, leads-companies | Inbox + Leads | todo | |
| L3 | content-home, content-results, content-plan, content-create, content-needs-ok, content-comments, content-calendar, content-channel | Content | todo | |
| L4 | studio-make, studio-shortlist, studio-learned, acct-drive | Studio + Drive | todo | |
| L5 | growth-overview, growth-decisions, growth-campaigns, growth-working, growth-goals | Growth core | todo | |
| L6 | growth-new, growth-plan, growth-started, growth-campaign-edit, growth-audiences, growth-creatives, growth-tracking | Campaign builder | todo | |
| L7 | commerce-overview, products, stock, pricing, reviews, assistant, carts, promos | Commerce | todo | |
| L8 | presence-overview, listing, reviews, requests, web-traffic, web-search, web-pages | Presence + Website | todo | |
| L9 | activity, acct-accounts, acct-peaks, acct-general, acct-team, acct-autonomy, acct-billing | Account + Autonomy | todo | |

## Phase 2: Re-audit

| Row | What | Status |
|---|---|---|
| R1 | Every page checked against its prototype section, its template and Blueprint rules E1–E15 | todo |
| R2 | Gates on the merged branch: tsc, lint, full vitest, build, bundle budget | todo |
| R3 | Fixes from R1 and R2 | todo |

## API gaps (need peakhour-api work before the page shows real data)

To be filled in by the lanes.
