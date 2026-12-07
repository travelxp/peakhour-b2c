# Phase 4: Ask answers everything, and the campaign builder does what it shows

Owner, 2026-12-06:
- Ask should answer everything the business or org has, using helpers (Growth included).
- The Create Campaign page must work the way the artifact shows: per-channel tabs, and every setting real.
- Plan first, end to end, then build in parallel lanes on `feature-1`.

The facts behind this plan come from four read-only inventories of `feature-1` (api 20ed7dacc, b2c 1b5991de) taken on 2026-12-06. Every row names the code it extends.

## 0. Where things stand

**Ask today**
- Three engines: analytics (GSC/GA4), presence and workspace (`src/v1/ai/ask/registry.ts`).
- `AskToolContext` carries no role or member areas.
- One price: `ask_peakhour` costs 8 Peaks a turn on Haiku 5.5, with up to 8 steps (mig 936).
- The b2c side renders answers as plain text, with no Stop, Retry, Copy, source links or follow-ups.

**Campaign builder today**
- The screens match the prototype.
- Start (`adapters/ads/plan-start.ts`) sends:
  - **Meta:** country only, LINK_CLICKS, one ad, no placements, no pixel.
  - **Google:** Search with headlines only.
  - **LinkedIn:** boost of a pasted URN.
  - **X and TikTok:** nothing.
- Start never reads the plan's `overrides`, `audienceIds`, `stockGuard`, `rebalance`, `holdout` or `overlap`.
- Preflight runs in the browser, and its "overlap" just means "any active campaign".
- Recommendations are fixed text.
- Live edit covers Meta (8 fields) and Google (5 fields) only.

## 1. Rules every row keeps
- **Code standards:** the lane rules in `scratchpad/f1/briefs/P4-COMMON.md`: owner rules, gates, and no push or deploy from lanes.
- **Ask stays read-only.** Every action is a card the member approves, sent through the same route and role check the page uses. Anyone may pause; only an owner or admin may start, spend or raise. Ask never spends.
- **Permissions:**
  - Ask sees what the member could see in the Console.
  - Owner-only areas, such as Peaks, billing and payment, need owner or admin.
  - Whole-org answers cover only the businesses the member belongs to (`memberStores`).
- **Shopper PII:**
  - No new `decryptPii` reader, and no new module naming `cmrc_customers` (`lint:pii-readers`).
  - Helpers return counts, totals and masked identifiers only (`maskPhone`/`maskEmail`/`pseudonymise`), so the PCD filing (§2e, mongodb docs) does not change.
- **Numbers come from helpers, never the model.**
  - Each helper returns `{ data, source: { label, href }, asOf, window }`, or `{ notAvailable: { reason, connectHref? } }`.
  - The answer shows an "Open" link for every source.
- **Speed and quality never regress.**
  - Time to first token and full-answer time are measured before and after on the K-EV question set.
  - Tool definitions sent per turn are kept small by area selection (K0).
- **Every setting is real.**
  - A setting shown as "Change" is sent at Start and, where the channel allows it, in live edit.
  - A setting the channel's API cannot set is shown as `read_only`, with the reason in the channel's words, never as a dead "Change".
- **One source of truth for channel settings:** the api's per-channel spec. b2c renders it and holds no copy.

## 1b. ui-sdk (owner, 2026-12-06: "use it in Ask with proper efficiency and fullest potential")

`@ui-sdk/core` and `@ui-sdk/react` 0.1.0-beta.24 are installed on feature-1 (e3c74449), with `@layer ui-sdk;` declared in `globals.css`. The skill is `C:/GithubRepos/peakhour-b2c/.claude/skills/ui-sdk/SKILL.md` and its `references/`. The docs are `node_modules/@ui-sdk/react/docs/llms.txt`, read page by page.

**Components:**
- Every new or rebuilt control in this phase uses ui-sdk components, styled with the Console's Tailwind tokens from `data-slot` and state attributes. That covers the Ask panel and the setting editors. ui-sdk ships no look; ours stays.
- The controls in question: Button, Textarea, Input/Field, Select, Combobox, Menu, Dialog/AlertDialog, Popover, Tooltip, Tabs, Switch, Checkbox, Radio Group, Number Input, Slider, Scroll Area, Toast and Command (⌘K).
- Shadcn parts outside this phase stay as they are; there is no big-bang rewrite.

**Agent-ready:**
- Every control has a unique name. Spend, start, send, delete and publish carry `data-agent-confirm="<what it does>"`. Secrets carry `data-agent-secret`.
- Each interface has the `createAgent` snapshot/act test.

**Ask acts on the page (lane K10, wave 2, after K0 and K9):**
- **The bridge.** One `createAgent` bridge, made client-side in the dashboard layout. Its `allow` opens our own confirm (the Ask action card style) for any `data-agent-confirm` step, and never auto-approves.
- **The tools.**
  - `/v1/ask` declares `agentTools` (`snapshot`, `act` and `query`) as client-executed tools, with no `execute` on the server.
  - b2c runs them through `useChat` tool calls and returns the results to the stream.
  - The page snapshot is sent only when the question asks to do something on this page (area selection, K0), never on every turn, so cost and speed stay the same.
- **What Ask can do.** "Set the budget to ₹30,000 and leave LinkedIn out" fills the plan page's editors. "Add Kochi + 25 km" fills the location picker. "Approve the first decision" asks the person first.
- **Roles.** Every action still goes through the page's own route and role check. Ask can never press what the member could not.
- **Browser agents.** `registerTools(agent, { allow: () => true })` for WebMCP, so a browser agent can use the Console, with the bridge's own `allow` asking the person.
- **Tests:**
  - the agent test on the plan page and the Ask panel;
  - refused-then-approved for a confirm step;
  - Ask never acts on another business's page.

**Bundle:** Ask stays lazy. The bridge is one small client module. The `/dashboard` floor budget (905 KB) is checked by the coordinator after each merge.

## 2. Waves and lanes

Migrations are reserved from **1610 to 1849**, ten per lane, in the order below.

Waves exist because of dependencies:
- **Wave 1** builds the foundations: G0, K0, K9, MP and D.
- **Wave 2** fans out the channel, automation and Ask-area lanes, at most 8 running at a time.
- **Wave 3** is the re-audit, the K-EV evaluation run and the Ask repricing, then the live checks.

### Wave 1

**MP: port master #947 into the redesigned Commerce parts** (b2c only, no migration)
- Wire `useCommerceAccess`, `DECIDER_REASON`/`ROLE_NOTICE`/`SAFETY_REASON`, `approvalToast`/`approvalFailure` and `leftOutLines` into:
  - `components/commerce/pricing-page.tsx`
  - `commerce-home.tsx`
  - `approve-rec-button.tsx`
  - whichever component now holds the old "Ready to ship" and Needs-you rows
- Approve, Execute and Start need a decider; Dismiss and Revert need `canAct`; the notices appear where they did on master.
- Tests are ported from master's `commerce-decide.test.ts` usage.

**G0: campaign builder foundation** (api, mongodb 1610–1619, b2c)
1. **Channel settings spec moves to the api.** It lives in `src/v1/services/growth/channel-settings/{meta,google,linkedin,x,tiktok}.ts` and is served by `GET /v1/growth/plans/settings-spec`.
   - Each row has `{key, group, label, type, options?, bounds?, default, availability: editable|read_only|not_offered, flags: locked|learn|check, editableLive: bool, reason?}`.
   - The `type` is one of `enum`, `multi_enum`, `money`, `number`, `date`, `daterange`, `text`, `text_list`, `locations`, `audiences`, `keywords`, `products`, `post`, `form` or `schedule`.
   - b2c `channel-settings-spec.ts` becomes a typed adapter over this endpoint, and its copy is deleted.
2. **Plan schema v2** (migration):
   - `channelSettings: { meta?, google?, linkedin?, x?, tiktok? }`, each a closed record of typed values validated by the spec.
   - `productIds[≤50]`
   - `holdoutRegion?` `{country, regionKey, label}`
   - `offer?` `{kind: none|percent|amount|free_delivery_over, value?, threshold?}` as a structured offer, alongside the free text
   - `linkedinPostUrn` stays
   - `overrides` is retired: it is read once by the migration into `channelSettings` where its key maps, then dropped (the closed-schema retire order: optional, stop writers, drop).
3. **The plan-start split.** `plan-start.ts` is split into `plan-start/{index,meta,google,linkedin,x,tiktok}.ts`, so each channel lane edits only its own file.
   - Each starter receives the resolved `channelSettings` for its channel: plan field, then default, then the merchant's value.
   - `campaign-edit-channels.ts` is split the same way.
4. **Preflight moves to the api.** `GET /v1/growth/plans/:id/preflight` returns the same checks the start `check()` runs, plus the G6 checks. b2c `preflight()` becomes an adapter over it.
5. **b2c typed editors**, one per type, in `components/growth-campaign/setting-editors/*`:
   - location picker (with radius and exclude)
   - audience picker (include and exclude from the library)
   - keyword list (with match type and negatives)
   - product picker (from the catalog)
   - post picker (LinkedIn and X: recent org posts, replacing the pasted URN)
   - schedule grid, money, enum and multi-enum

   They are used by the plan's "Every channel setting" panel and by the campaign Settings tab. A `read_only` row shows its reason.
6. The **"+ Product / + Budget / + Offer / + Where / + By when" chips** on New campaign open these pickers, as in the prototype.

**K0: Ask foundation** (api, mongodb 1620–1629, b2c)
1. **`AskToolContext` gains** `role`, `areas`, `memberBusinessIds` and `currency`/`timeZone`.
2. **The helper kit**, `src/v1/ai/ask/kit.ts`:
   - `scopeOf(ctx, {wholeOrg?})`
   - `requireRole(ctx, min)`
   - `window(args)`: 7d, 28d, 90d, a month name, or custom, with the previous period
   - `money(ctx, minor)`
   - `source(label, href)`
   - `notAvailable(reason, connectHref?)`
   - `maskShopper(...)`
   - a standard zod envelope, and `defineHelper({name, area, label, description, args, minRole?, run})`, which registers the chip label too
3. **Area selection per turn** (speed). Each engine declares `area` and `keywords` (English, Hindi and Hinglish terms). A turn gets:
   - the page's area
   - areas matched in the question
   - the numbers and search helpers (K8)
   - otherwise one summary helper per area

   Every engine also becomes active on every page (`activatesOn: () => true`) through this selection, not by page only.
4. **Chip labels come from the api.** The tool output carries `label`, so b2c `TOOL_LABELS` goes, and new helpers need no b2c edit.
5. **Thread fields** (migration): `title` editable, a `deleted` soft-delete, per-message `feedback: up|down`, and `businessId` shown in Recent. Routes: `PATCH/DELETE /v1/ask/threads/:id` and `POST /v1/ask/threads/:id/feedback`.
6. **Persona rows.** `ask_base_grounding` is updated: answer with tables when comparing, always cite sources, say "not available" with the reason, and suggest up to 3 follow-ups as a structured `followups` tool output.
7. **Cards.** A generic `action_card` output `{kind, title, body, confirm:{route, method, body, minRole}, cost?}`, rendered by b2c. The cards in this phase are:
   - pause a campaign
   - open a draft
   - approve a decision (role-checked)
   - switch business
   - the listing change (existing)

**K9: Ask chat experience** (b2c, plus small api changes)
- **Answers:**
  - Markdown rendering (tables, lists, bold, links) with a safe renderer, no raw HTML.
  - A Stop button while streaming, Retry on error and on the last answer, and Copy on every answer.
  - "Open" source links under each answer, from the helper `source`s.
  - Follow-up chips from `followups`.
  - Generic `action_card` rendering with confirm and role notice.
  - Thumbs up/down to K0's route.
- **Composer:**
  - It stays usable while streaming: Enter queues the question or stops the current answer.
  - Example questions per area page (Home, Inbox, Leads, Content, Studio, Growth, Commerce, Presence, Website, Peaks, Settings).
  - The empty state lists what Ask can read.
- **Recent:**
  - Collapsible in the docked panel.
  - Business name, rename, delete and search.
- **Every state** (loading, error, stopped, `notAvailable`) has a designed look.
- Prototype parity with the Ask section.

**D: design chapter** (artifacts only)
- Add an "Ask Peakhour" chapter to the Console Blueprint and the prototype's Ask page:
  - what Ask reads per area, with example questions
  - the permission rules
  - cards
  - the chat states above
  - speed and cost targets
- Add the per-type setting editors and the Started page's Fix/Retry state to the Growth chapter.
- Edit the existing artifacts in place; never create a new one.

### Wave 2: campaign builder

Each channel lane does four things:
1. fills its spec file, every row from the prototype's tab plus anything the channel offers that the prototype missed, with the correct availability;
2. extends its channel routes and adapter to take every editable row;
3. sends them from its starter;
4. sends `editableLive` rows through campaign edit.

Docs: check every row against the channel's current API docs and record the doc link in the spec row. Rows marked "Check" in the prototype are resolved one way or the other.

**G1a: Meta campaign and ad set** (api, mongodb 1630–1639)
- **Campaign:**
  - bid strategy, all of them: highest volume, cost per result goal, bid cap, minimum ROAS
  - spending limit (`spend_cap`)
  - campaign vs ad-set budget, with min and max per ad set
  - A/B test (`ad_studies`; read_only if the API refuses at our access level)
  - buying type: auction; reach and frequency is read_only with its reason
- **Ad set:**
  - `destination_type`
  - `promoted_object` from the business's selected dataset (`metaDatasetSelection`), with every standard event
  - optimisation goals, the full enum
  - `attribution_spec`
  - `adset_schedule` (lifetime budget only)
  - Advantage+ audience on or off, with suggestions
  - custom audiences, include and exclude
  - locations: countries, regions, cities with radius, postcodes and exclusions (holdout merged)
  - age, gender and `locales`
  - detailed targeting: interests, behaviours and demographics, with no exclusions
  - placements: `publisher_platforms` + positions for Instagram, Facebook, Messenger, Threads, WhatsApp Status and Audience Network, honouring the plan's app switches; Explore and other retired positions refused by name
  - devices and OS
  - Advantage+ status, read_only
- **Live edit:** every row Meta allows after start, through `campaign-edit/meta`, with the relearn flags.

**G1b: Meta ads and formats** (api, mongodb 1640–1649)
- Several ads per ad set, from all approved creatives for Meta.
- Formats:
  - single image or video
  - carousel (`child_attachments`)
  - flexible (`asset_feed_spec`) with up to 5 primary texts, headlines and descriptions
  - collection and catalog: read_only unless a catalog is connected; build the catalog path only if `cmrc` already feeds a Meta catalog
- CTA, `url_tags` and creative enhancements (`degrees_of_freedom_spec`, one switch each).
- **Instant forms:** create from the plan for the Leads goal, with fields, privacy link and thank-you; reuse the leads capture path for submissions if one exists for Meta, otherwise a new webhook.
- **Ads tab on the campaign page:** add an ad, pause an ad, and see each ad's review state.

**G2a: Google Search, in full** (api, mongodb 1650–1659)
- **At create:**
  - keywords with match types, and negatives at campaign, ad-group or shared-list level
  - locations, radius, exclusions and presence options
  - every bidding strategy, including Maximise clicks, manual CPC and target impression share
  - networks
  - ad schedule with bid changes
  - device bid changes
  - audience segments (observe or target, `user_list` included)
  - campaign conversion goals and new-customer acquisition
  - tracking template, final URL suffix and custom parameters
  - responsive search ads with display paths and pinning
  - assets: sitelinks, callouts, structured snippets, image, business name and logo, call, location (from the Google listing), price, promotion and lead form
  - brand exclusions
  - AI Max (three switches)
  - experiments: read_only unless the API allows them
- Languages for Search stay `not_offered` (retired).
- **Live edit:** every row that is `editableLive`.

**G2b: Google Shopping, Performance Max and Demand Gen from the plan** (api, mongodb 1660–1669)
- Merchant Center link and status read; if not linked, a typed refusal plus a Connect link.
- **Shopping campaign:** feed, country, inventory filter by collection or product ids (from `productIds`), product groups and bids, priority, and local inventory.
- **Performance Max and Demand Gen** from the plan's assets, through the existing `google-pmax.ts` / `google-demand-gen.ts`.
- **YouTube:** Demand Gen. A Video campaign stays read_only ("Google's API does not create Video campaigns").
- The plan's Google share is split between Search, Shopping and YouTube by the app switches.

**G3: LinkedIn, in full** (api, mongodb 1670–1679, b2c post picker in G0)
- **Campaign groups:** use an existing group or create one, with group budget and schedule.
- **Campaigns** that are not boosts, created from the plan:
  - every objective the API offers
  - formats: single image, video, carousel and document (message and conversation ads are read_only with the reason if a sender is not set up), plus sponsoring an existing post
  - bidding: maximum delivery, cost cap, target cost and manual
  - pacing at create
  - ad rotation
  - audience facets from the plan (locations, company, job, education, interests and demographics, include and exclude with and/or)
  - matched audiences (contact and company lists from `biz_customer_list_audiences`, website retargeting)
  - audience expansion and LinkedIn Audience Network
  - the lead gen form at create (from an Ask, sending `askId`), conversions attached, tracking parameters, and the political-ad flag
- **Live edit:** name, dates, budget, bidding, targeting and status.
- **Fix:** a managed id resolves to the campaign URN in one helper, used by edit and tracking.

**G4: X from the plan** (api, mongodb 1680–1689)
- One orchestrated create: campaign, line item (every objective, goal and pay-by), then promoted posts (an existing post from the picker, or a new ad-only post), all paused, then switched on.
- **Targeting:** locations, age, gender, languages, devices, keywords, follower look-alikes, interests, topics, and custom audiences include and exclude.
- Frequency cap where the objective allows it. Placements.
- **Website tag:** read, create and status. Without it the plan states that X sales cannot be seen.
- **Live edit:** budget, targeting and status.

**G5: TikTok from the plan** (api, mongodb 1690–1699)
- A Smart+ create through `tiktokFetch`, relayed from fra1/iad1:
  - objective, Smart+ or manual
  - budget (CBO, lifetime or daily)
  - optimisation location and event (the selected pixel)
  - placements and targeting (automatic or custom)
  - bid strategy
  - schedule and dayparting
  - attribution
  - identity: a Spark code or brand
  - formats and texts
- A `reconcileCreate` so the managed row exists.
- **Live edit:** status and budget.
- The TikTok tab and the "Where it runs" row become available when the advertiser is connected.
- "Check" rows are resolved against the TikTok docs.

**G6: what the switches promise** (api, mongodb 1700–1709)
- **Stock guard:**
  - Uses the plan's `productIds`, with days of cover from `services/commerce/inventory.ts` `stockOfProduct`.
  - A schedule ends a plan's campaigns through `applyOps` (`set_status` paused) when cover falls below 5 days. The threshold is a plan setting, default 5.
  - Sends a Needs-you row and a work-log line.
  - Preflight runs "Stock lasts the whole campaign".
- **Weekly rebalance:** a schedule moves budget between a plan's channels toward the lowest cost per result (`ana_performance_snapshots` campaign_day). It reuses `thompson-allocator` and runs through `applyOps` within `autonomyLimits`: raises of at most 20% a step, cuts at once, and each move shows in Changes with undo.
- **Holdout region:**
  - Designed from `holdouts.ts`/`holdout-design.ts` for the plan's places.
  - Excluded at create on Meta and Google (G1a/G2a send `excluded_geo_locations`/negative geo).
  - Lift computed with `lift.ts` after the end date, and shown on the campaign Overview.
- **Overlap:**
  - A real check: the same app plus overlapping audience sets (`audience-exclusions.ts` `computeExclusions`) and the same products.
  - "Pause the old one when this starts" runs at Start through `applyOps`, with Undo on the Started page.
- **Offer check:** the structured `offer` is priced with `offer-budget.ts` (`grossMarginOf`, `sizeOfferToBudget`) against the profit guard. It says what the merchant would keep per order, and the preflight blocks a loss-making offer.
- **Landing check:**
  - `isPublicHttpUrl` + `checkUrlHealth`.
  - The page is resolved to a Shopify product or collection, to check stock.
  - Load time is measured server-side (time to first byte and total bytes, our own fetch; no third-party speed API). It reads "loads in about N s" and is marked Estimated.
- **Monthly limit:** `adsDailySpendLimit` and month pacing move into the api preflight.
- **End of a campaign:** a result summary on Overview, with the holdout comparison when there was one.

**G7: recommendations from the store's data** (api, mongodb 1710–1719, b2c)
- Drafts move server-side: `POST /v1/growth/plans/draft` is free and builds the plan from:
  - per-app cost per result over the last 90 days (`ana_performance_snapshots`, `ad_campaigns.performance`)
  - search volume for the products (`google-keyword-ideas`)
  - lead-form counts (`growth_asks`)
  - best posts (`readChannelWinners`)
  - product sales and seasonality (`loadSalesByProduct`)

  Each app's `note` is a sentence with its fact, such as "Reels brought hamper orders at ₹412 an order in November". The budget split follows cost per result, not fixed weights.
- **New campaign suggestions:** four, each with its one fact, from the same readers. Occasions come from our own rule table (no third-party data).
- **"Peakhour already drafted N plans":** a weekly free schedule drafts up to 2 plans per business, which are opened free.
- **"Make 2 more versions":** priced through Studio's existing action.
- **"Change the plan in words · Apply":** reuse `growth.plan_in_words` with the current plan (the price comes from the quote).

**G8: campaign pages after Start** (b2c, plus api reads)
- **Started:** per channel, what was actually created, its review state in plain words, and the channel's own refusal ("Meta says: …") with Fix (deep link to the setting) and Retry for that channel only.
- **Campaign page:** Overview metrics for every channel, not Meta only (`ana_performance_snapshots`). The Settings tab is fully editable from the spec. The Ads tab gets G1b's actions on Meta and the equivalents where the channel allows. Changes covers every channel.
- **Campaigns list:** plan rows group their channel campaigns.

### Wave 2: Ask helpers

One lane per area. Each adds an engine under `src/v1/ai/ask/engines/<area>/`, with:
- one additive line in `ENGINES`
- 3 to 6 helpers wrapping the existing readers listed
- a persona row (in its migration)
- page examples (handed to K9 through the engine's `examples`)
- tests covering scope, role, masking and `notAvailable`

| Lane | Area | Reuse these readers | Migrations |
|---|---|---|---|
| K1 | Sales, orders, products, stock, carts | `computeHomeTiles`, `buildCommerceSummary`, `readSalesWindow`, `loadSalesByProduct`, `computeSellThrough`, `stockOfProduct`, `getCatalogHealth`, `readDemandInsights`, `loadOrdersMatched`. Shoppers: counts and masked only. | 1724–1729 (1720–1723 are taken on master) |
| K2 | Content, posts, results, followers, Studio, Drive | `readContentResults`, `loadPostResults`, `readChannelWinners`, `readFollowerSeries`, `listPendingPosts`, `readNeedsOk`, `readWhatChanged`, `listCreatives`, `listHistory`, storage quota | 1730–1739 |
| K3 | Leads, inbox, conversations, reviews | `readInboxWaiting`, `readLeadsWaiting`, `listLeadCompanies`, `listWhatsAppConversations`, `listStorefrontConversations`, `loadSupportMetrics`, `loadSupportResults`, `loadChatRevenue`, review figures. Contact details masked. | 1740–1749 |
| K4 | Growth: campaigns, plans, results, budget and limits, decisions, audiences, creatives, tracking | `buildHome`, `buildOutcomes`, `readSalesFromAds`, `buildWeeklyFigures`, `listPlans`, `listDecisions`, `listWaitingReviews`, `loadCreativeInsights`, `buildMeasurementHealth`, `buildTrackingSummary`, `readLimitsView`, `planSpend`, `listCampaigns`. Cards: pause (anyone), approve a decision (decider role), open a plan draft. | 1750–1759 |
| K5 | Offers, markdowns, recommendations, WhatsApp and email marketing | `readLiveOffer`, `listCampaignHistory`, `loadMarkdownHistory`, `listRecentActions`, `readNeedsActionForBusiness`, `getCartRecoveryStatus`, `loadWaMarketingSettings`. Email results: `notAvailable` until a reader exists. | 1760–1769 |
| K6 | Peaks and billing (owner/admin), team, settings, autonomy, needs-you, work log | `getCreditsBalance`, `getUsageByTask`, `listCharges`, `getPeaksOutlook`, `listTeam`, `readLimitsView`, `agentBudgetState`, `computeNeedsYou`, `readWorkLog`, `computeAttention` | 1770–1779 |
| K7 | Website, SEO, analytics, presence on every page | the existing analytics and presence engines get areas and keywords; `computeSearchOutcomes`, `getTrackingView`, `getLatestVisibility`, `buildVisibility` | 1780–1789 |
| K8 | Cross-area: numbers and search | A **numbers** helper: a metric registry (sales, orders, spend, cost per result, leads, sessions, followers, Peaks…) × breakdown (channel, business, product, day, week) × window, served by the area readers (registered by K1–K7 through `kit.registerMetric`). A **search** helper over written content (posts, messages, reviews, lead notes, knowledge): recheck for an existing Atlas Search or text index, and use it; otherwise bounded indexed `$regex`; masked. | 1790–1799 |

**K10: Ask acts on the page** (api + b2c, no migration unless a prompt row: 1810–1819). Covers everything in section 1b under "Ask acts on the page". It also converts the plan page's remaining controls (the cards' switches, budget and date fields, goal chips) to ui-sdk parts, so the agent can see them.

**K11: interactive answers in Ask** (api + b2c, 1820–1829). Owner, 2026-12-06: "ui-sdk would be required in the Chat where the user interacts on Peakhour using Ask Me and Chats. We can create excellent UI experience in the Chat."

Helpers and the model can return typed **answer parts**, in a `ui` tool output with a zod schema in K0's kit. b2c renders each part with ui-sdk components in the message:
- **`choice`:** one or several options, such as which business, campaign or window. A RadioGroup, or a Select or Combobox for more than 6 options. The pick is sent back as the member's structured reply.
- **`form`:** a mini form for missing details, built from Field with Input, NumberInput, a date range, a product Combobox or Switch, plus a submit labelled with what happens next.
- **`setting_editor`:** a G0 editor rendered inline (location, audience, keywords, budget). Saving goes through the plan route.
- **`table`:** sortable, with Tabs for the window or business, and an "Open" source link.
- **`progress`:** a running job, such as a draft or Start, with Stop where the job allows it.
- **`action_card`:** K0's.

**Rules for answer parts:**
- Every part is agent-visible with a unique name.
- Anything that spends, sends or starts carries `data-agent-confirm`.
- A part a person answered becomes read-only in the thread history.
- A part is never the only way to answer: typing still works.
- Persona rows teach the model when to use a part instead of asking in prose. Tests cover each part's render, pick, submit and agent `act`.

**C1: Inbox chats on ui-sdk** (b2c, plus api if a route is missing, 1830–1839). The customer conversation screens under `/dashboard/inbox/**` (`src/components/inbox/**`):
- **Conversation list:** a keyboard-navigable Listbox with unread state, plus filters and search.
- **Thread and composer:**
  - a Textarea with "/" quick replies (Combobox over the saved replies);
  - a template picker Dialog (approved WhatsApp templates, with their price in Peaks where one applies);
  - attachments from Drive (DrivePicker stays the one media picker);
  - assign Menu, status Select and notes;
  - "Draft a reply" from Ask, inline, editable and never auto-sent.
- **Rules:**
  - Send carries `data-agent-confirm` ("Sends this reply to <masked customer>").
  - Every control is named.
  - It keeps every existing behaviour: consent, the 24-hour window, templates outside it, legal holds, masking.
  - Agent test, and prototype parity with the Inbox section.

### NQ: no repeated tasks or notifications (team report 2026-12-06; api and b2c; migrations 1840–1849 if needed)

The team saw the same task again and again. The api merges and the b2c only maps (E8). Five sources, plus the design gap:

1. **Blocked posts twice.** needs-ok `scheduled_posts` gives one row per `needs_action` post (`services/content/needs-ok.ts`), and attention groups the same posts ("Instagram posts blocked · 5 posts", `attention.ts`). Five parked posts make six rows.
   - In `buildNeedsYou` (`services/business/needs-you.ts`), make ONE row per channel and error: "5 posts need a fix on Instagram · Review". Keep the post ids for the detail page.
   - Drop `scheduled_items_blocked` alerts that needs-ok already covers.
2. **The same connection from two sources.** The summary's "Reconnect X" (`home-summary.ts`, `connHealth` in `channel-registry.ts`) and attention's "X webhook signature failing" or "X reconnect required · N posts blocked" both fire.
   - Dedupe by the key `conn:<connectionId>`. Keep one row per connection, preferring the reconnect, with the blocked-post count in its meta.
   - Attention's group skip also honours the summary's reconnect set, as needs-ok's `reconnectShownConnections` does.
3. **Failed posts, one row each, forever.** `failedRail` in `home-summary.ts` is the source.
   - Group per channel ("3 posts failed on Instagram · Fix").
   - Hide failures on a connection that already shows a reconnect.
   - Failures older than 14 days leave Needs you but stay on Content's failed list.
4. **Recurring drafts.** `fresh_recurring` and news write a batch per run. Group the needs-ok `repurposed` items by job and rule: "2 drafts from Monday special".
5. **Work log noise.** Every cron `bg_jobs` row is logged (`work-log.ts` `job` source). The upkeep kinds are `source_fetch`, `source_embed`, `general_source_fetch`, `news_*`, `beehiiv_sync_full` and `voice_card_refresh`.
   - Successful upkeep collapses to one row per kind per day ("Checked your sources · 12 times today"). Each failure stays its own row.
   - A `mode=summary` for Home groups by verb and pillar over the window, as the prototype shows: "Published 18 posts on 4 channels", "Replied to 255 customer conversations".
   - Activity keeps the per-item feed with the collapsing.
6. **Design gap.** The prototype's Home shows ONE row per pillar with a count: "Content · 3", up to 3 titles, "and 1 more".
   - The api adds `groups: {pillar, count, titles[≤3], more, href, verb, since}[]` next to `byPillar`.
   - Home renders `groups`; pillar homes and detail pages keep the deduped `byPillar`.
   - The header pill's `total` counts grouped rows, so a count never jumps for one root cause.
7. **Presence.** Move `presence-overview.tsx`'s own row skip (requests vs listing alerts) into `buildNeedsYou`.
8. **Ideas and plans.** Check whether an approved idea and the draft plan made from it both show. If they do, show only the plan.

Tests: pure tests for `buildNeedsYou` and `mergeWorkLog` cover every dedupe and grouping rule, with one fixture per source above. Mutation-check the dedupe keys.

### Wave 3: proof

- **K-EV:** a fixed set of 80 questions, at least 6 per area, plus whole-org, permission and Hinglish questions.
  - Each has the tools it should call and the facts it must contain.
  - The script runs against dev on Table Story; owner rule: no model runs until the build is complete.
  - It records answer accuracy, tool steps, time to first token and full time, and tokens.
  - **Pass bar:** at least 95% correct, no invented numbers, p50 full answer no slower than today's analytics questions.
  - Then reprice `ask_peakhour` from the measured worst case (charge the task; rate-card row by migration 1800–1809).
- **Re-audit:** four read-only slices against the prototype and this plan:
  - Ask
  - Meta and Google
  - LinkedIn, X and TikTok
  - automations and pages after Start
- **Fix lanes**, as in phase 3.
- **SX: security and tenant-integrity audit** (owner 2026-12-06: "security and integrity of data of a business and org is maintained as this is a SaaS product which will be used by many ORGs and many businesses"). It covers the whole product on feature-1 (api, b2c, mongodb), not only phase 4, and runs when every feature lane is merged and the PR to master is ready. Read-only slices find the problems; fix lanes fix them on the feature-1 branches, api included. Every finding gets a test that fails before its fix.
  - **S1: tenant isolation (api).**
    - Census every route: auth middleware, a pinned org AND business session, and the role gate.
    - Every Mongo read, write, aggregate `$lookup` and bulk op is filtered by orgId, plus businessId where the collection is per business. Check this by a script over `db.collection(...)` call sites, not by sampling.
    - IDOR tests: for each route that takes an id, an id from another org or business answers 404, never 403 with data, and never succeeds.
    - Background jobs, crons, webhooks and Ask helpers carry the job's own org and business, never a global query.
    - Caches are keyed by org, business and user.
    - Add a standing lint or test that fails a new unscoped query.
  - **S2: roles and money.**
    - Every spend, send, publish, delete and price change checks the role server-side, never only in the UI.
    - Spend limits and budget bounds are checked in the api before any platform call.
    - Idempotency keys guard Start, sends and payments, so nothing double-spends.
    - Ask and agent-tool actions (action cards, K10 tools) go only through the same guarded routes.
  - **S3: input and output.**
    - zod on every body, query and param, closed with `.strict()`.
    - Regexes are escaped.
    - URLs are validated (no `javascript:`, no SSRF to internal hosts on server fetches).
    - Markdown and HTML are sanitised.
    - File uploads are typed and size-capped.
    - Error responses never leak stack traces, other tenants' ids or secrets.
  - **S4: secrets and PII.**
    - Tokens are encrypted at rest.
    - `decryptPii` readers are limited to the allowlist.
    - Logs and Sentry hold no phone, email or tokens.
    - Agent snapshots carry `data-agent-secret` where needed.
    - Shopper PII is masked in Ask.
    - Cookies are httpOnly, Secure and SameSite, with per-site names.
    - The CORS allowlist is exact.
    - Webhooks verify their signatures and replay windows.
  - **S5: data integrity.**
    - Validators are closed and strict.
    - Migrations are idempotent, with the fresh replay green.
    - Every multi-document change is atomic, or compensates on failure.
    - Concurrent edits use version or conditional updates, and there are no lost updates.
    - Soft deletes are honoured by every reader.
    - Counters and ledgers (Peaks, spend) reconcile.
    - Mongo locks (`plt_locks`) guard crons that must not overlap.
  - **S6: abuse.**
    - Rate limits on auth, Ask, sends and exports.
    - Peaks are charged per task as the rules say, with no free path to a paid action.
    - Pagination caps.
  - **Output:** one ledger row per slice, listing each finding, its fix commit and its test.
- **PF: performance and quality pass** (owner 2026-12-06: "best in quality and performance"). Runs after the fix lanes, over the whole Console, not only phase 4 pages.
  - **Bundle:** `/dashboard` first load stays within the 905 KB budget. Every page's own chunk is measured; Ask, the campaign editors, automations and the ui-sdk parts load with `next/dynamic` where not shown first. Unused exports and dead files are removed (knip or ts-prune).
  - **Load:** mobile LCP (4x CPU, Lantern) on Home, Ask, Growth › New campaign, plan and Inbox is no worse than phase 3, and INP under 200 ms for typing in Ask and editing a channel tab.
  - **Data:** no request waterfalls (parallel react-query fetches, prefetch on nav hover), no refetch storms (staleTime set per hook), and lists over 50 rows are virtualised.
  - **Api:** p95 of the new read routes (settings spec, plan v2, Ask tools) under 400 ms on dev; every new Mongo query has an index (explain shows IXSCAN).
  - **Quality:** a visual match against the prototype per page at 1440 and 390 widths, keyboard and screen-reader checks on the ui-sdk parts, contrast 4.5:1, no console errors, and empty, loading and error states on every new screen.
  - Results go in a ledger row with the numbers before and after.
- **Gates:**
  - api: full suite through GitHub CI on `feature-1` (`gh workflow run CI --ref feature-1`).
  - b2c: tsc, lint and vitest.
  - mongodb: validate and replay.
- **Live checks:**
  1. Done 2026-12-06: feature-1.peakhour.ai calls `feature-1-api.peakhour.ai`.
  2. A browser pass on Ask and on Growth › New campaign → plan → Start.
  3. Start a plan against sandbox or test ad accounts where the channel has them (Meta sandbox ad account, Google test account, X sandbox, TikTok sandbox).
  4. LinkedIn has no sandbox: a real ₹ spend test on any channel is the owner's call and is never run without it.

## 3. Not in this phase
- The PCD filing does not change, because Ask adds no PII reader.
- Video campaigns on Google are not created; the API does not allow it.
- A production release is not part of this phase.

## 4. Ledger
Rows are added to `LEDGER.md` under "Phase 4" as lanes merge: commit per repo, migrations, and anything left open.
