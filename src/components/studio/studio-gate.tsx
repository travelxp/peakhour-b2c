"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingState } from "@/components/console/page-states";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { useFeature } from "@/hooks/use-feature";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";

/** What a route shows for each answer of the entitlements read. Pure, so the guard is tested without rendering. */
export function studioGateState(f: { allowed: boolean; loading: boolean }): "loading" | "open" | "locked" {
  if (f.loading) return "loading";
  return f.allowed ? "open" : "locked";
}

/**
 * The route-level `STUDIO_FEATURE` guard (Blueprint CB-0e). The nav hides Studio when the subscription lacks it, but a typed or bookmarked address
 * still reached every Studio screen. Without the feature the person sees one plain page, never the screens and never a 404.
 */
export function StudioGate({ children }: { children: React.ReactNode }) {
  const feature = useFeature(STUDIO_FEATURE);
  const state = studioGateState(feature);
  if (state === "open") return <>{children}</>;
  return (
    <PageShell>
      <PageHeader title="Studio" description="Make pictures for your posts from your products." />
      {state === "loading" ? (
        <LoadingState shape="list" label="Checking Studio" />
      ) : (
        <EmptyState
          title="Studio isn't part of your subscription"
          text="Studio makes previews and finals for your posts. See what your subscription includes to add it."
          action={
            <Button asChild variant="outline">
              <Link href="/dashboard/settings/billing">See your subscription</Link>
            </Button>
          }
        />
      )}
    </PageShell>
  );
}
