"use client";

/**
 * Creative review (D-05c) — the business's ad creatives, each with its copy
 * and whether it is approved, and the approve / withdraw actions.
 *
 * ★WHY IT EXISTS: the guardrails card's "Only use creatives I have approved"
 * (D-05b) lets the engine create ads only from creatives a person approved
 * here. Without this screen nothing could be approved, and turning it on
 * stopped every ad the engine would create.
 *
 * ★"APPROVED" IS THE API'S WORD: each creative's state comes from the api,
 * which reads it the way the engine's gate does — an approval counts only
 * while the creative still reads as it did when approved. An edit afterwards
 * reads "Changed since approved".
 *
 * Not under /dashboard/ads: the ads hub is one surface (ads-hub-single-surface);
 * the hub and the guardrails card link here.
 */
import { RoleFence } from "@/components/role-fence";
import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/console/page-states";
import { useCreativeInsights } from "@/hooks/use-creative-insights";
import { GoogleCallouts } from "./google-callouts";
import { BestAdsTraits, PlacementPreviews, TiredLine, WriteNewAds } from "./creative-insights-panels";
import { Toolbar } from "@/components/console/toolbar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api";
import { growthApi, type CreativeInsight, type CreativeReviewItem, type CreativeSource } from "@/lib/api/growth";
import { GUARDRAIL_CHANNELS } from "@/lib/guardrails-copy";
import { CREATIVES_SUMMARY_KEY } from "@/components/ads/creatives-review-entry";
import {
  CREATIVE_FILTERS,
  CREATIVE_SOURCE_CHIPS,
  filterCount,
  sourceLabel,
  sourceParam,
  angleLabel,
  approvalBadge,
  approvalDetail,
  creativeActionError,
  emptyState,
  filterFor,
  formatLabel,
  platformLabel,
  platformParam,
  type BadgeTone,
} from "@/lib/creative-review-copy";

import { formatInBusinessZone } from "@/lib/zoned-format";
const ALL_PLATFORMS = "__all__";
/** The most pages the Getting tired filter fetches by itself (20 creatives a page). */
const TIRED_MAX_PAGES = 10;

const TONE_CLASS: Record<BadgeTone, string> = {
  approved: "border-success/40 bg-success/10 text-success-on-tint",
  changed: "border-warning/40 bg-warning/10 text-warning-on-tint",
  pending: "border-border bg-background text-foreground",
  muted: "border-border bg-muted text-muted-foreground",
};

/** Ad creatives: each ad is one idea with a version for every place it shows. Approve it once and Peakhour can use it on every channel it fits. */
export function CreativesView() {
  return <CreativeReview />;
}

function CreativeReview() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter = filterFor(params.get("filter"));
  const platform = platformParam(params.get("platform"));
  const source = sourceParam(params.get("source"));
  const queryClient = useQueryClient();

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const page = useInfiniteQuery({
    // ★Keyed by the statuses asked for, and by Getting tired apart: All no longer shares the tired scan's list, so it is not left holding up to 10 pages the scan fetched.
    queryKey: ["growth-creatives", "list", filter.key === "tired" ? "tired" : "list", filter.statuses.join(","), platform, source],
    queryFn: ({ pageParam }) =>
      growthApi.listCreatives({
        status: filter.statuses,
        ...(platform ? { platform } : {}),
        ...(source ? { source } : {}),
        ...(pageParam ? { before: pageParam } : {}),
      }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  // ★The first page carries the business summary; hand it to the hub and the
  //  guardrails card rather than asking the api again (review R1).
  //  ★Never over a NEWER one (review R2): a tab's cached list mounting again
  //  carries the summary from when it was fetched.
  //  ★Only when the FIRST PAGE itself changed (review R3): "Show more" moves
  //  dataUpdatedAt without refetching page one, and would stamp its old
  //  summary as new.
  const firstSummary = page.data?.pages[0]?.summary;
  const fetchedAt = page.dataUpdatedAt;
  const seeded = useRef<unknown>(null);
  useEffect(() => {
    // ★A summary for a chosen channel or source counts only those rows: the hub and the guardrails card need the whole business, so they are never seeded from it.
    if (!firstSummary || platform || source || seeded.current === firstSummary) return;
    seeded.current = firstSummary;
    const held = queryClient.getQueryState(CREATIVES_SUMMARY_KEY)?.dataUpdatedAt ?? 0;
    if (fetchedAt > held) queryClient.setQueryData(CREATIVES_SUMMARY_KEY, firstSummary, { updatedAt: fetchedAt });
  }, [firstSummary, fetchedAt, queryClient, platform, source]);

  const everyone = page.data?.pages.flatMap((p) => p.creatives) ?? [];
  const insights = useCreativeInsights(everyone.map((c) => c.id));
  // ★"Getting tired" is a signal from the insights, not a status: it narrows the
  //  list of every status to the creatives the signal calls tired.
  const loaded = filter.key === "tired" ? everyone.filter((c) => insights.items[c.id]?.tired.state === "tired") : everyone;
  const summary = page.data?.pages[0]?.summary ?? null;
  // The count is known only when every page is loaded and the insights have read them.
  const tiredCount = filter.key === "tired" && page.data && !page.hasNextPage && !insights.isPending && !insights.isError ? loaded.length : undefined;
  // ★Getting tired reads EVERY creative's signal, so this filter fetches every page by itself (up to a cap) rather than leaving the rest behind "Show more".
  const pagesLoaded = page.data?.pages.length ?? 0;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = page;
  // ★A failed next page stops the auto-reading (it would loop on the error); the merchant retries by hand.
  useEffect(() => {
    if (filter.key === "tired" && hasNextPage && !isFetchingNextPage && !isFetchNextPageError && pagesLoaded < TIRED_MAX_PAGES) void fetchNextPage();
  }, [filter.key, hasNextPage, isFetchingNextPage, isFetchNextPageError, pagesLoaded, fetchNextPage]);
  const reading = filter.key === "tired" && !isFetchNextPageError && (insights.isPending || isFetchingNextPage || (hasNextPage === true && pagesLoaded < TIRED_MAX_PAGES));
  // Getting tired with nothing found, but not everything read: say what was checked, never "none are tired".
  const tiredUnread = filter.key === "tired" && hasNextPage === true && !reading && !isFetchNextPageError && pagesLoaded >= TIRED_MAX_PAGES ? `Checked the newest ${everyone.length} creatives; more to read.` : null;

  return (
    <div className="space-y-4">
      <Toolbar
        chips={CREATIVE_FILTERS.map((f) => ({ key: f.key, label: f.label, count: f.key === "tired" ? tiredCount : filterCount(summary, f.key, Boolean(platform || source)) }))}
        value={filter.key}
        onChange={(v) => setParam("filter", v)}
        moreFilters={
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Channel</span>
            <Select value={platform || ALL_PLATFORMS} onValueChange={(v) => setParam("platform", v === ALL_PLATFORMS ? null : v)}>
              <SelectTrigger className="w-full" aria-label="Channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PLATFORMS}>All channels</SelectItem>
                {GUARDRAIL_CHANNELS.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        }
      />

      <div role="group" aria-label="Where it came from" className="flex flex-wrap items-center gap-1.5">
        {CREATIVE_SOURCE_CHIPS.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={source === c.key}
            onClick={() => setParam("source", source === c.key ? null : c.key)}
            className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm ${source === c.key ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
          >
            {c.label}
            {summary?.bySource?.[c.key] !== undefined && <span className="ml-1 opacity-70">{summary.bySource[c.key]}</span>}
          </button>
        ))}
      </div>

      {/* ★NO DATA covers a query paused offline too (pending, not loading):
          rendering the empty state then would claim "no creatives" from nothing. */}
      {!page.data ? (
        page.isError ? (
          <ErrorState what="your ad creatives" onRetry={() => void page.refetch()} />
        ) : (
          <ListSkeleton />
        )
      ) : (
        <CreativeList
          unread={tiredUnread}
          failed={filter.key === "tired" && insights.isError}
          items={loaded}
          insights={insights.items}
          summary={summary}
          filterKey={filter.key}
          reading={reading}
          platform={platform}
          source={source}
          scanError={filter.key === "tired" && isFetchNextPageError}
          onRetryScan={() => void fetchNextPage()}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ["growth-creatives"] })}
          more={
            page.hasNextPage ? (
              <Button variant="outline" onClick={() => page.fetchNextPage()} disabled={page.isFetchingNextPage}>
                {page.isFetchingNextPage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Show more
              </Button>
            ) : null
          }
        />
      )}
      {isFetchNextPageError && filter.key !== "tired" && <ErrorState what="the rest of your ad creatives" onRetry={() => void fetchNextPage()} />}
      {insights.isError && <ErrorState what="the placement previews and Getting tired signals" onRetry={insights.refetch} />}
      <WriteNewAds />
      <GoogleCallouts />
      <BestAdsTraits traits={insights.traits} pending={!page.data || insights.isPending} />
    </div>
  );
}

function CreativeList({
  items,
  insights,
  summary,
  filterKey,
  onChanged,
  more,
  platform,
  source,
  scanError,
  onRetryScan,
  reading,
  unread,
  failed,
}: {
  /** The source filter, so an empty list claims nothing about the other sources. */
  source: CreativeSource | "";
  /** The Getting tired scan could not read a further page: what it found is partial, and an empty list is "unknown", never "none are tired". */
  scanError: boolean;
  onRetryScan: () => void;
  /** Getting tired found none, but the newest N were all that were read. */
  unread: string | null;
  /** The signals could not be read: an empty list says nothing. */
  failed: boolean;
  items: CreativeReviewItem[];
  insights: Record<string, CreativeInsight>;
  summary: Parameters<typeof emptyState>[0] | null;
  filterKey: Parameters<typeof emptyState>[1];
  platform: string;
  /** The Getting tired filter is still reading every creative's signal: say so rather than claim there are none. */
  reading: boolean;
  onChanged: () => Promise<unknown>;
  more: React.ReactNode;
}) {
  if (items.length === 0 && reading) {
    return (
      <Card>
        <CardContent className="space-y-2 p-6" role="status">
          <h3 className="font-medium">Reading how your ads are holding up</h3>
          <p className="text-sm text-muted-foreground">Checking each creative for a fall in clicks. This takes a moment.</p>
        </CardContent>
      </Card>
    );
  }
  if (items.length === 0 && failed) return null; // the retry error below says it
  // ★A FAILED PAGE IN THE TIRED SCAN IS "UNKNOWN", never "none are tired": say what could not be checked and offer the retry.
  if (items.length === 0 && scanError) {
    return (
      <Card>
        <CardContent className="space-y-2 p-6" role="status" data-slot="tired-scan-error">
          <h3 className="font-medium">Couldn’t check all of them</h3>
          <p className="text-sm text-muted-foreground">Some of your creatives could not be read, so we can’t say which are getting tired.</p>
          <Button variant="outline" onClick={onRetryScan}>Try again</Button>
        </CardContent>
      </Card>
    );
  }
  if (items.length === 0 && unread) {
    return (
      <Card>
        <CardContent className="space-y-2 p-6">
          <h3 className="font-medium">None of those are getting tired</h3>
          <p className="text-sm text-muted-foreground">{unread}</p>
          {more}
        </CardContent>
      </Card>
    );
  }
  if (items.length === 0) {
    // The first page always carries the summary; without one, claim nothing more than this view.
    const e = summary ? emptyState(summary, filterKey, platform || undefined, source || undefined) : { title: "No creatives", body: "No creative is in this view." };
    return (
      <Card>
        <CardContent className="space-y-2 p-6">
          <h3 className="font-medium">{e.title}</h3>
          <p className="text-sm text-muted-foreground">{e.body}</p>
          {more}
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => (
          <CreativeCard key={item.id} item={item} insight={insights[item.id]} onChanged={onChanged} />
        ))}
      </div>
      {/* ★Whenever the Getting tired scan stopped at its page cap, the list is the newest N only: say so beside what it found, not just when it found nothing. */}
      {scanError && (
        <p role="status" data-slot="tired-scan-error" className="text-sm text-muted-foreground">
          Couldn’t check all of them, so this list may be missing some.{" "}
          <button type="button" className="underline" onClick={onRetryScan}>Try again</button>
        </p>
      )}
      {unread && <p role="status" data-slot="tired-unread" className="text-sm text-muted-foreground">{unread}</p>}
      {more}
    </div>
  );
}

function formatDay(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatInBusinessZone(d, undefined, { day: "numeric", month: "short", year: "numeric" });
}

function CreativeCard({ item, insight, onChanged }: { item: CreativeReviewItem; insight: CreativeInsight | undefined; onChanged: () => Promise<unknown> }) {
  const act = useMutation({
    mutationFn: (action: "approve" | "withdraw"): Promise<{ status: string }> =>
      action === "approve" ? growthApi.approveCreative(item.id, item.assetsHash) : growthApi.withdrawCreativeApproval(item.id),
    onSuccess: (_res, action) => {
      toast.success(action === "approve" ? "Creative approved." : "Approval taken back.");
      // ★Returned (review R3): the buttons stay disabled until the list shows
      //  the new state, so a second click cannot send a refused repeat.
      return onChanged();
    },
    onError: (err, action) => {
      toast.error(creativeActionError(err instanceof ApiError ? err : null, action));
      // ★A REFUSAL (404/409) means the creative is not what this card shows:
      //  reload it. A 401, a 500 or no network says nothing about it (review R2).
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) onChanged();
    },
  });
  const pending = act.isPending ? act.variables : null;
  const badge = approvalBadge(item);
  const fmt = formatLabel(item.format);

  return (
    <Card>
      <CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={TONE_CLASS[badge.tone]}>
            {badge.label}
          </Badge>
          <span className="text-sm font-medium">{platformLabel(item.platform)}</span>
          {item.source && <span className="text-sm text-muted-foreground">· {sourceLabel(item.source)}</span>}
          {fmt && <span className="text-sm text-muted-foreground">· {fmt}</span>}
          {item.angle && <span className="text-sm text-muted-foreground">· {angleLabel(item.angle)}</span>}
        </div>

        <p className="text-sm text-muted-foreground">{approvalDetail(item, formatDay(item.approval?.at ?? null))}</p>

        <dl className="space-y-3 text-sm">
          <Lines label="Headlines" lines={item.headlines} />
          <Lines label="Body" lines={item.bodyTexts} />
          <Lines label="Descriptions" lines={item.descriptions} />
          <Lines label="Button" lines={item.ctas} />
          {item.landingUrl && (
            <div>
              <dt className="font-medium">Landing page</dt>
              <dd>
                <a href={item.landingUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 break-all underline underline-offset-2">
                  {item.landingUrl}
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                </a>
              </dd>
            </div>
          )}
          {item.imageBriefs.length > 0 && (
            <div>
              <dt className="font-medium">Images</dt>
              <dd className="flex flex-wrap gap-3">
                {item.imageBriefs.map((b, i) =>
                  b.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" key={i} src={b.imageUrl} alt={b.prompt ?? "Ad image"} className="h-32 w-32 rounded-md border object-cover" />
                  ) : (
                    <p key={i} className="text-muted-foreground">
                      Not made yet: {b.prompt ?? "an image"}
                    </p>
                  ),
                )}
              </dd>
            </div>
          )}
          {item.videoUrl && (
            <div>
              <dt className="font-medium">Video</dt>
              <dd>
                <a href={item.videoUrl} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
                  Watch the video
                </a>
              </dd>
            </div>
          )}
        </dl>

        <TiredLine insight={insight} />
        <PlacementPreviews insight={insight} />

        {item.preflight && item.preflight.decision !== "allow" && item.preflight.summary && (
          <p
            className={
              item.preflight.decision === "block"
                ? "rounded-md border border-destructive/40 p-3 text-sm"
                : "rounded-md border border-warning/40 p-3 text-sm"
            }
          >
            <span className="font-medium">Ad-policy check: </span>
            {item.preflight.summary}
          </p>
        )}
        {/* ★Always (review R2): a creative the policy check blocked may have
            been retired later for another reason. */}
        {item.retiredReason && item.status === "retired" && (
          <p className="text-sm text-muted-foreground">Retired: {item.retiredReason}</p>
        )}
        {item.rationale && <p className="text-sm text-muted-foreground">Why this ad: {item.rationale}</p>}

        {(item.canApprove || item.canWithdraw) && (
          <RoleFence needs="edit" what="approve or withdraw a creative" className="flex flex-wrap gap-2">
            {item.canApprove && (
              <Button size="sm" onClick={() => act.mutate("approve")} disabled={act.isPending}>
                {pending === "approve" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {item.approvalState === "changed_since_approved" ? "Approve as it reads now" : "Approve"}
              </Button>
            )}
            {item.canWithdraw && (
              <Button size="sm" variant="outline" onClick={() => act.mutate("withdraw")} disabled={act.isPending}>
                {pending === "withdraw" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Take approval back
              </Button>
            )}
          </RoleFence>
        )}
      </CardContent>
    </Card>
  );
}

function Lines({ label, lines }: { label: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div>
      <dt className="font-medium">{label}</dt>
      {lines.map((l, i) => (
        <dd key={i} className="whitespace-pre-wrap">
          {l}
        </dd>
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-9 w-80" />
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}
