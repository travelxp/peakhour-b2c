"use client";

import { RoleFence } from "@/components/role-fence";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { notFound, useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { ErrorState, LoadingState } from "@/components/console";
import { Button } from "@/components/ui/button";
import { PlanBack } from "@/components/content/plan-back";
import { ACTION_LABELS, IdeaDetail } from "./_components/shared";
import { IdeaStepOne } from "./_components/idea-step-one";
import { IdeaSteps, StepSection } from "./_components/idea-steps";
import { IdeaHeaderActions } from "./_components/idea-header-actions";
import { ElsewhereCard, FactsCard, VoiceCard, WritingCheckCard } from "./_components/idea-rail";
import { STEPS, factsOf, stepOf, unsourced, type Panel, type Step } from "./_lib/idea-view";

// Only an open step's panel is mounted, so each other panel loads on demand.
const panelLoading = () => <LoadingState shape="form" label="Loading" />;
const BriefTab = dynamic(() => import("./_components/brief-tab").then((m) => m.BriefTab), { loading: panelLoading });
const WriteTab = dynamic(() => import("./_components/write-tab").then((m) => m.WriteTab), { loading: panelLoading });
const ReviewTab = dynamic(() => import("./_components/review-tab").then((m) => m.ReviewTab), { loading: panelLoading });
const PublishTab = dynamic(() => import("./_components/publish-tab").then((m) => m.PublishTab), { loading: panelLoading });
const VersionsTab = dynamic(() => import("./_components/versions-tab").then((m) => m.VersionsTab), { loading: panelLoading });

/**
 * The one idea page: five steps (Idea, Outline, Writing, Your OK, Going out). It opens on the current step; the others are one line each and open when
 * pressed. Anything wrong (a line with no source) is at the top; the facts, the writing check, the voice and where else the idea suits sit beside it.
 */
export default function IdeaDetailPage() {
  const params = useParams();
  const queryClient = useQueryClient();
  const ideaId = params.id as string;
  const [open, setOpen] = useState<ReadonlySet<Panel>>(new Set());
  const [loading, setLoading] = useState<string | null>(null);

  const { data: idea, isLoading, error, refetch } = useQuery({
    queryKey: ["idea-detail", ideaId],
    queryFn: () => api.get<IdeaDetail>(`/v1/content/ideas/${ideaId}`),
    // A missing idea is an answer, not a hiccup: no retries, and the page below hands over to the 404 (which can say "it belongs to another business").
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  // When the idea moves on (or first loads), its current step opens. Derived during render, not in an effect.
  const [lastSyncedStatus, setLastSyncedStatus] = useState<string | undefined>(undefined);
  if (idea?.status && idea.status !== lastSyncedStatus) {
    setLastSyncedStatus(idea.status);
    setOpen((prev) => new Set(prev).add(stepOf(idea.status)));
  }

  const refresh = useCallback(async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["idea-detail", ideaId] }), queryClient.invalidateQueries({ queryKey: ["pipeline-ideas"] })]);
  }, [queryClient, ideaId]);

  /** True on success, false on a caught failure (the reject flow throws on false so its dialog stays open). */
  async function action(path: string, body?: Record<string, unknown>): Promise<boolean> {
    setLoading(path);
    try {
      await api.post(`/v1/content/ideas/${ideaId}/${path}`, body || {});
      await refresh();
      toast.success(ACTION_LABELS[path] || "Done");
      setLoading(null);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
      setLoading(null);
      return false;
    }
  }

  const setStep = (key: Panel, on: boolean) => setOpen((prev) => { const n = new Set(prev); if (on) n.add(key); else n.delete(key); return n; });
  const showStep = (key: Step) => {
    setStep(key, true);
    // the section is mounted already (its summary), so it can be scrolled to at once
    requestAnimationFrame(() => document.getElementById(`step-${key}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  // The idea is not in this business: the Console's 404, whose "it belongs to another business" card looks the link up. Never an endless spinner.
  if (error instanceof ApiError && error.status === 404) notFound();
  if (error && !idea) {
    return (
      <PageShell width="wide">
        <PlanBack />
        <ErrorState what="this idea" reason="Nothing was changed. It may have been deleted." onRetry={() => void refetch()} />
      </PageShell>
    );
  }
  if (isLoading || !idea) {
    return (
      <PageShell width="wide">
        <PlanBack />
        <LoadingState shape="form" label="Loading this idea" />
      </PageShell>
    );
  }

  const current = stepOf(idea.status);
  const facts = factsOf(idea);
  const noSource = unsourced(facts);
  const canSend = ["brief_ready", "writing", "in_progress"].includes(idea.status) && !!idea.content?.html;
  // the current step first (the page "opens on the writing"), then the rest in order
  const order = [STEPS.find((s) => s.key === current)!, ...STEPS.filter((s) => s.key !== current)];
  const showVersions = idea.content?.finalAcceptanceRate !== undefined || idea.content?.aiAcceptanceRate !== undefined || idea.status === "published";

  const panelFor = (key: Step) => {
    switch (key) {
      case "overview": return <IdeaStepOne idea={idea} />;
      case "brief": return <BriefTab idea={idea} ideaId={ideaId} onRefresh={() => void refresh()} />;
      case "write": return <WriteTab idea={idea} ideaId={ideaId} onRefresh={() => void refresh()} />;
      case "review":
        return (
          <RoleFence needs="edit" what="approve or reject content">
            <ReviewTab
              idea={idea}
              loading={loading}
              onSubmitReview={() => action("submit-review")}
              onApprove={() => action("approve")}
              onReject={async (notes: string) => {
                // Throw on failure so RejectReasonDialog stays open; resolve on success so it auto-closes.
                const ok = await action("reject-review", { notes });
                if (!ok) throw new Error("reject-review failed");
              }}
            />
          </RoleFence>
        );
      case "publish":
        return (
          <RoleFence needs="edit" what="publish content">
            <PublishTab idea={idea} loading={loading} onPublish={() => action("publish")} onScheduled={() => void refresh()} />
          </RoleFence>
        );
    }
  };

  return (
    <PageShell width="wide">
      <PlanBack />
      <PageHeader
        title={idea.title}
        description={idea.description || idea.brief?.whyNow || undefined}
        actions={<IdeaHeaderActions idea={idea} onChanged={refresh} sendForOk={canSend ? { run: () => void action("submit-review"), busy: loading === "submit-review" } : undefined} />}
      />
      <IdeaSteps status={idea.status} onOpen={showStep} />

      {noSource.length > 0 ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <b>{noSource.length === 1 ? "One line needs you before this goes out." : `${noSource.length} lines need you before this goes out.`}</b>{" "}
            Peakhour found no source for “{noSource[0].claim}”{noSource.length > 1 ? " and others" : ""}.
          </span>
          <Button size="sm" variant="outline" onClick={() => { const h = document.getElementById("idea-facts"); h?.scrollIntoView({ block: "center" }); h?.focus(); }}>See the facts</Button>
        </div>
      ) : null}

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          {order.map((s) => (
            <StepSection key={s.key} id={`step-${s.key}`} n={s.n} title={s.title} open={open.has(s.key)} here={s.key === current} onToggle={(on) => setStep(s.key, on)}>
              {panelFor(s.key)}
            </StepSection>
          ))}
          {showVersions ? (
            <StepSection id="step-versions" n={0} title="Versions" open={open.has("versions")} here={false} onToggle={(on) => setStep("versions", on)}>
              <VersionsTab ideaId={ideaId} />
            </StepSection>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-3.5">
          <FactsCard idea={idea} />
          <WritingCheckCard idea={idea} />
          <VoiceCard />
          <ElsewhereCard idea={idea} />
        </div>
      </div>
    </PageShell>
  );
}
