"use client";

import { useMemo } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Lightbulb, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { useIdeaNotNow } from "@/hooks/use-idea-not-now";
import { useCancelJob, useJobs } from "@/hooks/use-jobs";
import { useStudioAbilities, useShortlistCount } from "@/hooks/use-studio-flow";
import { useLibrary } from "@/hooks/use-studio-library";
import { usePostIdeas } from "@/hooks/use-studio";
import type { PostIdea } from "@/lib/api/creative";
import type { LibraryItem } from "@/lib/api/creative";
import { goodUntil, ideasFeedStatus, STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { jobLine, studioJobs, workHref } from "@/lib/studio-strip";

// The brief opens beside a chosen idea, so its picker and form load after the list paints.
const BriefScreen = dynamic(() => import("@/components/studio/brief-screen").then((m) => m.BriefScreen), { ssr: false });

/** The row title of an idea: its first product, or the kind of idea when it names none. */
export function ideaTitle(idea: PostIdea): string {
  return idea.products[0]?.title ?? STUDIO_COPY.kinds[idea.kind] ?? idea.kind;
}

/** Finals made before from any of this idea's products, newest first (the Library has no idea link, so the product is the match). */
export function madeForIdea(idea: PostIdea, items: LibraryItem[]): LibraryItem[] {
  const ids = new Set(idea.productIds);
  return items.filter((i) => i.productIds.some((p) => ids.has(p))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Page header actions: the Shortlist with its count, and Made in Studio in Drive. */
export function MakeHeaderActions() {
  const { data: count } = useShortlistCount();
  return (
    <>
      <Button asChild variant="outline">
        <Link href={STUDIO_PATHS.shortlist}>{count ? `Shortlist · ${count}` : "Shortlist"}</Link>
      </Button>
      <Button asChild variant="outline">
        <Link href="/dashboard/drive?filter=studio">Made in Studio, in Drive</Link>
      </Button>
    </>
  );
}

/** Running now: Studio's jobs that are in progress. A read that fails says so with Try again; it never reads as "nothing running". */
export function RunningNow() {
  const q = useJobs("active");
  const { canMake } = useStudioAbilities();
  const cancel = useCancelJob();
  const jobs = useMemo(() => studioJobs(q.data?.rows ?? []), [q.data]);
  if (q.isPending && !q.isError) return <LoadingState shape="list" label="Loading running jobs" />;
  if (q.isError && jobs.length === 0) return <ErrorState what="what Studio is making now" reason="It may still be running." onRetry={() => void q.refetch()} />;
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="studio-running" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="studio-running" className="font-display text-base font-semibold">
          Running now
        </h2>
        <span className="text-sm text-muted-foreground">
          {jobs.length} {jobs.length === 1 ? "job" : "jobs"} · <Link href="/dashboard/activity" className="underline underline-offset-2">Open Activity</Link>
        </span>
      </div>
      <ul className="divide-y">
        {jobs.map((j) => {
          const to = workHref(j.kind, j.creativeId, STUDIO_PATHS);
          return (
            <li key={j.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <Loader2 aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
              <span className="min-w-0 flex-1" role="status" aria-live="polite">
                {jobLine(j)}
              </span>
              <Link href={to} className="underline underline-offset-2">
                {STUDIO_COPY.strip.see}
              </Link>
              {canMake && (
                <Button type="button" variant="ghost" size="sm" disabled={cancel.isPending && cancel.variables === j.id} onClick={() => cancel.mutate(j.id)}>
                  {STUDIO_COPY.strip.stop}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {q.isError && <ErrorState what="the status of some jobs" reason="They may still be running." onRetry={() => void q.refetch()} />}
    </section>
  );
}

/** Already made for this idea: finals from the idea's products. */
function AlreadyMade({ idea }: { idea: PostIdea }) {
  const lib = useLibrary({ view: "made", page: 1 });
  const rows = lib.data ? madeForIdea(idea, lib.data.items).slice(0, 5) : [];
  return (
    <section aria-labelledby="studio-made" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="studio-made" className="font-display text-base font-semibold">
          Already made for this idea
        </h2>
        <Link href="/dashboard/drive?filter=studio" className="text-sm underline underline-offset-2">
          Open in Drive
        </Link>
      </div>
      {lib.isPending && !lib.isError && <LoadingState shape="list" label="Loading what is already made" />}
      {lib.isError && <ErrorState what="what is already made" onRetry={() => void lib.refetch()} />}
      {lib.data && rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing made from these products yet.</p>}
      {rows.length > 0 && (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <b className="font-medium">{r.headline || "Your post"}</b>
                <span className="block text-micro text-muted-foreground">
                  {r.status === "has_final" ? "Final saved in Drive › Made in Studio" : r.status === "making_previews" ? "Previews being made" : "Previews ready"} ·{" "}
                  {new Date(r.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                </span>
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href={STUDIO_PATHS.creative(r.id)}>{r.status === "has_final" ? "Open" : "See previews"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Plans saved for later (the old Library's "Saved plans"): reachable from Make, each opens its plan. A failed read says so. */
function SavedPlans() {
  const lib = useLibrary({ view: "plans", page: 1 });
  if (lib.isPending && !lib.isError) return null;
  if (lib.isError) return <ErrorState what="your saved plans" onRetry={() => void lib.refetch()} />;
  const rows = lib.data?.items ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="studio-plans" className="space-y-2 rounded-lg border bg-card p-4">
      <h2 id="studio-plans" className="font-display text-base font-semibold">
        Saved plans
      </h2>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{r.headline || "Your plan"}</span>
            <Button asChild size="sm" variant="outline">
              <Link href={`${STUDIO_ROUTES.new}?c=${encodeURIComponent(r.id)}`}>Open plan</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Studio › Make (T2): Running now, then the ideas list beside the brief form (product, format, previews, price on the button) and Already made. */
export function MakePage() {
  const ideas = usePostIdeas();
  const status = ideasFeedStatus(ideas);
  const list = ideas.data?.ideas;
  const { hidden, announcement, onNotNow } = useIdeaNotNow(list, ideas.data?.coolingDays);
  const visible = (list ?? []).filter((i) => !hidden.has(i.id));
  return (
    <div className="space-y-4">
      <RunningNow />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {status === "loading" && <LoadingState shape="split" label="Loading ideas" />}
      {status === "offline" && <ErrorState what="your ideas" reason="You're offline." onRetry={() => void ideas.refetch()} />}
      {status === "error" && <ErrorState what="your ideas" onRetry={() => void ideas.refetch()} />}
      {status === "ready" && visible.length === 0 && (
        <EmptyState
          title="No ideas right now"
          text="Ideas come from your products and the calendar. You can still start from scratch."
          action={
            <Button asChild variant="outline">
              <Link href={STUDIO_ROUTES.new}>
                <Lightbulb aria-hidden className="size-4" />
                {STUDIO_COPY.ideas.startFromScratch}
              </Link>
            </Button>
          }
        />
      )}
      {status === "ready" && visible.length > 0 && (
        <>
          <QueueSplit
            items={visible}
            itemKey={(i) => i.id}
            listLabel="Ideas from your products"
            renderItem={(i) => (
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{ideaTitle(i)}</span>
                  <span className="shrink-0 text-micro text-muted-foreground">{goodUntil(i) ?? ""}</span>
                </span>
                <span className="block truncate text-micro text-muted-foreground">
                  {STUDIO_COPY.kinds[i.kind] ?? i.kind} · {STUDIO_COPY.formats[i.format] ?? i.format}
                </span>
              </span>
            )}
            renderDetail={(i) => (
              <>
                <section className="space-y-3 rounded-lg border bg-card p-4" aria-labelledby="studio-idea-detail">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="studio-idea-detail" className="font-display text-base font-semibold">
                      {ideaTitle(i)}
                    </h2>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onNotNow(i)}>
                      {STUDIO_COPY.ideas.notNow}
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">{i.reason}</p>
                  <BriefScreen key={i.id} embeddedIdeaId={i.id} />
                </section>
                <AlreadyMade idea={i} />
              </>
            )}
          />
          <p className="text-sm text-muted-foreground">
            {STUDIO_COPY.ideas.footerNote}{" "}
            <Link href={STUDIO_ROUTES.new} className="underline underline-offset-2">
              {STUDIO_COPY.ideas.startFromScratch}
            </Link>
          </p>
        </>
      )}
      <SavedPlans />
    </div>
  );
}
