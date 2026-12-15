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
| integrations | `/integrations` | no |
| pricing | `/pricing` | no |
| peaks | `/peaks` | no |
| help | `/help` | no |
| privacy | `/privacy-policy` | no |
| terms | `/terms` | no |
| data-deletion | `/data-deletion` | no |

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
