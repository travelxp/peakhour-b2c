"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useCancelJob } from "@/hooks/use-jobs";
import { stopCopy } from "@/lib/activity";
import { stoppedLine, type StudioJob } from "@/lib/studio-strip";

/**
 * Stop, for a Studio job in a list. A single press finishes whatever is pressed, so it is stopped at once. A batch is really cut short and can cost its full price for a few products, so it asks
 * first, with Activity's own Stop box and words. Render `box` once beside the list.
 */
export function useStudioStop(jobs: ReadonlyArray<StudioJob>): { press: (job: StudioJob) => void; stoppingId: string | undefined; box: ReactNode } {
  const cancel = useCancelJob();
  const [askingId, setAskingId] = useState<string | null>(null);
  // A job that left the list closes its box: never a box for work that is gone.
  const asking = jobs.find((j) => j.id === askingId && !j.stopping) ?? null;
  const stop = (j: StudioJob) =>
    cancel.mutate(j.id, {
      onSuccess: (r) => toast(stoppedLine(j, r?.stopCharges)),
      onError: () => toast.error("Could not stop it. Try again."),
    });
  const copy = asking ? stopCopy(asking.cost) : null;
  return {
    press: (j) => (j.isBatch ? setAskingId(j.id) : stop(j)),
    stoppingId: cancel.isPending ? cancel.variables : undefined,
    box:
      asking && copy ? (
        <ConfirmAction
          open
          onOpenChange={(o) => {
            if (!o) setAskingId(null);
          }}
          title={`Stop “${asking.name}”?`}
          what={copy.what}
          cost={copy.cost}
          peaksIcon
          confirmLabel="Stop it"
          cancelLabel="Keep running"
          destructive
          onConfirm={() => stop(asking)}
        />
      ) : null,
  };
}
