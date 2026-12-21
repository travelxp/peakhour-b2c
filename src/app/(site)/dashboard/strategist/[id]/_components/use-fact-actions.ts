"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useRoleNote } from "@/hooks/use-role-abilities";

export type FactAction = "confirm" | "remove";

/**
 * What an owner does about a line with no source: "I know it's true" (the fact is marked checked, by them) or "Take the line out" (the sentence leaves the draft).
 * One at a time: `busy` is true while either runs. Only while the draft is being written or reviewed (the api refuses at any other time).
 */
export function useFactActions(ideaId: string, status: string, onChanged: () => Promise<unknown> | void) {
  const note = useRoleNote("edit", "change the facts");
  const m = useMutation({
    mutationFn: async ({ action, claim }: { action: FactAction; claim: string }) => {
      await api.post(`/v1/content/ideas/${ideaId}/facts/${action}`, { claim });
      await onChanged();
    },
    onSuccess: (_d, v) => toast.success(v.action === "confirm" ? "Marked as true. It shows as checked." : "The line is out of the draft."),
    onError: async (e) => {
      // a refusal says why (the line is not in the words, the draft changed); the page reads the idea again either way so it shows what is there now
      toast.error(e instanceof ApiError && e.message ? e.message : "Couldn't do that. Nothing was changed.");
      if (e instanceof ApiError && e.status === 409) await onChanged();
    },
  });
  return {
    offered: status === "writing" || status === "review" || status === "in_progress",
    disabledNote: note,
    busy: m.isPending,
    run: (action: FactAction, claim: string) => m.mutate({ action, claim }),
  };
}
