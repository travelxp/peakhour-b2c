"use client";

import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { StatusPill } from "@/components/console/status-pill";
import { reviewOf } from "@/lib/meta-ad-review";
import { META_OUTSIDE_PEAKHOUR, type AdFigures } from "./meta-insights";
import type { CampaignDetail } from "./use-campaign-detail";

/** Only an ad that is itself paused can be switched on here. One held back by its campaign or ad set (CAMPAIGN_PAUSED, ADSET_PAUSED) is switched on above it. */
export const isOwnPaused = (a: { status: string; effectiveStatus?: string }) => (a.effectiveStatus ? a.effectiveStatus.toUpperCase() === "PAUSED" : a.status.toLowerCase() === "paused");

type Ad = CampaignDetail["ads"][number];

/**
 * One ad of an Instagram and Facebook campaign: its review state in words, Meta's own review lines, its figures for the window when they are given, and Pause or Switch on.
 * ★Pause is open to an editor, admin or owner (`canPause`); switching on spends, so only the owner or an admin (`canSpend`). An ad made outside Peakhour has no control: the api refuses it.
 */
export function MetaAdRow({ ad, canPause, canSpend, busy, figures, onSet }: { ad: Ad; canPause: boolean | undefined; canSpend: boolean | undefined; busy: boolean; figures?: AdFigures; onSet: (id: string, next: "ACTIVE" | "PAUSED") => void }) {
  const s = reviewOf(ad);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm" data-ad-id={ad.id}>
      <span className="min-w-0 flex-1">
        <b className="block truncate">{ad.name}</b>
        {s.help && <span className="block text-micro text-muted-foreground">{s.help}</span>}
        {ad.reviewFeedback?.map((l) => <span key={l} className="block text-micro text-muted-foreground">{l}</span>)}
        {ad.outside && <span className="block text-micro text-muted-foreground">{META_OUTSIDE_PEAKHOUR}</span>}
      </span>
      {figures && <span className="text-micro tabular-nums text-muted-foreground" data-slot="ad-figures">{figures.line}</span>}
      <StatusPill tone={s.tone}>{s.label}</StatusPill>
      {ad.outside ? null : s.running ? (
        <SdkButton aria-label={`Pause ad ${ad.name}`} className={SMALL_BTN_CLS} disabled={canPause === false || busy} onClick={() => onSet(ad.id, "PAUSED")}>Pause</SdkButton>
      ) : isOwnPaused(ad) ? (
        <SdkButton aria-label={`Switch on ad ${ad.name}`} data-agent-confirm="Switches this ad on, so it can spend" className={SMALL_BTN_CLS} disabled={canSpend !== true || busy} title={canSpend === true ? undefined : "Switching an ad on needs the owner or an admin."} onClick={() => onSet(ad.id, "ACTIVE")}>Switch on</SdkButton>
      ) : null}
    </li>
  );
}
