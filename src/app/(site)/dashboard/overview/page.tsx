"use client";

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
import { useDoNext, useHomeIdeas, useHomeSetup, useJobActions } from "@/hooks/use-do-next";
import { useHomeTiles } from "@/hooks/use-home-tiles";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { displayBusinessName } from "@/lib/business-name";
import { greeting, quickActions, selectTiles, setupPlacement, tilesWithData, updatedWord, type GaInput } from "@/lib/home-v2";
import type { BusinessApp } from "@/lib/api/business-apps";
import { AskBox } from "./_components/ask-box";
import { DidCard } from "./_components/did-card";
import { Performance } from "./_components/performance";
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
  const w = useWindow();
  const days = Math.min(Math.max(w.days, 1), 90);
  const doNext = useDoNext("home");
  const act = useJobActions();
  const tiles = useHomeTiles(days);
  const ga = useAnalyticsInsights();
  const setup = useHomeSetup();
  const ideas = useHomeIdeas();
  const did = useWorkLogSummary({ window: w, author: "peakhour" });
  const discovery = useQuery({
    queryKey: ["dashboard-discovery", org?._id, business?._id],
    queryFn: () => api.get<DashboardDiscovery>("/v1/onboarding/discovery"),
    enabled: !!org && !!business,
  });

  const locale = user?.preferences?.numberFormat || undefined;
  const g = ga.data;
  const gaInput: GaInput | null = g ? { connected: g.connected, pending: g.pending, sessions: g.funnel ? g.funnel.sessions : null, prevSessions: g.digest?.hasComparison ? (g.digest.trend.sessions.prev ?? null) : null, period: g.period ?? null } : null;
  const models = selectTiles({ tiles: tiles.data, tilesFailed: tiles.isError && !tiles.data, ga: gaInput, gaFailed: ga.isError && !ga.data, locale, compare: w.compare });
  const place = setupPlacement(setup.data, tilesWithData(models));
  const fresh = setup.data?.accountsConnected === false && place === "top";
  const name = displayBusinessName(business?.name ?? org?.name) || "your business";
  const first = user?.name?.trim().split(/\s+/)[0] ?? null;
  const storeConnected = tiles.data ? tiles.data.currency !== null : null;
  const pending = discovery.data;
  // an idea never repeats a job Do next already carries (the questions idea and the "Teach the assistant" job)
  const shownIdeas = ideas.ideas.filter((i) => !(i.source === "questions" && doNext.jobs.some((j) => j.key === "s:faq:answers")));
  const setupCard = place !== "hidden" && setup.data ? <SetupCard setup={setup.data} /> : null;

  return (
    <PageShell width="wide">
      <PageHeader
        title={greeting({ firstName: first, hour: new Date().getHours(), fresh })}
        description={fresh ? `Connect your store and Peakhour can start working for ${name}.` : `Here is ${name}.`}
      />

      {pending?.activeJob && <DiscoveryProgressStrip jobId={pending.activeJob.jobId} />}

      {place === "top" ? setupCard : null}

      <div className="flex flex-col gap-2.5">
        <AskBox />
        <QuickActions actions={quickActions({ accountsConnected: setup.data?.accountsConnected ?? null, storeConnected })} />
      </div>

      <Performance
        tiles={models}
        days={days}
        compare={w.compare}
        updated={tiles.dataUpdatedAt ? updatedWord(tiles.dataUpdatedAt, new Date().getTime()) : null}
        loading={tiles.isPending && ga.isPending}
        empty={!tiles.isPending && models.length === 0}
      />

      <div className="grid items-start gap-3.5 [grid-template-columns:minmax(0,1.65fr)_minmax(0,1fr)] max-[1100px]:grid-cols-1">
        <DoNextList title="Do next" jobs={doNext.jobs} status={doNext.status} failed={doNext.failed} onRetry={doNext.refetch} onAction={act} locale={locale} />
        <Recommends ideas={shownIdeas} status={ideas.status} onRetry={ideas.refetch} drop={ideas.drop} restore={ideas.restore} send={ideas.send} />
      </div>

      <DidCard rows={did.raw?.rows ?? []} status={did.status} onRetry={did.refetch} windowWord={w.window === "custom" ? `last ${days} days` : `last ${w.days} days`} note={did.note} />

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
