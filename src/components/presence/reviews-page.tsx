"use client";

import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { PresenceFrame } from "@/components/presence/presence-frame";
import { PresenceReviewReply } from "@/components/presence/review-reply-card";
import { ReviewPlacesCard } from "@/components/presence/review-places-card";
import { ReviewKitCard } from "@/components/presence/review-kit-card";
import { ReviewPoster } from "@/components/presence/review-poster";
import { FeatureGate } from "@/components/upgrade/feature-gate";
import { useLocale } from "@/hooks/use-locale";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { presenceApi } from "@/lib/api/presence";
import { REVIEW_CHIPS, URGENCY_NOTE, groupCounts, headingFor, triagePills, type QueueReview, type ReviewFilter } from "@/lib/presence-reviews";
import { starsLabel } from "@/lib/presence-console";
import { REVIEW_PLACES_QUERY_KEY } from "@/lib/review-places";
import { reviewerLabel } from "@/lib/review-reply";
import { REVIEW_SUMMARY_QUERY_KEY, ratingBars, summariesOf } from "@/lib/review-summary";

/**
 * Why there is no "ask in the delivery email" switch. The "Your order has arrived" email is the store's own: Shopify gives apps no way
 * to change its wording, and Peakhour sends no delivery email of its own. A switch that changes nothing would be a lie, so the row says
 * what is missing. The review link above can be pasted into that email by hand.
 */
export const DELIVERY_EMAIL_WHY = "Shopify does not let apps edit its \"Your order has arrived\" email, and Peakhour sends no delivery email of its own. Paste the review link above into that email in Shopify yourself";

const REVIEW_QUEUE_KEY = ["presence-review-queue"] as const;

function tone(rating: number | undefined): StatusTone {
  return typeof rating !== "number" ? "med" : rating <= 2 ? "crit" : rating === 3 ? "med" : "ok";
}

function useFilter(): [ReviewFilter, (k: ReviewFilter) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const raw = params?.get("filter");
  const value: ReviewFilter = REVIEW_CHIPS.some((c) => c.key === raw) ? (raw as ReviewFilter) : "waiting";
  const set = useCallback(
    (k: ReviewFilter) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      p.set("filter", k);
      p.delete("item");
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );
  return [value, set];
}

function RatingCard({ scope, items }: { scope: PresenceScope; items: QueueReview[] }) {
  const q = useQuery({
    queryKey: [...REVIEW_SUMMARY_QUERY_KEY, scope.panelLocation ?? "all", scope.panelNetwork ?? "default"],
    queryFn: () => presenceApi.reviewSummary(undefined, scope.panelLocation, scope.panelNetwork),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  const { formatNumber } = useLocale();
  const summary = q.data ? summariesOf(q.data)[0] : undefined;
  const { allTime, rated, buckets } = ratingBars(summary, items.map((i) => ({ rating: i.review?.rating })));
  return (
    <section aria-label="Rating" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Rating</h2>
        <span className="text-micro text-muted-foreground">{summary ? `all time · ${formatNumber(summary.totalEver)} reviews` : "all time"}</span>
      </div>
      {q.isError ? (
        <ErrorState what="the rating" onRetry={() => void q.refetch()} />
      ) : summary ? (
        <p className="text-sm">
          {summary.rating === null ? <span className="text-muted-foreground">No rating yet: no review has reached Peakhour.</span> : <><b className="font-display text-xl">{summary.rating.toFixed(1)}</b> out of 5 from {formatNumber(summary.ratedCount)} rated reviews</>}
        </p>
      ) : (
        <LoadingState shape="list" label="Loading the rating" />
      )}
      {summary && !allTime ? (
        // ★NO ALL-TIME SPLIT, NO BARS: counting only the rows of the chip on screen would draw a wrong picture of the rating.
        <p className="text-micro text-muted-foreground">The star breakdown is not available right now.</p>
      ) : null}
      {allTime && rated > 0 ? (
        <ul className="flex flex-col gap-1.5" aria-label="Stars across all your reviews">
          {buckets.map((b) => (
            <li key={b.stars} className="flex items-center gap-2 text-sm">
              <span className="w-10 shrink-0">{b.stars} stars</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className={`block h-full ${b.stars <= 2 ? "bg-destructive" : "bg-success"}`} style={{ width: `${Math.round((b.count / rated) * 100)}%` }} />
              </span>
              <span className="w-10 shrink-0 text-right text-muted-foreground tabular-nums">{b.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Body({ scope }: { scope: PresenceScope }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useFilter();
  // ★ONE READ: the api groups, orders (most urgent first), counts and names each review's place. This page draws what it is told.
  // ★A LINK NAMES ONE REVIEW (Work log > Edit reply): the api loads it by id past its page cap, so the card that opens is the one asked for
  const linked = useSearchParams()?.get("item") ?? undefined;
  const q = useQuery({
    queryKey: [...REVIEW_QUEUE_KEY, filter, scope.panelLocation ?? "all", scope.panelNetwork ?? "default", linked ?? ""],
    queryFn: () => presenceApi.reviewQueue(filter, scope.panelLocation, scope.panelNetwork, linked),
    staleTime: 30_000,
  });
  const [search, setSearch] = useState("");
  const [showReplied, setShowReplied] = useState(false);
  const { formatDate } = useLocale();
  const all = useMemo(() => q.data?.items ?? [], [q.data]);
  const counts = q.data?.counts;
  const term = search.trim().toLowerCase();
  const matched = all.filter((i) => !term || `${reviewerLabel(i)} ${i.body ?? ""} ${i.place?.name ?? ""}`.toLowerCase().includes(term));
  // Replied reviews are folded under "All" until asked for; on the Replied chip they are the list.
  const folded = filter === "all" && !showReplied ? matched.filter((i) => i.group === "replied" && i._id !== linked).length : 0;
  const shown = folded > 0 ? matched.filter((i) => i.group !== "replied" || i._id === linked) : matched;
  const perGroup = groupCounts(matched);
  const onChanged = () => {
    void qc.invalidateQueries({ queryKey: REVIEW_QUEUE_KEY });
    void qc.invalidateQueries({ queryKey: ["inbox-reviews"] });
    void qc.invalidateQueries({ queryKey: REVIEW_SUMMARY_QUERY_KEY });
    void qc.invalidateQueries({ queryKey: REVIEW_PLACES_QUERY_KEY });
  };

  return (
    <>
      <Toolbar chips={REVIEW_CHIPS.map((c) => ({ key: c.key, label: c.label, count: counts?.[c.key] }))} value={filter} onChange={(k) => setFilter(k as ReviewFilter)} search={{ value: search, onChange: setSearch, placeholder: "Search reviews…" }} />
      <p className="text-micro text-muted-foreground">{URGENCY_NOTE}</p>
      {q.isError ? (
        <ErrorState what="your reviews" reason="This is a problem loading the list, not an empty queue." onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <LoadingState shape="split" label="Loading reviews" />
      ) : all.length === 0 && filter === "all" ? (
        <EmptyState title="No reviews have reached Peakhour yet" text="Once reviews arrive, each one lands here, most urgent first, with a reply you can draft and publish. That says nothing about how many reviews you have." />
      ) : shown.length === 0 && folded === 0 ? (
        <EmptyState title={filter === "waiting" ? "No review is waiting on you" : "No review matches"} text={filter === "waiting" ? "Every review that has reached Peakhour has a reply or is marked Done." : "Try another filter or clear the search."} />
      ) : (
        <QueueSplit
          listLabel="Reviews"
          items={shown}
          itemKey={(i) => i._id}
          groupHeading={(_, index) => headingFor(shown, index, perGroup)}
          listFooter={folded > 0 ? <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => setShowReplied(true)}>{`Show ${folded} replied`}</Button> : undefined}
          renderItem={(i) => (
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5 font-medium">
                {reviewerLabel(i)} <StatusPill tone={tone(i.review?.rating)}>{starsLabel(i.review?.rating)}</StatusPill>
                <span className="ml-auto text-micro font-normal text-muted-foreground">{formatDate(i.createdAt)}</span>
              </span>
              <span className="line-clamp-2 text-muted-foreground">{i.body || "A star rating with no comment."}</span>
              <span className="flex flex-wrap items-center gap-1 text-micro text-muted-foreground">
                {i.place ? <span>{i.place.name}</span> : null}
                {triagePills(i).map((p) => <StatusPill key={p.key} tone={p.tone}>{p.text}</StatusPill>)}
              </span>
            </span>
          )}
          renderDetail={(i) => <PresenceReviewReply key={i._id} item={i} onChanged={onChanged} />}
        />
      )}
      {q.data?.truncated ? <p className="text-micro text-muted-foreground">Showing the reviews that need you most. Answer these and more come into view.</p> : null}
      {scope.switcher ? <ReviewPlacesCard network={scope.panelNetwork} label={scope.fallbackLabel} onPick={(place) => scope.chooseLocation(place)} /> : null}
      <div className="grid items-start gap-3.5 lg:grid-cols-2">
        <RatingCard scope={scope} items={all} />
        <div id="get-more-reviews" className="flex flex-col gap-3">
          <ReviewKitCard location={scope.panelLocation} network={scope.panelNetwork} hideUnlessReady={!scope.listingOn} />
          <NotAvailableYet title="Ask in the delivery email" what={DELIVERY_EMAIL_WHY} />
        </div>
      </div>
    </>
  );
}

/** Presence › Reviews (T2): the Google review queue, Draft reply with its price, a confirmed Publish, the rating and Get more reviews. `?poster=1` is the printable QR poster. */
export function ReviewsPage() {
  const params = useSearchParams();
  if (params?.get("poster") === "1") {
    return (
      <FeatureGate feature="presence.nav" featureName="Presence" mode="hide">
        <ReviewPoster location={params.get("location") ?? undefined} network={params.get("network") ?? undefined} />
      </FeatureGate>
    );
  }
  return (
    <PresenceFrame
      title="Reviews"
      listingNote="The rating and review requests below are for this listing. The review list follows the place switcher: pick a place to see only its reviews, and each review names its place."
      description="Your reviews, answered here. Publishing a reply is public, so it asks first."
      actions={
        <Button variant="outline" onClick={() => document.getElementById("get-more-reviews")?.scrollIntoView({ behavior: "smooth" })}>
          Get more reviews
        </Button>
      }
    >
      {(scope) => <Body scope={scope} />}
    </PresenceFrame>
  );
}
