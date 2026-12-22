"use client";

import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { useCanSpend } from "@/hooks/use-can-spend";
import { SMALL_BTN_CLS } from "@/components/growth-campaign/setting-editors/parts";
import { useCanPause } from "@/components/growth-campaign/use-can-pause";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { metaAdsErrorMessage, metaStatusToggle } from "@/lib/meta-ads-view";

/**
 * Pause or Switch on for an Instagram and Facebook row of the Campaigns table (only rows in ad accounts the business has enabled are read, so only those have it). Pausing is open to an
 * editor, admin or owner; switching on spends, so it is the owner's or an admin's, and asks first (`pauseOnly` withholds it for a row whose own data says pause only). A campaign made in
 * Meta Ads Manager has no switch (the api refuses it). The row takes Meta's new status at once, then the table reads again.
 */
export function MetaRowActions({ id, name, status, pauseOnly, outside, businessId }: { id: string; name: string; status: string; pauseOnly: boolean; outside: boolean; businessId: string }) {
  const qc = useQueryClient();
  const canPause = useCanPause();
  const canSpend = useCanSpend();
  const [starting, setStarting] = React.useState(false);
  const toggle = outside ? null : metaStatusToggle(status);
  const set = useMutation({
    mutationFn: (next: "ACTIVE" | "PAUSED") => metaAdsApi.setStatus("campaign", id, next),
    onSuccess: (_d, next) => {
      qc.setQueryData<{ reads: Array<{ campaigns: Array<{ id: string; status: string }> }> }>(["growth-meta-live-campaigns", businessId], (old) => (old ? { ...old, reads: old.reads.map((r) => ({ ...r, campaigns: r.campaigns.map((c) => (c.id === id ? { ...c, status: next } : c)) })) } : old));
      void qc.invalidateQueries({ queryKey: ["growth-meta-live-campaigns", businessId] });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
      toast.success(next === "PAUSED" ? "Campaign paused." : "Campaign switched on.");
    },
    onError: (e) => toast.error(metaAdsErrorMessage(e, "Couldn't change that status. Nothing was changed.")),
  });
  if (!toggle || (pauseOnly && toggle.next === "ACTIVE")) return null;
  return toggle.next === "PAUSED" ? (
    <SdkButton aria-label={`Pause campaign ${name}`} className={SMALL_BTN_CLS} disabled={canPause === false || set.isPending} onClick={() => set.mutate("PAUSED")}>Pause</SdkButton>
  ) : (
    <>
      <SdkButton aria-label={`Switch on campaign ${name}`} data-agent-confirm="Switches this campaign on, so it can spend" className={SMALL_BTN_CLS} disabled={canSpend !== true || set.isPending} title={canSpend === true ? undefined : "Switching a campaign on needs the owner or an admin."} onClick={() => setStarting(true)}>Switch on</SdkButton>
      <ConfirmAction
        open={starting}
        onOpenChange={setStarting}
        title={`Start campaign "${name}"?`}
        what="It starts spending on Instagram and Facebook at the budget it already has."
        where="Billed by Meta to your ad account"
        stops="Until you pause it, or it reaches its end date"
        cost="Ad spend at its set budget, billed by Meta"
        confirmLabel="Yes, start it"
        pending={set.isPending}
        onConfirm={() => { set.mutate("ACTIVE"); setStarting(false); }}
      />
    </>
  );
}

/**
 * The Manage cell's Instagram and Facebook part: Pause / Switch on for a row Meta has just told us about (an ad account the business enabled), and for a Peakhour campaign that Meta did not
 * list (an ad account the business has not enabled, which is never read) one line saying where to pause it. Nothing while the read is loading or failed (the table says so itself).
 */
export function MetaRowManage({ row, live, liveReady, businessId }: { row: { name: string; id: string; platformCampaignId?: string; outside?: unknown }; live: { status: string; pauseOnly: boolean } | undefined; liveReady: boolean; businessId: string }) {
  if (live) return <MetaRowActions id={row.platformCampaignId ?? row.id} name={row.name} status={live.status} pauseOnly={live.pauseOnly} outside={!!row.outside} businessId={businessId} />;
  if (!row.outside && liveReady) return <span className="text-micro text-muted-foreground">Pause it from its page</span>;
  return null;
}
