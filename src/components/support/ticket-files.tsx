"use client";

import { useRef } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCEPT } from "@/lib/support/raise";
import { fileTypeLabel, formatBytes } from "@/lib/support/words";
import type { TicketFile } from "./use-ticket-files";

/** Files on a ticket or reply while they upload: type, name and size, a progress bar, "didn't upload" with Try again, and Remove. */
export function TicketFileList({ files, onRemove, onRetry }: { files: TicketFile[]; onRemove: (key: string) => void; onRetry: (key: string) => void }) {
  if (files.length === 0) return null;
  return (
    <ul aria-label="Files on this ticket" className="flex flex-col gap-1.5">
      {files.map((f) => (
        <li key={f.key} className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-sm">
          <span aria-hidden className="grid h-6 w-9 place-items-center rounded-md bg-muted text-micro font-semibold text-muted-foreground">
            {fileTypeLabel(f.contentType)}
          </span>
          <span className="min-w-0 flex-1 truncate">
            {f.name} <span className="text-muted-foreground">· {formatBytes(f.size)}</span>
          </span>
          {f.status === "uploading" && (
            <span className="flex items-center gap-2 text-micro text-muted-foreground" role="status" aria-label={`Uploading ${f.name}, ${Math.round(f.progress * 100)} percent`}>
              <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                <span className="block h-full bg-primary transition-[width]" style={{ width: `${Math.round(f.progress * 100)}%` }} />
              </span>
              {Math.round(f.progress * 100)}%
            </span>
          )}
          {f.status === "failed" && (
            <span role="alert" className="flex w-full flex-wrap items-center gap-2 text-micro text-destructive-on-tint">
              <span className="min-w-0 flex-1">{f.error ?? "This file didn't upload."}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => onRetry(f.key)}>
                Try again
              </Button>
            </span>
          )}
          <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.key)}>
            <X aria-hidden className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** A paperclip button that opens the file picker (the reply boxes use it; the dialog has its own drop area). */
export function AttachButton({ onFiles, disabled, label = "Attach a file" }: { onFiles: (files: File[]) => void; disabled?: boolean; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={label} disabled={disabled} onClick={() => ref.current?.click()}>
        <Paperclip aria-hidden className="size-4" />
      </Button>
      <input
        ref={ref}
        type="file"
        multiple
        hidden
        accept={ACCEPT}
        data-testid="attach-input"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) onFiles(picked);
        }}
      />
    </>
  );
}
