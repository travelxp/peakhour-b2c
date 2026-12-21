"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useRoleNote } from "@/hooks/use-role-abilities";
import type { IdeaDetail } from "./shared";

export type FactActions = ReturnType<typeof useFactActions>;
export type FactAction = "confirm" | "remove";

/**
 * What an owner does about a line with no source: "I know it's true" (the fact is marked checked, by them) or "Take the line out" (the sentence leaves the draft).
 * One at a time: `busy` is true while either runs. Only while the draft is being written or reviewed (the api refuses at any other time).
 */
export function useFactActions(idea: Pick<IdeaDetail, "_id" | "status" | "content"> | undefined, onChanged: () => Promise<unknown> | void) {
  const note = useRoleNote("edit", "change the facts");
  const queryClient = useQueryClient();
  const m = useMutation({
    mutationFn: async ({ action, claim }: { action: FactAction; claim: string }) => {
      // names the draft's version it was read at: a draft that moved since is refused (409) before anything is written
      const answer = await api.post<{ version?: number; html?: string } | undefined>(`/v1/content/ideas/${idea!._id}/facts/${action}`, { claim, version: idea!.content?.version ?? 0 });
      // The write moved the draft's version up and the api says which, with the words of that version (a cut changes them). Carry BOTH forward at once (before the page reads the idea again), so the next
      // save or fact action names the version and the editor holds its text; the editor follows a version only once it has that version's text.
      const version = answer?.version;
      if (typeof version === "number") {
        const html = typeof answer?.html === "string" ? answer.html : undefined;
        queryClient.setQueryData<IdeaDetail>(["idea-detail", idea!._id], (old) => (old && old.content ? { ...old, content: { ...old.content, version: Math.max(old.content.version ?? 0, version), ...(html !== undefined ? { html } : {}) } } : old));
      }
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
    // one rule for every place a button shows: the draft has its own list of facts, and is being written or reviewed
    offered: !!idea && (idea.status === "writing" || idea.status === "review" || idea.status === "in_progress") && !!idea.content?.dataCitations?.length,
    disabledNote: note,
    busy: m.isPending,
    run: (action: FactAction, claim: string) => m.mutate({ action, claim }),
  };
}
