"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PeaksText } from "@/components/peaks/peaks-text";
import { RefusalNote } from "@/components/studio/refusal-note";
import type { ActPrice } from "@/components/studio/easy/easy-options";
import { NO_PLAN_ACTION, NO_PLAN_HREF } from "@/lib/no-plan";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_PATHS, type StudioRefusal } from "@/lib/studio-flow";
import { shownPeaks } from "@/lib/studio-peaks";

/** Ready ads not yet posted, said on Pick with the way to them. */
export function WaitingPosts(p: { count: number; onGo: () => void }) {
  if (p.count === 0) return null;
  return (
    <div role="status" className="space-y-2 rounded-lg border p-3 text-sm" data-slot="studio-ads-to-post">
      <p>{A.toPost(p.count)}</p>
      <Button type="button" variant="outline" className="h-11" onClick={p.onGo}>
        {A.goToPost}
      </Button>
    </div>
  );
}

/**
 * The ads that were used and have no full-quality picture: each is named with why, so none of them just disappears, and they can be made again from here (before the
 * post is finished with). Without `use` it only says them.
 */
export function MissedAds(p: {
  lines: Array<{ id: string; text: string }>;
  use?: ActPrice;
  canMake?: boolean;
  pending?: boolean;
  refusal?: StudioRefusal;
  onMake?: () => void;
  onRetry?: () => void;
  onRequote?: () => void;
}) {
  if (p.lines.length === 0) return null;
  const use = p.canMake ? p.use : undefined;
  return (
    <div role="status" className="space-y-2 rounded-lg border p-3 text-sm" data-slot="studio-ads-missed">
      {p.lines.map((l) => (
        <p key={l.id}>{l.text}</p>
      ))}
      {use?.state === "noplan" ? (
        <Button asChild className="h-11">
          <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
        </Button>
      ) : use?.state === "short" ? (
        <Button asChild className="h-11">
          <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
        </Button>
      ) : use?.state === "failed" ? (
        <Button type="button" variant="outline" className="h-11" onClick={use.retry}>
          {C.tryAgain}
        </Button>
      ) : use && use.state !== "off" ? (
        <Button type="button" variant="outline" className="h-11" disabled={p.pending || use.state !== "ready"} aria-busy={p.pending || use.state === "loading"} onClick={p.onMake}>
          {use.state !== "ready" ? C.pricing : <PeaksText>{A.makeAgain(p.lines.length, use.free ? null : shownPeaks(use.peaks))}</PeaksText>}
        </Button>
      ) : null}
      {p.refusal && p.onRetry && p.onRequote && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
    </div>
  );
}
