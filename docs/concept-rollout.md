# Concept website rollout

The 14 pages of the concept artifact, the route each one becomes, and whether it is built. Owner decisions (2026-12-15): the
artifact wins on copy; a capability the catalog marks beta, soon or off stays labelled; prices, currency and trial sentences come
from the catalog; the current site nav and footer stay; shared design lives under `.cx` in `src/components/concept`.

Each lane ticks its own row in its PR.

| Artifact page | Route | Done |
| --- | --- | --- |
| index | `/` | yes (lane 0) |
| shopify | `/shopify` | yes (lane 0) |
| commerce | `/commerce` | no |
| content | `/content` | no |
| growth | `/growth` | no |
| support | `/support` | no |
| presence | `/presence` | no |
| integrations | `/integrations` | yes (lane B, hub only) |
| pricing | `/pricing` | yes (lane B) |
| peaks | `/peaks` | yes (lane B) |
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

## Lane B notes (pricing, Peaks, integrations hub)

Left out of the artifact on purpose: the billing toggle and its own price card (the shared `ConceptPriceCard` already prints the monthly and
yearly price and the Peaks allowance from the catalog); the Peaks estimator (its rates are illustrative, "to be confirmed" in the artifact);
every "To confirm" placeholder; the artifact's hard-coded rupee prices, "50,000" and "14 days". The Support job "Draft a tricky reply" is
left out because it leans on the shared inbox, which is coming soon. The hub lists the catalog's connectors, so it also shows connectors the
artifact does not (for example Ghost or Mailchimp) with the status the catalog gives them.
