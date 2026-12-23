"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { googleAdsApi } from "@/lib/api/google-ads";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { googleAdsErrorMessage } from "@/lib/google-ads-view";
import { GOOGLE_REMOVE_WARNING } from "@/lib/google-management-view";

/**
 * Remove a Google campaign for good (`POST …/remove`). Owner or admin only (the api checks the spend role too). Google never brings a removed campaign back, so the campaign's
 * name is typed to confirm and the api checks it again. After it, the page goes back to Campaigns.
 */
export function GoogleRemoveCampaign({ id, name, canSpend, removed }: { id: string; name: string; canSpend: boolean; removed: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [asking, setAsking] = React.useState(false);
  const remove = useMutation({
    // What the person typed, so the api's own check of it means something.
    mutationFn: (typed: string) => googleAdsApi.removeCampaign(id, typed),
    onSuccess: () => {
      toast.success("Campaign removed on Google Ads.");
      setAsking(false);
      // Nothing read before the remove is shown again.
      qc.removeQueries({ queryKey: ["growth-campaign-detail"] });
      // ★The removal is a logged change (2026-12-23, review round 14): its Changes list is read again, by name, not only through the "growth" sweep below.
      void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] });
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("growth") });
      router.push(CAMPAIGNS_ROUTE);
    },
    onError: (err) => {
      toast.error(googleAdsErrorMessage(err, "Google Ads didn't remove the campaign. Try again in a moment."));
      // It may have landed: read the campaign again.
      void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] });
    },
  });
  if (removed) return null;
  return (
    <>
      <Button variant="outline" size="sm" aria-label="Google remove campaign" disabled={!canSpend || remove.isPending} title={canSpend ? undefined : "Removing a campaign needs the owner or an admin."} onClick={() => setAsking(true)}>Remove campaign</Button>
      <ConfirmAction
        open={asking}
        onOpenChange={setAsking}
        title="Remove this campaign for good?"
        what={GOOGLE_REMOVE_WARNING}
        where="Google Ads"
        stops="For good: Google never lets a removed campaign be turned back on"
        cost="Removing stops all spend on it"
        confirmLabel="Remove for good"
        cancelLabel="Keep it"
        destructive
        typeToConfirm={name}
        pending={remove.isPending}
        onConfirm={(typed) => remove.mutate(typed ?? "")}
      />
    </>
  );
}
