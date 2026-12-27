"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useTikTokAvailable, useTikTokItem, useTikTokItems } from "@/hooks/use-tiktok-content";
import { isSupersededCopy, TIKTOK_CHANNEL, tiktokStatusView } from "@/lib/tiktok-content-view";
import { ApiError } from "@/lib/api";

// The TikTok sheets are heavy and only wanted here when a link asks for TikTok, so they load on demand.
const TikTokPostSheet = dynamic(() => import("@/components/tiktok/tiktok-post-sheet").then((m) => m.TikTokPostSheet), { ssr: false });
const TikTokNewPostSheet = dynamic(() => import("@/components/tiktok/tiktok-new-post-sheet").then((m) => m.TikTokNewPostSheet), { ssr: false });

/**
 * TikTok inside Create. TikTok cannot be one more version of a text post: it needs a video or photos and its own required choices (who can see it, comments,
 * Duet, Stitch, the promo label), chosen each time. So when a link asks for TikTok the step opens over Create, and only then:
 *   `?channel=tiktok`  the caption and media sheet; once the post is approved and saved it goes on to the choices.
 *   `?item=<id>`       the choices for a post already saved (Finish on the TikTok page, a Needs your OK link). The sheet opens only for a post that still waits
 *                      for a choice (or that was just saved here); one that is already on TikTok or cancelled gets a short note instead. A post the list does not hold
 *                      is read by its id (asked for as a TikTok post); one that is not this business's, or not a TikTok post, says so ("This post could not be found").
 * With TikTok not open for the account, a TikTok link says so in a note: a link never shows nothing.
 * `onItem` moves the address to a saved post (or clears it with null); `onNew` goes back to the caption and media step.
 */
export function TikTokStep({ channel, item, onItem, onNew }: { channel: string | null; item: string | null; onItem: (id: string | null) => void; onNew: () => void }) {
  const avail = useTikTokAvailable();
  const wantsNew = channel === "tiktok" && !item;
  const wantsItem = !!item;
  const items = useTikTokItems(avail.available && wantsItem);
  const inList = wantsItem ? (items.data?.items ?? []).filter((i) => !isSupersededCopy(i)).find((i) => i._id === item) ?? null : null;
  // the list is read first; only when it came back (or failed) without this post is the post read by its id
  const single = useTikTokItem(item, avail.available && wantsItem && !inList && (items.isSuccess || items.isError));
  // a post the choices sheet opened for stays open while its status moves on (Post turns it to "sending"), so the sheet is not pulled away mid-step
  const [opened, setOpened] = useState<string | null>(null);
  if (!wantsNew && !wantsItem) return null;
  if (!avail.available) {
    if (avail.loading) return null;
    return (
      <Dialog open onOpenChange={(o) => !o && onItem(null)}>
        <DialogContent data-testid="tiktok-step-note">
          <DialogHeader>
            <DialogTitle>{avail.error ? "TikTok could not be opened" : "TikTok is not connected"}</DialogTitle>
            <DialogDescription>{avail.error ? "Something went wrong checking TikTok. Close this and try the link again." : "TikTok is not open for this account yet, so this post cannot be opened here. Connect TikTok first, or ask whoever manages the account."}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => onItem(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
  const byId = single.data?.item && single.data.item.channel === TIKTOK_CHANNEL && !isSupersededCopy(single.data.item) ? single.data.item : null;
  const target = inList ?? byId;
  if (target && tiktokStatusView(target).action !== null && opened !== target._id) setOpened(target._id);
  const choosing = target && (tiktokStatusView(target).action !== null || opened === target._id) ? target : null;
  // the post was read by its id and there is nothing to show: gone (404, or a copy a reschedule replaced), or the read itself failed
  const missing = wantsItem && !target && (single.isSuccess || single.isError);
  const gone = missing && (single.isSuccess || (single.error instanceof ApiError && single.error.status === 404));
  const note = gone
    ? { title: "This post could not be found", text: "It may have been removed, or it belongs to another business. Open the TikTok page to see your posts." }
    : missing
      ? { title: "This post could not be opened", text: "Something went wrong reading it. Close this and try the link again." }
      : target && !choosing
        ? { title: tiktokStatusView(target).label, text: `${tiktokStatusView(target).detail} There is nothing left to choose.` }
        : null;
  return (
    <>
      {note ? (
        <Dialog open onOpenChange={(o) => !o && onItem(null)}>
          <DialogContent data-testid="tiktok-step-note">
            <DialogHeader>
              <DialogTitle>{note.title}</DialogTitle>
              <DialogDescription>{note.text}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => onItem(null)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      {wantsNew ? <TikTokNewPostSheet open onOpenChange={(o) => !o && onItem(null)} onSaved={(id) => onItem(id ?? null)} /> : null}
      <TikTokPostSheet
        item={choosing}
        onOpenChange={(o) => {
          if (!o) onItem(null);
        }}
        onNewPost={onNew}
      />
    </>
  );
}
