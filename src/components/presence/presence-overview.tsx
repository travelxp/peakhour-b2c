"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { DoNextList } from "@/components/console/do-next-list";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { DidCard, FigureTiles, PlaceSwitcher, ReputationCard, ShopsTable, UncoveredWords } from "@/components/presence/overview/overview-parts";
import { ListingScoreCard } from "@/components/presence/listing-score-card";
import { SearchTermsSection } from "@/components/presence/search-terms-section";
import { PresenceFrame } from "@/components/presence/presence-frame";
import { PresenceSetupGate } from "@/components/presence/presence-setup";
import { useDoNext } from "@/hooks/use-do-next";
import { useJobActions } from "@/hooks/use-job-actions";
import { useListingQuery } from "@/hooks/use-presence-listing";
import { useLocale } from "@/hooks/use-locale";
import { usePresenceOverview } from "@/hooks/use-presence-overview";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { useAuth } from "@/providers/auth-provider";
import { foundByView } from "@/lib/presence-found-by";
import { declaredMetrics, declaresViewSplit, drawsInsights, primaryEntry } from "@/lib/presence-panels";
import { OVERVIEW_MAX_DAYS, pickedPlace, scopedHref, type PresenceOverviewResponse } from "@/lib/presence-overview";

const REVIEWS = "/dashboard/presence/reviews";
const REQUESTS = "/dashboard/presence/requests";
const LATER_NOTE = "Later hides a row for 7 days. Ignore stops it for good.";

/**
 * The setup screens are PresenceSetupGate's (no connected listing, or a place not verified yet): it wraps the body below. What is left here is a connection with no chosen place
 * (`needs_location` from the overview), which says so and links to where the place is chosen.
 */
export function SetupSlot({ state, href }: { state: "not_connected" | "needs_location"; href: string }) {
  if (state === "needs_location") {
    return (
      <EmptyState
        title="Choose your place"
        text="Your account is connected, but no place is chosen yet, so there are no figures to show."
        action={
          <Button asChild size="sm">
            <Link href={href}>Choose your place</Link>
          </Button>
        }
      />
    );
  }
  return null;
}

/** How customers found you: one shop only (search words are per listing). With several shops it says to pick one. */
function FoundByCard({ o, scope, location }: { o: PresenceOverviewResponse; scope: PresenceScope; location: string | undefined }) {
  const listingQ = useListingQuery(location, scope.panelNetwork);
  const entry = primaryEntry(listingQ.data);
  const label = o.network.label;
  const view = foundByView(o.foundBy ?? undefined, label);
  const failed = o.failed.includes("foundBy");
  return (
    <section aria-label="How customers found you" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">How customers found you</h2>
        <span className="text-micro text-muted-foreground">{view?.kind === "meters" ? `the month of ${view.month}` : "once a month"}</span>
      </div>
      {o.scope === "all" ? (
        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">Search words are per shop. Pick one shop above to see how customers found it.</p>
      ) : failed ? (
        <ErrorState what="how customers found you" />
      ) : view?.kind === "meters" ? (
        <ul className="flex flex-col gap-3">
          {view.rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-1">
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <b className="block font-medium">{r.title}</b>
                  {r.examples ? <span className="block truncate text-micro text-muted-foreground">{r.examples}</span> : null}
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{r.count}</span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className={`block h-full ${r.key === "brand" ? "bg-primary" : "bg-success"}`} style={{ width: `${r.sharePct}%` }} />
              </span>
            </li>
          ))}
          {view.note ? <li className="text-micro text-muted-foreground">{view.note}</li> : null}
        </ul>
      ) : view ? (
        <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{view.text}</p>
      ) : null}
      {o.scope === "place" ? <UncoveredWords o={o} /> : null}
      {o.scope === "place" && !listingQ.isPending && entry ? <SearchTermsSection entry={entry} /> : null}
    </section>
  );
}

function Body({ scope }: { scope: PresenceScope }) {
  const w = useWindow();
  const router = useRouter();
  const { formatNumber } = useLocale();
  const { user } = useAuth();
  const locale = user?.preferences?.numberFormat || undefined;
  const needs = useDoNext("presence");
  const act = useJobActions();
  const places = scope.listAnswer.data?.connection?.locations ?? [];
  const asked = useSearchParams()?.get("location");
  const picked = pickedPlace(asked, places);
  const ready = scope.panelsReady && !!scope.aboutNetwork;
  const q = usePresenceOverview(w, picked, scope.panelNetwork, ready);
  // every link out keeps the shop and the network this page is about
  const link = { location: picked && picked !== "all" ? picked : undefined, network: scope.panelNetwork };
  const chooseHref = scope.aboutNetwork?.connectHref ?? "/dashboard/integrations";
  const o = q.data && q.data.state === "ready" ? q.data : null;
  const setup = q.data && q.data.state !== "ready" ? q.data.state : null;
  const declared = new Set<string>(declaredMetrics(scope.aboutNetwork?.capabilities).map((m) => m.key));
  const viewsSplit = declaresViewSplit(scope.aboutNetwork?.capabilities?.metricKeys);
  const showInsights = drawsInsights({ capabilities: scope.aboutNetwork?.capabilities });

  return (
    <>
      <DoNextList title="Do next" jobs={needs.jobs} status={needs.status} failed={needs.failed} onRetry={needs.refetch} onAction={act} locale={locale} showLevels footnote={LATER_NOTE} emptyText="Nothing is waiting on you in Presence." />
      {places.length > 1 ? <PlaceSwitcher places={places} value={picked ?? "all"} onChange={(v) => scope.chooseLocation(v)} /> : null}
      {!ready ? (
        <SetupSlot state="not_connected" href={chooseHref} />
      ) : q.tooLong ? (
        <EmptyState title="That range is too long" text={`Presence figures cover at most ${OVERVIEW_MAX_DAYS} days. Pick a shorter range.`} />
      ) : q.isPending ? (
        <LoadingState shape="tiles" label="Loading your Presence figures" />
      ) : q.isError ? (
        <ErrorState what="your Presence overview" onRetry={() => void q.refetch()} />
      ) : setup ? (
        <SetupSlot state={setup} href={chooseHref} />
      ) : o ? (
        <>
          <FigureTiles o={o} declared={declared.size ? declared : null} viewsSplit={viewsSplit} compare={w.compare} compareLabel={w.compareLabel} formatNumber={formatNumber} failed={o.failed.includes("figures")} onRetry={() => void q.refetch()} />
          {o.scope === "all" && o.places.length > 1 ? <ShopsTable o={o} onPick={(l) => scope.chooseLocation(l)} /> : null}
          <div className="grid items-start gap-3.5 lg:grid-cols-2">
            <ReputationCard o={o} onRetry={() => void q.refetch()} />
            <DidCard o={o} onRetry={() => void q.refetch()} windowLabel={w.label} />
          </div>
          {o.scope === "place" && scope.listingOn ? <ListingScoreCard location={picked === places[0]?.locationName ? undefined : picked} network={scope.panelNetwork} onOpenForm={(field: string) => router.push(scopedHref("/dashboard/presence/listing", link, field === "media" ? "photos-card" : "edit-listing"))} /> : null}
          {showInsights ? <FoundByCard o={o} scope={scope} location={picked} /> : null}
        </>
      ) : null}
      <p className="text-micro text-muted-foreground">
        Change what your listing shows in <Link className="underline" href={scopedHref("/dashboard/presence/listing", link)}>Listing</Link>; each change waits in <Link className="underline" href={scopedHref(REQUESTS, link)}>Requests</Link> until you approve it.
      </p>
    </>
  );
}

/** Presence home: Do next, the four totals (all shops added over the same days), the shops table, reputation, what Peakhour did and how customers found you. */
export function PresenceOverview() {
  const w = useWindow();
  const sp = useSearchParams();
  return (
    <PresenceFrame
      title="Presence"
      description={`How customers find and rate your business, and what Peakhour did about it. A person approves each change before it is sent. ${w.label}.`}
      showConnect
      hideListingSwitcher
      actions={
        <>
          <WindowPicker />
          <Button asChild>
            <Link href={scopedHref(REVIEWS, { location: sp?.get("location"), network: sp?.get("network") })}>Reply to reviews</Link>
          </Button>
        </>
      }
    >
      {(scope) => <PresenceSetupGate scope={scope}><Body scope={scope} /></PresenceSetupGate>}
    </PresenceFrame>
  );
}
