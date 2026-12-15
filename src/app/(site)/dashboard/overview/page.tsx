"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { NeedsYouList } from "@/components/console/needs-you-list";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog } from "@/components/console/work-log";
import { DiscoveryProgressStrip } from "@/components/dashboard/discovery-progress-strip";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { useWorkLogSummary } from "@/hooks/use-work-log";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { useSetupChecks } from "@/hooks/use-home-tiles";
import { useOrgMembers } from "@/hooks/use-control-plane";
import { displayBusinessName } from "@/lib/business-name";
import { connectedAccounts, setupCardMayShow, homeNeedsGroupRows, needsYouSummary, setupDoneCount, setupSteps, type HomeSetupStep } from "@/lib/home-overview";
import type { BusinessApp } from "@/lib/api/business-apps";
import type { Integration } from "../integrations/_components/shared";
import { HomeTiles } from "./_components/home-tiles";
import { SetupCard } from "./_components/setup-card";

// Shown only when there is something to review (or reflect), so they load on demand.
const FootprintReviewCard = dynamic(() => import("@/components/dashboard/footprint-review-card").then((m) => m.FootprintReviewCard));
const BrandMirrorCard = dynamic(() => import("@/components/dashboard/brand-mirror-card").then((m) => m.BrandMirrorCard));

interface DashboardStats {
  hasBudget: boolean;
  onboarding: { completed: boolean };
}

interface DashboardDiscovery {
  pendingFootprint: Array<{ url: string; source: string; handle?: string; confidence?: number; evidence?: string; confirmedByUser?: boolean | null }>;
  /** Absent on an older api; treated as none. */
  pendingApps?: BusinessApp[];
  activeJob: { jobId: string; status: string } | null;
}

/**
 * Home (template T1, no pillar grid): Needs you across every pillar with the uncounted "Also waiting" line, four tiles, What Peakhour did,
 * then the Setup card while setup is unfinished. Discovery review (accounts found on the web) and the brand summary stay here, only
 * while there is something to review.
 */
function HomePage() {
  const { org, business } = useAuth();
  const w = useWindow();
  const needs = useNeedsYou();
  const log = useWorkLogSummary({ window: w });
  const stats = useQuery({
    queryKey: ["dashboard-stats", org?._id],
    queryFn: () => api.get<DashboardStats>("/v1/dashboard/stats"),
    enabled: !!org,
  });
  // ★THE SETUP CARD IS THE ONLY READER OF THE FOUR QUERIES BELOW (the store, the connected accounts, the test lead, the team). Once the stats say onboarding is
  // done the card never shows, so a finished business does not read them, and does not poll the full Home summary (the heaviest of the four) every minute.
  const setupMayShow = setupCardMayShow(stats.data);
  const home = useHomeSummary({ enabled: setupMayShow });
  const setupChecks = useSetupChecks({ enabled: setupMayShow });
  const discovery = useQuery({
    queryKey: ["dashboard-discovery", org?._id, business?._id],
    queryFn: () => api.get<DashboardDiscovery>("/v1/onboarding/discovery"),
    enabled: !!org && !!business,
  });
  // Same key and fetcher as the Connected accounts page, so the two share one cache entry.
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: Integration[] }>("/v1/integrations"),
    enabled: !!org && setupMayShow,
    staleTime: 30_000,
  });
  const members = useOrgMembers({ enabled: setupMayShow });

  const accounts = integrations.data ? connectedAccounts(integrations.data.integrations) : null;
  const hasStore = home.data?.commerce ? home.data.commerce.connected : home.isError ? null : home.data ? false : null;
  const steps: HomeSetupStep[] = setupSteps({
    hasStore,
    hasAccounts: accounts ? accounts.length > 0 : null,
    hasLeadTest: setupChecks.data ? setupChecks.data.testLeadDelivered : null,
    hasLimits: stats.data ? stats.data.hasBudget : null,
    hasTeam: members.data ? members.data.length > 1 : null,
  });
  // The card is for a setup that is not finished; the persisted onboarding flag also ends it, as before.
  const showSetup = stats.data !== undefined && !stats.data.onboarding?.completed && setupDoneCount(steps) < steps.length;

  const name = displayBusinessName(business?.name ?? org?.name) || "Your business";
  const description = `${name} for the last ${w.days} days${w.compare ? `, compared with the ${w.days} before` : ""}.`;
  const pending = discovery.data;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Home"
        description={description}
        actions={
          <>
            <WindowPicker />
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/activity">Open Activity</Link>
            </Button>
          </>
        }
      />

      {pending?.activeJob && <DiscoveryProgressStrip jobId={pending.activeJob.jobId} />}

      <NeedsYouList
        items={homeNeedsGroupRows(needs.groups, needs.byPillar)}
        status={needs.status}
        onRetry={needs.refetch}
        summary={needsYouSummary(needs.total, needs.byPillar)}
        alsoWaiting={needs.alsoWaiting}
        alsoReasons={needs.alsoWaitingReasons}
        alsoAtLeast={needs.alsoWaitingAtLeast}
        emptyText="Nothing is waiting on you."
      />

      <HomeTiles />

      <WorkLog
        rows={log.rows}
        status={log.status}
        onRetry={log.refetch}
        windowLabel={`${w.window === "custom" ? `Last ${Math.min(Math.max(w.days, 1), 90)} days` : w.label}${log.note ? ` · ${log.note}` : " · all pillars"}`}
        emptyText="Peakhour has not done anything on its own in this window yet."
      />

      {showSetup && <SetupCard steps={steps} />}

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
