"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { ApiError } from "@/lib/api";
import { contentCreate, type DraftOpening } from "@/lib/api/content-create";
import { CONTENT_CREATE } from "@/lib/content-nav";
import { useAuth } from "@/providers/auth-provider";

/**
 * `…/content/create?draft=<id>`: the one link form for a draft that has no Create batch (Plan's Continue and Posted use it). The api says what the row is (`resolveDraftOpening`) and this page
 * goes there: a Create batch opens in Create, an article waiting for an OK opens in Needs your OK, a composer's saved post starts Create from its words. A draft that is gone, or that
 * lives somewhere else, says so, with the way on. Never a blank Create page.
 */
export function DraftLink({ id, onBatch, onSeed, onGo }: { id: string; onBatch: (batchId: string) => void; onSeed: (s: { text: string; channel: string | null; title: string }) => void; onGo: (href: string) => void }) {
  const auth = useAuth();
  const businessId = auth.business?._id;
  const q = useQuery({ queryKey: ["content-create-draft-opens", businessId ?? "none", id], enabled: !!businessId, staleTime: 0, gcTime: 0, retry: false, queryFn: () => contentCreate.opens(id) });
  const done = useRef<string | null>(null);
  const data = q.data;
  useEffect(() => {
    if (!data || done.current === id) return;
    if (data.open === "batch") { done.current = id; onBatch(data.batchId); }
    else if (data.open === "seed") { done.current = id; onSeed({ text: data.text, channel: data.channel, title: data.title }); }
    else if (data.open === "needs_ok") { done.current = id; onGo(data.href); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link: the callbacks only rewrite the address
  }, [data, id]);

  // no business chosen: nothing can be read, so say so (the same words as the workspace) instead of loading for ever
  if (auth.isLoading) return <LoadingState shape="list" label="Opening your draft" />;
  if (!businessId) return <EmptyState title="Choose a business" text="Create writes and schedules posts for one business. Pick one to start." />;
  if (q.isPending) return <LoadingState shape="list" label="Opening your draft" />;
  if (q.isError) {
    const gone = q.error instanceof ApiError && (q.error.code === "DRAFT_NOT_FOUND" || q.error.code === "BAD_REQUEST");
    if (!gone) return <ErrorState what="this draft" reason={q.error instanceof Error ? q.error.message : "It could not be read."} onRetry={() => void q.refetch()} />;
    return <Gone title="That draft is gone" text="It was deleted, or it belongs to another business. Nothing was opened." />;
  }
  if (data && (data.open === "elsewhere")) return <Gone title="Nothing to open in Create" text={(data as Extract<DraftOpening, { open: "elsewhere" }>).message} />;
  return <LoadingState shape="list" label="Opening your draft" />;
}

function Gone({ title, text }: { title: string; text: string }) {
  return (
    <EmptyState
      title={title}
      text={text}
      action={
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href={`${CONTENT_CREATE}?drafts=1`}>See your drafts</Link></Button>
          <Button asChild variant="outline"><Link href={CONTENT_CREATE}>Write a new post</Link></Button>
        </div>
      }
    />
  );
}
