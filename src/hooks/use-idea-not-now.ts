"use client";

import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { creativeApi, type PostIdea, type PostIdeasResponse } from "@/lib/api/creative";
import { STUDIO_KEYS } from "@/hooks/use-studio";
import { createDismissals } from "@/lib/studio-dismissals";
import { hiddenUntilLine } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";

const C = STUDIO_COPY.ideas;

/** How long the "Undo" toast stays up. The dismissal is already sent; Undo asks the api to take it back. */
export const UNDO_WINDOW_MS = 6_000;

const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;

/**
 * "Not now" with undo, for any list of Studio ideas (the ideas feed and the Make page share it).
 *
 * Dismiss: the idea leaves at once, the dismissal is sent at once, and a toast offers Undo for {@link UNDO_WINDOW_MS}. Undo calls the api's
 * un-dismiss (it waits for the dismissal if that is still on its way) and puts the idea back. A 404 means the idea is already gone: drop it
 * silently and refetch. Any other failure puts the idea back and says so. `onHide` runs as the idea leaves (the feed moves focus there).
 */
export function useIdeaNotNow(list: PostIdea[] | undefined, coolingDays: number | undefined, onHide?: (idea: PostIdea, next: PostIdea | undefined) => void) {
  const qc = useQueryClient();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");

  const unhide = useCallback((id: string) => {
    setHidden((h) => {
      const n = new Set(h);
      n.delete(id);
      return n;
    });
  }, []);

  const removeFromCache = useCallback(
    (id: string) =>
      qc.setQueriesData<PostIdeasResponse>({ queryKey: [STUDIO_KEYS.ideas] }, (old) =>
        old ? { ...old, ideas: old.ideas.filter((i) => i.id !== id) } : old,
      ),
    [qc],
  );

  // After an Undo the card goes back where it was; the refetch that follows has the api's last word.
  const restoreToCache = useCallback(
    (idea: PostIdea, at: number) => {
      qc.setQueriesData<PostIdeasResponse>({ queryKey: [STUDIO_KEYS.ideas] }, (old) => {
        if (!old || old.ideas.some((i) => i.id === idea.id)) return old;
        const next = [...old.ideas];
        next.splice(Math.min(at, next.length), 0, idea);
        return { ...old, ideas: next };
      });
      void qc.invalidateQueries({ queryKey: [STUDIO_KEYS.ideas] });
    },
    [qc],
  );

  // The toast offering Undo for each idea, so it can be closed the moment the dismissal fails (a hovered toast outlives its window), and
  // the place each card held, so Undo puts it back there.
  const [toastIds] = useState(() => new Map<string, string | number>());
  const [places] = useState(() => new Map<string, number>());

  const dismissals = useMemo(
    () =>
      createDismissals<PostIdea>({
        dismiss: (idea) => creativeApi.dismissPostIdea(idea.id),
        undismiss: (idea) => creativeApi.undismissPostIdea(idea.id),
        isGone: isNotFound,
      }),
    [],
  );

  const closeToast = useCallback(
    (id: string) => {
      const tid = toastIds.get(id);
      toastIds.delete(id);
      if (tid !== undefined) toast.dismiss(tid);
    },
    [toastIds],
  );

  const onNotNow = useCallback(
    (idea: PostIdea) => {
      const visible = (list ?? []).filter((i) => !hidden.has(i.id));
      const at = visible.findIndex((i) => i.id === idea.id);
      const next = visible[at + 1] ?? visible[at - 1];
      places.set(idea.id, (list ?? []).findIndex((i) => i.id === idea.id));
      setHidden((h) => new Set(h).add(idea.id));
      setAnnouncement(C.ideaHidden);
      onHide?.(idea, next);
      void dismissals.hide(idea).then((outcome) => {
        if (outcome === "hidden") {
          // The cache no longer holds it, so the page need not hide it either (it may return after its cooling period).
          removeFromCache(idea.id);
          unhide(idea.id);
          return;
        }
        // Not dismissed: the card is back, and so is the answer for the merchant.
        closeToast(idea.id);
        unhide(idea.id);
        if (outcome === "gone") {
          removeFromCache(idea.id);
          void qc.invalidateQueries({ queryKey: [STUDIO_KEYS.ideas] });
        } else {
          toast.error(C.dismissFailed);
        }
      });
      const tid = toast(hiddenUntilLine(idea, coolingDays ?? 14, new Date()), {
        duration: UNDO_WINDOW_MS,
        action: {
          label: C.undo,
          onClick: () => {
            toastIds.delete(idea.id);
            void dismissals.undo(idea).then((outcome) => {
              if (outcome === "restored") {
                restoreToCache(idea, places.get(idea.id) ?? 0);
                unhide(idea.id);
                setAnnouncement(C.ideaBack);
              } else if (outcome === "failed") {
                toast.error(C.undoFailed);
              }
            });
          },
        },
      });
      toastIds.set(idea.id, tid);
    },
    [hidden, list, coolingDays, onHide, dismissals, qc, removeFromCache, restoreToCache, unhide, closeToast, toastIds, places],
  );

  return { hidden, announcement, onNotNow };
}
