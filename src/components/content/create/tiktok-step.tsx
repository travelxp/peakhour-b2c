"use client";

import dynamic from "next/dynamic";
import { useTikTokAvailable, useTikTokItems } from "@/hooks/use-tiktok-content";
import { isSupersededCopy } from "@/lib/tiktok-content-view";

// The TikTok sheets are heavy and only wanted here when a link asks for TikTok, so they load on demand.
const TikTokPostSheet = dynamic(() => import("@/components/tiktok/tiktok-post-sheet").then((m) => m.TikTokPostSheet), { ssr: false });
const TikTokNewPostSheet = dynamic(() => import("@/components/tiktok/tiktok-new-post-sheet").then((m) => m.TikTokNewPostSheet), { ssr: false });

/**
 * TikTok inside Create. TikTok cannot be one more version of a text post: it needs a video or photos and its own required choices (who can see it, comments,
 * Duet, Stitch, the promo label), chosen each time. So when a link asks for TikTok the step opens over Create, and only then:
 *   `?channel=tiktok`  the caption and media sheet; once the post is approved and saved it goes on to the choices.
 *   `?item=<id>`       the choices for a post already saved (Finish on the TikTok page, a Needs your OK link).
 * `onItem` moves the address to a saved post (or clears it with null); `onNew` goes back to the caption and media step.
 */
export function TikTokStep({ channel, item, onItem, onNew }: { channel: string | null; item: string | null; onItem: (id: string | null) => void; onNew: () => void }) {
  const avail = useTikTokAvailable();
  const wantsNew = channel === "tiktok" && !item;
  const wantsItem = !!item;
  const items = useTikTokItems(avail.available && wantsItem);
  if (!avail.available || (!wantsNew && !wantsItem)) return null;
  const target = wantsItem ? (items.data?.items ?? []).filter((i) => !isSupersededCopy(i)).find((i) => i._id === item) ?? null : null;
  return (
    <>
      {wantsNew ? <TikTokNewPostSheet open onOpenChange={(o) => !o && onItem(null)} onSaved={(id) => onItem(id ?? null)} /> : null}
      <TikTokPostSheet
        item={target}
        onOpenChange={(o) => {
          if (!o) onItem(null);
        }}
        onNewPost={onNew}
      />
    </>
  );
}
