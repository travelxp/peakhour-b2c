"use client";

import { VIEWER_PAUSE_NOTE, useCanPause } from "./use-can-pause";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { useAuth } from "@/providers/auth-provider";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { campaignAdsApi, type ApprovedMetaAd } from "@/lib/api/campaign-ads";
import { refusalOf } from "@/lib/api/campaign-edit";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { reviewOf } from "@/lib/meta-ad-review";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import type { CampaignDetail } from "./use-campaign-detail";

/**
 * The Ads tab of a running Instagram and Facebook campaign (G1b): each ad with its review state, Pause or Resume per ad, and "Add an ad" from your approved ads.
 * ★An editor, admin or owner may pause an ad (a viewer sees why it is off); switching one on, and adding one, are the owner's or an admin's (`canSpend`). A new ad is made paused.
 * ★The ad text, button, link and enhancements of an ad Meta already holds cannot be edited (Meta does not allow it): add a changed ad and pause the old one.
 */
/** Only an ad that is itself paused can be switched on here. One held back by its campaign or ad set (CAMPAIGN_PAUSED, ADSET_PAUSED) is switched on above it. */
const isOwnPaused = (a: { status: string; effectiveStatus?: string }) => (a.effectiveStatus ? a.effectiveStatus.toUpperCase() === "PAUSED" : a.status.toLowerCase() === "paused");

export function MetaAdsTab({ detail, canSpend, onChanged }: { detail: CampaignDetail; canSpend: boolean | undefined; onChanged: () => void }) {
  const qc = useQueryClient();
  const canPause = useCanPause();
  const [adding, setAdding] = React.useState(false);
  const [pick, setPick] = React.useState("");
  const [confirming, setConfirming] = React.useState(false);
  // The approved ads are this business's: keyed by it, so switching business never shows another's.
  const { business } = useAuth();
  const businessId = business?._id;
  const approved = useQuery({ queryKey: ["growth-campaign-approved-meta-ads", businessId], enabled: adding && !!businessId, queryFn: campaignAdsApi.approved });
  // One key per attempt at adding THIS ad: a retry or a double click carries the same key, so the api finds the ad it already made.
  const keyRef = React.useRef<{ pick: string; key: string } | null>(null);
  const keyFor = (id: string) => {
    if (keyRef.current?.pick !== id) keyRef.current = { pick: id, key: (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) };
    return keyRef.current.key;
  };
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); onChanged(); };

  const setStatus = useMutation({
    mutationFn: ({ id, next }: { id: string; next: "ACTIVE" | "PAUSED" }) => metaAdsApi.setStatus("ad", id, next),
    onSuccess: (_d, v) => { toast.success(v.next === "PAUSED" ? "Ad paused." : "Ad switched on."); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "The ad's status did not change."),
  });
  const add = useMutation({
    mutationFn: () => campaignAdsApi.add(detail.id, { adAccountId: detail.account ?? "", adSetId: detail.adSetId ?? "", creativeId: pick, idempotencyKey: keyFor(pick) }),
    onSuccess: () => { toast.success("Ad added, paused. Switch it on when you are ready."); keyRef.current = null; setAdding(false); setPick(""); refresh(); },
    onError: (e) => toast.error(refusalOf(e, "The ad was not added. Nothing changed.").message),
  });

  const ads = approved.data ?? [];
  const chosen: ApprovedMetaAd | undefined = ads.find((a) => a.id === pick);
  const canAdd = Boolean(detail.account && detail.adSetId);

  return (
    <div className="flex flex-col gap-3">
      {detail.ads.length === 0 ? (
        <EmptyState title="No ads listed" text="Instagram and Facebook reported no ads for this campaign." />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {detail.ads.map((a) => {
            const s = reviewOf(a);
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{a.name}</b>
                  {s.help && <span className="block text-micro text-muted-foreground">{s.help}</span>}
                  {a.reviewFeedback?.map((l) => <span key={l} className="block text-micro text-muted-foreground">{l}</span>)}
                </span>
                <StatusPill tone={s.tone}>{s.label}</StatusPill>
                {s.running ? (
                  <SdkButton aria-label={`Pause ad ${a.name}`} className={SMALL_BTN_CLS} disabled={canPause === false || setStatus.isPending} onClick={() => setStatus.mutate({ id: a.id, next: "PAUSED" })}>Pause</SdkButton>
                ) : (
                  isOwnPaused(a) ? (
                    <SdkButton aria-label={`Switch on ad ${a.name}`} data-agent-confirm="Switches this ad on, so it can spend" className={SMALL_BTN_CLS} disabled={canSpend !== true || setStatus.isPending} title={canSpend === true ? undefined : "Switching an ad on needs the owner or an admin."} onClick={() => setStatus.mutate({ id: a.id, next: "ACTIVE" })}>Switch on</SdkButton>
                  ) : null
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canPause === false && <p data-slot="role-note" className="text-micro text-muted-foreground">{VIEWER_PAUSE_NOTE}</p>}
      <div className="rounded-lg border bg-card px-4 py-3 text-sm">
        {!adding ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1 text-muted-foreground">Add one of your approved ads to this campaign. It is added paused. <Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link> holds the ads Peakhour wrote.</span>
            <SdkButton aria-label="Add an ad" className={SMALL_BTN_CLS} disabled={canSpend !== true || !canAdd} title={canSpend !== true ? "Adding an ad needs the owner or an admin." : !canAdd ? "This campaign has no ad set Peakhour can add to." : undefined} onClick={() => setAdding(true)}>Add an ad</SdkButton>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <b>Pick an approved ad</b>
            {approved.isLoading ? <span className="text-muted-foreground">Reading your approved ads...</span> : ads.length === 0 ? (
              <span className="text-muted-foreground">You have no approved ads for Instagram and Facebook yet. Approve one in <Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link>.</span>
            ) : (
              <RadioGroup aria-label="Approved ads" value={pick} onValueChange={(v) => setPick(String(v))} className="flex flex-col gap-1">
                {ads.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 has-[[data-checked]]:border-primary">
                    <Radio value={a.id} aria-label={`Approved ad ${a.headline ?? a.id}`} />
                    <span><b className="block">{a.headline ?? "Untitled ad"}</b><span className="block text-micro text-muted-foreground">{a.text ?? "No text"} · {a.pictures === 0 ? "no picture" : a.pictures === 1 ? "1 picture" : `${a.pictures} pictures`}</span></span>
                  </label>
                ))}
              </RadioGroup>
            )}
            <span className="flex gap-2">
              <SdkButton aria-label="Add the chosen ad" data-agent-confirm="Adds the chosen ad to this running campaign, paused" className={SMALL_BTN_CLS} disabled={!pick || add.isPending} onClick={() => setConfirming(true)}>Add</SdkButton>
              <SdkButton aria-label="Cancel adding an ad" className={SMALL_BTN_CLS} onClick={() => { setAdding(false); setPick(""); }}>Cancel</SdkButton>
            </span>
          </div>
        )}
      </div>

      <ConfirmAction
        open={confirming}
        onOpenChange={setConfirming}
        title="Add this ad?"
        what={`Adds "${chosen?.headline ?? "the chosen ad"}" to this campaign. It starts paused and does not show until you switch it on.`}
        where="Instagram and Facebook, in your Meta ad account"
        stops="Nothing runs until you switch it on"
        cost="No ad spend until it is switched on"
        confirmLabel="Add the ad"
        cancelLabel="Keep editing"
        pending={add.isPending}
        onConfirm={() => add.mutate()}
      />
    </div>
  );
}
