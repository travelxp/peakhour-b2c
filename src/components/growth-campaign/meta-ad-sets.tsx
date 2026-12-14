"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { campaignEditApi, refusalOf } from "@/lib/api/campaign-edit";
import { metaAdsApi, type MetaAdInsights } from "@/lib/api/meta-ads";
import { budgetRaise, changeCount, changesToBody, effectiveChanges, extraSpend, mayRestartLearning, type CampaignChanges, type CampaignCurrent } from "@/lib/campaign-edit";
import { countryName } from "@/lib/meta-ads-form";
import { formatMetaMoney, metaNotServingBecause } from "@/lib/meta-ads-view";
import { LiveFieldEditor } from "./live-field-editors";
import { MetaAdRow } from "./meta-ad-row";
import { META_OUTSIDE_PEAKHOUR, figuresOf, levelState } from "./meta-insights";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { VIEWER_PAUSE_NOTE, useCanPause } from "./use-can-pause";
import { metaAdRows, type CampaignDetail, type MetaAdSetRow } from "./use-campaign-detail";

/**
 * The ad sets of a running Instagram and Facebook campaign (RV-B4): every ad set with its status, budget, schedule, audience and the window's figures (spend, impressions, reach,
 * clicks, results), Pause or Switch on per ad set, "Edit" for what Meta lets a running ad set change (budget, start and end, countries, ages) through the batched Review and save,
 * and its ads beneath it with their own figures and on/off.
 * ★Pausing is open to an editor, admin or owner; switching on and saving a change can spend, so only the owner or an admin (the api decides too). An ad set made outside Peakhour has
 * no control (the api refuses it) and says where to change it. Every figure absent is "No figures" or "Unavailable", never 0.
 */
export function MetaAdSets({ detail, canSpend, onChanged, onAddAd }: { detail: CampaignDetail; canSpend: boolean | undefined; onChanged: () => void; onAddAd: (adSetId: string) => void }) {
  const qc = useQueryClient();
  const w = useWindow();
  const canPause = useCanPause();
  const adSets = detail.adSets ?? [];
  const sets = useQuery({ queryKey: ["growth-campaign-adset-insights", "adset", detail.account, detail.id, w.from, w.to], retry: false, staleTime: 5 * 60_000, queryFn: () => metaAdsApi.insightsByLevel(detail.id, "adset", w.from, w.to) });
  const ads = useQuery({ queryKey: ["growth-campaign-adset-insights", "ad", detail.account, detail.id, w.from, w.to], retry: false, staleTime: 5 * 60_000, queryFn: () => metaAdsApi.insightsByLevel(detail.id, "ad", w.from, w.to) });
  const setState = levelState({ isPending: sets.isPending, isError: sets.isError, hasData: sets.data !== undefined });
  const adState = levelState({ isPending: ads.isPending, isError: ads.isError, hasData: ads.data !== undefined });
  const [switching, setSwitching] = React.useState<{ id: string; name: string } | null>(null);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); onChanged(); };
  const setStatus = useMutation({
    mutationFn: ({ level, id, next }: { level: "ad" | "adSet"; id: string; next: "ACTIVE" | "PAUSED" }) => metaAdsApi.setStatus(level, id, next),
    onSuccess: (_d, v) => { toast.success(`${v.level === "adSet" ? "Ad set" : "Ad"} ${v.next === "PAUSED" ? "paused" : "switched on"}.`); refresh(); },
    onError: (e, v) => toast.error(e instanceof Error ? e.message : `The ${v.level === "adSet" ? "ad set" : "ad"}'s status did not change.`),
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
            onSaved={refresh}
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

type SetFigures = { insights: MetaAdInsights | undefined };

function AdSetCard({ detail, adSet, row, setState, adRows, adState, canSpend, canPause, busy, onSet, onAddAd, onSaved, defaultOpen }: {
  detail: CampaignDetail;
  adSet: MetaAdSetRow;
  row: SetFigures["insights"];
  setState: ReturnType<typeof levelState>;
  adRows: MetaAdInsights[];
  adState: ReturnType<typeof levelState>;
  canSpend: boolean | undefined;
  canPause: boolean | undefined;
  busy: boolean;
  onSet: (level: "ad" | "adSet", id: string, next: "ACTIVE" | "PAUSED") => void;
  onAddAd: (adSetId: string) => void;
  onSaved: () => void;
  defaultOpen: boolean;
}) {
  const money = React.useMemo(() => (n: number) => formatMetaMoney(n, detail.currency), [detail.currency]);
  const [open, setOpen] = React.useState(defaultOpen);
  const active = adSet.status === "active";
  const paused = adSet.status === "paused";
  const f = figuresOf(setState, row, detail.currency);
  const note = metaNotServingBecause(adSet.status.toUpperCase(), { campaign: detail.status.toUpperCase() });
  // Its ads: read with the campaign for the first ad sets, read here when opened for the rest. A failed read says so; it is never "no ads".
  const lazy = useQuery({ queryKey: ["growth-campaign-adset-ads", detail.account, adSet.id], enabled: open && adSet.ads === undefined, retry: false, staleTime: 60_000, queryFn: async () => metaAdRows((await metaAdsApi.listAds(detail.account ?? "", adSet.id)).ads) });
  const ads = adSet.ads ?? lazy.data;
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
      {!adSet.outside && <AdSetEditor detail={detail} adSet={adSet} canSpend={canSpend} money={money} onSaved={onSaved} />}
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

const FIELD_LEGEND: Partial<Record<keyof CampaignChanges, string>> = { dailyBudget: "Daily budget", lifetimeBudget: "Total budget", startDate: "Starts", endDate: "Ends", countries: "Countries (two letters, like IN, GB)", ageMin: "Youngest age", ageMax: "Oldest age" };

/** What an ad set holds now, in the units the edit is measured against. */
export function adSetCurrent(s: MetaAdSetRow): CampaignCurrent {
  return { name: s.name, dailyBudget: s.dailyBudget, lifetimeBudget: s.lifetimeBudget, startDate: s.startDate, endDate: s.endDate ?? null, countries: s.countries, ageMin: s.ageMin, ageMax: s.ageMax };
}

/** The batched-save body for one ad set: the page's budget keys are the ad set's own (`adsetDailyBudget`, `adsetLifetimeBudget`) so the api writes them on the ad set, never the campaign. */
export function adSetBody(edits: CampaignChanges, current: CampaignCurrent) {
  const rename: Record<string, string> = { dailyBudget: "adsetDailyBudget", lifetimeBudget: "adsetLifetimeBudget" };
  return changesToBody(effectiveChanges(edits, current), current, "meta").map((c) => ({ ...c, setting: rename[c.setting] ?? c.setting }));
}

/** A sentence for an edit that cannot be sent, or null. */
export function adSetEditProblem(edits: CampaignChanges, current: CampaignCurrent): string | null {
  const min = edits.ageMin ?? current.ageMin;
  const max = edits.ageMax ?? current.ageMax;
  if (min !== undefined && max !== undefined && min > max) return "The youngest age cannot be above the oldest.";
  const start = edits.startDate ?? current.startDate;
  const end = edits.endDate !== undefined ? edits.endDate : current.endDate;
  if (start && end && end < start) return "The end date cannot be before the start date.";
  if (edits.countries !== undefined && edits.countries.length === 0) return "Pick at least one country.";
  if (edits.countries?.some((c) => !/^[A-Z]{2}$/.test(c))) return "Countries are two letters each, like IN or GB.";
  return null;
}

function AdSetEditor({ detail, adSet, canSpend, money, onSaved }: { detail: CampaignDetail; adSet: MetaAdSetRow; canSpend: boolean | undefined; money: (n: number) => string; onSaved: () => void }) {
  const qc = useQueryClient();
  const [editing, setEditing] = React.useState(false);
  const [edits, setEdits] = React.useState<CampaignChanges>({});
  const [reviewing, setReviewing] = React.useState(false);
  const [preview, setPreview] = React.useState<{ will: boolean; reasons: string[] } | null>(null);
  const current = React.useMemo(() => adSetCurrent(adSet), [adSet]);
  const eff = effectiveChanges(edits, current);
  const n = changeCount(edits, current);
  const budgetField: keyof CampaignChanges | null = adSet.dailyBudget !== undefined ? "dailyBudget" : adSet.lifetimeBudget !== undefined ? "lifetimeBudget" : null;
  const fields: Array<keyof CampaignChanges> = [...(budgetField ? [budgetField] : []), "startDate", "endDate", ...(adSet.finerGeo ? [] : (["countries"] as const)), "ageMin", "ageMax"];
  const problem = adSetEditProblem(edits, current);
  const raise = budgetRaise(eff, current);
  const extra = extraSpend(eff, current, new Date());
  const restarts = mayRestartLearning("meta", eff, current);
  const input = (dryRun: boolean) => ({ changes: adSetBody(edits, current), adSetId: adSet.id, ...(detail.currency ? { currency: detail.currency } : {}), ...(dryRun ? { dryRun: true } : {}) });
  const review = useMutation({
    mutationFn: () => campaignEditApi.save("meta", detail.id, input(true)),
    onSuccess: (r) => { setPreview(r.relearn); setReviewing(true); },
    onError: (e) => toast.error(refusalOf(e, "We could not check those changes. Nothing changed.").message),
  });
  const save = useMutation({
    mutationFn: () => campaignEditApi.save("meta", detail.id, input(false)),
    onSuccess: () => { toast.success("Ad set saved."); setEdits({}); setEditing(false); setReviewing(false); setPreview(null); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); onSaved(); },
    onError: (e) => {
      const r = refusalOf(e, "Those changes were not saved. Nothing changed.");
      toast.error(r.message);
      setReviewing(false);
      if (r.partial) { void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); onSaved(); }
    },
  });
  const set = (f: keyof CampaignChanges, v: unknown) => setEdits((c) => ({ ...c, [f]: v as never }));
  const was = (f: keyof CampaignChanges) => current[f as keyof CampaignCurrent];
  const lines = [
    ...(Object.keys(eff) as Array<keyof CampaignChanges>).map((f) => `${FIELD_LEGEND[f]?.replace(/ \(.*$/, "") ?? f}: ${fieldWords(f, was(f), money)} to ${fieldWords(f, eff[f], money)}.`),
    raise.raises ? (extra === null ? "The raise has no end date, so it keeps spending the higher amount until you stop it." : `Up to ${money(extra)} more ad spend before it ends.`) : "No increase in ad spend.",
    ...(preview?.will ? preview.reasons : restarts && !preview ? ["Meta will relearn for about a week; results may wobble."] : []),
  ].join(" ");

  if (!editing) {
    return <SdkButton aria-label={`Edit ad set ${adSet.name}`} className={SMALL_BTN_CLS} onClick={() => setEditing(true)}>Edit</SdkButton>;
  }
  return (
    <section aria-label={`Edit ad set ${adSet.name}`} className="space-y-2 rounded-lg border bg-background p-3" data-slot="ad-set-editor">
      {!budgetField && <p className="text-micro text-muted-foreground">This ad set has no budget of its own; its campaign holds it. Change it on the campaign&rsquo;s Settings tab.</p>}
      {adSet.finerGeo && <p className="text-micro text-muted-foreground">This ad set targets specific cities or regions. Change where it runs in Meta Ads Manager; you can still change the ages here.</p>}
      <div className="flex flex-wrap items-start gap-3">
        {fields.map((f) => (
          <fieldset key={f} className="grid gap-1 border-0 p-0">
            <legend className="mb-1 p-0 text-micro text-muted-foreground">{FIELD_LEGEND[f]}</legend>
            <LiveFieldEditor channel="meta" field={f} bounds={f === "ageMin" || f === "ageMax" ? { min: 13, max: 65, integer: true } : undefined} value={edits[f] !== undefined ? edits[f] : was(f)} clearableEnd={false} onChange={(v) => set(f, v)} />
            {edits[f] !== undefined && JSON.stringify(edits[f]) !== JSON.stringify(was(f)) && <span className="text-micro text-muted-foreground">Was {fieldWords(f, was(f), money)}</span>}
          </fieldset>
        ))}
      </div>
      <p className="text-micro text-muted-foreground">Days are in your ad account&rsquo;s time zone{detail.timezone ? ` (${detail.timezone})` : ""}. Raising a budget is checked against your weekly spending limit; lowering it never is.</p>
      {problem && n > 0 && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      {restarts && <p className="text-micro text-muted-foreground">This can restart Meta&rsquo;s learning for about a week.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <SdkButton aria-label={`Review and save changes to ad set ${adSet.name}`} className={SMALL_BTN_CLS} disabled={n === 0 || problem !== null || canSpend !== true || review.isPending} onClick={() => review.mutate()}>Review and save</SdkButton>
        <SdkButton aria-label={`Close editing ad set ${adSet.name}`} className={SMALL_BTN_CLS} onClick={() => { setEdits({}); setEditing(false); }}>{n > 0 ? "Discard" : "Close"}</SdkButton>
        {canSpend !== true && <span className="text-micro text-muted-foreground">Changing a running ad set needs the owner or an admin.</span>}
      </div>
      <ConfirmAction
        open={reviewing}
        onOpenChange={(o) => { setReviewing(o); if (!o) setPreview(null); }}
        title={`Save ${n} ${n === 1 ? "change" : "changes"} to ${adSet.name}?`}
        what={lines}
        where="Instagram and Facebook, in your Meta ad account"
        stops={eff.endDate ?? current.endDate ? `Runs until ${eff.endDate ?? current.endDate}` : "Runs until you stop it"}
        cost={raise.raises ? (extra === null ? "A higher budget with no end date" : `Up to ${money(extra)} more ad spend`) : "No increase in ad spend"}
        confirmLabel="Save changes"
        cancelLabel="Keep editing"
        pending={save.isPending}
        onConfirm={() => save.mutate()}
      />
    </section>
  );
}

function fieldWords(f: keyof CampaignChanges, v: unknown, money: (n: number) => string): string {
  if (v === undefined || v === null || v === "") return f === "endDate" ? "Runs until stopped" : "Not set";
  if (typeof v === "number") return f === "dailyBudget" ? `${money(v)} a day` : f === "lifetimeBudget" ? `${money(v)} in all` : String(v);
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}
