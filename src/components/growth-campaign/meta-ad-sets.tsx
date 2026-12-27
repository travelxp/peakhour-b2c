"use client";

import { refreshAfterPausedMeanwhile } from "@/lib/ad-status-crossed";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { metaAdsApi, type MetaAdInsights } from "@/lib/api/meta-ads";
import { useAuth } from "@/providers/auth-provider";
import { countryName } from "@/lib/meta-ads-form";
import { formatMetaMoney, metaNotServingBecause } from "@/lib/meta-ads-view";
import { MetaAdRow } from "./meta-ad-row";
import { META_OUTSIDE_PEAKHOUR, figuresOf, levelState } from "./meta-insights";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { VIEWER_PAUSE_NOTE, useCanPause } from "./use-can-pause";
import { metaAdRows, type CampaignDetail, type MetaAdSetRow } from "./use-campaign-detail";

/**
 * The ad sets of a running Instagram and Facebook campaign, on the Ads tab (RV-B4): every ad set with its status, budget, schedule, audience and the window's figures (spend,
 * impressions, reach, clicks, results), Pause or Switch on per ad set, and its ads beneath it with their own figures and on/off. Changing an ad set's budget, dates or audience is on the
 * Settings tab, in the page's one Review and save.
 * ★Pausing is open to an editor, admin or owner; switching on spends, so only the owner or an admin (the api decides too). An ad set made outside Peakhour has no control (the api refuses it)
 * and says where to change it. Every figure absent is "No figures" or "Unavailable", never 0. Ads are read when an ad set is opened (the first is open), never all at once.
 */
export function MetaAdSets({ detail, canSpend, onChanged, onAddAd }: { detail: CampaignDetail; canSpend: boolean | undefined; onChanged: () => void; onAddAd: (adSetId: string) => void }) {
  const qc = useQueryClient();
  const w = useWindow();
  const canPause = useCanPause();
  // Business-scoped, so switching business never serves another's figures.
  const businessId = useAuth().business?._id ?? "none";
  const adSets = detail.adSets ?? [];
  const sets = useQuery({ queryKey: ["growth-campaign-adset-insights", businessId, "adset", detail.account, detail.id, w.from, w.to], retry: false, staleTime: 5 * 60_000, queryFn: () => metaAdsApi.insightsByLevel(detail.id, "adset", w.from, w.to) });
  const ads = useQuery({ queryKey: ["growth-campaign-adset-insights", businessId, "ad", detail.account, detail.id, w.from, w.to], retry: false, staleTime: 5 * 60_000, queryFn: () => metaAdsApi.insightsByLevel(detail.id, "ad", w.from, w.to) });
  const setState = levelState({ isPending: sets.isPending, isError: sets.isError, hasData: sets.data !== undefined });
  const adState = levelState({ isPending: ads.isPending, isError: ads.isError, hasData: ads.data !== undefined });
  const [switching, setSwitching] = React.useState<{ id: string; name: string } | null>(null);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-adset-ads"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); onChanged(); };
  const setStatus = useMutation({
    mutationFn: ({ level, id, next }: { level: "ad" | "adSet"; id: string; next: "ACTIVE" | "PAUSED" }) => metaAdsApi.setStatus(level, id, next),
    onSuccess: (_d, v) => { toast.success(`${v.level === "adSet" ? "Ad set" : "Ad"} ${v.next === "PAUSED" ? "paused" : "switched on"}.`); refresh(); },
    onError: (e, v) => { refreshAfterPausedMeanwhile(qc, e); toast.error(e instanceof Error ? e.message : `The ${v.level === "adSet" ? "ad set" : "ad"}'s status did not change.`); },
  });

  return (
    <section className="space-y-2 rounded-lg border bg-card p-4" aria-label="Ad sets" data-slot="meta-ad-sets">
      <header className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-base font-semibold">Ad sets</h2>
        <span className="text-micro text-muted-foreground">budget, schedule, audience and results for {w.label}</span>
        <span className="flex-1" />
        <WindowPicker />
      </header>
      {(sets.isError || ads.isError) && <p role="status" className="text-micro text-muted-foreground" data-slot="insights-error">Instagram and Facebook did not return figures just now. The ad sets and ads below are still current.</p>}
      <ul className="divide-y rounded-lg border">
        {adSets.map((s, i) => (
          <AdSetCard
            key={s.id}
            detail={detail}
            adSet={s}
            row={(sets.data ?? []).find((r) => r.adsetId === s.id)}
            setState={setState}
            adRows={ads.data ?? []}
            adState={adState}
            canSpend={canSpend}
            canPause={canPause}
            busy={setStatus.isPending}
            onSet={(level, id, next) => (level === "adSet" && next === "ACTIVE" ? setSwitching({ id, name: s.name }) : setStatus.mutate({ level, id, next }))}
            onAddAd={onAddAd}
            defaultOpen={i === 0}
          />
        ))}
      </ul>
      {detail.adSetsMore && <p data-slot="ad-sets-more" className="text-micro text-muted-foreground">Showing the first {adSets.length} ad sets. See the rest in Meta Ads Manager.</p>}
      {canPause === false && <p data-slot="role-note" className="text-micro text-muted-foreground">{VIEWER_PAUSE_NOTE.replace("an ad", "an ad or ad set")}</p>}
      <ConfirmAction
        open={switching !== null}
        onOpenChange={(o) => { if (!o) setSwitching(null); }}
        title={`Switch on ${switching?.name ?? "this ad set"}?`}
        what="Its ads start showing and spending again, inside its budget."
        where="Instagram and Facebook, in your Meta ad account"
        stops="Until you pause it, or it reaches its end date"
        cost="Ad spend at its set budget, billed by Meta"
        confirmLabel="Switch on"
        cancelLabel="Not now"
        pending={setStatus.isPending}
        onConfirm={() => { if (switching) setStatus.mutate({ level: "adSet", id: switching.id, next: "ACTIVE" }); setSwitching(null); }}
      />
    </section>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Where an ad set's budget is, in words. */
function budgetWords(s: MetaAdSetRow, money: (n: number) => string): string {
  if (s.dailyBudget !== undefined) return `${money(s.dailyBudget)} a day`;
  if (s.lifetimeBudget !== undefined) return `${money(s.lifetimeBudget)} in all`;
  return "Budget set on its campaign";
}

function scheduleWords(s: MetaAdSetRow): string {
  const start = s.startDate ? `Starts ${s.startDate}` : "No start date";
  return `${start} · ${s.endDate ? `ends ${s.endDate}` : "runs until stopped"}`;
}

function audienceWords(s: MetaAdSetRow): string {
  const where = s.finerGeo ? "Specific cities or regions" : s.countries?.length ? s.countries.map(countryName).join(", ") : "Places not reported";
  const ages = s.ageMin !== undefined || s.ageMax !== undefined ? `ages ${s.ageMin ?? "any"} to ${s.ageMax ?? "any"}` : "ages not reported";
  return `${where} · ${ages}`;
}

function AdSetCard({ detail, adSet, row, setState, adRows, adState, canSpend, canPause, busy, onSet, onAddAd, defaultOpen }: {
  detail: CampaignDetail;
  adSet: MetaAdSetRow;
  row: MetaAdInsights | undefined;
  setState: ReturnType<typeof levelState>;
  adRows: MetaAdInsights[];
  adState: ReturnType<typeof levelState>;
  canSpend: boolean | undefined;
  canPause: boolean | undefined;
  busy: boolean;
  onSet: (level: "ad" | "adSet", id: string, next: "ACTIVE" | "PAUSED") => void;
  onAddAd: (adSetId: string) => void;
  defaultOpen: boolean;
}) {
  const money = React.useMemo(() => (n: number) => formatMetaMoney(n, detail.currency), [detail.currency]);
  // The same page, Settings tab: the campaign, account and window in the address stay.
  const params = useSearchParams();
  const settingsHref = (() => { const q = new URLSearchParams(params?.toString() ?? ""); q.set("tab", "settings"); return `?${q.toString()}`; })();
  const [open, setOpen] = React.useState(defaultOpen);
  const active = adSet.status === "active";
  const paused = adSet.status === "paused";
  const f = figuresOf(setState, row, detail.currency);
  const note = metaNotServingBecause(adSet.status.toUpperCase(), { campaign: detail.status.toUpperCase() });
  // Its ads, read when it is open (one read per open ad set). A failed read says so; it is never "no ads".
  const businessId = useAuth().business?._id ?? "none";
  const lazy = useQuery({ queryKey: ["growth-campaign-adset-ads", businessId, detail.account, adSet.id], enabled: open, retry: false, staleTime: 60_000, queryFn: async () => metaAdRows((await metaAdsApi.listAds(detail.account ?? "", adSet.id)).ads) });
  const ads = lazy.data;
  return (
    <li className="space-y-2 px-4 py-3 text-sm" data-ad-set-id={adSet.id}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1">
          <b className="block truncate">{adSet.name}</b>
          <span className="block text-micro text-muted-foreground" data-slot="ad-set-budget">{budgetWords(adSet, money)} · {scheduleWords(adSet)}</span>
          <span className="block text-micro text-muted-foreground" data-slot="ad-set-audience">{audienceWords(adSet)}</span>
          {note && <span className="block text-micro text-warning-on-tint">{note}</span>}
          {adSet.outside && <span className="block text-micro text-muted-foreground">{META_OUTSIDE_PEAKHOUR}</span>}
        </span>
        <StatusPill tone={active ? "ok" : "med"}>{active ? "Running" : cap(adSet.status)}</StatusPill>
        {!adSet.outside && active && <SdkButton aria-label={`Pause ad set ${adSet.name}`} className={SMALL_BTN_CLS} disabled={canPause === false || busy} onClick={() => onSet("adSet", adSet.id, "PAUSED")}>Pause</SdkButton>}
        {!adSet.outside && paused && <SdkButton aria-label={`Switch on ad set ${adSet.name}`} data-agent-confirm="Switches this ad set on, so it can spend" className={SMALL_BTN_CLS} disabled={canSpend !== true || busy} title={canSpend === true ? undefined : "Switching an ad set on needs the owner or an admin."} onClick={() => onSet("adSet", adSet.id, "ACTIVE")}>Switch on</SdkButton>}
        <SdkButton aria-label={`${open ? "Hide" : "Show"} ads of ad set ${adSet.name}`} aria-expanded={open} className={SMALL_BTN_CLS} onClick={() => setOpen((o) => !o)}>{open ? "Hide ads" : "Show ads"}</SdkButton>
      </div>
      <p className="text-micro tabular-nums text-muted-foreground" data-slot="ad-set-figures">{f.line}</p>
      {!adSet.outside && <Link className="text-micro underline" href={settingsHref}>Change its budget, dates or audience in Settings</Link>}
      {open && (
        <div className="space-y-2" data-slot="ad-set-ads">
          {ads === undefined ? (
            lazy.isError ? <ErrorState what="this ad set's ads" onRetry={() => void lazy.refetch()} /> : <p className="text-micro text-muted-foreground">Reading the ads...</p>
          ) : ads.length === 0 ? (
            <p className="text-micro text-muted-foreground">No ads in this ad set yet. It cannot show until it has one.</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-background">
              {ads.map((a) => <MetaAdRow key={a.id} ad={a} canPause={canPause} canSpend={canSpend} busy={busy} figures={figuresOf(adState, adRows.find((r) => r.adId === a.id && r.adsetId === adSet.id), detail.currency)} onSet={(id, next) => onSet("ad", id, next)} />)}
            </ul>
          )}
          {!adSet.outside && <SdkButton aria-label={`Add an ad to ad set ${adSet.name}`} className={SMALL_BTN_CLS} disabled={canSpend !== true} title={canSpend === true ? undefined : "Adding an ad needs the owner or an admin."} onClick={() => onAddAd(adSet.id)}>Add an ad here</SdkButton>}
        </div>
      )}
    </li>
  );
}
