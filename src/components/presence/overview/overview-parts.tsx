"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import {
  OVERVIEW_TILES,
  NEED_TONE,
  allShopsLabel,
  daysNote,
  didRows,
  replySpeed,
  replyTimeWords,
  shopsBehind,
  tileDelta,
  viewsSplitLine,
  answerScope,
  scopedHref,
  type FigureKey,
  type OverviewPart,
  type OverviewTopic,
  type OverviewPlace,
  type PresenceOverviewResponse,
} from "@/lib/presence-overview";

const LISTING = "/dashboard/presence/listing";
const REVIEWS = "/dashboard/presence/reviews";

/** The shop choice: "All N shops" and each shop. Drawn only when the business has several. */
export function PlaceSwitcher({ places, value, onChange }: { places: ReadonlyArray<{ locationName: string; title: string | null }>; value: string; onChange: (v: string) => void }) {
  if (places.length < 2) return null;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="presence-place" className="text-sm font-medium">
        Shop
      </label>
      <select id="presence-place" className="h-9 rounded-md border bg-background px-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="all">{allShopsLabel(places.length)}</option>
        {places.map((p) => (
          <option key={p.locationName} value={p.locationName}>
            {p.title?.trim() || p.locationName}
          </option>
        ))}
      </select>
    </div>
  );
}

const fmt = (n: number | null, f: (n: number) => string): string => (n === null ? "No figure" : f(n));

/** Said once at the top of a figure block: which shops are behind it and which days. Never a zero for a shop with no figure. */
export function figureNotes(o: PresenceOverviewResponse): string[] {
  const notes = new Set<string>();
  for (const t of OVERVIEW_TILES) {
    const n = daysNote(o.totals[t.key], o.window.to);
    if (n) notes.add(n);
  }
  return [...notes];
}

/** The four tiles. With several shops each says "all N shops" and names the shops behind it. A tile the network does not declare is not drawn. */
export function FigureTiles({
  o,
  declared,
  viewsSplit = false,
  compare,
  compareLabel,
  formatNumber,
  onRetry,
  failed,
}: {
  o: PresenceOverviewResponse;
  declared: ReadonlySet<string> | null;
  /** The network declares the views split, so the Profile views tile may say Maps and Search. */
  viewsSplit?: boolean;
  compare: boolean;
  compareLabel: string;
  formatNumber: (n: number) => string;
  onRetry: () => void;
  failed: boolean;
}) {
  const all = o.scope === "all";
  const tiles = OVERVIEW_TILES.filter((t) => declared === null || declared.has(t.key));
  if (failed) return <ErrorState what="your calls, directions and clicks" reason="The other figures on this page are fine." onRetry={onRetry} />;
  const notes = figureNotes(o);
  return (
    <div className="flex flex-col gap-2">
      <TileGrid>
        {tiles.map((t) => {
          const total = o.totals[t.key as FigureKey];
          const label = all ? `${t.label}, all ${o.allPlaces.length} shops` : t.label;
          if (total.current === null) return <Tile key={t.key} label={label} na={`${o.network.label} sent no figure for this window`} />;
          const behind = all ? shopsBehind(total, formatNumber) : "";
          // the Maps and Search words only where the network declares the split (`viewsSplit` prop)
          const one = t.key === "views" && viewsSplit ? viewsSplitLine(total, "Search and Maps together", formatNumber) : t.one;
          return <Tile key={t.key} label={label} value={formatNumber(total.current)} delta={tileDelta(total, compare, compareLabel)} source={behind ? (t.key === "views" ? `${one}. ${behind}` : behind) : one} />;
        })}
      </TileGrid>
      {notes.map((n) => (
        <p key={n} className="text-micro text-muted-foreground">
          {n}
        </p>
      ))}
    </div>
  );
}

/** "Your 3 shops": the shop needing most attention first, then one "All N shops" row of combined figures. */
export function ShopsTable({ o, onPick }: { o: PresenceOverviewResponse; onPick: (locationName: string) => void }) {
  const n = o.places.length;
  const calls = o.totals.calls.current;
  const directions = o.totals.directions.current;
  const sumCalls = calls !== null && directions !== null ? calls + directions : null;
  return (
    <section aria-label={`Your ${n} shops`} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Your {n} shops</h2>
        <span className="text-micro text-muted-foreground">the shop needing most attention first</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="sr-only">Rating, reviews waiting, listing score, calls and directions, and what needs attention, for each shop</caption>
          <thead>
            <tr className="border-b text-left text-micro text-muted-foreground">
              <th scope="col" className="py-1.5 pr-3 font-medium">Shop</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Rating</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Reviews waiting</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Listing score</th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">Calls + directions</th>
              <th scope="col" className="py-1.5 pl-3 font-medium">Needs</th>
            </tr>
          </thead>
          <tbody>
            {o.places.map((p) => (
              <ShopRow key={p.locationName} p={p} onPick={onPick} />
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold">
              <th scope="row" className="py-2 pr-3 text-left">{allShopsLabel(n)}</th>
              <td className="px-2 py-2 text-right tabular-nums">{fmt(o.rating.value, (v) => v.toFixed(1))}</td>
              <td className="px-2 py-2 text-right tabular-nums">{fmt(o.reviewsWaiting, String)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{o.listingScore.average === null ? "No score" : `${o.listingScore.average} average`}</td>
              <td className="px-2 py-2 text-right tabular-nums">{fmt(sumCalls, (v) => v.toLocaleString("en-US"))}</td>
              <td className="py-2 pl-3 text-micro font-normal text-muted-foreground">Totals add the shops together, over the same days</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {o.listingScore.read < o.listingScore.of ? <p className="text-micro text-muted-foreground">Listing score read for {o.listingScore.read} of {o.listingScore.of} shops.</p> : null}
    </section>
  );
}

function ShopRow({ p, onPick }: { p: OverviewPlace; onPick: (locationName: string) => void }) {
  const name = p.title?.trim() || p.locationName;
  return (
    <tr className="border-b last:border-b-0">
      <th scope="row" className="py-2 pr-3 text-left font-medium">
        <Button type="button" variant="link" className="h-auto p-0 text-left font-semibold" onClick={() => onPick(p.locationName)} aria-label={`Show only ${name}`}>
          {name}
        </Button>
      </th>
      <td className="px-2 py-2 text-right tabular-nums">{p.rating === null ? "No rating" : p.rating.toFixed(1)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{p.reviewsWaiting === null ? "Not known" : p.reviewsWaiting}</td>
      <td className="px-2 py-2 text-right tabular-nums">{p.listingScore === null ? "No score" : p.listingScore}</td>
      <td className="px-2 py-2 text-right tabular-nums">{p.callsAndDirections === null ? "No figure" : p.callsAndDirections.toLocaleString("en-US")}</td>
      <td className="py-2 pl-3">
        <StatusPill tone={NEED_TONE[p.need.level]}>{p.need.text}</StatusPill>
      </td>
    </tr>
  );
}

const partFailed = (o: PresenceOverviewResponse, ...parts: OverviewPart[]): boolean => parts.some((x) => o.failed.includes(x));

/** Reputation: how fast replies go and what the rating is. Praise and complaint themes come from the reviews summary, read in the same answer. */
export function ReputationCard({ o, onRetry }: { o: PresenceOverviewResponse; onRetry: () => void }) {
  const r = o.reputation;
  const topics = o.topics ?? null;
  const themeWords = (xs: readonly OverviewTopic[]): string => xs.map((t) => `${t.topic} (${t.count})`).join(" · ");
  const head = o.rating.value === null ? "no rating yet" : `rating ${o.rating.value.toFixed(1)} from ${o.rating.reviews.toLocaleString("en-US")} ${o.rating.reviews === 1 ? "review" : "reviews"}${r?.newReviews ? ` · ${r.newReviews} new` : ""}`;
  return (
    <section aria-label="Reputation" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Reputation</h2>
        <span className="text-micro text-muted-foreground">{partFailed(o, "reviews") ? "reviews could not be read" : head}</span>
      </div>
      {partFailed(o, "reviews", "reputation", "summary") ? <ErrorState what="your review figures" onRetry={onRetry} /> : null}
      {!partFailed(o, "reputation", "summary") && r ? (
        r.medianReplyMs !== null ? (
          <div className="flex items-start justify-between gap-3 text-sm">
            <span>
              <b className="block font-medium">Median reply time {replyTimeWords(r.medianReplyMs)}</b>
              {r.repliedWithinDay ? <span className="text-micro text-muted-foreground">Replies within a day: {r.repliedWithinDay.within} of {r.repliedWithinDay.timed}</span> : null}
            </span>
            <StatusPill tone={replySpeed(r.medianReplyMs).tone}>{replySpeed(r.medianReplyMs).label}</StatusPill>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No review was answered in this window, so there is no reply time to show.</p>
        )
      ) : null}
      {topics ? (
        <>
          {topics.praise.length ? <p className="text-sm"><b className="font-medium">What people praise</b><span className="block text-micro text-muted-foreground">{themeWords(topics.praise)}</span></p> : null}
          {topics.complaints.length ? <p className="text-sm"><b className="font-medium">What people complain about</b><span className="block text-micro text-muted-foreground">{themeWords(topics.complaints)}</span></p> : null}
        </>
      ) : null}
      <Button asChild size="sm" variant="outline" className="self-start">
        <Link href={scopedHref(REVIEWS, answerScope(o))}>Open reviews</Link>
      </Button>
    </section>
  );
}

/** What Peakhour did in the window: only what happened. */
export function DidCard({ o, onRetry, windowLabel }: { o: PresenceOverviewResponse; onRetry: () => void; windowLabel: string }) {
  const rows = o.did ? didRows(o.did, o.reputation?.medianReplyMs ?? null) : [];
  return (
    <section aria-label="What Peakhour did" className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">What Peakhour did</h2>
        <span className="text-micro text-muted-foreground">
          {windowLabel} · <Link className="underline" href="/dashboard/activity">Open Activity</Link>
        </span>
      </div>
      {partFailed(o, "did", "reputation", "summary") && !o.did ? (
        <ErrorState what="what Peakhour did" onRetry={onRetry} />
      ) : rows.length === 0 && partFailed(o, "did", "summary") ? null : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet in this window. Replies, posts and holiday hours Peakhour handles show up here.</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.key} className="border-t py-2 text-sm first:border-t-0">
              <b className="block font-medium">{r.title}</b>
              {r.detail ? <span className="text-micro text-muted-foreground">{r.detail}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {o.did && partFailed(o, "did") ? <p role="alert" className="text-micro text-destructive">Posts, holiday hours and spam counts could not be read, so they are left out.</p> : null}
      {o.did && partFailed(o, "summary") ? <p role="alert" className="text-micro text-destructive">Review reply figures could not be read, so they are left out.</p> : null}
    </section>
  );
}

export { LISTING };

/** "Words you do not show up for": searches whose words the listing text never uses, with the way to fix it. Nothing is drawn when the month is not in yet. */
export function UncoveredWords({ o }: { o: PresenceOverviewResponse }) {
  if (o.failed.includes("words")) return <p role="alert" className="text-micro text-destructive">Words you do not show up for could not be read.</p>;
  const w = o.uncoveredWords;
  if (!w || w.terms.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="uncovered-words">
      <h3 className="text-sm font-medium">Words you do not show up for</h3>
      <ul className="flex flex-col gap-1.5">
        {w.terms.map((t) => (
          <li key={t.term} className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0">
              <b className="font-medium">{t.term}</b>
              <span className="block truncate text-micro text-muted-foreground">Your description does not say: {t.missing.join(", ")}</span>
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{t.searches.toLocaleString("en-US")}</span>
          </li>
        ))}
      </ul>
      <Button asChild size="sm" variant="outline" className="self-start">
        <Link href={scopedHref(LISTING, answerScope(o), "edit-listing")}>Improve description</Link>
      </Button>
    </div>
  );
}
