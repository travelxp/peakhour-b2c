"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttachmentUrl } from "@/hooks/use-support";
import type { AttachmentRef } from "@/lib/api/support";
import { fileTypeLabel, formatBytes, formatDuration, isImage, isVideo } from "@/lib/support/words";

/** The files on a ticket or a message: pictures as thumbnails that open large, videos that play, anything else as a name. Links are fetched one file at a time and are short-lived. */
export function AttachmentGallery({ items, staff = false }: { items: readonly AttachmentRef[] | undefined; staff?: boolean }) {
  if (!items || items.length === 0) return null;
  return (
    <ul aria-label="Files" className="flex flex-wrap gap-2">
      {items.map((a) => (
        <li key={a.id} className={isVideo(a.contentType) ? "w-full max-w-md" : ""}>
          <AttachmentTile a={a} staff={staff} />
        </li>
      ))}
    </ul>
  );
}

function AttachmentTile({ a, staff }: { a: AttachmentRef; staff: boolean }) {
  const q = useAttachmentUrl(a.id, staff);
  const [large, setLarge] = useState(false);
  const caption = `${a.name} · ${a.durationSec ? formatDuration(a.durationSec) : formatBytes(a.size)}`;

  if (q.isPending) return <Skeleton role="status" aria-label={`Loading ${a.name}`} className="h-20 w-28" />;
  if (q.isError || !q.data) {
    return (
      <div role="alert" className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm">
        <span aria-hidden className="grid h-6 w-9 place-items-center rounded-md bg-muted text-micro font-semibold text-muted-foreground">{fileTypeLabel(a.contentType)}</span>
        <span className="min-w-0 truncate">{a.name}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => void q.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  const url = q.data.url;

  if (isImage(a.contentType)) {
    return (
      <>
        <button type="button" onClick={() => setLarge(true)} aria-label={`Open ${a.name} large`} className="block overflow-hidden rounded-lg border focus-visible:outline-2 focus-visible:outline-ring">
          {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link to a private file; the image optimiser cannot fetch it */}
          <img src={url} alt={a.name} loading="lazy" className="h-20 w-28 object-cover" />
        </button>
        <Dialog open={large} onOpenChange={setLarge}>
          <DialogContent className="max-h-[92dvh] overflow-auto sm:max-w-4xl">
            <DialogTitle className="truncate text-base">{a.name}</DialogTitle>
            <DialogDescription className="sr-only">{caption}</DialogDescription>
            {/* eslint-disable-next-line @next/next/no-img-element -- same signed link as the thumbnail */}
            <img src={url} alt={a.name} className="mx-auto max-h-[75dvh] w-auto max-w-full rounded-md" />
          </DialogContent>
        </Dialog>
      </>
    );
  }
  if (isVideo(a.contentType)) {
    return (
      <figure className="grid gap-1">
        <video controls preload="metadata" src={url} aria-label={a.name} className="w-full rounded-lg border bg-black" />
        <figcaption className="text-micro text-muted-foreground">{caption}</figcaption>
      </figure>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm underline-offset-2 hover:underline">
      {caption}
    </a>
  );
}
