# Concept website rollout

The 14 pages of the concept artifact, the route each one becomes, and whether it is built. Owner decisions (2026-12-15): the
artifact wins on copy; a capability the catalog marks beta, soon or off stays labelled; prices, currency and trial sentences come
from the catalog; the current site nav and footer stay; shared design lives under `.cx` in `src/components/concept`.

Each lane ticks its own row in its PR.

| Artifact page | Route | Done |
| --- | --- | --- |
| index | `/` | yes (lane 0) |
| shopify | `/shopify` | yes (lane 0) |
| commerce | `/commerce` | yes (lane A) |
| content | `/content` | yes (lane A) |
| growth | `/growth` | yes (lane A) |
| support | `/support` | yes (lane A) |
| presence | `/presence` | yes (lane A) |
| integrations | `/integrations` | yes (lane B, hub only) |
| pricing | `/pricing` | yes (lane B) |
| peaks | `/peaks` | yes (lane B) |
| help | `/help` | yes (lane C) |
| privacy | `/privacy-policy` | yes (lane C) |
| terms | `/terms` | yes (lane C) |
| data-deletion | `/data-deletion` | yes (lane C) |

## Rules every page follows

- Copy: the artifact's words. Where a claim has no capability record, or the record says beta or soon, the page keeps the chip
  or sentence that says so (see `liveItem` and `soonItem` in `src/content/pages/hub-helpers.ts`).
- Video: `SiteVideo` and `src/content/videos.ts`, one entry per video.
- Logos: official artwork only (`public/concept/logos`, `public/brand`).
- Accessibility: contrast 4.5:1 for small text, no opacity fades on text, underlined in-text links.
- Spacing: the shared `.band` rhythm (56px phone, 112px desktop), no per-page padding overrides.
- Approvals: changing the copy of a page that has a review record moves its content hash. Regenerate with
  `npx tsx scripts/seo/review-manifest.ts --write` and add the page's approval row in `src/lib/seo/approvals.ts`.

## Design-system sync log

- 2026-12-15 (lane 0): `concept.css` re-derived against the updated artifact. New rules taken: the spine diagram
  (`.th3 .sp .sh3 .hd-bad .hd-good .ev .rows2 .sr .sn .lo2 .sx2`, keyframes `cx-spine` and `cx-pipe2`), big thoughts
  (`.thoughts.big`, `.prob .after`), hero bottom padding, `.lgo`. Not taken because no artifact page uses them any more:
  journey, drag-to-compare, shared-context ring v3.3, hero film, `.snd`, `.playb` (the film uses `SiteVideo`), the nav
  additions (`.shp-tab`, `.clockr`, nav spacing), since the site keeps its own nav.

## Shared templates (lane D)

> Historical: the `.kx` bridge described below was removed in lane I once every template was on the kit.

The ~95 pages that are not in the artifact render through the SEO kit (`src/components/marketing/seo/*`): features, compare,
/shopify/features, /shopify/compare, integration details, guides, industries, how-it-works, about, plus contact, coming-soon,
launch-partner, the 404 and /pricing/teams. They are Tailwind, not `.cx`, so they do not use the `.cx` element rules (an
unlayered `.cx p{margin:0}` would beat every utility). Instead:

- `.kx` (end of `concept.css`) maps the daylight tokens to the concept: Ink, Day, Peak, Instrument Sans and Geist Mono, the
  stone borders, the yellow `--brand` with ink text on it, `--brand-strong` as the deep amber for small text. It is on the
  `<main>` of `Frame` and of the pages above; Header and Footer are outside it and keep the current nav and footer.
- `kx-styles.ts` is the kit's rhythm (1200px container, `max(5vw,20px)` gutter, `clamp(56px,8vw,112px)` bands, the h1/h2 scale
  and tracking, the `.kick` eyebrow, 20px cards). `styles.ts` is unchanged for the pages that are not the kit's
  (auth, /pricing, /peaks, legal), so another lane's page is never restyled from here.
- The buttons (`kx-btn kx-pk`, `kx-ln`), the FAQ (`kx-faq`) and the closing band (`kx-fin`) are plain classes in `concept.css`.
- No words, links, status chips or JSON-LD changed, so no content hash moved. Pages that still use `styles.ts` and sit in
  `.kx` (contact, coming-soon, launch-partner, 404, /pricing/teams) take the palette and fonts but keep their own spacing.


## Pillar pages (lane A)

`/commerce /content /growth /support /presence` share one component set (`src/components/concept/pillar-page.tsx`, sample screens in
`pillar-mocks.tsx`, the route in `pillar-route.tsx`). Each page is a record in `src/content/pages/pillar-concept.ts` (the artifact's
words; every job and page status is read from the capability records) beside its HubContent (claims, limits, related links), which a
"What works today" band prints. Where the artifact says more than the records allow, the page says the narrower thing:

- Support is Coming soon (WhatsApp support assistant is in development); COD confirmations (Commerce) are live.
- Presence is Beta; Search watch is Coming soon (Search Console is in development).
- Content connects to Facebook Pages, Instagram, LinkedIn, X and Beehiiv (live in the records); TikTok shows only when the catalog
  publishes it; WordPress, YouTube and Threads are soon.
- Growth: Meta Ads and X Ads today; LinkedIn Ads, Google Ads and TikTok Ads are soon.
- Commerce catalogue checks: thin descriptions, missing photos and gaps in details (what the audit checks), not Google price mismatches.

## Lane B notes (pricing, Peaks, integrations hub)

Left out of the artifact on purpose: the billing toggle and its own price card (the shared `ConceptPriceCard` already prints the monthly and
yearly price and the Peaks allowance from the catalog); the Peaks estimator (its rates are illustrative, "to be confirmed" in the artifact);
every "To confirm" placeholder; the artifact's hard-coded rupee prices, "50,000" and "14 days". The Support job "Draft a tricky reply" is
left out because it leans on the shared inbox, which is coming soon. The hub lists the catalog's connectors, so it also shows connectors the
artifact does not (for example Ghost or Mailchimp) with the status the catalog gives them.
## Lane C: Help and legal pages (2026-12-15)

- The artifact's privacy, terms and data-deletion pages are placeholders ("[To be provided]", "Placeholder page" note), so
  none of their copy is published. The repo's legal text is kept word for word (pinned by `legal-golden.json`); only the
  layout moved: `LegalPage` now renders inside `.cx` (page head, 46rem reading column, contents rail, "Last updated" stamp).
  Cookie policy and `/help/data-retention` use the same component and follow.
- Differences the owner should know about: the artifact's terms page quotes a rupee price and "14 days free"; the repo's
  terms have no such lines and pricing and trial wording come from the catalog. The artifact's lede lines ("How Peakhour
  handles...", "The agreement between you and Media Worldwide Limited...") are not added: they are copy the legal team
  has not reviewed.
- `/help` is new (registry id `help`, `src/content/pages/help.ts`). Reworded from the artifact: the trial sentence and the
  Peaks allowance come from the catalog; "delivery times" is dropped from the shop assistant line (only catalogue and
  policies are claimed); the CONFIRM line uses the approved home wording (the "within the time shown" clause is not
  backed). "Talk to a person" uses the general contact address and /contact: the artifact's WhatsApp number and hours were
  "[To be provided]".


## Kit (lane F)

Every public page now renders in the concept, not only the 14 artifact pages. `src/components/concept/kit` holds the pieces; all CSS is
`.cx .kit-*` at the end of `concept.css` (no Tailwind utilities inside a kit component, because unlayered `.cx` rules beat Tailwind layers).

| Component | Props | What it is |
| --- | --- | --- |
| `KitHero` / `KitCrumbs` | `crumbs` (slot), `kicker`, `status`, `h1`, `lede`, `primary`, `secondary`, `note`, `art` | first screen, the page's one h1 and direct answer; two columns from 900px with `art` |
| `KitBand` | `id`, `eyebrow`, `title`, `lede`, `tone` (`day` / `tint` / `ink`) | a `.band` section with eyebrow and h2; the id is the first attribute |
| `KitCards` | `items` (`title`, `body`, `meta`, `chip`, `foot`, `href`, `heading`), `cols`, `compact` | the one card grid; an odd last card spans the row |
| `KitSteps` | `steps` | numbered steps, a row from 900px for three or four |
| `KitFacts`, `KitBullets`, `KitListCard` | `title`/`facts`, `items` | key/value card and short lists |
| `KitCompare` | `caption`, `corner`, `columns`, `rows` | accessible table in a labelled, focusable scroll region |
| `KitFaq` | `faqs`, `id`, `kicker`, `title` | the concept FAQ (`faq.tsx`) |
| `KitFinal` | `headline`, `body`, `primary`, `secondary` | the yellow closing band with the catalog CTA |
| `KitRelated` | `links` | related links as cards, cut at six |

`Frame` renders inside `ConceptRoot` (with `kx` beside `cx`, so the Tailwind bodies of templates not yet on the kit keep their tokens)
and its seo wrappers (`PageHero`, `Section`, `FaqSection`, `CtaBand`, `Breadcrumbs`, `ContextualLinks`, `CapabilityStatus`/`StatusChip`,
`ProofStrip`, `WorkflowSteps`, `DetailSection`, `DirectoryGrid`, `PlatformChooser`, `ComparisonTable`, `FactsCard`/`Bullets`/`ListCard`)
keep their props and draw kit markup. JSON-LD (BreadcrumbList, FAQPage), the draft ribbon, `safeHref` and the catalog CTA are unchanged.

- Fully on the kit: `HubPage`, `DirectoryPage`, and everything the shared sections draw (hero, bands, FAQ, related, closing, status chips,
  steps, detail cards, platform cards, comparison matrix).
- Lane H: `SolutionPage`, `IndustryPage` (also `/industries/fashion-apparel`), `PlatformPage` and `IntegrationPage` bodies are on the kit
  (`KitCards`, `.kit-prose`, `.kit-narrow`); `ProofStrip` uses `.kit-demo` and `.kit-tile`. Industry use-case cards show the pillar as the card foot (it was an eyebrow above the title); `.kit-bul.kit-lg` is the larger bullet size. Render and content-parity tests: `solution-industry-platform-integration.test.tsx`.
- Still partly Tailwind (lane I converts the bodies; Feature and ShopifyFeature are lane G): Comparison
  (its pricing table), Guide, plus `/how-it-works` and about. Their bare `p` and `h3` get small defaults from `.cx .kit-bd` so they stay readable.
- Not in the kit: contact, coming-soon, launch-partner, the 404 (`kx` only); `/pricing/teams` wraps its trail and links in a local `.cx`.

## Lane I: compare, guides, about, how-it-works, small pages (2026-12-16)

Converted from Tailwind to the kit. With every template lane merged, `.kx` (the Tailwind token bridge), `kx-styles.ts` and `Frame`'s `kit` prop are
removed: no page uses `.kx` any more.

| Page | Route | Done |
| --- | --- | --- |
| ComparisonPage (use cases, matrix, pricing table, suitability, limits, more) | `/compare/*`, `/shopify/compare/*` (every brief) | yes |
| GuidePage (new `KitGuide`: contents list + sections) | `/shopify/guides/*`, `/guides/*` | yes |
| About | `/about` | yes |
| How it works | `/how-it-works` | yes |
| Contact | `/contact` | yes |
| Coming soon teaser | `/coming-soon` (and every gated URL in production) | yes |
| Launch partner (form rewritten without shadcn inputs) | `/launch-partner` | yes |
| Agency and Enterprise | `/pricing/teams` | yes |
| Public 404 | `PublicNotFoundBody` | yes |

Kit additions (all generic, `.cx` rules at the end of `concept.css`): `KitGuide`, `KitCard.level` (h2 for a grid that holds a page's first
headings), `KitHero` with no primary action, `.kit-two`, `.kit-plan`, `.kit-perks`, `.kit-lsteps`, `.kit-in` form fields.

Notes: the coming-soon hero no longer carries `ShopifyHeroDemo` (a Tailwind client component cannot sit inside `.cx`, whose element rules beat
utilities); a "Try it on a sample store" band reuses the /shopify wording and `ShopifyTry`. `shopify-hero-demo.tsx` is now unused. The 404
renders a plain `.cx` main, not `ConceptRoot`, because a client component must stay off the root not-found import path (bundle budget).
Contact cards lost their drawn icons (the kit card has no icon slot). No words, links, statuses, JSON-LD or content hashes changed.

## Feature templates (lane G)

`FeaturePage` (`/features/*`, `/peakhour-summit`) and `ShopifyFeaturePage` (`/shopify/features/*`) bodies are on the kit, with no
Tailwind utility left in them. The two list pages (`/features`, `/shopify/features`) are `DirectoryPage`, already on the kit. There is
no bespoke page body under those routes: every one calls one of the two templates. New kit piece: `KitDefs` (a grid of term/definition
cards, `mono` for permission names), with `.kit-pair` (two boxes side by side), `.kit-defs`, `.kit-sub` (a sub-block under a rule) and
`.kit-tile` in `concept.css`. `ProofStrip` now draws its "SAMPLE STORE" label as the kit's `.kit-demo` pill (same words, still visible).
Tests: `feature-templates.test.tsx` renders every feature page (one h1, no heading skip, kit markup, safe hrefs).
No copy, status, link, JSON-LD or hash changed.
