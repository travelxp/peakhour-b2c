"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { priceLabel } from "@/components/console/price";
import { useCreditsRateCard } from "@/hooks/use-credits";
import { teamTimeZone } from "@/lib/team-time-zone";
import { getMediaUrl, type MediaItem } from "@/lib/api/media";
import { priceUseCases } from "@/lib/action-cost";
import { PRIVATE_NEEDS_PUBLIC } from "@/lib/drive/fit";
import { canUseInPost, makeVariationsHref, useInPostBlocked, useInPostHref, VARIATION_USE_CASE, variationsCeiling } from "@/lib/drive/file-actions";

/**
 * Use in a post, Make variations, Download (the drawn file panel). "Make variations" shows the most it can cost and only OPENS Studio's plan with this photo as the
 * reference: Studio shows the exact price and asks before anything is made, so this button never charges.
 */

function VariationsButton({ item }: { item: MediaItem }) {
  const href = makeVariationsHref(item);
  const card = useCreditsRateCard();
  if (!href) return null;
  // Known only once the card has the reference row: until then (or when it failed) the button shows no figure, and Studio's plan still quotes before it charges.
  const cost = priceUseCases(card.data?.useCases, [VARIATION_USE_CASE], card.isError);
  const top = cost.state === "priced" ? variationsCeiling(cost.peaks) : undefined;
  return (
    <Button asChild variant="outline">
      <Link href={href}>
        Make variations
        {top !== undefined && <span className="font-normal opacity-75" data-slot="price"> · {priceLabel({ upTo: top })}</span>}
      </Link>
    </Button>
  );
}

export function FileActions({ item }: { item: MediaItem }) {
  const [busy, setBusy] = useState(false);
  const post = useInPostHref(item);
  const blocked = useInPostBlocked(item);

  const download = async () => {
    setBusy(true);
    try {
      // The api's own ledgered, attachment-disposition read of the original: the browser saves it instead of showing it.
      const r = await getMediaUrl(item.id, { download: true });
      const a = document.createElement("a");
      a.href = r.url;
      a.rel = "noopener noreferrer";
      a.download = item.originalFilename ?? item.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      toast.error("That file could not be downloaded. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="col-span-2 flex flex-col gap-2" data-slot="file-actions">
      <div className="flex flex-wrap gap-2">
        {canUseInPost(item) &&
          (blocked || !post ? (
            <Button type="button" disabled aria-describedby={`post-note-${item.id}`}>
              Use in a post
            </Button>
          ) : (
            <Button asChild>
              <Link href={post}>Use in a post</Link>
            </Button>
          ))}
        <VariationsButton item={item} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => void download()}>
          {busy ? "Downloading…" : "Download"}
        </Button>
      </div>
      {canUseInPost(item) && blocked && (
        <p id={`post-note-${item.id}`} className="text-xs text-muted-foreground">
          {PRIVATE_NEEDS_PUBLIC}
        </p>
      )}
    </div>
  );
}

/** "Made Sat 28 Nov" on a file Studio made, in the business's own time zone (never the browser's). */
/** "Sun 29 Nov" on the business clock (kept local so Drive does not load the Needs your OK module). */
function dayLabel(iso: string, zone: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).format(d).replace(",", "");
}

export function MadeLine({ item }: { item: Pick<MediaItem, "madeIn" | "createdAt"> }) {
  const zone = teamTimeZone();
  if (item.madeIn !== "studio") return null;
  return <p className="text-[13px] text-muted-foreground">Made {dayLabel(item.createdAt, zone)}</p>;
}
