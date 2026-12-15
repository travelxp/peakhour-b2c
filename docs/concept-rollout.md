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
| integrations | `/integrations` | no |
| pricing | `/pricing` | no |
| peaks | `/peaks` | no |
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

