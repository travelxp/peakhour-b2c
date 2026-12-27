# Console shared parts

Import everything from `@/components/console`. Page lanes import, never edit (ask the foundation lane). Use `PageShell` + `PageHeader` for the frame, never a hand-rolled h1.
Rules: errors never look empty (use `ErrorState`), a missing number says why (`Tile na`), every Peaks action shows its price (`PriceButton`), confirm stops/spends/publishes/customer sends/autonomy raises (`ConfirmAction`).
Pillar colours: Tailwind utilities `text-pillar-{commerce|content|growth|support|presence}` / `bg-pillar-*` (aliases of chart-1..5 in globals.css).

## Page states
- `LoadingState({ shape?: "tiles"|"list"|"table"|"split"|"chart"|"form", label?, className? })` template-shaped skeleton, `role="status"`.
- `ErrorState({ what, reason?, onRetry? })` renders "Couldn't load {what}. {reason}" and a Try again button when `onRetry` is set.
- `EmptyState({ title, text?, action? })` dashed block.
- `NotAvailableYet({ what, title? })` for a block no endpoint feeds: "Not available yet: {what}." List each one as an API gap in your report.

## Tile and TileGrid
`Tile({ label, value?, unit?, delta?, source?, href?, na? })`. `delta = { value: "22%", tone: "good"|"bad"|"flat", vs?: w.compareLabel }`; build it with `deltaOf(now, prior, { higherIsBetter?, vs?, asPoints? })` (undefined when there is no usable prior). `na` is the reason text shown instead of the value. `TileGrid` lays tiles out (auto-fit, min 10rem).
```tsx
<TileGrid><Tile label="Orders" value="31" delta={deltaOf(cur, prev, { vs: w.compareLabel })} source="organic post links only" /></TileGrid>
```

## WindowPicker and useWindow
`<WindowPicker />` goes in `PageHeader actions`. `useWindow()` returns `{ window, compare, from, to, prevFrom, prevTo, label, compareLabel, days, set }`; dates are UTC `YYYY-MM-DD`, `prev*` are null when compare is off. URL: `?window=7d|28d|90d|custom` (`&from=&to=`), `?compare=off`. Default 28d vs prior 28d. Pass `w.from/w.to` to your hooks. A block that cannot follow the window states its own window in its source line.

## TrendChart
`TrendChart({ data: [{ date, value, prior? }], pillar, label, ariaLabel, priorLabel?, height?, valueFormatter?, emptyLabel? })`. Area in the pillar colour, dashed prior line when any point has `prior`, last point marked. `ariaLabel` is required and should state the headline.

## BreakdownTable
`BreakdownTable({ caption, columns, rows, rowKey, segs?, seg?, onSeg?, initialSort?, empty? })`. Column: `{ key, header, numeric?, render?, sortValue? }`; numeric columns are right-aligned, tabular and sortable. The seg ("By channel | By post | By kind") is controlled.

## NeedsYouList and AlsoWaitingLine
`NeedsYouList({ items: NeedsYouRow[], status?: "ok"|"error"|"loading", onRetry?, title?, summary?, alsoWaiting?, alsoReasons?, alsoAtLeast?, alsoHidden?, alsoOnly?, emptyText? })`. Row: `{ id, icon?, title, meta?, verb, href? | onAction?, price?, pillar? }` (a `NeedsYouItem` from `useNeedsYou` fits). `pillar` shows a coloured pillar word. Error never says "nothing waiting". `alsoWaiting` adds the uncounted line (`null` counts print "?").
```tsx
const needs = useNeedsYou();
<NeedsYouList items={needs.byPillar.content} status={needs.status} onRetry={needs.refetch} alsoWaiting={needs.alsoWaiting} alsoReasons={needs.alsoWaitingReasons} alsoAtLeast={needs.alsoWaitingAtLeast} alsoHidden={needs.alsoWaitingHidden} alsoOnly={["comments"]} />
```

## WorkLog
`WorkLog({ rows: WorkLogRow[], status?, onRetry?, title?, windowLabel?, activityHref?, emptyText? })`. Rows are past-tense verb sentences (`WORK_LOG_VERBS`). Feed it from `useWorkLog({ pillar?, window })`.

## QueueSplit (T2)
`QueueSplit({ items, itemKey, renderItem, renderDetail, placeholder?, selectFirst?, listLabel? })`. 340px list beside the detail, stacked below 1024px. The selected row is `?item=`; it defaults to the first item.

## PriceButton
`PriceButton({ price?, ...ButtonProps })`. `price`: number gives "· N Peaks", `0` gives "· free", `{ upTo: n }` gives "up to N Peaks", undefined shows no figure. `priceLabel(price)` is the same text for a link or chip. Read the number from a quote or rate hook, never a literal.

## ConfirmAction
`ConfirmAction({ open, onOpenChange, title, what, where?, stops?, cost?, confirmLabel, cancelLabel?, onConfirm, destructive?, inline?, pending? })`. `cost` is a Peaks price or your own string ("₹2,500 ad spend", "billed by Meta"). Dialog by default, in-page card with `inline`. Verbs: "Yes, spend ₹2,500", "Publish", "Stop everything"; never "Ship it".

## TabsStrip
`TabsStrip({ tabs: { key, label, href?, count? }[], pinnedTitle?, label? })`. Tabs with `href` are sub-routes; the rest live in `?tab=` (first tab = no param). Sticky at the top of `[data-slot=dashboard-scroll]`; once stuck it shows `pinnedTitle` and a shadow (IntersectionObserver sentinel). Place it directly after `PageHeader`, inside `PageShell`, with no `overflow` ancestor between it and the scroll container. `activeTabKey()` is the pure matcher.

## StatusPill
`StatusPill({ tone?: "crit"|"high"|"med"|"ok"|"gold"|"info"|"lock"|"learn", children })`. Always pass the word.

## ChannelLogo and the catalogue
`ChannelLogo({ channel, showName?, size? })` and `ChannelLogoStack({ channels })` render the official logo from `lib/channel-catalogue.ts` (`CHANNEL_CATALOGUE`, `channelEntry(key)`, `channelName(key)`; aliases such as `twitter` resolve). Unknown keys render the name only. Never type a letter as a logo.

## Toolbar
`Toolbar({ chips: { key, label, count? }[], value, onChange, search?, moreFilters? })`: the one filter row; `moreFilters` goes behind a "More filters" popover.

## Hooks
- `useNeedsYou()` (`@/hooks/use-needs-you`): `{ total: number|null, byPillar, alsoWaiting: { inbox, leads, comments, googleReviews } (each number|null), status, refetch }`. `total === null` means unreadable: show "?".
- `useWorkLog({ pillar?, window })` (`@/hooks/use-work-log`): `{ rows, status, note?, refetch }`; `note` is set when the feed covers less than the window.
Sources and gaps (api rows CB-2, CB-3) are documented at the top of each hook file.

## Shell, nav and header (F0, for reference)
- Navigation data: `src/lib/dashboard-nav.ts` (`PILLAR_NAV`: Today, Grow, Store, Account), words in `src/lib/nav-copy.ts`. Page lanes never edit them. A `legacy: true` nav-copy entry marks a route that still renders at its old address; delete the entry when you turn that route into a `redirect()`.
- Header: `components/dashboard/console-header.tsx` (crumb from `crumbFor`, Ask or go to, `Needs you · N`, Peaks chip, business switcher, account chip). Phones get a title row, a bar of icons, and the bottom bar (`lib/mobile-tabs.ts`: Home, Inbox, Content, Growth, More; Growth never drops off for a Commerce org and Store is under More).
- The dashboard scroll area is `[data-slot="dashboard-scroll"]`; its padding sits on an inner column so `TabsStrip` sticks flush at the top.
