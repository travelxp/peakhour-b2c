"use client";

import { lazy, Suspense, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { CONTENT_PLAN } from "@/lib/content-nav";
import { deleteIdea, setIdeaStarred } from "@/lib/api/content";
import { planApi } from "../../../content/plan/_lib/plan-api";
import { canSetAside } from "../_lib/idea-view";
import type { IdeaDetail } from "./shared";

// The dialog code only loads once Delete is pressed.
const ConfirmAction = lazy(() => import("@/components/console/confirm-action").then((m) => ({ default: m.ConfirmAction })));

/**
 * The header's buttons: Kept (the star: a kept idea cannot be deleted), Not now (an idea not started leaves the plan), Delete, and the one main step.
 * `sendForOk` is given only when the draft is written and not yet sent.
 */
export function IdeaHeaderActions({ idea, onChanged, sendForOk }: { idea: IdeaDetail; onChanged: () => Promise<unknown> | void; sendForOk?: { run: () => void; busy: boolean } }) {
  const router = useRouter();
  const qc = useQueryClient();
  // Plan and the Ideas list read from "pipeline-ideas"; going back to them must not show the idea that was just set aside or deleted
  const staleLists = () => qc.invalidateQueries({ queryKey: ["pipeline-ideas"] });
  const note = useRoleNote("edit", "change this idea");
  const sendNote = useRoleNote("edit", "send a draft for OK");
  // what the person just chose shows at once; the server's answer replaces it when the idea has been read again
  const [chosen, setChosen] = useState<boolean | null>(null);
  const isKept = chosen ?? !!idea.starred;
  const [asking, setAsking] = useState(false);

  const star = useMutation({
    mutationFn: async (next: boolean) => {
      await setIdeaStarred(idea._id, next);
      await onChanged();
    },
    onMutate: (next) => setChosen(next),
    onError: () => toast.error("Couldn't update Kept. Nothing was changed."),
    onSettled: () => setChosen(null),
  });
  const aside = useMutation({
    mutationFn: () => planApi.setAside(idea._id),
    onSuccess: async () => {
      toast.success("Set aside. It won't be suggested again.");
      await staleLists();
      router.push(CONTENT_PLAN);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Couldn't set it aside. Nothing was changed."),
  });
  const del = useMutation({
    mutationFn: () => deleteIdea(idea._id),
    onSuccess: async () => {
      toast.success("Idea deleted");
      await staleLists();
      router.push(CONTENT_PLAN);
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : "Couldn't delete the idea. Nothing was changed."),
  });

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="outline" aria-pressed={isKept} disabled={!!note || star.isPending} title={note ?? undefined} onClick={() => star.mutate(!isKept)}>
        {isKept ? "★ Kept" : "☆ Keep"}
      </Button>
      {canSetAside(idea.status) ? (
        <Button variant="outline" disabled={!!note || aside.isPending} title={note ?? undefined} onClick={() => aside.mutate()}>Not now</Button>
      ) : null}
      <Button variant="ghost" disabled={!!note || del.isPending || isKept} title={note ?? (isKept ? "A kept idea can't be deleted. Unkeep it first, or choose Not now to save it for later." : undefined)} onClick={() => setAsking(true)}>Delete</Button>
      {sendForOk ? (
        <Button disabled={!!sendNote || sendForOk.busy} title={sendNote ?? undefined} onClick={sendForOk.run}>
          {sendForOk.busy ? <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden /> : null}Send for OK <span className="font-normal opacity-75">· free</span>
        </Button>
      ) : null}
      {asking ? (
        <Suspense fallback={null}>
      <ConfirmAction
        open={asking}
        onOpenChange={setAsking}
        title="Delete this idea?"
        what="The idea and its draft leave your list. A kept idea (★) can't be deleted until you unkeep it. To save it for later, choose Not now."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        pending={del.isPending}
        onConfirm={() => del.mutate()}
      />
      </Suspense>
      ) : null}
    </div>
  );
}
