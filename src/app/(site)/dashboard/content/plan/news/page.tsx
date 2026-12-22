"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useAutoWriteChannels } from "@/hooks/use-needs-ok";
import { PlanTabs } from "../_components/plan-tabs";
import { newsKeys, planNewsApi } from "./_lib/news-api";
import { NewsCard } from "./_components/news-card";
import { NotWrittenPanel, WaitingPanel, WriteNewsSwitch } from "./_components/side";

const SOURCES = "/dashboard/content/plan/sources";

/**
 * Content > Plan > News: news your customers would care about, checked against more than one source and written in your voice. Each draft is the same record as in Needs your OK: it shows
 * where it comes from and the checks it passed, and is approved here or there. Stories short of a second source wait on the right; a story only reported once drops off by itself.
 */
export default function PlanNewsPage() {
  const news = useQuery({ queryKey: newsKeys.read, queryFn: planNewsApi.read, staleTime: 30_000, retry: false, refetchInterval: (q) => (q.state.error ? false : 60_000), refetchIntervalInBackground: false });
  // which channels are connected: a draft for a channel that is not shows the Connect line. Unreadable means unknown, never "not connected".
  const connections = useAutoWriteChannels().data?.channels;
  const disconnected = (connections ?? []).filter((c) => !c.connected && !c.connectionUnknown).map((c) => c.channel);
  const reconnect = (connections ?? []).filter((c) => !c.connected && c.needsReconnect && !c.connectionUnknown).map((c) => c.channel);
  const data = news.data;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Plan"
        description="News your customers would care about, checked against more than one source and written in your voice."
        actions={<Button asChild variant="outline"><Link href={SOURCES}>Choose sources</Link></Button>}
      />
      <PlanTabs />

      {news.isPending && !data ? (
        <LoadingState shape="split" label="Loading news" />
      ) : !data ? (
        // nothing to show: the full error. (With data on screen a failed refresh is only a notice below, never a blank page.)
        <ErrorState what="your news" reason="Your drafts are safe." onRetry={() => void news.refetch()} />
      ) : (
        <>
        {news.isError ? <ErrorState what="the latest news" reason="This is what was loaded a moment ago." onRetry={() => void news.refetch()} className="mb-3.5" /> : null}
        <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-3.5">
            {data.ready.length > 0 ? (
              data.ready.map((s) => <NewsCard key={s.row.id} story={s} zone={data.zone} disconnected={disconnected} reconnect={reconnect} />)
            ) : data.sourceCount === 0 ? (
              <EmptyState title="Add a news source to start" text="Pick two or more news sites you trust. Peakhour compares them and writes a post when they agree." action={<Button asChild><Link href={SOURCES}>Add your first source</Link></Button>} />
            ) : !data.writeNewsForMe ? (
              <EmptyState title="News writing is off" text={`Turn on Write news for me and Peakhour reads your ${data.sourceCount} news ${data.sourceCount === 1 ? "source" : "sources"}. A post only shows up here when a second source reports the story.`} />
            ) : (
              <EmptyState title="No news to approve" text={`Peakhour is reading your ${data.sourceCount} news ${data.sourceCount === 1 ? "source" : "sources"}. A story only shows up here when a second source reports it, so a quiet week is normal.`} action={<Button asChild variant="outline" size="sm"><Link href={SOURCES}>Add a source</Link></Button>} />
            )}
            <NotWrittenPanel items={data.notWritten} />
          </div>
          <div className="flex min-w-0 flex-col gap-3.5">
            <WaitingPanel waiting={data.waiting} />
            <WriteNewsSwitch data={data} />
          </div>
        </div>
        </>
      )}
    </PageShell>
  );
}
