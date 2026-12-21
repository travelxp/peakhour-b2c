"use client";

import { RoleFence } from "@/components/role-fence";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { notFound, useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { ErrorState } from "@/components/console";
import { Badge } from "@/components/ui/badge";
import { PipelineStatusBadge } from "../components/status-badge";
import { PipelineStepper, STAGE_PANEL_MAP } from "../components/pipeline-stepper";
import { IdeaCardActions } from "../components/idea-card-actions";
import { ArrowLeft, Loader2, GitCompare } from "lucide-react";
import { ACTION_LABELS, IdeaDetail, Panel } from "./_components/shared";
import { OverviewTab } from "./_components/overview-tab";

// Only the open step's panel is mounted, so each other panel loads on demand.
const panelLoading = () => (
  <div className="flex justify-center py-12" aria-busy="true">
    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
  </div>
);
const BriefTab = dynamic(() => import("./_components/brief-tab").then((m) => m.BriefTab), { loading: panelLoading });
const WriteTab = dynamic(() => import("./_components/write-tab").then((m) => m.WriteTab), { loading: panelLoading });
const ReviewTab = dynamic(() => import("./_components/review-tab").then((m) => m.ReviewTab), { loading: panelLoading });
const PublishTab = dynamic(() => import("./_components/publish-tab").then((m) => m.PublishTab), { loading: panelLoading });
const VersionsTab = dynamic(() => import("./_components/versions-tab").then((m) => m.VersionsTab), { loading: panelLoading });

/* ── SSE stream reader (reusable for any streaming action) ── */

export default function IdeaDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const ideaId = params.id as string;
  const [activePanel, setActivePanel] = useState<Panel>("overview");
  const [loading, setLoading] = useState<string | null>(null);

  const { data: idea, isLoading, error, refetch } = useQuery({
    queryKey: ["idea-detail", ideaId],
    queryFn: () => api.get<IdeaDetail>(`/v1/content/ideas/${ideaId}`),
    // A missing idea is an answer, not a hiccup: no retries, and the page below hands over to the 404 (which can say "it belongs to another business").
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  // Sync activePanel with idea.status when status changes (without setState-in-effect).
  // Track the last seen status; when it changes, derive the new panel during render.
  const [lastSyncedStatus, setLastSyncedStatus] = useState<string | undefined>(undefined);
  if (idea?.status && idea.status !== lastSyncedStatus) {
    setLastSyncedStatus(idea.status);
    setActivePanel((STAGE_PANEL_MAP[idea.status] || "overview") as Panel);
  }

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["idea-detail", ideaId] });
    queryClient.invalidateQueries({ queryKey: ["pipeline-ideas"] });
  }, [queryClient, ideaId]);

  /**
   * Returns true on success, false on caught failure. Existing callers
   * (approve / submit-review / schedule / publish) ignore the return
   * — fire-and-forget. The reject flow uses the boolean to bridge
   * into RejectReasonDialog's "throw to stay open" contract: the
   * dialog auto-closes on resolve, so a swallowed-error void return
   * would close the dialog after a failed reject.
   */
  async function action(path: string, body?: Record<string, unknown>): Promise<boolean> {
    setLoading(path);
    try {
      await api.post(`/v1/content/ideas/${ideaId}/${path}`, body || {});
      refresh();
      toast.success(ACTION_LABELS[path] || "Done");
      setLoading(null);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
      setLoading(null);
      return false;
    }
  }

  // The idea is not in this business: the Console's 404, whose "it belongs to another business" card looks the link up. Never an endless spinner.
  if (error instanceof ApiError && error.status === 404) notFound();
  if (error && !idea) {
    return (
      <PageShell width="wide">
        <ErrorState what="This idea" reason="Nothing was changed." onRetry={() => void refetch()} />
      </PageShell>
    );
  }
  if (isLoading || !idea) {
    return (
      <PageShell width="wide">
        <div className="flex items-center justify-center py-32">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell width="wide">
      {/* Back + Header */}
      <div>
        <button
          onClick={() => router.push("/dashboard/content/plan")}
          className="mb-4 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Plan
        </button>

        <div className="mb-2 flex items-center gap-2">
          <PipelineStatusBadge status={idea.status} />
          {idea.aiScore != null && (
            <Badge variant="secondary" className="text-xs">Score: {idea.aiScore}</Badge>
          )}
        </div>
        <PageHeader
          title={idea.title}
          description={idea.description || undefined}
          actions={
            <div className="flex flex-col items-end gap-2">
            <IdeaCardActions
              ideaId={idea._id}
              title={idea.title}
              starred={!!idea.starred}
              size="md"
              onChanged={(change) => {
                if (change.deleted) {
                  router.push("/dashboard/content/plan");
                } else {
                  queryClient.invalidateQueries({ queryKey: ["idea-detail", ideaId] });
                }
              }}
            />
            <div className="flex flex-wrap justify-end gap-2">
              {idea.sector && <Badge variant="outline">{idea.sector}</Badge>}
              {idea.contentType && <Badge variant="secondary">{idea.contentType}</Badge>}
            </div>
            </div>
          }
        />
      </div>

      {/* Pipeline Stepper — clickable, replaces tabs */}
      <PipelineStepper
        currentStatus={idea.status}
        activePanel={activePanel === "versions" ? "publish" : activePanel}
        onStepClick={(panel) => setActivePanel(panel as Panel)}
      />

      {/* Versions tab is shown as a secondary link when content has
          ever been sent (any acceptanceRate present, or status reached
          published). Keeps the main stepper visually clean — the
          Versions view is for post-publish credibility surfacing
          (locked decision L7), not part of the editorial flow. */}
      {(idea.content?.finalAcceptanceRate !== undefined ||
        idea.content?.aiAcceptanceRate !== undefined ||
        idea.status === "published") && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setActivePanel(activePanel === "versions" ? "publish" : "versions")}
            className={`text-xs font-medium px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
              activePanel === "versions"
                ? "bg-primary text-primary-foreground"
                : "border bg-background hover:bg-accent"
            }`}
          >
            <GitCompare className="h-3.5 w-3.5" />
            Versions {typeof idea.content?.finalAcceptanceRate === "number"
              ? `· AI contribution ${Math.round(idea.content.finalAcceptanceRate * 100)}%`
              : ""}
          </button>
        </div>
      )}

      {/* Content panel for active step */}
      <div>
        {activePanel === "overview" && <OverviewTab idea={idea} />}
        {activePanel === "brief" && <BriefTab idea={idea} ideaId={ideaId} onRefresh={refresh} />}
        {activePanel === "write" && <WriteTab idea={idea} ideaId={ideaId} onRefresh={refresh} />}
        {activePanel === "review" && (
          <RoleFence needs="edit" what="approve or reject content">
          <ReviewTab
            idea={idea}
            loading={loading}
            onSubmitReview={() => action("submit-review")}
            onApprove={() => action("approve")}
            onReject={async (notes: string) => {
              // Throw on failure so RejectReasonDialog stays open;
              // resolve on success so it auto-closes.
              const ok = await action("reject-review", { notes });
              if (!ok) throw new Error("reject-review failed");
            }}
          />
          </RoleFence>
        )}
        {activePanel === "publish" && (
          <RoleFence needs="edit" what="publish content">
            <PublishTab idea={idea} loading={loading} onPublish={() => action("publish")} onScheduled={refresh} />
          </RoleFence>
        )}
        {activePanel === "versions" && <VersionsTab ideaId={ideaId} />}
      </div>
    </PageShell>
  );
}
