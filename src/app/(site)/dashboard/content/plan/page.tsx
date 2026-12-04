"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState, StatusPill, Toolbar, priceLabel, type ConsolePrice, type StatusTone } from "@/components/console";
import { useActionCost } from "@/components/dashboard/action-cost";
import { api } from "@/lib/api";
import { creativeApi } from "@/lib/api/creative";
import { pipelineIdeasQuery } from "@/lib/nav-queries";
import { dashboardOrgKey } from "@/hooks/use-dashboard-org";
import { useFeature } from "@/hooks/use-feature";
import { usePostIdeas } from "@/hooks/use-studio";
import { useUrlParam } from "@/hooks/use-url-param";
import { useAuth } from "@/providers/auth-provider";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";
import { briefHref } from "@/lib/studio";
import { consolePriceOf } from "@/lib/content-console";
import { CONTENT_CREATE } from "@/lib/content-nav";
import { formatRelative } from "@/lib/scheduler/format";
import {
  PLAN_KINDS,
  PLAN_KIND_LABEL,
  PLAN_KIND_PILL,
  comingUp,
  filterIdeas,
  fromPipeline,
  fromStudio,
  kindCounts,
  type PlanIdea,
  type PlanKind,
  type SeasonalEventRow,
} from "@/lib/plan-ideas";
import { listSources } from "./sources/api";

/**
 * Content > Plan (template T2): every idea for a post in ONE list (Holidays, News, Studio, Your ideas, From what's working), each with
 * "Draft it" and its price, beside Coming up (holidays), What Peakhour reads, and Set aside. The old idea pages are reached from here:
 * holidays and events, news drafts, citations and the idea pipeline.
 */
export default function ContentPlanPage() {
  return (
    <Suspense fallback={null}>
      <Plan />
    </Suspense>
  );
}

const PILL_TONE: Record<PlanKind, StatusTone> = { holiday: "high", news: "info", studio: "gold", yours: "med", working: "ok" };

interface OrgWithTaxonomy {
  taxonomy?: { seasonalEvents?: SeasonalEventRow[] } | null;
}

function Plan() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const studio = useFeature(STUDIO_FEATURE);
  const [kind, setKind] = useUrlParam("kind", "all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showAside, setShowAside] = useState(false);

  const pipeline = useQuery(pipelineIdeasQuery);
  const studioIdeas = usePostIdeas();
  const orgQuery = useQuery({
    queryKey: dashboardOrgKey(org?._id, business?._id),
    queryFn: () => api.get<OrgWithTaxonomy>("/v1/dashboard/org"),
    enabled: !!org?._id && !!business?._id,
    staleTime: 60_000,
  });
  const sources = useQuery({ queryKey: ["plan-sources-active"], queryFn: () => listSources({ status: "active", limit: 100 }), staleTime: 60_000, retry: false });

  const draftPrice = consolePriceOf(useActionCost("contentDraft"));

  const fromP = useMemo(() => fromPipeline(pipeline.data), [pipeline.data]);
  const fromS = useMemo(() => (studio.allowed ? fromStudio(studioIdeas.data?.ideas) : []), [studio.allowed, studioIdeas.data]);
  const all = useMemo(() => [...fromP.open, ...fromS], [fromP.open, fromS]);
  const counts = kindCounts(all);
  const active: PlanKind | "all" = (PLAN_KINDS as readonly string[]).includes(kind) ? (kind as PlanKind) : "all";
  const shown = filterIdeas(all, active, q);
  const upcoming = useMemo(() => comingUp(orgQuery.data?.taxonomy?.seasonalEvents ?? [], new Date()), [orgQuery.data]);

  const setAside = useMutation({
    mutationFn: async (idea: PlanIdea) => (idea.origin === "studio" ? creativeApi.dismissPostIdea(idea.id) : api.patch(`/v1/content/ideas/${idea.id}/status`, { status: "archived" })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: pipelineIdeasQuery.queryKey });
      void studioIdeas.refetch();
      toast.success("Set aside. It will not come back on its own.");
    },
    onError: () => toast.error("Couldn't set that idea aside. It is still in your list."),
  });
  const bringBack = useMutation({
    mutationFn: (idea: PlanIdea) => api.patch(`/v1/content/ideas/${idea.id}/status`, { status: "brainstorm" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: pipelineIdeasQuery.queryKey }),
    onError: () => toast.error("Couldn't bring that idea back."),
  });
  const addIdea = useMutation({
    mutationFn: (title: string) => api.post("/v1/content/ideas", { title }),
    onSuccess: () => {
      setNewTitle("");
      setAdding(false);
      void qc.invalidateQueries({ queryKey: pipelineIdeasQuery.queryKey });
    },
    onError: () => toast.error("Couldn't add the idea. Your text is still here."),
  });

  const loading = pipeline.isPending && !pipeline.data;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Plan"
        description="Every idea for a post, in one list. Peakhour gathers them from news, holidays, Studio, your own notes and what is already working."
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => setAdding((v) => !v)}>Add an idea <span className="font-normal opacity-75">· free</span></Button>
            <Button asChild><Link href={CONTENT_CREATE}>New post</Link></Button>
          </>
        }
      />

      {adding ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newTitle.trim()) addIdea.mutate(newTitle.trim());
          }}
        >
          <Input autoFocus aria-label="Your idea" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="What's the idea?" className="min-w-64 flex-1" />
          <Button type="submit" disabled={!newTitle.trim() || addIdea.isPending}>Add</Button>
          <Button type="button" variant="ghost" onClick={() => { setAdding(false); setNewTitle(""); }}>Cancel</Button>
        </form>
      ) : null}

      <Toolbar
        chips={[{ key: "all", label: "All", count: counts.all }, ...PLAN_KINDS.map((k) => ({ key: k, label: PLAN_KIND_LABEL[k], count: counts[k] }))]}
        value={active}
        onChange={setKind}
        search={{ value: q, onChange: setQ, placeholder: "Search ideas" }}
      />

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          {loading ? (
            <LoadingState shape="list" label="Loading your ideas" />
          ) : pipeline.isError ? (
            <ErrorState what="your ideas" onRetry={() => void pipeline.refetch()} />
          ) : shown.length === 0 ? (
            <EmptyState
              title={all.length === 0 ? "No ideas yet" : "Nothing matches"}
              text={all.length === 0 ? "Add your own, or open the idea pipeline to ask Peakhour for ideas." : "Try another filter or clear the search."}
              action={all.length === 0 ? <Button asChild variant="outline" size="sm"><Link href="/dashboard/content/plan/pipeline">Open the idea pipeline</Link></Button> : undefined}
            />
          ) : (
            shown.map((idea) => (
              <IdeaRow key={idea.key} idea={idea} draftPrice={draftPrice} busy={setAside.isPending && setAside.variables?.key === idea.key} onSetAside={() => setAside.mutate(idea)} />
            ))
          )}
          {studio.allowed && studioIdeas.isError ? <ErrorState what="Studio's ideas" onRetry={() => void studioIdeas.refetch()} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-3.5">
          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="plan-coming">
            <div className="flex items-baseline gap-2">
              <h2 id="plan-coming" className="font-display text-[0.9375rem] font-semibold">Coming up</h2>
              <span className="ml-auto text-sm text-muted-foreground">next 60 days</span>
            </div>
            {orgQuery.isError ? (
              <ErrorState what="your holidays" onRetry={() => void orgQuery.refetch()} />
            ) : orgQuery.isPending ? (
              <LoadingState shape="list" />
            ) : upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">No holiday or event in the next 60 days. Add the ones that matter to you under Holidays and events.</p>
            ) : (
              <ul className="divide-y">
                {upcoming.map((u) => (
                  <li key={u.name} className="py-2 text-sm"><b className="font-medium">{u.name}</b><span className="block text-muted-foreground">{u.when}</span></li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="plan-reads">
            <h2 id="plan-reads" className="font-display text-[0.9375rem] font-semibold">What Peakhour reads</h2>
            <ReadRow name="Holidays and events" detail={orgQuery.isError ? "Couldn't read" : `${orgQuery.data?.taxonomy?.seasonalEvents?.length ?? 0} on your list`} />
            <ReadRow name="News and citation sources" detail={sources.isError ? "Couldn't read" : sources.isPending ? "Checking" : `${sources.data?.total ?? sources.data?.rows?.length ?? 0} active`} />
            {studio.allowed ? <ReadRow name="Studio" detail="visual ideas, tagged Studio" /> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/plan/holidays">Holidays and events</Link></Button>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/plan/sources">Citations</Link></Button>
              <Button asChild size="sm" variant="outline"><Link href="/dashboard/content/plan/news">News drafts</Link></Button>
            </div>
          </section>

          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="plan-aside">
            <div className="flex items-baseline gap-2">
              <h2 id="plan-aside" className="font-display text-[0.9375rem] font-semibold">Set aside</h2>
              <span className="ml-auto text-sm text-muted-foreground">{fromP.setAside.length} {fromP.setAside.length === 1 ? "idea" : "ideas"}</span>
            </div>
            <p className="text-sm text-muted-foreground">Ideas you set aside stay here. They never come back on their own.</p>
            {fromP.setAside.length > 0 ? (
              <Button size="sm" variant="ghost" className="self-start" onClick={() => setShowAside((v) => !v)} aria-expanded={showAside}>
                {showAside ? "Hide set-aside ideas" : "Show set-aside ideas"}
              </Button>
            ) : null}
            {showAside ? (
              <ul className="divide-y">
                {fromP.setAside.map((i) => (
                  <li key={i.key} className="flex items-center gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <Button size="sm" variant="outline" disabled={bringBack.isPending} onClick={() => bringBack.mutate(i)}>Bring back</Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <Button asChild size="sm" variant="ghost" className="self-start"><Link href="/dashboard/content/plan/pipeline">See ideas by stage</Link></Button>
          </section>
        </div>
      </div>
    </PageShell>
  );
}

function ReadRow({ name, detail }: { name: string; detail: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="min-w-0 flex-1"><b className="font-medium">{name}</b><span className="block text-muted-foreground">{detail}</span></span>
      <StatusPill tone="ok">On</StatusPill>
    </div>
  );
}

function IdeaRow({ idea, draftPrice, busy, onSetAside }: { idea: PlanIdea; draftPrice: ConsolePrice | undefined; busy: boolean; onSetAside: () => void }) {
  const studioIdea = idea.origin === "studio";
  const createHref = `${CONTENT_CREATE}?text=${encodeURIComponent(idea.seed)}&label=${encodeURIComponent(idea.title)}`;
  const price = priceLabel(draftPrice);
  return (
    <article className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3" aria-label={idea.title}>
      <div className="flex items-center gap-2">
        <StatusPill tone={PILL_TONE[idea.kind]}>{PLAN_KIND_PILL[idea.kind]}</StatusPill>
        {idea.addedAt ? <span className="ml-auto text-micro text-muted-foreground">added {formatRelative(idea.addedAt)}</span> : null}
      </div>
      <b className="font-medium">{idea.title}</b>
      {idea.why ? <p className="text-sm text-muted-foreground">Why now: {idea.why}</p> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {studioIdea ? (
          <>
            <Button asChild size="sm"><Link href={createHref}>Write it <span className="font-normal opacity-75">· free</span></Link></Button>
            {idea.studioId ? <Button asChild size="sm" variant="outline"><Link href={briefHref(idea.studioId)}>Make previews</Link></Button> : null}
          </>
        ) : (
          <Button asChild size="sm">
            <Link href={`/dashboard/strategist/${idea.id}`}>Draft it {price ? <span className="font-normal opacity-75">{price}</span> : null}</Link>
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onSetAside}>Not now</Button>
      </div>
    </article>
  );
}
