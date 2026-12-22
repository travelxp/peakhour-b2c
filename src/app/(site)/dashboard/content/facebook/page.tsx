"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { metaContentApi } from "@/lib/api/meta-content";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import { PageAdsPosts } from "../_meta-hub/page-ads-posts";

/** Facebook (Content > Channels): the shared channel page, and "Ads from this Page" under it (what an ad cost and earned is in Growth). */
export default function FacebookPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="facebook" extra={<PageAds />} />
    </>
  );
}

function PageAds() {
  const pages = useQuery({ queryKey: ["meta-content", "pages"], staleTime: 60_000, retry: false, queryFn: () => metaContentApi.pages() });
  const pageId = pages.data?.activePageId ?? pages.data?.pages[0]?.id ?? null;
  if (!pageId) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
      <PageAdsPosts pageId={pageId} enabled />
      <p className="text-sm text-muted-foreground">
        What they cost and earned is in <Link className="underline underline-offset-4" href={`${GROWTH_HOME}/campaigns`}>Growth, Campaigns</Link>.
      </p>
    </div>
  );
}
