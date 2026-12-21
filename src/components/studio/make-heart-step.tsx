"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { MediaImage } from "@/components/shared/media-image";
import { useCreative } from "@/hooks/use-studio-flow";
import type { PreviewView } from "@/lib/api/creative-studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";

const M = STUDIO_COPY.make;

/** The previews a person can heart: finished ones (a heart on one moves it to the Shortlist). Still-rendering, dropped and skipped ones are not tiles. */
export function heartable(previews: PreviewView[]): PreviewView[] {
  return previews.filter((p) => (p.state === "ready" || p.state === "shortlisted") && (p.thumbUrl || p.imageUrl));
}

/** "Open all 4" while there are more previews than tiles shown. */
export const openAllLabel = (n: number): string => `Open all ${n}`;

/**
 * Step 3 of Make: the previews already made for the picked idea, each with its heart as a plain word (hearted or not kept). Hearting happens on the previews page; this step
 * only shows where each one stands and links there. Loading, a failed read and "nothing made yet" are three different things.
 */
export function HeartStepPreviews({ creativeId }: { creativeId: string }) {
  const q = useCreative(creativeId);
  if (q.isPending && !q.isError) return <LoadingState shape="list" label="Loading your previews" />;
  if (q.isError && !q.data) return <ErrorState what="your previews" onRetry={() => void q.refetch()} />;
  const tiles = heartable(q.data?.previews ?? []);
  const making = (q.data?.previews ?? []).filter((p) => p.state === "rendering").length;
  if (tiles.length === 0) {
    return making > 0 ? (
      <p role="status" className="text-sm text-muted-foreground">
        {making === 1 ? "1 preview is still being made." : `${making} previews are still being made.`} They show up here when they are ready.
      </p>
    ) : (
      <EmptyState title="No finished previews yet" text="Make previews above and they show up here." />
    );
  }
  const kept = tiles.filter((p) => p.liked).length;
  return (
    <div className="space-y-3" data-slot="studio-heart-tiles">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted-foreground">
        <span>
          {kept} of {tiles.length} kept
        </span>
        <Link href={STUDIO_PATHS.creative(creativeId)} className="underline underline-offset-2">
          {openAllLabel(tiles.length)}
        </Link>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((p) => (
          <li key={p.id} className="space-y-1.5">
            <span className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-lg bg-muted">
              <MediaImage src={(p.thumbUrl ?? p.imageUrl)!} alt={p.headline || `Preview ${p.index + 1}`} width={240} height={300} className="size-full object-cover" />
            </span>
            <span className="flex items-center justify-between gap-1">
              <span className="truncate text-micro text-muted-foreground">{p.headline || `Preview ${p.index + 1}`}</span>
              <StatusPill tone={p.liked ? "ok" : "med"}>
                <Heart aria-hidden className={`size-3 ${p.liked ? "fill-current" : ""}`} />
                {p.liked ? "Hearted" : "Not kept"}
              </StatusPill>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What step 3 says when no previews are shown: where hearts happen (the previews page opens by itself after the press). */
export function HeartStepNote() {
  return <p className="text-sm text-muted-foreground">{M.heart.text}</p>;
}
