"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { setJobState, type DoNextJobWire, type DoNextWire, type JobAction } from "@/lib/api/do-next";
import { ignoreToastOf, laterToastOf } from "@/lib/do-next-words";
import { doNextKey, withoutJob } from "@/hooks/use-do-next";
import { needsYouKey } from "@/hooks/use-needs-you";
import { useAuth } from "@/providers/auth-provider";

/**
 * Do later and Ignore: the row leaves at once (every cached view, so Home and Content home agree), the api stores it, a failure puts it back and says so,
 * and the toast offers Undo for five seconds (a `clear`).
 */
export function useJobActions() {
  const qc = useQueryClient();
  const { business, user } = useAuth();
  const base = React.useMemo(() => doNextKey(business?._id), [business?._id]);
  return React.useCallback(
    async (job: DoNextJobWire, action: Exclude<JobAction, "clear">) => {
      await qc.cancelQueries({ queryKey: base });
      const before = qc.getQueriesData<DoNextWire>({ queryKey: base });
      qc.setQueriesData<DoNextWire>({ queryKey: base }, (d) => (d ? withoutJob(d, job.key) : d));
      try {
        await setJobState(job.key, action);
      } catch {
        for (const [k, d] of before) qc.setQueryData(k, d);
        toast.error("Couldn't save that. It is back in the list.");
        return;
      }
      const words = action === "later" ? laterToastOf(job, new Date(), user?.preferences?.timezone || undefined) : ignoreToastOf(job);
      toast(words, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void setJobState(job.key, "clear")
              .catch(() => toast.error("Couldn't undo that."))
              .finally(() => {
                void qc.invalidateQueries({ queryKey: base });
                void qc.invalidateQueries({ queryKey: needsYouKey(business?._id) });
              });
          },
        },
      });
      void qc.invalidateQueries({ queryKey: base });
      // the sidebar badges still read the per-pillar counts: refresh them so they agree with the header
      void qc.invalidateQueries({ queryKey: needsYouKey(business?._id) });
    },
    [qc, base, business?._id, user?.preferences?.timezone],
  );
}
