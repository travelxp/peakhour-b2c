"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KIND_LABEL } from "@/lib/newsletter-view";

const FORMAT_OPTIONS = ["newsletter", "article", "advertorial", "pr"] as const;
export type ContentFormat = (typeof FORMAT_OPTIONS)[number];

/** Kind: the first thing a person can change on an issue. It saves at once, and reading the issue again keeps the choice. */
export function KindSelect({ draftId, title, current, pinned }: { draftId: string; title: string; current?: ContentFormat; pinned?: boolean }) {
  const queryClient = useQueryClient();
  const [optimistic, setOptimistic] = useState<ContentFormat | undefined>(undefined);
  const value = optimistic ?? current;
  const mutation = useMutation({
    mutationFn: (next: ContentFormat) => api.patch(`/v1/content/library/${draftId}/format`, { contentFormat: next }),
    onMutate: (next) => setOptimistic(next),
    onError: () => toast.error("Couldn't change the kind. Nothing was changed."),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["content-library-all"] });
      void queryClient.invalidateQueries({ queryKey: ["newsletter-issue", draftId] });
      setOptimistic(undefined);
    },
  });
  const note = pinned ? "You chose this kind. Reading the issue again keeps it." : "Changing Kind saves at once. Reading the issue again keeps your choice.";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div onClick={(e) => e.stopPropagation()}>
          <Select value={value ?? ""} onValueChange={(v) => mutation.mutate(v as ContentFormat)}>
            <SelectTrigger aria-label={`Kind of ${title}`} className={`h-7 w-36 text-xs ${value ? "" : "text-muted-foreground italic"}`}>
              <SelectValue placeholder="Choose…" />
            </SelectTrigger>
            <SelectContent>
              {FORMAT_OPTIONS.map((f) => (
                <SelectItem key={f} value={f} className="text-xs">{KIND_LABEL[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs"><p>{note}</p></TooltipContent>
    </Tooltip>
  );
}
