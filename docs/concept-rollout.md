# Concept kit: how it works

Every public page renders in the concept design (the Ink, Day and Peak look), scoped under the `.cx` wrapper. The rollout is
finished; this page is the short guide to what exists and the rules a new page follows. The signed-in dashboard, auth, onboarding,
claim, share and cms keep their own chrome and are not part of the kit.

Owner decisions (2026-12-15): the concept artifact wins on copy; a capability the catalog marks beta, soon or off stays labelled;
prices, currency and trial sentences come from the catalog; the site keeps its own nav and footer (`DaylightShell`).

## Where things live

- `src/components/concept/root.tsx`: `ConceptRoot`, the `.cx` scope (tokens, fonts, element defaults in `@layer base`).
- `src/components/concept/concept.css`: all concept CSS, every rule under `.cx`. Kit rules are `.cx .kit-*` at the end. Unlayered
  `.cx` rules beat Tailwind layers, so a kit component carries no Tailwind utilities.
- `src/components/concept/img.tsx` (`Cimg`): images and official logos from `public/concept/img` and `public/concept/logos`.
  Fonts are in `public/concept/fonts`.
- `src/components/concept/kit`: the building blocks for template pages (below).
- `src/components/concept/pillar-page.tsx`, `pillar-mocks.tsx`, `pillar-route.tsx`: the five pillar pages.
- `src/components/concept/home-*.tsx`, `shopify-try.tsx` (with `shopify-try-keys.ts`), `faq.tsx`, `price-card.tsx`,
  `integration-strip.tsx`, `integrations-grid.tsx`, `site-video.tsx`, `help-search.tsx`: page-specific and shared parts.
- `src/components/marketing/seo/*`: the template pages (`HubPage`, `DirectoryPage`, `FeaturePage`, `ComparisonPage`, `GuidePage`,
  `SolutionPage`, ...) and `Frame`, which draws kit markup. JSON-LD, the draft ribbon, `safeHref` and the catalog CTA live there.
- `src/content/pages/*`: page records and copy; `src/lib/seo/*`: approvals, claims and content hashes.

## Page inventory

| Route | Built from |
| --- | --- |
| `/`, `/shopify` | `home-*.tsx`, `shopify-page-view.tsx` |
| `/commerce`, `/content`, `/growth`, `/support`, `/presence` | `pillar-page.tsx`, records in `src/content/pages/pillar-concept.ts` |
| `/integrations`, `/pricing`, `/peaks`, `/help` | own page files, `ConceptPriceCard`, `IntegrationsGrid`, `HelpSearch` |
| `/privacy-policy`, `/terms`, `/data-deletion`, `/cookie-policy`, `/help/data-retention` | `LegalPage` (text pinned by `legal-golden.json`) |
| `/features/*`, `/shopify/features/*` | `FeaturePage`, `ShopifyFeaturePage`, `DirectoryPage` |
| `/compare/*`, `/shopify/compare/*` | `ComparisonPage` |
| `/guides/*`, `/shopify/guides/*` | `GuidePage` with `KitGuide` |
| industries, solutions, platforms, integration details | `IndustryPage`, `SolutionPage`, `PlatformPage`, `IntegrationPage` |
| `/about`, `/how-it-works`, `/contact`, `/coming-soon`, `/launch-partner`, `/pricing/teams`, the public 404 | kit components |

## The kit (`src/components/concept/kit`)

| Component | What it is |
| --- | --- |
| `KitHero` / `KitCrumbs` | first screen: the page's one h1, direct answer, up to two actions, optional art |
| `KitBand` | a `.band` section with eyebrow, h2 and lede; `tone` is `day`, `tint` or `ink` |
| `KitCards` | the one card grid (title, body, meta, status chip, foot, link); an odd last card spans the row |
| `KitSteps`, `KitFacts`, `KitBullets`, `KitListCard`, `KitDefs` | numbered steps, key/value card, short lists, term/definition grid |
| `KitCompare` | accessible comparison table in a labelled, focusable scroll region |
| `KitFaq`, `KitFinal`, `KitRelated`, `KitGuide` | FAQ, the yellow closing band, related links, guide with contents list |

## Rules every page follows

- Copy: the artifact's words, except where a claim has no capability record or the record says beta or soon: then the page keeps the
  chip or the narrower sentence (see `liveItem` and `soonItem` in `src/content/pages/hub-helpers.ts`). Retired names stay retired
  (`retired-names.test.ts`, `no-retired-plan-names.test.ts`).
- Prices, currency and trial wording come from the catalog (`lib/pricing`, `lib/trial-copy`); with an unknown signup mode promise no trial.
- Video: `SiteVideo` and `src/content/videos.ts`, one entry per video.
- Logos: official artwork only (`public/concept/logos`, `public/brand`); sample content stays labelled as a sample.
- Accessibility: contrast 4.5:1 for small text, no opacity fades on text, underlined in-text links, headings in order.
- Spacing: the shared `.band` rhythm (56px phone, 112px desktop), 20px gutter, 1200px container; no per-page padding overrides.
- A value exported from a `"use client"` module and read by a server component becomes a client reference: keep shared constants in a
  plain `.ts` module (see `shopify-try-keys.ts`).
- Approvals: changing the copy of a page that has a review record moves its content hash. Run
  `npx tsx scripts/seo/review-manifest.ts --write`, set the page's row in `src/lib/seo/approvals.ts` to the new hash, run `--write` again.

## Where pages say less than the artifact

- Support is Coming soon; COD confirmations (Commerce) are live. Presence is Beta; Search watch is Coming soon.
- Content connects to Facebook Pages, Instagram, LinkedIn, X and Beehiiv; TikTok shows only when the catalog publishes it;
  WordPress, YouTube and Threads are soon. Growth: Meta Ads and X Ads today; the other ad apps are soon.
- Commerce catalogue checks: thin descriptions, missing photos and gaps in details, not Google price mismatches.
- Pricing and Peaks: no billing toggle or own price card (the shared price card prints catalog prices), no Peaks estimator, no
  hard-coded rupee prices or trial days. The integrations hub lists the catalog's connectors with the catalog's status.
- Legal pages keep the repo's reviewed text word for word; the artifact's placeholders and its rupee price and "14 days free" are not published.
- `/help`: trial and Peaks allowance come from the catalog; the contact line uses the general address and `/contact`.
