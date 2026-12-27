"use client";

import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { abortUpload, clearStuckUploads, listOpenUploads, type OpenUploads } from "@/lib/api/media-uploads";

/**
 * How many uploads a person has running, and what to do when that is the most Peakhour allows (the api's limit, read from the api).
 *
 * The api counts only RUNNING uploads toward the limit; one still open hours after it started is STUCK (a closed tab, a dead connection)
 * and never finishes. Stuck ones are named as such and can be cleared; a running one can be cancelled by name. So a person is told before
 * they pick a file, not after the api has turned it away.
 */

export const OPEN_UPLOADS_KEY = ["open-uploads"] as const;

/** The person's open uploads. Quiet when the api cannot say: the upload itself still carries the api's own sentence. */
export function useOpenUploads(): { data: OpenUploads | undefined; refresh: () => void } {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: OPEN_UPLOADS_KEY, queryFn: listOpenUploads, staleTime: 5_000, retry: false });
  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: OPEN_UPLOADS_KEY }), [qc]);
  return { data: q.data, refresh };
}

/** True when no more uploads may start now. */
export const atLimit = (d: OpenUploads | undefined): boolean => !!d && d.running >= d.limit;

/** The sentence for a person who has hit the limit. */
export const limitSentence = (d: OpenUploads): string => `You have ${d.running} uploads running, which is the most at once. Wait for some to finish, or cancel some below.`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function OpenUploadsNotice({ data, onChanged }: { data: OpenUploads | undefined; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (!data || (data.running === 0 && data.stuck === 0)) return null;
  const capped = atLimit(data);

  const run = async (key: string, work: () => Promise<unknown>, fail: string) => {
    setBusy(key);
    setFailed(null);
    try {
      await work();
    } catch {
      setFailed(fail);
    } finally {
      setBusy(null);
      onChanged();
    }
  };

  return (
    <div className="mb-3 space-y-2 text-xs" data-testid="open-uploads">
      {data.running > 0 && (
        <p role="status" className="text-muted-foreground">
          {data.running} of {data.limit} uploads running
        </p>
      )}
      {capped && (
        <div role="alert" className="flex items-start gap-1.5 rounded-md border border-destructive/50 px-2.5 py-2 text-destructive-on-tint">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{limitSentence(data)}</span>
        </div>
      )}
      {capped && (
        <ul className="divide-y rounded-md border" aria-label="Running uploads">
          {data.uploads
            .filter((u) => u.state === "running")
            .map((u) => (
              <li key={u.id} className="flex items-center gap-2 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate">{u.name}</span>
                <Button type="button" variant="ghost" size="icon-xs" aria-label={`Cancel ${u.name}`} disabled={busy !== null} onClick={() => void run(u.id, () => abortUpload(u.id), "That upload could not be cancelled. Try again.")}>
                  {busy === u.id ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                </Button>
              </li>
            ))}
        </ul>
      )}
      {data.stuck > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-2.5 py-2">
          <span>
            {plural(data.stuck, "earlier upload never finished", "earlier uploads never finished")}. They are not counted above.
          </span>
          <Button type="button" variant="outline" size="xs" disabled={busy !== null} onClick={() => void run("stuck", clearStuckUploads, "The unfinished uploads could not be cleared. Try again.")}>
            {busy === "stuck" ? "Clearing…" : "Clear them"}
          </Button>
        </div>
      )}
      {failed && (
        <p role="alert" className="text-destructive-on-tint">
          {failed}
        </p>
      )}
    </div>
  );
}
