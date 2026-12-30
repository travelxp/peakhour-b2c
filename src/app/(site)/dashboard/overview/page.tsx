"use client";

import * as React from "react";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { Suspense } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { DoNextList } from "@/components/console/do-next-list";
import { useWindow } from "@/components/console/window-picker";
import { DiscoveryProgressStrip } from "@/components/dashboard/discovery-progress-strip";
import { useAuth } from "@/providers/auth-provider";
import { api } from "@/lib/api";
import { useAnalyticsInsights } from "@/hooks/use-analytics-insights";
import { useDoNext, useHomeIdeas, useHomeSetup } from "@/hooks/use-do-next";
import { useJobActions } from "@/hooks/use-job-actions";
import { useHomeTiles } from "@/hooks/use-home-tiles";
import { useHomeViews } from "@/hooks/use-content-views";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { displayBusinessName } from "@/lib/business-name";
import { windowFrom } from "@/lib/activity";
import { greeting, homeLoading, onlyPending, quickActions, selectTiles, setupPlace, summaryStatus, unlockWithoutSetupDuplicates, tilesWithData, updatedWord, windowQueryOf, type GaInput } from "@/lib/home-v2";
import type { BusinessApp } from "@/lib/api/business-apps";
import { AskBox } from "./_components/ask-box";
import { DidCard } from "./_components/did-card";
import { PauseNotice } from "./_components/pause-notice";
import { Performance } from "./_components/performance";
import { PriceChangeHome } from "./_components/price-change-home";
import { QuickActions } from "./_components/quick-actions";
import { Recommends } from "./_components/recommends";
import { SetupCard } from "./_components/setup-card";

// Shown only when there is something to review (or reflect), so they load on demand.
const FootprintReviewCard = dynamic(() => import("@/components/dashboard/footprint-review-card").then((m) => m.FootprintReviewCard));
const BrandMirrorCard = dynamic(() => import("@/components/dashboard/brand-mirror-card").then((m) => m.BrandMirrorCard));

interface DashboardDiscovery {
  pendingFootprint: Array<{ url: string; source: string; handle?: string; confidence?: number; evidence?: string; confirmedByUser?: boolean | null }>;
  pendingApps?: BusinessApp[];
  activeJob: { jobId: string; status: string } | null;
}

/**
 * Home (Console redesign V2): the Ask box, four shortcuts, Business performance, Do next beside Peakhour recommends, What Peakhour did, and Setup.
 * Every read starts at once (tiles, Do next, ideas, setup, what Peakhour did, Google Analytics, discovery); nothing waits on another.
 */
function HomePage() {
  const { org, business, user } = useAuth();
  // FIGS: the window is cut on the BUSINESS zone's days (null until the api answers: then the UTC day, and the window is recut when the zone arrives)
  const { zone: businessZone, ready: zoneReady } = useBusinessZoneState();
  const w = useWindow(businessZone);
  const days = Math.min(Math.max(w.days, 1), 90);
  const doNext = useDoNext("home");
  const act = useJobActions();
  const tiles = useHomeTiles(days);
  // Google Analytics reads its own windows (7, 30, 90): ask for the page's when it is one of them, so the tile and its change cover the same days
  const gaDays = [7, 30, 90].includes(days) ? days : undefined;
  const ga = useAnalyticsInsights(undefined, true, { windowDays: gaDays, compare: gaDays !== undefined });
  // Post views (a business without a store): the same channel figure Content home and Results show. The channel summary starts with the tiles; the row waits for it so the tile is never added after the row has drawn.
  const { views, resolved: viewsResolved, compareLabel: viewsCompareLabel } = useHomeViews(days, true, tiles.data ? tiles.data.currency === null : tiles.isError ? false : null);
  const setup = useHomeSetup();
  const ideas = useHomeIdeas();
  const did = useWorkLogSummary({ window: { days: w.days, ...(windowFrom(w, zoneReady) ? { from: windowFrom(w, zoneReady) } : {}) }, author: "peakhour" });
  const discovery = useQuery({
    queryKey: ["dashboard-discovery", org?._id, business?._id],
    queryFn: () => api.get<DashboardDiscovery>("/v1/onboarding/discovery"),
    enabled: !!org && !!business,
  });

  const locale = user?.preferences?.numberFormat || undefined;
  const g = ga.data;
  const gaInput: GaInput | null = g ? { connected: g.connected, pending: g.pending, sessions: g.funnel ? g.funnel.sessions : null, prevSessions: g.compare?.available ? (g.compare.funnel?.sessions ?? null) : null, period: g.period ?? null, windowDays: g.windowDays ?? null } : null;
  const models = selectTiles({ windowQuery: windowQueryOf(days, w.compare, new Date(), { zone: businessZone }), zone: businessZone, tiles: tiles.data, tilesFailed: tiles.isError && !tiles.data, ga: gaInput, gaFailed: ga.isError && !ga.data, locale, compare: true, days, views, viewsCompareLabel });
  // Setup waits for the numbers to settle, so it does not jump from the top to the bottom when they arrive
  const { settled, performanceLoading } = homeLoading({ tilesPending: tiles.isPending, gaPending: ga.isPending, viewsUnresolved: !viewsResolved });
  // Setup never waits on or moves for the Post views tile
  const place = setupPlace(settled, setup.data, tilesWithData(models.filter((m) => m.key !== "views")));
  const fresh = setup.data?.accountsConnected === false && place === "top";
  // The hour is read on the client after mount (the server's hour is not the visitor's), and the title waits for the setup read, so it never changes after it shows
  const [hour, setHour] = React.useState<number | null>(null);
  React.useEffect(() => setHour(new Date().getHours()), []);
  const greetingReady = hour !== null && !setup.isPending && settled;
  const name = displayBusinessName(business?.name ?? org?.name) || "your business";
  const first = user?.name?.trim().split(/\s+/)[0] ?? null;
  const storeConnected = tiles.data ? tiles.data.currency !== null : null;
  const pending = discovery.data;

  const setupCard = place !== "hidden" && setup.data ? <SetupCard setup={setup.data} /> : null;

  return (
    <PageShell width="wide">
      <PageHeader
        title={greetingReady ? greeting({ firstName: first, hour: hour ?? 12, fresh }) : "Home"}
        description={!greetingReady ? undefined : fresh ? `Connect your store and Peakhour can start working for ${name}.` : `Here is ${name}.`}
      />

      <PauseNotice />
      <PriceChangeHome />

      {pending?.activeJob && <DiscoveryProgressStrip jobId={pending.activeJob.jobId} />}

      {place === "top" ? setupCard : null}

      <div className="flex flex-col gap-2.5">
        <AskBox />
        <QuickActions actions={quickActions({ accountsConnected: setup.data?.accountsConnected ?? null, storeConnected })} />
      </div>

      <Performance
        tiles={models}
        days={days}
        compare
        updated={tiles.dataUpdatedAt ? updatedWord(tiles.dataUpdatedAt, new Date().getTime()) : null}
        loading={performanceLoading || onlyPending(models)}
        empty={!performanceLoading && models.filter((m) => !m.pending).length === 0}
      />

      <div className="grid items-start gap-3.5 [grid-template-columns:minmax(0,1.65fr)_minmax(0,1fr)] max-[1100px]:grid-cols-1">
        <DoNextList title="Do next" jobs={doNext.jobs} status={doNext.status} failed={doNext.failed} onRetry={doNext.refetch} onAction={act} locale={locale} />
        <Recommends ideas={ideas.ideas} watching={ideas.watching} unlock={unlockWithoutSetupDuplicates(ideas.unlock, setup.data, setupCard !== null)} failed={ideas.failed} status={ideas.status} onRetry={ideas.refetch} drop={ideas.drop} restore={ideas.restore} send={ideas.send} />
      </div>

      <DidCard rows={did.raw?.rows ?? []} status={summaryStatus(did.status, !!did.raw)} onRetry={did.refetch} windowWord={w.window === "custom" ? `last ${days} days` : `last ${w.days} days`} note={did.note} />

      {place === "bottom" ? setupCard : null}

      {((pending?.pendingFootprint?.length ?? 0) > 0 || (pending?.pendingApps?.length ?? 0) > 0) && (
        <FootprintReviewCard pending={pending?.pendingFootprint ?? []} pendingApps={pending?.pendingApps ?? []} />
      )}
      <BrandMirrorCard />
    </PageShell>
  );
}

export default function OverviewPage() {
  // useSearchParams (the window picker) needs a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <HomePage />
    </Suspense>
  );
}
