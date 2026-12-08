"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { NewPostButton } from "@/components/compose/new-post-button";
import { ChannelPage } from "@/components/content/channel-page";
import { NotAvailableYet } from "@/components/console/page-states";
import { TrendChart } from "@/components/console/trend-chart";
import { useWindow } from "@/components/console/window-picker";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { figure, inDayRange } from "@/lib/content-console";
import { topPosts, viewsByWeek, type PostRow } from "@/lib/content-results";
import { LinkedInTools } from "./_components/linkedin-tools";
import { PageSwitcher } from "./_components/page-switcher";
import { useLinkedInIdentity } from "./_components/composer-identity";

/** The one tab strip (E7): Overview, then the tools. Boosts are made in Growth, so there is no Boost tab. */
const SECTIONS = [
  { key: "posts", label: "Posts" },
  { key: "scheduled", label: "Scheduled" },
  { key: "feed", label: "Feed" },
  { key: "audience", label: "Audience" },
] as const;

/**
 * LinkedIn (template T4): Overview (four tiles, views by week, top posts, a boost suggestion, companies) and the tools: Posts (write and
 * the published archive), Scheduled, Feed and Audience. The Page picker decides which Page comments are answered as.
 */
export default function LinkedInPage() {
  const identity = useLinkedInIdentity();
  return (
    <ChannelPage
      channel="linkedin"
      sections={SECTIONS}
      description="Your company Pages and personal feed: how posts did, and where you write the next one."
      headerActions={
        <>
          <PageSwitcher identity={identity.data} />
          <NewPostButton channel="linkedin" />
        </>
      }
      overviewExtra={
        <Suspense fallback={null}>
          <LinkedInOverview />
        </Suspense>
      }
    >
      {(section) => <LinkedInTools embedded section={section} />}
    </ChannelPage>
  );
}

function LinkedInOverview() {
  const w = useWindow();
  const feed = useQuery({ queryKey: ["content-numbers", "linkedin"], staleTime: 5 * 60_000, queryFn: () => linkedInContentApi.feed({ limit: 50 }) });
  const posts: PostRow[] = useMemo(
    () =>
      (feed.data?.posts ?? [])
        .filter((p) => !p.deletedFromLinkedIn && inDayRange(p.publishedAt, w.from, w.to))
        .map((p) => ({
          id: p.id,
          channel: "linkedin" as const,
          title: p.content,
          publishedAt: p.publishedAt,
          views: p.performance.impressions,
          engagements: p.performance.likes + p.performance.comments + p.performance.shares + p.performance.clicks,
        })),
    [feed.data, w.from, w.to],
  );
  const series = viewsByWeek(posts);
  const best = topPosts(posts, 3);
  if (feed.isError) {
    return <NotAvailableYet what="LinkedIn post numbers. They could not be read just now" title="Views by week" />;
  }
  return (
    <>
      <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="li-views">
        <h2 id="li-views" className="font-display text-[0.9375rem] font-semibold">Views by week</h2>
        {series.length === 0 ? (
          <p className="text-sm text-muted-foreground">{feed.isLoading ? "Loading views…" : "No LinkedIn posts were published in this window."}</p>
        ) : (
          <TrendChart pillar="content" label="Views" ariaLabel={`LinkedIn views by week for the posts published in ${w.label}`} data={series} valueFormatter={figure} />
        )}
      </section>
      <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="li-top">
        <h2 id="li-top" className="font-display text-[0.9375rem] font-semibold">Top posts</h2>
        {best.length === 0 ? (
          <p className="text-sm text-muted-foreground">No post with views in this window yet.</p>
        ) : (
          <ul className="divide-y">
            {best.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="line-clamp-1 min-w-0 flex-1 font-medium">{p.title || "Post with no text"}</span>
                <span className="shrink-0 text-muted-foreground">{p.views == null ? "" : `${figure(p.views)} views`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-sm text-muted-foreground">
        Companies that looked at your posts are in <Link className="underline" href="/dashboard/leads/companies">Leads, Companies</Link>.
      </p>
    </>
  );
}
