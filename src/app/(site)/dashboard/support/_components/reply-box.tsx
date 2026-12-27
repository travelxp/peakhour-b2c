"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AttachButton, TicketFileList } from "@/components/support/ticket-files";
import { imagesFromClipboard, useTicketFiles } from "@/components/support/use-ticket-files";
import { useReplyToTicket } from "@/hooks/use-support";
import { ApiError } from "@/lib/api";
import { MAX_TEXT } from "@/lib/support/raise";

/** Answer or add to a ticket: text and files (choose or paste). Send waits for uploads; what was written stays if sending fails. */
export function ReplyBox({ ticketId, placeholder }: { ticketId: string; placeholder: string }) {
  const [text, setText] = useState("");
  const files = useTicketFiles();
  const reply = useReplyToTicket(ticketId);
  const [error, setError] = useState<string | null>(null);
  const canSend = text.trim().length > 0 && !files.busy && files.failed === 0 && !reply.isPending;

  const send = () => {
    if (!canSend) return;
    setError(null);
    reply.mutate(
      { body: text.trim(), ...(files.readyIds.length ? { attachmentIds: files.readyIds } : {}) },
      {
        onSuccess: () => {
          setText("");
          files.clear();
        },
        onError: (e) =>
          setError(
            e instanceof ApiError && e.code === "TICKET_DONE"
              ? "This ticket was just marked done. Reload the page to see it."
              : e instanceof ApiError && e.status === 403
                ? e.message
                : "Couldn't send your reply. What you wrote is still here.",
          ),
      },
    );
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={`reply-${ticketId}`} className="sr-only">
        Your reply
      </label>
      <Textarea
        id={`reply-${ticketId}`}
        rows={3}
        maxLength={MAX_TEXT}
        value={text}
        placeholder={placeholder}
        className="min-h-20 resize-none"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            send();
          }
        }}
        onPaste={(e) => {
          const images = imagesFromClipboard(e.clipboardData);
          if (images.length === 0) return;
          if (!e.clipboardData.getData("text/plain")) e.preventDefault();
          void files.add(images);
        }}
      />
      {files.notices.length > 0 && (
        <ul role="alert" className="text-sm text-destructive-on-tint">
          {files.notices.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <TicketFileList files={files.files} onRemove={files.remove} onRetry={files.retry} />
      {files.busy && (
        <p role="status" className="text-sm text-muted-foreground">
          Files still uploading. Send waits until they finish.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive-on-tint">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <AttachButton onFiles={(f) => void files.add(f)} disabled={files.full} />
        <Button type="submit" size="sm" className="ml-auto" disabled={!canSend}>
          {reply.isPending ? (
            <>
              <Loader2 aria-hidden className="mr-1.5 size-4 animate-spin" />
              Sending…
            </>
          ) : (
            "Send"
          )}
        </Button>
      </div>
    </form>
  );
}
