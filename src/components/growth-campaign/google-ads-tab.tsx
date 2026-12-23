"use client";

import { refreshAfterPausedMeanwhile } from "@/lib/ad-status-crossed";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useOptionalAuth } from "@/providers/auth-provider";
import { googleAdsApi, type GoogleAd, type GoogleAdStatus } from "@/lib/api/google-ads";
import { googleAdsErrorMessage } from "@/lib/google-ads-view";
import { googleAdStatusLabel, googleAdSummary, googleAdSavedSentence } from "@/lib/google-management-view";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { VIEWER_PAUSE_NOTE, useCanPause } from "./use-can-pause";
import type { CampaignDetail } from "./use-campaign-detail";

const tone = (s: string) => (s === "ENABLED" ? "ok" : "med") as "ok" | "med";

/**
 * The Ads tab of a Google campaign: its ad groups with their status, and the ads in each, read live from Google Ads (`GET …/ad-groups`). An ad can be paused, turned on or
 * removed. Pausing and removing are open to an editor, admin or owner; turning one on spends, so only the owner or an admin (the api decides too). A removed ad stays listed,
 * said so, and cannot be changed. Ad text, links and pictures are changed in Google Ads: Google does not let a running ad's text be edited through the API.
 */
export function GoogleAdsTab({ detail, canSpend, manager, managerUrl, onChanged }: { detail: CampaignDetail; canSpend: boolean; manager: string; managerUrl: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const business = useOptionalAuth()?.business;
  const canPause = useCanPause();
  const key = ["growth-google-ad-groups", business?._id ?? "none", detail.id];
  const pmax = detail.objective === "PERFORMANCE_MAX";
  const read = useQuery({ queryKey: key, enabled: !!business && !pmax, retry: false, staleTime: 15_000, queryFn: () => googleAdsApi.getAdGroups(detail.id) });
  const [removing, setRemoving] = React.useState<GoogleAd | null>(null);
  const [pendingId, setPendingId] = React.useState<string | null>(null);
  const change = useMutation({
    mutationFn: (v: { adId: string; status: GoogleAdStatus }) => googleAdsApi.setAdStatus(detail.id, v.adId, v.status),
    onMutate: (v) => setPendingId(v.adId),
    onSuccess: (res) => toast.success(googleAdSavedSentence(res.status, res.changed)),
    onError: (err) => { refreshAfterPausedMeanwhile(qc, err); toast.error(googleAdsErrorMessage(err, "Google Ads didn't take that change to the ad. Try again in a moment.")); },
    // Whatever happened, read the ads again: a change Google did not confirm may have landed.
    onSettled: () => {
      setPendingId(null);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] });
      onChanged();
    },
  });

  if (pmax) {
    return <EmptyState title="Performance Max has no ad groups" text={`Google builds its ads from the assets you give it, so there are no single ads to list here. Change the assets in ${manager}.`} action={<SdkButton render={<a href={managerUrl} target="_blank" rel="noreferrer noopener" />} className={SMALL_BTN_CLS}>Open {manager}</SdkButton>} />;
  }
  if (read.isPending) return <LoadingState shape="list" label="Reading the ad groups from Google Ads" />;
  if (read.isError) return <ErrorState what="this campaign's ads" reason={googleAdsErrorMessage(read.error, "We couldn't read this campaign's ads from Google Ads.")} onRetry={() => void read.refetch()} />;

  const groups = read.data.adGroups;
  const ads = read.data.ads;
  const open = detail.status !== "completed" && detail.status !== "archived";
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4" data-slot="google-ads-tab">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Ad groups and ads</h2><span className="text-micro text-muted-foreground">read live from Google Ads · pause, turn on or remove one ad</span></header>
      {groups.length === 0 && <EmptyState title="No ad group" text="Google Ads has no ad group on this campaign." />}
      {groups.map((g) => {
        const own = ads.filter((a) => a.adGroupId === g.id);
        return (
          <div key={g.id} className="space-y-1" data-ad-group-id={g.id}>
            <h3 className="flex flex-wrap items-center gap-2 font-display text-sm font-semibold">{g.name || "(no name)"}<StatusPill tone={tone(g.status)}>{googleAdStatusLabel(g.status)}</StatusPill></h3>
            {own.length === 0 ? (
              <p className="rounded-lg border px-3 py-2.5 text-sm text-muted-foreground">No ads in this ad group.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {own.map((ad) => {
                  const busy = pendingId === ad.id;
                  const name = googleAdSummary(ad);
                  return (
                    <li key={ad.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm" data-ad-id={ad.id}>
                      <span className="min-w-0 flex-1">
                        <b className="block truncate font-medium">{name}</b>
                        {ad.finalUrls[0] && <span className="block truncate text-micro text-muted-foreground">{ad.finalUrls[0]}</span>}
                      </span>
                      <StatusPill tone={tone(ad.status)}>{busy ? "Updating" : googleAdStatusLabel(ad.status)}</StatusPill>
                      {open && ad.status === "ENABLED" && <SdkButton aria-label={`Google pause ad ${name}`} className={SMALL_BTN_CLS} disabled={busy || change.isPending || canPause === false} onClick={() => change.mutate({ adId: ad.id, status: "PAUSED" })}>Pause</SdkButton>}
                      {open && ad.status === "PAUSED" && <SdkButton aria-label={`Google turn on ad ${name}`} data-agent-confirm={`Turn on the ad ${name}: it starts showing and spending again`} className={SMALL_BTN_CLS} disabled={busy || change.isPending || !canSpend} title={canSpend ? undefined : "Turning an ad on needs the owner or an admin."} onClick={() => change.mutate({ adId: ad.id, status: "ENABLED" })}>Turn on</SdkButton>}
                      {open && (ad.status === "ENABLED" || ad.status === "PAUSED") && <SdkButton aria-label={`Google remove ad ${name}`} className={SMALL_BTN_CLS} disabled={busy || change.isPending || canPause === false} onClick={() => setRemoving(ad)}>Remove</SdkButton>}
                      {ad.status === "REMOVED" && <span className="text-micro text-muted-foreground">Removed ads can&rsquo;t be changed.</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      {!canSpend && <p className="text-micro text-muted-foreground">Turning an ad on spends, so it needs the owner or an admin.</p>}
      {canPause === false && <p data-slot="role-note" className="text-micro text-muted-foreground">{VIEWER_PAUSE_NOTE}</p>}
      <p className="text-sm text-muted-foreground">Ad text, links and pictures are changed in {manager}. <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">Open {manager}</a> · <Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link> holds the ads Peakhour wrote.</p>
      <ConfirmAction
        open={removing !== null}
        onOpenChange={(o) => { if (!o) setRemoving(null); }}
        title="Remove this ad?"
        what={`"${removing ? googleAdSummary(removing) : ""}" stops showing, and Google Ads never brings a removed ad back. To stop it for now, pause it instead.`}
        where="Google Ads"
        stops="For good"
        cost="Removing lowers what the campaign can spend"
        confirmLabel="Remove the ad"
        cancelLabel="Keep it"
        onConfirm={() => { if (removing) change.mutate({ adId: removing.id, status: "REMOVED" }); setRemoving(null); }}
      />
    </section>
  );
}
