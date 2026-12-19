"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { MessageSquare, SquareCheckBig } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { NeedsYouList, type NeedsYouRow } from "@/components/console/needs-you-list";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog } from "@/components/console/work-log";
import { ListingScoreCard } from "@/components/presence/listing-score-card";
import { SearchTermsSection } from "@/components/presence/search-terms-section";
import { PresenceFrame } from "@/components/presence/presence-frame";
import { PresenceSetupGate } from "@/components/presence/presence-setup";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { useWorkLog } from "@/hooks/use-work-log";
import { useEditCapabilities, useListingChanges } from "@/hooks/use-presence-edit";
import { useListingQuery } from "@/hooks/use-presence-listing";
import { useLocale } from "@/hooks/use-locale";
import { useNow } from "@/hooks/use-now";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { foundByView } from "@/lib/presence-found-by";
import { presenceApi } from "@/lib/api/presence";
import { requestStatus } from "@/lib/presence-edit";
import { declaredMetrics, drawsInsights, NOT_AVAILABLE_YET, presenceInsightsQueryKey, primaryEntry } from "@/lib/presence-panels";
import { insightsDaysToAsk, waitingCount, windowTotals } from "@/lib/presence-console";
import { REVIEW_SUMMARY_QUERY_KEY, summariesOf } from "@/lib/review-summary";

const REVIEWS = "/dashboard/presence/reviews";
const REQUESTS = "/dashboard/presence/requests";

/** The four totals, the figures the api sends day by day. A tile with no figure says so; it never shows 0. */
const TILES = [
  { key: "views", label: "Profile views", source: "on search and maps" },
  { key: "calls", label: "Calls", source: "taps on Call in your listing" },
  { key: "directions", label: "Directions", source: "route requests to your listing" },
  { key: "websiteClicks", label: "Website clicks", source: "taps through to your website" },
] as const;

function Body({ scope }: { scope: PresenceScope }) {
  const w = useWindow();
  const router = useRouter();
  const now = useNow();
  const { formatNumber } = useLocale();
  const needs = useNeedsYou();
  const log = useWorkLog({ pillar: "presence", window: w });
  const { panelLocation: location, panelNetwork: network } = scope;

  const listingQ = useListingQuery(location, network);
  const entry = primaryEntry(listingQ.data);
  const caps = useEditCapabilities();
  const changes = useListingChanges(listingQ.data?.listing?.id);
  const setup = listingQ.data?.setup;
  const canAsk = setup === "ready" || setup === "sync_failing";
  const askDays = insightsDaysToAsk(w.days, w.compare);
  const insightsQ = useQuery({
    queryKey: presenceInsightsQueryKey(askDays, location, network),
    queryFn: () => presenceApi.insights(askDays, location, network),
    enabled: canAsk && drawsInsights(entry ?? { capabilities: scope.aboutNetwork?.capabilities }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const summaryQ = useQuery({
    queryKey: [...REVIEW_SUMMARY_QUERY_KEY, location ?? "all", network ?? "default"],
    queryFn: () => presenceApi.reviewSummary(undefined, location, network),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const foundByQ = useQuery({
    queryKey: ["presence-found-by", location ?? "all", network ?? "default"],
    queryFn: () => presenceApi.foundBy(location, network),
    enabled: canAsk && drawsInsights(entry ?? { capabilities: scope.aboutNetwork?.capabilities }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const foundBy = foundByView(foundByQ.data, entry?.label ?? scope.fallbackLabel ?? "Your listing's network");

  const declared = new Set<string>(declaredMetrics(entry?.capabilities ?? scope.aboutNetwork?.capabilities).map((m) => m.key));
  const tiles = TILES.filter((t) => declared.has(t.key));
  const showInsights = drawsInsights(entry ?? { capabilities: scope.aboutNetwork?.capabilities });
  const totals = insightsQ.data ? windowTotals(insightsQ.data.series, w.days, new Date(now), TILES.map((t) => t.key)) : null;
  const label = entry?.label ?? scope.fallbackLabel ?? "your listing";

  const waitingChanges = caps.data && entry && changes.data ? waitingCount(changes.data.items, (c) => requestStatus(c, entry.label, caps.data.can, entry.publishing ?? null)) : null;
  const unanswered = summaryQ.data ? summariesOf(summaryQ.data).reduce((n, s) => n + s.unanswered, 0) : null;

  // Needs you: reviews and requests from the reads above, then every other presence row the shared list holds (a reconnect, a listing alert).
  const rows: NeedsYouRow[] = [];
  if (unanswered) rows.push({ id: "reviews", icon: <MessageSquare className="size-4" />, title: `${unanswered} ${unanswered === 1 ? "review" : "reviews"} waiting for a reply`, meta: "Worst first", verb: "Open Reviews", href: REVIEWS });
  if (waitingChanges) rows.push({ id: "requests", icon: <SquareCheckBig className="size-4" />, title: `${waitingChanges} ${waitingChanges === 1 ? "change" : "changes"} to your listing to approve`, meta: `${label} shows nothing until you approve`, verb: "Review change", href: REQUESTS });
  // The api already holds ONE row per cause (a request row collapses to one there), so nothing is skipped here.
  for (const it of needs.byPillar.presence) {
    rows.push({ id: it.id, title: it.title, meta: it.meta, verb: it.verb, href: it.href });
  }
  const needsStatus = needs.status === "error" || (summaryQ.isError && !rows.length) ? "error" : needs.status === "loading" && !rows.length ? "loading" : "ok";
  const summaryText = [unanswered ? `${unanswered} reviews` : null, waitingChanges ? `${waitingChanges} to approve` : null].filter(Boolean).join(" · ") || undefined;

  const tile = (t: (typeof TILES)[number]) => {
    if (insightsQ.isError) return <Tile key={t.key} label={t.label} na="Couldn't load this figure" />;
    if (!totals) return <Tile key={t.key} label={t.label} na={canAsk ? "Loading" : NOT_AVAILABLE_YET} />;
    const x = totals[t.key];
    if (x.current === null) return <Tile key={t.key} label={t.label} na={`${label} sent no figure for this window`} />;
    return <Tile key={t.key} label={t.label} value={formatNumber(x.current)} delta={w.compare ? deltaOf(x.current, x.prior, { vs: w.compareLabel }) : undefined} source={t.source} />;
  };

  return (
    <>
      <NeedsYouList title="Needs you" items={rows} status={needsStatus} onRetry={() => { needs.refetch(); void summaryQ.refetch(); }} summary={summaryText} emptyText="Nothing is waiting on you in Presence." />
      {tiles.length ? <TileGrid>{tiles.map(tile)}</TileGrid> : null}
      <WorkLog rows={log.rows} status={log.status} onRetry={log.refetch} windowLabel={log.note ?? w.label} />
      <div className="grid items-start gap-3.5 lg:grid-cols-2">
        {scope.listingOn ? <ListingScoreCard location={location} network={network} onOpenForm={(field: string) => router.push(`/dashboard/presence/listing#${field === "media" ? "photos-card" : "edit-listing"}`)} /> : null}
        {showInsights ? <section aria-label="How customers found you" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold">How customers found you</h2>
            <span className="text-micro text-muted-foreground">{foundBy?.kind === "meters" ? `the month of ${foundBy.month}` : "once a month"}</span>
          </div>
          {foundByQ.isError ? (
            <ErrorState what="how customers found you" onRetry={() => void foundByQ.refetch()} />
          ) : foundBy?.kind === "meters" ? (
            <ul className="flex flex-col gap-3">
              {foundBy.rows.map((r) => (
                <li key={r.key} className="flex flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0"><b className="block font-medium">{r.title}</b>{r.examples ? <span className="block truncate text-micro text-muted-foreground">{r.examples}</span> : null}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{r.count}</span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden><span className={`block h-full ${r.key === "brand" ? "bg-primary" : "bg-success"}`} style={{ width: `${r.sharePct}%` }} /></span>
                </li>
              ))}
              {foundBy.note ? <li className="text-micro text-muted-foreground">{foundBy.note}</li> : null}
            </ul>
          ) : foundBy ? (
            <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{foundBy.text}</p>
          ) : listingQ.isPending || foundByQ.isLoading ? (
            <LoadingState shape="list" label="Loading how customers found you" />
          ) : null}
          {insightsQ.isError ? (
            <ErrorState what="the top search words" reason="The totals above may be out of date." onRetry={() => void insightsQ.refetch()} />
          ) : listingQ.isPending ? null : (
            <SearchTermsSection entry={entry} />
          )}
        </section> : null}
      </div>
      <p className="text-micro text-muted-foreground">
        Change what your listing shows in <Link className="underline" href="/dashboard/presence/listing">Listing</Link>; each change waits in <Link className="underline" href={REQUESTS}>Requests</Link> until you approve it.
      </p>
    </>
  );
}

/** Presence home (T1): Needs you, four Google totals, What Peakhour did, then listing health and how customers found you. */
export function PresenceOverview() {
  const w = useWindow();
  return (
    <PresenceFrame
      title="Presence"
      description={`See your listing, how customers use it, and your reviews. A person approves each change before it is sent. ${w.label}.`}
      showConnect
      actions={
        <>
          <WindowPicker />
          <Button asChild>
            <Link href={REVIEWS}>Reply to reviews</Link>
          </Button>
        </>
      }
    >
      {(scope) => <PresenceSetupGate scope={scope}><Body scope={scope} /></PresenceSetupGate>}
    </PresenceFrame>
  );
}
