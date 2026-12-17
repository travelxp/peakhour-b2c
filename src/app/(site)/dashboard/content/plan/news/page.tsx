"use client";

import { RoleFence } from "@/components/role-fence";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CalendarPlus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import Link from "next/link";
import { CONTENT_NEEDS_OK } from "@/lib/content-nav";
import { PlanTabs } from "../_components/plan-tabs";
import { api, ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SourcesPanel } from "./components/sources-panel";
import { ApproveNewsSheet } from "./components/approve-news-sheet";
import { EmptyNewsDesk } from "./components/empty-news-desk";
import type { NewsIdea } from "./types";

/**
 * /dashboard/content/news — News Desk (N5). The autonomous newsroom's approval
 * queue: corroborated, brand-voice, plagiarism-checked news drafts awaiting a
 * human's go (cnt_ideas source="trending", status="review"), each showing the
 * sources that back it. Each draft can be approved (= scheduled) in one tap via
 * the shared SchedulerComposer, which commits through POST
 * /v1/content/ideas/:id/approve-schedule.
 */
export default function NewsDeskPage() {
  const queryClient = useQueryClient();
  const [approving, setApproving] = useState<NewsIdea | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["news-ideas"],
    queryFn: () => api.get<NewsIdea[]>("/v1/content/ideas?source=trending&status=review&limit=50"),
    retry: false,
    staleTime: 30_000,
  });

  const ideas = data ?? [];

  const invalidateQueue = () =>
    void Promise.all([queryClient.invalidateQueries({ queryKey: ["news-ideas"] }), queryClient.invalidateQueries({ queryKey: ["pipeline-ideas"] })]); // the second one refreshes Plan

  return (
    <PageShell>
      <PageHeader
        title="Plan"
        description="News your customers would care about, checked against more than one source and written in your voice."
        actions={<Button asChild variant="outline"><Link href="/dashboard/content/plan/sources">Choose sources</Link></Button>}
      />
      <PlanTabs />

      {isError ? (
        <ErrorBlock error={error} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40" />)}
        </div>
      ) : ideas.length === 0 ? (
        // ★NOT A RESTATEMENT OF THE FACT. The old copy said the queue was empty
        //  and then described the pipeline that would eventually fill it — which
        //  is wrong for the common case, where the business has no trusted
        //  sources and nothing is running at all. See EmptyNewsDesk.
        <EmptyNewsDesk />
      ) : (
        <div className="space-y-4">
          {ideas.map((idea) => (
            <NewsCard key={idea._id} idea={idea} onApprove={() => setApproving(idea)} />
          ))}
        </div>
      )}

      <ApproveNewsSheet
        idea={approving}
        open={approving !== null}
        onOpenChange={(next) => {
          if (!next) setApproving(null);
        }}
        onApproved={() => {
          setApproving(null);
          invalidateQueue();
        }}
      />
    </PageShell>
  );
}

function NewsCard({ idea, onApprove }: { idea: NewsIdea; onApprove: () => void }) {
  const preview = idea.content?.plainText ?? idea.description ?? "";
  const confidence = typeof idea.recommendationStrength === "number" ? idea.recommendationStrength : undefined;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
        <h3 className="font-semibold leading-snug">{idea.content?.subject || idea.title}</h3>
        <div className="flex shrink-0 items-center gap-1.5">
          {idea.channels?.map((ch) => (
            <Badge key={ch} variant="outline" className="text-micro uppercase">{ch}</Badge>
          ))}
          {confidence !== undefined && (
            <Badge variant="secondary" className="text-micro">Confidence {confidence}%</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {preview && <p className="line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">{preview}</p>}
        <div className="rounded-md border bg-muted/30 p-3">
          <SourcesPanel provenance={idea.sourceProvenance} />
        </div>
        <p className="text-sm text-muted-foreground">
          Waiting for your OK. This is the same post as in <Link className="underline" href={`${CONTENT_NEEDS_OK}?source=news`}>Needs your OK</Link>.
        </p>
        <div className="flex justify-end">
          <RoleFence needs="edit" what="approve or schedule content">
            <Button size="sm" onClick={onApprove} className="gap-1.5">
              <CalendarPlus className="size-3.5" /> Approve &amp; schedule
            </Button>
          </RoleFence>
        </div>
      </CardContent>
    </Card>
  );
}

function ErrorBlock({ error }: { error: unknown }) {
  const message = error instanceof ApiError ? error.message : "Could not load the Industry news queue.";
  return (
    <div className="flex items-start gap-3 py-6">
      <AlertCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
      <div className="space-y-1">
        <p className="text-sm font-medium">Couldn&apos;t load the queue</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}
