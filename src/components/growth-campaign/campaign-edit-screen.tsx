"use client";

import { refreshAfterPausedMeanwhile, adNameFromCache } from "@/lib/ad-status-crossed";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { ExternalLink } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { TabsStrip } from "@/components/console/tabs-strip";
import { Tile, TileGrid } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { Button } from "@/components/ui/button";
import { useCanSpend } from "@/hooks/use-can-spend";
import { useOptionalAuth } from "@/providers/auth-provider";
import { useCampaignZone, type CampaignZone } from "@/hooks/use-business-zone";
import { actionRows, canResume, plusIf, spentLine, statusLine, statusWord, tabCount } from "@/lib/campaign-page-words";
import { googleAdsApi } from "@/lib/api/google-ads";
import { linkedInAdsApi } from "@/lib/api/linkedin-ads";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { xAdsApi } from "@/lib/api/x-ads";
import { tiktokAdsApi } from "@/lib/api/tiktok-ads";
import { campaignEditApi, refusalOf, valueText, whoOf, type ChangeEntry, type RelearnAnswer } from "@/lib/api/campaign-edit";
import { campaignPerformanceApi } from "@/lib/api/campaign-performance";
import { CHANNEL_WORDS, type CampaignPlan } from "@/lib/api/campaign-plan";
import { ownValue, valueText as settingValueText } from "@/lib/channel-setting-values";
import { reviewWords } from "@/lib/plan-started";
import { FLAG_WORDS, groupedRows, lockedWayOut, type SettingRow, type SettingValue, type SettingsChannelKey } from "@/lib/channel-settings-spec";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { useChannelSettingsSpec } from "@/hooks/use-channel-settings-spec";
import { SettingEditor } from "./setting-editors";
import { SpecChecked } from "./spec-checked";
import { AGENT_CHANNEL, SMALL_BTN_CLS } from "./setting-editors/parts";
import { LiveFieldEditor } from "./live-field-editors";
import {
  AD_MANAGER, LINKEDIN_AUDIENCE_ROWS, budgetRaise, changeCount, changesToBody, effectiveChanges, extraKeyFor, extraSpend, fieldsForRow, linkedinTargetingChange, mayRestartLearning, parseCampaignRef, rowsFromTargeting, writableFieldsFor,
  type CampaignChanges,
} from "@/lib/campaign-edit";
import { cn } from "@/lib/utils";
import { BackLink } from "./ui-bits";
import { useCampaignDetail, type CampaignDetail } from "./use-campaign-detail";
import { useStartedPlans } from "./use-plan-drafts";
import { PlanResultCard } from "./started-screen";
import { VIEWER_PAUSE_NOTE, useCanPause } from "./use-can-pause";
import { MetaAdsTab } from "./meta-ads-tab";
import { GoogleAdsTab } from "./google-ads-tab";
import { GoogleRemoveCampaign } from "./google-remove-campaign";
import { GoogleBiddingHistory } from "./google-bidding-history";
import { targetingEntryWords } from "@/lib/google-targeting-diff";
import { GoogleTargetingSection, useGoogleTargetingEdit, type GoogleTargetingEdit } from "./google-targeting-edit";
import { XEngagementTiles, useXAnalytics } from "./x-overview-tiles";
import { MetaAdSetSettings } from "./meta-adset-settings";
import { AD_SET_LEVEL_EXTRAS, adSetExtraKey, adSetOfExtraKey, adSetsBudgetWords, afterLanded, reviewAdSets, type AdSetEdits } from "./meta-adset-edit";
import { LinkedInAudienceCard, LinkedInCampaignNotice, LinkedInOverviewExtras, LinkedInStatusActions, useLinkedInSync } from "./linkedin-campaign-parts";
import { fmtNum } from "@/lib/number-format";

function moneyIn(currency: string | undefined) {
  // Unknown currency: the number alone, never a guessed symbol.
  return (n: number) => fmtNum(n, currency ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 });
}

/** LinkedIn's audience is many spec rows and ONE `targeting` setting: each edited row is held under `targeting:<row key>` and the save sends them as one change. */
const TARGETING_PREFIX = "targeting:";
const storeKeyOf = (row: Pick<SettingRow, "key">, apiKey: string) => (apiKey === "targeting" ? `${TARGETING_PREFIX}${row.key}` : apiKey);

/** A setting changed through its spec row's own editor: what to write, what it was (as the plan started it, or null when unknown), and its words for the review. */
interface ExtraChanges { [apiKey: string]: { to: SettingValue; from: SettingValue | null; label: string; fromText: string; toText: string; learn: boolean } }

/** The plan this campaign was started from: the one whose Start recorded this campaign's id on this channel. */
export function planOf(plans: readonly CampaignPlan[], channel: SettingsChannelKey, id: string): CampaignPlan | undefined {
  return plans.find((p) => p.start?.channels.some((c) => c.channel === channel && (c.platformCampaignId === id || c.campaignId === id || (c.campaignIds ?? []).includes(id))));
}

const FIELD_LABEL: Record<keyof CampaignChanges, string> = { name: "Name", dailyBudget: "Daily budget", lifetimeBudget: "Total budget", endDate: "End date", startDate: "Start date", countries: "Countries", ageMin: "Youngest age", ageMax: "Oldest age", network: "Networks", bidding: "Bidding" };

function fieldText(f: keyof CampaignChanges, v: unknown, money: (n: number) => string): string {
  return valueText(f, v, money);
}

/**
 * The audience a LinkedIn campaign holds, as its spec rows: the last saved `targeting` change when there is one (it replaced the whole audience), else the values the plan started
 * it with. `known` is false when neither exists (a campaign Peakhour did not start from a plan).
 */
export function linkedinAudienceBase(plan: CampaignPlan | undefined, log: readonly ChangeEntry[] | undefined): { rows: Record<string, SettingValue>; known: boolean } {
  const saved = (log ?? []).filter((e) => !e.undone).map((e) => e.changes.find((c) => c.setting === "targeting")).find((c) => c !== undefined);
  if (saved) return { rows: rowsFromTargeting(saved.to), known: true };
  const own = plan?.channelSettings?.linkedin;
  if (!own) return { rows: {}, known: plan !== undefined };
  return { rows: Object.fromEntries(Object.entries(own).filter(([k]) => LINKEDIN_AUDIENCE_ROWS.has(k))), known: true };
}

/**
 * Edit a running campaign (T4): Overview, Settings, Ads, Changes. Only what the api writes through the channel's own routes is editable; the rest reads
 * "Change in <ads manager>". "Review and save" sends every change in ONE request; Changes lists who changed what and offers a 24-hour undo.
 */
export function CampaignEditScreen({ id }: { id: string }) {
  const params = useSearchParams();
  const ref = parseCampaignRef(id, params?.get("channel"));
  const state = useCampaignDetail(ref.channel, ref.id, params?.get("account") ?? undefined);
  if (state.kind === "loading") return <PageShell width="wide"><LoadingState shape="form" label="Loading the campaign" /></PageShell>;
  if (state.kind === "error") {
    return (
      <PageShell width="wide">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="Campaign" description="We could not read this campaign from its channel." />
        <ErrorState what="the campaign" reason={state.reason} onRetry={state.refetch} />
      </PageShell>
    );
  }
  if (state.kind === "missing") {
    return (
      <PageShell width="wide">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="Campaign" description="Open a campaign from the Campaigns table." />
        <EmptyState title="That campaign could not be found" text="It may have been removed, or the link is missing its channel. Open it from Campaigns." action={<Button asChild size="sm"><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>} />
      </PageShell>
    );
  }
  return <EditBody key={`${state.detail.channel}:${state.detail.id}`} detail={state.detail} refetch={state.refetch} />;
}

function EditBody({ detail, refetch }: { detail: CampaignDetail; refetch: () => void }) {
  const qc = useQueryClient();
  const canSpend = useCanSpend();
  const params = useSearchParams();
  const tab = params?.get("tab") ?? "overview";
  const spec = useChannelSettingsSpec().spec[detail.channel];
  const manager = AD_MANAGER[detail.channel];
  const money = React.useMemo(() => moneyIn(detail.currency), [detail.currency]);
  const [changes, setChanges] = React.useState<CampaignChanges>({});
  /** Settings edited through their spec row's own editor (the api names them writable; this page has no live editor of its own for them). */
  const [extras, setExtras] = React.useState<ExtraChanges>({});
  const writableQ = useQuery({ queryKey: ["growth-campaign-writable", detail.channel], staleTime: 10 * 60_000, retry: false, queryFn: () => campaignEditApi.writable(detail.channel) });
  // A campaign made outside Peakhour is read-only: nothing is edited, started or paused here (the api acts only on a campaign it has on record).
  const readOnly = detail.outside === true || detail.pauseOnly === true;
  const apiKeys = readOnly ? undefined : writableQ.data?.settings;
  /** Instagram and Facebook: the changes held per ad set (budget, dates, audience), sent beside the campaign's own in the one Review and save. */
  const [adSetEdits, setAdSetEdits] = React.useState<AdSetEdits>({});
  const hasAdSets = detail.channel === "meta" && (detail.adSets?.length ?? 0) > 0;
  // With the ad sets listed, an ad set's dates, countries and ages are changed on the ad set (Settings, "Ad set · name"), and a campaign whose budget lives on its ad sets has no budget editor of its own.
  const writableFields = React.useMemo(
    () => (readOnly ? [] : writableFieldsFor(detail.channel, apiKeys)).filter((k) => !(hasAdSets && (k === "startDate" || k === "endDate" || k === "countries" || k === "ageMin" || k === "ageMax" || (detail.budgetOnAdSets && (k === "dailyBudget" || k === "lifetimeBudget"))))),
    [detail.channel, detail.budgetOnAdSets, hasAdSets, apiKeys, readOnly],
  );
  const startedPlans = useStartedPlans();
  const fromPlan = React.useMemo(() => planOf(startedPlans.plans, detail.channel, detail.id), [startedPlans.plans, detail.channel, detail.id]);
  const gt = useGoogleTargetingEdit(detail.channel, detail.id, tab === "settings" && !detail.pauseOnly);
  const [reviewing, setReviewing] = React.useState(false);
  const [pausing, setPausing] = React.useState(false);
  const eff = effectiveChanges(changes, detail.current);
  const extraCount = Object.keys(extras).length;
  const adReview = React.useMemo(() => reviewAdSets(detail.adSets ?? [], adSetEdits, money, new Date()), [detail.adSets, adSetEdits, money]);
  const n = changeCount(changes, detail.current) + extraCount + adReview.count + gt.count;
  const ownRaise = budgetRaise(eff, detail.current);
  const ownExtra = extraSpend(eff, detail.current, new Date());
  const raise = { ...ownRaise, raises: ownRaise.raises || adReview.raises };
  // The most extra spend from every raise held: unknown (no end date) when any one is.
  const extra = ownRaise.raises && ownExtra === null ? null : adReview.raises && adReview.extra === null ? null : (ownRaise.raises ? (ownExtra ?? 0) : 0) + (adReview.raises ? (adReview.extra ?? 0) : 0);
  const restarts = mayRestartLearning(detail.channel, eff, detail.current) || Object.values(extras).some((e) => e.learn) || adReview.restarts;
  // One reading of the status for the pill, the button and the header line: the merchant's word for what the channel reports.
  const active = statusWord(detail.status) === "Running";

  // LinkedIn's audience rows write one `targeting` setting that replaces the whole audience: the edited rows are laid over the audience the campaign holds (the last saved change, else the plan's).
  const nativeSync = useNativeSync(detail);
  const changesLog = useQuery(changesQuery(detail.channel, detail.id));
  // The business's zone is unknown until it is read: no day is shown from a guessed zone, and the Changes tab's times wait for it.
  const zoneRead = useCampaignZone();
  const zone = zoneRead.zone;
  // ★NO BUSINESS ONCE SIGN-IN HAS SETTLED IS AN ANSWER, NOT A WAIT (2026-12-22, owner decision, review round 13): the zone can never arrive, so the Changes tab says so with a retry. Only sign-in still loading is unknown.
  const auth = useOptionalAuth();
  const noBusiness = auth !== null && !auth.isLoading && !auth.business?._id;
  const statusText = statusLine({ status: detail.status, startDate: detail.current.startDate, log: changesLog.data?.entries, more: changesLog.data?.more, modifiedAt: detail.modifiedAt, known: changesLog.isSuccess && zone !== undefined, zone: zone ?? "UTC" });
  // LinkedIn's total is derived (not a budget the merchant set), so it is never shown as what the spend is "of".
  const spentText = detail.spendUnread ? "spend not read yet" : spentLine(detail.spent, detail.channel === "linkedin" ? undefined : detail.current.lifetimeBudget, money);
  const audienceBase = React.useMemo(() => linkedinAudienceBase(fromPlan, changesLog.data?.entries), [fromPlan, changesLog.data?.entries]);
  const targetingEdits = Object.fromEntries(Object.entries(extras).filter(([k]) => k.startsWith(TARGETING_PREFIX)).map(([k, e]) => [k.slice(TARGETING_PREFIX.length), e.to]));
  const targetingChange = linkedinTargetingChange(audienceBase.rows, targetingEdits);
  const body = [
    ...changesToBody(eff, detail.current, detail.channel),
    ...Object.entries(extras).filter(([k]) => !k.startsWith(TARGETING_PREFIX) && !adSetOfExtraKey(k)).map(([setting, e]) => ({ setting, from: e.from, to: e.to })),
    ...(targetingChange ? [targetingChange] : []),
    ...(gt.change ? [gt.change] : []),
  ];
  const saveInput = (dryRun: boolean) => ({ changes: body, ...(detail.adSetId ? { adSetId: detail.adSetId } : {}), ...(detail.currency ? { currency: detail.currency } : {}), ...(dryRun ? { dryRun: true } : {}) });
  // One request for the campaign's own changes, then one per ad set that has changes (the api writes an ad set's changes on that ad set).
  // An ad set's request carries its budget, dates and audience AND the settings held for it through the spec's own rows (bid, minimum return, placements...).
  const adSetBodies = new Map<string, Array<{ setting: string; from?: unknown; to: unknown }>>(adReview.groups.map((g) => [g.adSetId, [...g.body]]));
  for (const [k, e] of Object.entries(extras)) {
    const a = adSetOfExtraKey(k);
    if (a) adSetBodies.set(a.adSetId, [...(adSetBodies.get(a.adSetId) ?? []), { setting: a.setting, from: e.from, to: e.to }]);
  }
  /** `scope` is who the request is for (null: the campaign itself, else an ad set id); it is never sent. */
  const requests = (dryRun: boolean): Array<{ scope: string | null; input: { changes: typeof body; adSetId?: string; currency?: string; dryRun?: boolean } }> => [
    ...(body.length > 0 ? [{ scope: null, input: saveInput(dryRun) }] : []),
    ...[...adSetBodies].map(([adSetId, changes]) => ({ scope: adSetId, input: { changes: changes as typeof body, adSetId, ...(detail.currency ? { currency: detail.currency } : {}), ...(dryRun ? { dryRun: true as const } : {}) } })),
  ];
  /** Which requests of the real save landed (the campaign's own: null; an ad set: its id), so a refusal part-way drops what was saved and says that some changes were saved first. */
  const landed = React.useRef<Array<string | null>>([]);
  /** The api's answer to "does this restart learning?", read before the review opens (it writes nothing). */
  const [preview, setPreview] = React.useState<RelearnAnswer | null>(null);
  const review = useMutation({
    mutationFn: async () => {
      const rs = await Promise.all(requests(true).map((r) => campaignEditApi.save(detail.channel, detail.id, r.input)));
      return rs.length === 1 ? rs[0]! : { relearn: { will: rs.some((r) => r.relearn?.will), reasons: [...new Set(rs.flatMap((r) => r.relearn?.reasons ?? []))] } };
    },
    onSuccess: (r) => { setPreview(r.relearn); setReviewing(true); },
    onError: (e) => {
      const r = refusalOf(e, "We could not check those changes. Nothing changed.");
      // The api read Google and it no longer matches what this page showed: show what Google holds now, and say so.
      // Only the targeting is reloaded (and its held edit dropped): another setting that changed keeps every held edit, and the api's sentence names it.
      if (r.code === "STALE_PREVIOUS" && r.setting === "targeting" && gt.on) { gt.settled(); toast.error("This campaign's targeting changed since you opened it, here or in Google Ads. It is reloaded: make your change again."); return; }
      toast.error(r.message);
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      landed.current = [];
      for (const r of requests(false)) { await campaignEditApi.save(detail.channel, detail.id, r.input); landed.current.push(r.scope); }
    },
    onSuccess: () => { toast.success("Changes saved."); gt.settled(); setChanges({}); setExtras({}); setAdSetEdits({}); setReviewing(false); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); },
    onError: (e) => {
      const r = refusalOf(e, "Those changes were not saved. Nothing changed.");
      const earlier = landed.current.length > 0 && !r.partial;
      if (r.code === "STALE_PREVIOUS" && r.setting === "targeting" && gt.on) { gt.settled(); toast.error("This campaign's targeting changed since you opened it, here or in Google Ads. It is reloaded: make your change again."); setReviewing(false); return; }
      // What already landed is not a pending change any more: drop it, so a second Review and save does not send it again.
      if (landed.current.length > 0) {
        const left = afterLanded({ changes, extras, adSetEdits }, landed.current);
        setChanges(left.changes); setExtras(left.extras); setAdSetEdits(left.adSetEdits);
      }
      toast.error(earlier ? `${r.message} Some changes were saved first; they are in Changes.` : r.message);
      setReviewing(false);
      // Part of the batch may have landed: show the campaign as the channel now holds it.
      if (r.partial || earlier) { gt.settled(); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); }
    },
  });

  const setStatus = useMutation({
    mutationFn: async (next: "active" | "paused") => {
      if (detail.channel === "meta") await metaAdsApi.setStatus("campaign", detail.id, next === "active" ? "ACTIVE" : "PAUSED");
      else if (detail.channel === "google") await googleAdsApi.setStatus(detail.id, next === "active" ? "ACTIVE" : "PAUSED");
      else if (detail.channel === "linkedin") await linkedInAdsApi.setStatus(detail.id, next);
      else if (detail.channel === "tiktok") await tiktokAdsApi.setStatus(detail.id, next === "active" ? "ACTIVE" : "PAUSED");
      else if (detail.account) await xAdsApi.setCampaignStatus(detail.account, detail.id, next === "active" ? "ACTIVE" : "PAUSED");
    },
    onSuccess: (_d, next) => { toast.success(next === "paused" ? "Campaign paused." : "Campaign resumed."); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "The status did not change."),
  });

  // LinkedIn's "spend not read yet": its performance sync is run for this campaign, then the page reads it again (2026-12-23 owner decision, round 15).
  const syncSpend = useLinkedInSync(detail.id, () => { void refetch(); });

  // A Google campaign Google never confirmed, or one with no ad account on file, has no settings and no ads Peakhour can read: those tabs are not drawn (the note says why).
  const loggedChanges = changesLog.data?.entries.length;
  const tabs = [
    { key: "overview", label: "Overview" },
    ...(detail.pauseOnly ? [] : [{ key: "settings", label: "Settings" }]),
    ...(detail.channel === "google" && detail.pauseOnly ? [] : [{ key: "ads", label: detail.channel === "google" ? "Google Ads" : "Ads", count: hasAdSets || detail.adsListed === false ? undefined : plusIf(tabCount(detail.ads.length), detail.adsMore) }]),
    { key: "changes", label: "Changes", count: plusIf(tabCount(loggedChanges), changesLog.data?.more) },
  ];
  // An address that names a tab this campaign does not have opens the Overview.
  const shown = tabs.some((t) => t.key === tab) ? tab : "overview";
  // A settings write can raise spend, so the api lets only the owner or an admin save (and undo).
  const blockedRaise = canSpend !== true;
  const whatLines = [
    ...(Object.keys(eff) as Array<keyof CampaignChanges>).map((f) => `${FIELD_LABEL[f]}: ${fieldText(f, detail.current[f as keyof typeof detail.current], money)} to ${fieldText(f, eff[f], money)}.`),
    ...Object.values(extras).map((e) => `${e.label}: ${e.fromText} to ${e.toText}.`),
    ...adReview.lines,
    ...gt.lines.map((l) => `${l}.`),
    ...(gt.undoNote ? [gt.undoNote] : []),
    raise.raises ? (extra === null ? "The raise has no end date, so it keeps spending the higher amount until you stop it." : `Up to ${money(extra)} more ad spend before it ends.`) : "No increase in ad spend.",
    ...(preview?.will ? preview.reasons : restarts && !preview ? ["The channel will relearn for about a week; results may wobble."] : []),
  ].filter(Boolean).join(" ");

  return (
    <PageShell width="wide">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader
          title={detail.name}
          description={<span className="inline-flex flex-wrap items-center gap-1.5">{spec && <ChannelLogoStack channels={spec.logos} size={14} />}{spec?.label ?? manager.name}{detail.objective ? ` · ${detail.objective}` : ""}{statusText ? ` · ${statusText}` : ""}{spentText ? ` · ${spentText}` : ""}{detail.spendUnread && <> <button type="button" className="underline disabled:opacity-60" disabled={syncSpend.isPending} onClick={() => syncSpend.mutate()}>{syncSpend.isPending ? "Reading…" : "Refresh"}</button></>}{detail.funding ? ` · billed to ${detail.funding}` : ""}{detail.outside ? " · made outside Peakhour" : ""}{detail.current.endDate ? ` · ends ${detail.current.endDate}` : ""}{fromPlan && <> · started from <Link className="underline" href={`/dashboard/growth/campaigns/${encodeURIComponent(fromPlan.id)}/started`}>{fromPlan.name}</Link></>}</span>}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={active ? "ok" : "med"}>{statusWord(detail.status) ?? (detail.status || "Unknown")}</StatusPill>
              {detail.outside || detail.notCreated || detail.channel === "linkedin" ? null : active ? <Button variant="outline" size="sm" disabled={setStatus.isPending} onClick={() => setPausing(true)}>Pause</Button> : detail.pauseOnly || !canResume(detail.status) ? null : <Button variant="outline" size="sm" disabled={setStatus.isPending || canSpend !== true} onClick={() => setStatus.mutate("active")}>Resume</Button>}
              {detail.channel === "linkedin" && <LinkedInStatusActions id={detail.id} name={detail.name} canSpend={canSpend} />}
              {detail.channel === "google" && !detail.pauseOnly && <GoogleRemoveCampaign id={detail.id} name={detail.current.name} canSpend={canSpend === true} removed={detail.status === "archived"} />}
              <Button asChild variant="ghost" size="sm"><a href={manager.url} target="_blank" rel="noreferrer noopener">Open in {manager.name} <ExternalLink className="size-3.5" aria-hidden /></a></Button>
            </div>
          }
        />
      </div>
      <TabsStrip label="Campaign sections" pinnedTitle={detail.name} tabs={tabs} activeKey={shown} />
      {detail.channel === "linkedin" && <LinkedInCampaignNotice id={detail.id} />}
      {detail.pauseOnly && <p role="note" className="rounded-lg border bg-card px-4 py-2.5 text-sm text-muted-foreground" data-slot="pause-only-note">{detail.notCreated ? "Not created in Google yet: Google never confirmed this campaign, so there is nothing to pause." : `Peakhour has no ad account on file for this campaign, so it can only be paused here. To change it, use ${manager.name}.`}</p>}

      {n > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">
          <b>{n} {n === 1 ? "change" : "changes"} not saved yet.</b>
          {restarts && <span>One of them can restart the channel&rsquo;s learning for about a week.</span>}
          <span className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => { setChanges({}); setExtras({}); setAdSetEdits({}); gt.discard(); }}>Discard</Button>
          <Button size="sm" disabled={blockedRaise || review.isPending || adReview.problem !== null} onClick={() => (gt.problem ? toast.error(gt.problem) : review.mutate())}>Review and save</Button>
          {blockedRaise && <span className="w-full text-micro">Changing a running campaign needs the owner or an admin.</span>}
          {adReview.problem && <span role="alert" className="w-full text-micro text-destructive">{adReview.problem}</span>}
        </div>
      )}

      {shown === "overview" && <><Overview detail={detail} money={money} plan={fromPlan} />{detail.channel === "linkedin" && <LinkedInOverviewExtras id={detail.id} />}</>}
      {shown === "settings" && detail.channel === "linkedin" && <LinkedInAudienceCard id={detail.id} canChange={canSpend === true} />}
      {shown === "settings" && !detail.pauseOnly && <SettingsTab gt={gt} canSpend={canSpend === true} adSetEdits={adSetEdits} setAdSetEdits={setAdSetEdits} audience={audienceBase} detail={detail} changes={changes} setChanges={setChanges} extras={extras} setExtras={setExtras} apiKeys={apiKeys} writableFields={writableFields} plan={fromPlan} money={money} manager={manager.name} managerUrl={manager.url} />}
      {shown === "ads" && detail.channel === "meta" && <MetaAdsTab detail={detail} canSpend={canSpend} onChanged={refetch} />}
      {shown === "ads" && detail.channel === "google" && !detail.pauseOnly && <GoogleAdsTab detail={detail} canSpend={canSpend === true} manager={manager.name} managerUrl={manager.url} onChanged={refetch} />}
      {shown === "ads" && detail.channel !== "meta" && detail.channel !== "google" && <AdsTab detail={detail} manager={manager.name} managerUrl={manager.url} canSpend={canSpend === true} refetch={refetch} />}
      {shown === "changes" && <ChangesTab syncFailed={nativeSync.failed} onRetrySync={nativeSync.retry} detail={detail} money={money} manager={manager.name} canUndo={canSpend === true} plan={fromPlan} zone={zone} zoneRead={zoneRead} noBusiness={noBusiness} onRetryBusiness={() => void auth?.refreshUser?.()} />}

      <ConfirmAction
        open={reviewing}
        onOpenChange={(o) => { setReviewing(o); if (!o) setPreview(null); }}
        title={`Save ${n} ${n === 1 ? "change" : "changes"}?`}
        what={whatLines}
        where={`${spec?.label ?? manager.name}, in ${manager.name}`}
        stops={detail.current.endDate ? `Runs until ${detail.current.endDate}` : "Runs until you stop it"}
        cost={raise.raises ? (extra === null ? "A higher daily budget with no end date" : `Up to ${money(extra)} more ad spend`) : gt.count > 0 ? "No change to the budget; targeting changes can change what it spends it on" : "No increase in ad spend"}
        confirmLabel="Save changes"
        cancelLabel="Keep editing"
        pending={save.isPending}
        onConfirm={() => save.mutate()}
      />
      <ConfirmAction
        open={pausing}
        onOpenChange={setPausing}
        title="Pause this campaign?"
        what="Its ads stop showing and stop spending. Nothing is deleted."
        where={`${spec?.label ?? manager.name}, in ${manager.name}`}
        stops="Until you resume it"
        cost="Pausing costs nothing"
        confirmLabel="Pause campaign"
        cancelLabel="Not now"
        onConfirm={() => setStatus.mutate("paused")}
      />
    </PageShell>
  );
}

/**
 * Overview: the figures the api holds for this campaign, on EVERY channel (`ana_performance_snapshots`, read through the api, no platform call). A figure the api does not hold is
 * "Not available" with the reason, never zero. Meta keeps its live insights as a second source when the api holds no day yet. The newest day held is named, not the time of the read.
 */
function Overview({ detail, money, plan }: { detail: CampaignDetail; money: (n: number) => string; plan?: CampaignPlan }) {
  const w = useWindow();
  const held = useQuery({
    queryKey: ["growth-campaign-performance", detail.channel, detail.id, w.from, w.to],
    retry: false,
    staleTime: 60_000,
    queryFn: () => campaignPerformanceApi.read(detail.channel, detail.id, w.from, w.to),
  });
  const t = held.data?.totals;
  // 404: Peakhour holds no days for it (a campaign it did not make). That is not an error of the read.
  const notHeld = held.error instanceof ApiError && held.error.status === 404;
  const failed = held.isError && !notHeld;
  const live = useQuery({
    queryKey: ["growth-campaign-insights", detail.channel, detail.id, w.from, w.to],
    // Meta's own read also answers reach and frequency, which the held days do not carry.
    enabled: detail.channel === "meta" && !held.isPending,
    // One read per window: it is not asked again while nothing has changed.
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => metaAdsApi.insights([detail.id], w.from, w.to),
  });
  const m = live.data?.[0];
  // X: its own figures for the window, read live (spend, impressions, clicks when Peakhour holds none, and the two engagement tiles).
  const xRead = useXAnalytics(detail.channel, detail.account, detail.id, w.from, w.to);
  const xl = xRead.data ?? undefined;
  const spend = t?.spend ?? m?.spend ?? xl?.spend;
  const costPerResult = t?.costPerResult ?? (m?.spend !== undefined && m.results ? m.spend / m.results : undefined);
  const frequency = m?.impressions !== undefined && m.reach ? m.impressions / m.reach : undefined;
  const impressions = t?.impressions ?? m?.impressions ?? xl?.impressions;
  const clicks = t?.clicks ?? m?.clicks ?? xl?.clicks;
  const source = t ? `${CHANNEL_WORDS[detail.channel]}, held by Peakhour${held.data?.asOf ? ` · up to ${held.data.asOf}` : ""}` : m ? "Meta, read just now" : xl ? "X, read just now" : undefined;
  const why = (what: string): string => (failed ? `${what} could not be read just now` : held.isPending ? "Loading" : notHeld ? `Peakhour holds no figures for this campaign` : `Peakhour holds no ${what.toLowerCase()} for this window yet`);
  // A result is whatever the channel counts for the campaign's objective (purchases, leads, link clicks): the tile says whose count it is, never a bare "leads" or "orders".
  const resultsSource = t ? `Counted by ${CHANNEL_WORDS[detail.channel]}${detail.objective ? ` for ${detail.objective.toLowerCase()}` : ""}` : m ? "Counted by Meta, read just now" : undefined;
  const cur = held.data?.currency ?? detail.currency;
  const fmt = cur && cur !== detail.currency ? moneyIn(cur) : money;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">{source && <span className="mr-auto text-micro text-muted-foreground" data-slot="overview-source">{source}</span>}<WindowPicker /></div>
      <TileGrid>
        <Tile label="Ad spend" value={spend !== undefined ? fmt(spend) : undefined} na={spend === undefined ? why("Spend") : undefined} source={w.label} />
        <Tile label="Impressions" value={impressions === undefined ? undefined : fmtNum(impressions)} na={impressions === undefined ? why("Impressions") : undefined} />
        <Tile label="Clicks" value={clicks === undefined ? undefined : fmtNum(clicks)} na={clicks === undefined ? why("Clicks") : undefined} />
        <Tile label="Click rate" value={t?.ctr !== undefined ? `${(t.ctr * 100).toFixed(2)}%` : m?.ctr !== undefined ? `${m.ctr.toFixed(2)}%` : undefined} na={t?.ctr === undefined && m?.ctr === undefined ? why("Click rate") : undefined} />
        <Tile label="Cost per click" value={t?.cpc !== undefined ? fmt(t.cpc) : m?.cpc !== undefined ? fmt(m.cpc) : undefined} na={t?.cpc === undefined && m?.cpc === undefined ? why("Cost per click") : undefined} />
        <Tile label="Results" value={t?.conversions !== undefined ? fmtNum(t.conversions) : m?.results === undefined ? undefined : fmtNum(m.results)} na={t?.conversions === undefined && m?.results === undefined ? (t ? `${CHANNEL_WORDS[detail.channel]} does not report results for this campaign` : why("Results")) : undefined}  source={resultsSource}/>
        <Tile label="Cost per result" value={costPerResult !== undefined ? fmt(costPerResult) : undefined} na={costPerResult === undefined ? (t || m ? "Needs results to work out" : why("Cost per result")) : undefined}  source={resultsSource}/>
        {detail.channel === "meta" && <Tile label="Reach" value={m?.reach === undefined ? undefined : fmtNum(m.reach)} na={m?.reach === undefined ? (live.isPending ? "Loading" : live.isError ? "Reach could not be read just now" : "Meta did not report reach for this window") : undefined} source="Meta, read just now" />}
        {detail.channel === "meta" && <Tile label="Frequency" value={frequency !== undefined ? frequency.toFixed(2) : undefined} na={frequency === undefined ? (live.isPending ? "Loading" : "Needs reach to work out") : undefined} source="Impressions per person reached" />}
        {detail.channel === "x" && <XEngagementTiles read={xRead} money={fmt} windowLabel={w.label} />}
        <Tile label="Budget" value={detail.budgetOnAdSets ? adSetsBudgetWords(detail.adSets ?? [], money) : detail.current.dailyBudget !== undefined ? `${money(detail.current.dailyBudget)} a day` : detail.current.lifetimeBudget !== undefined ? `${money(detail.current.lifetimeBudget)} in all` : undefined} na={!detail.budgetOnAdSets && detail.current.dailyBudget === undefined && detail.current.lifetimeBudget === undefined ? "The channel reported no budget" : undefined} />
      </TileGrid>
      {failed && <ErrorState what="this campaign's results" onRetry={() => void held.refetch()} />}
      {plan?.result && <PlanResultCard result={plan.result} money={money} />}
    </div>
  );
}

/** What a channel's own ad status says, in plain words: a review state when the word is one, else the status itself. */
function adStatusWords(status: string): string {
  const review = reviewWords(status);
  const k = status.toLowerCase();
  if (k === "active" || k === "enabled") return "Running";
  return review ? review.replace(/^Approved and ready to show$/, "Running") : k.charAt(0).toUpperCase() + k.slice(1);
}

/**
 * Ads: every ad the campaign holds with its own status in plain words, and the ad actions the channel has. Meta: pause or resume one ad, and its own figures
 * (`insightsByLevel`). Google: pause or resume one ad. The other channels list their ads read-only and say where to change them. Pausing is open to an editor, admin or owner; resuming spends, so
 * only the owner or an admin (the api decides too). Text, picture and button are changed in the channel's own manager.
 */
function AdsTab({ detail, manager, managerUrl, canSpend, refetch }: { detail: CampaignDetail; manager: string; managerUrl: string; canSpend: boolean; refetch: () => void }) {
  const qc = useQueryClient();
  const canPause = useCanPause();
  const [asking, setAsking] = React.useState<{ id: string; name: string } | null>(null);
  // Meta has its own Ads tab (MetaAdsTab); this one reads every other channel, and Google can pause or resume an ad.
  const canAct = detail.channel === "google" || detail.channel === "tiktok";
  const set = useMutation({
    mutationFn: async (v: { id: string; to: "active" | "paused" }) => {
      if (detail.channel === "google") await googleAdsApi.setAdStatus(detail.id, v.id, v.to === "active" ? "ENABLED" : "PAUSED");
      if (detail.channel === "tiktok") await tiktokAdsApi.setAdStatus(detail.id, v.id, v.to === "active" ? "ACTIVE" : "PAUSED");
    },
    onSuccess: (_d, v) => { toast.success(v.to === "paused" ? "Ad paused." : "Ad resumed."); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); },
    onError: (e) => { refreshAfterPausedMeanwhile(qc, e); toast.error(e instanceof Error ? e.message : "The ad did not change."); },
  });
  // A channel this page did not ask for its ads says so, in place of "reported no ads".
  if (detail.adsListed === false) return <EmptyState title="Ads are not listed here" text={`Peakhour does not read this campaign's ads from ${manager} yet. Open ${manager} to see and change them.`} action={<Button asChild size="sm" variant="outline"><a href={managerUrl} target="_blank" rel="noreferrer noopener">Open {manager}</a></Button>} />;
  if (detail.ads.length === 0) return <EmptyState title="No ads listed" text={`${manager} reported no ads for this campaign.`} />;
  return (
    <section className="space-y-2 rounded-lg border bg-card p-4">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Ads</h2><span className="text-micro text-muted-foreground">{canAct ? "pause or resume one ad" : `read here, changed in ${manager}`}</span><span className="flex-1" /><WindowPicker /></header>
      <ul className="divide-y rounded-lg border">
        {detail.ads.map((a) => {
          const running = a.status === "active" || a.status === "enabled";
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm" data-ad-id={a.id}>
              <b className="min-w-0 flex-1 truncate font-medium">{a.name}</b>
              {a.statusUnknown ? <span className="text-micro text-muted-foreground">Status is shown in {manager}</span> : <StatusPill tone={running ? "ok" : "med"}>{adStatusWords(a.status)}</StatusPill>}
              {canAct && (running ? (
                <SdkButton aria-label={`${AGENT_CHANNEL[detail.channel]} pause ad ${a.name}`} className={SMALL_BTN_CLS} disabled={canPause === false || set.isPending} onClick={() => set.mutate({ id: a.id, to: "paused" })}>Pause</SdkButton>
              ) : (
                <SdkButton aria-label={`${AGENT_CHANNEL[detail.channel]} resume ad ${a.name}`} className={SMALL_BTN_CLS} data-agent-confirm={`Resume the ad ${a.name}: it starts showing and spending again`} disabled={set.isPending || !canSpend} onClick={() => setAsking({ id: a.id, name: a.name })}>Resume</SdkButton>
              ))}
            </li>
          );
        })}
      </ul>
      {detail.adsMore && <p data-slot="ads-more" className="text-micro text-muted-foreground">Showing the first 100 ads. See the rest in {manager}.</p>}
      {detail.channel === "linkedin" && <p data-slot="linkedin-no-ad-pause" className="text-micro text-muted-foreground">Pausing or resuming one ad is not available yet for LinkedIn. Pause the whole campaign to stop them, or change one in {manager}.</p>}
      {detail.channel === "x" && <p data-slot="x-no-ad-pause" className="text-micro text-muted-foreground">X pauses ads by the group they sit in, not one by one, so there is no pause for a single ad here. Pause the whole campaign to stop them, or remove one in {manager}.</p>}
      {canAct && !canSpend && <p className="text-micro text-muted-foreground">Resuming an ad spends, so it needs the owner or an admin.</p>}
      {canAct && canPause === false && <p data-slot="role-note" className="text-micro text-muted-foreground">{VIEWER_PAUSE_NOTE}</p>}
      <p className="text-sm text-muted-foreground">Ad text, button, link and enhancements are changed in {manager}. <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">Open {manager}</a> · <Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link> holds the ads Peakhour wrote.</p>
      <ConfirmAction
        open={asking !== null}
        onOpenChange={(o) => { if (!o) setAsking(null); }}
        title={`Resume ${asking?.name ?? "this ad"}?`}
        what="The ad starts showing and spending again, inside the campaign's budget."
        where={`${CHANNEL_WORDS[detail.channel]}, in ${manager}`}
        stops="Until you pause it"
        cost="It spends from the campaign's own budget; no extra spend is added"
        confirmLabel="Resume ad"
        cancelLabel="Not now"
        onConfirm={() => { if (asking) set.mutate({ id: asking.id, to: "active" }); setAsking(null); }}
      />
    </section>
  );
}

function SettingsTab({ gt, canSpend, adSetEdits, setAdSetEdits, detail, changes, setChanges, extras, setExtras, apiKeys, writableFields, plan, money, manager, managerUrl, audience }: { gt: GoogleTargetingEdit; canSpend: boolean; adSetEdits: AdSetEdits; setAdSetEdits: React.Dispatch<React.SetStateAction<AdSetEdits>>; audience: { rows: Record<string, SettingValue>; known: boolean }; detail: CampaignDetail; changes: CampaignChanges; setChanges: React.Dispatch<React.SetStateAction<CampaignChanges>>; extras: ExtraChanges; setExtras: React.Dispatch<React.SetStateAction<ExtraChanges>>; apiKeys: readonly string[] | undefined; writableFields: ReadonlyArray<keyof CampaignChanges>; plan: CampaignPlan | undefined; money: (n: number) => string; manager: string; managerUrl: string }) {
  const { spec: specMap, isPending, isError, refetch } = useChannelSettingsSpec();
  const spec = specMap[detail.channel];
  const [open, setOpen] = React.useState<string | null>(null);
  const set = (f: keyof CampaignChanges, v: unknown) => setChanges((c) => ({ ...c, [f]: v as never }));
  const manyAdSets = detail.channel === "meta" && (detail.adSets?.length ?? 0) > 1;

  const renderRow = (r: SettingRow) => {
    const fields = fieldsForRow(detail.channel, r, detail.current, writableFields);
    const locked = r.flags.includes("locked");
    // A row the api lets a running campaign write, with no live editor of this page's own: its spec editor, from the value the plan started it with.
    // Google's locations and keywords rows are edited together in the Targeting card below, not through a row editor.
    const inTargetingCard = detail.channel === "google" && r.liveKeys?.includes("targeting") === true;
    const extraKey = fields.length === 0 && !locked && !inTargetingCard ? extraKeyFor(r, apiKeys) : undefined;
    const editing = open === r.key;
    // With more than one ad set, a setting written on an ad set (bid, minimum return, placements, audience...) is held under each "Ad set · name", never for all.
    const onEachAdSet = extraKey !== undefined && manyAdSets && AD_SET_LEVEL_EXTRAS.has(extraKey);
    // Instagram and Facebook with its ad sets listed: dates, countries and ages (and a budget that lives on the ad sets) are the ad sets' own, edited under "Ad set · name".
    const perAdSet = detail.channel === "meta" && (detail.adSets?.length ?? 0) > 0 && (r.liveKeys ?? []).some((k) => ["startDate", "endDate", "countries", "ageMin", "ageMax"].includes(k) || (detail.budgetOnAdSets === true && (k === "dailyBudget" || k === "lifetimeBudget")));
    const changed = (extraKey !== undefined && extras[storeKeyOf(r, extraKey)] !== undefined) || fields.some((f) => changes[f] !== undefined && JSON.stringify(changes[f]) !== JSON.stringify(detail.current[f as keyof typeof detail.current]));
    return (
      <div key={r.key} className={cn("grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_auto]", changed && "bg-brand-soft/60")}>
        <span className="text-muted-foreground">{r.label}</span>
        <span className="min-w-0 space-y-0.5">
          {fields.length > 0 && !locked ? (
            <>
              <b className="block font-medium">{fields.map((f) => fieldText(f, changes[f] !== undefined ? changes[f] : detail.current[f as keyof typeof detail.current], money)).join(" · ")}</b>
              {editing && <span className="flex flex-wrap items-start gap-2 pt-1">{fields.map((f) => <LiveFieldEditor key={f} options={r.options} bounds={r.bounds} channel={detail.channel} field={f} value={changes[f] !== undefined ? changes[f] : detail.current[f as keyof typeof detail.current]} clearableEnd={detail.channel !== "meta"} onChange={(v) => set(f, v)} />)}<SdkButton aria-label={`${AGENT_CHANNEL[detail.channel]} done with ${r.label.toLowerCase()}`} className={SMALL_BTN_CLS} onClick={() => setOpen(null)}>Done</SdkButton></span>}
              {changed && <span className="block text-micro text-muted-foreground">Was {fields.map((f) => fieldText(f, detail.current[f as keyof typeof detail.current], money)).join(" · ")}</span>}
            </>
          ) : onEachAdSet ? (
            <span className="block text-muted-foreground">Set on each ad set. Change it under &ldquo;Ad set&rdquo; below.</span>
          ) : extraKey ? (
            <ExtraRow row={r} channel={detail.channel} campaignId={detail.id} apiKey={extraKey} audience={audience} plan={plan} currency={detail.currency} money={money} extras={extras} setExtras={setExtras} />
          ) : inTargetingCard ? (
            <><b className="block font-medium">{r.startText}</b><span className="block text-muted-foreground">Change it under Targeting below.</span></>
          ) : r.availability === "not_offered" || r.availability === "read_only" ? (
            <><b className="block font-medium">{r.startText}</b><SettingEditor row={r} channel={detail.channel} value={undefined} onChange={() => undefined} /></>
          ) : locked ? (
            <span className="block text-muted-foreground">{lockedWayOut()}</span>
          ) : perAdSet ? (
            <span className="block text-muted-foreground">Set on each ad set. Change it under &ldquo;Ad set&rdquo; below.</span>
          ) : (
            <span className="block text-muted-foreground">Set in {manager}. <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">Change in {manager}</a></span>
          )}
        </span>
        <span className="flex flex-wrap items-start gap-1.5 sm:justify-end">
          {r.flags.filter((f) => f !== "check").map((f) => <StatusPill key={f} tone={FLAG_WORDS[f].tone}>{FLAG_WORDS[f].editText}</StatusPill>)}
          {fields.length > 0 && !editing && !locked && <SdkButton aria-label={`${AGENT_CHANNEL[detail.channel]} change ${r.label.toLowerCase()}`} className={SMALL_BTN_CLS} onClick={() => setOpen(r.key)}>Change</SdkButton>}
          {changed && <SdkButton aria-label={`${AGENT_CHANNEL[detail.channel]} undo ${r.label.toLowerCase()}`} className="text-sm underline" onClick={() => setChanges((c) => { const next = { ...c }; for (const f of fields) delete next[f]; return next; })}>Undo</SdkButton>}
        </span>
      </div>
    );
  };

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Settings</h2><span className="text-micro text-muted-foreground">every setting {spec?.label ?? "the channel"} offers · grey ones are locked after start</span></header>
      {detail.outside && <p data-slot="outside-readonly" className="text-sm text-muted-foreground">Made outside Peakhour, so it is read-only here. Change it in <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">{manager}</a>.</p>}
      {detail.budgetOnAdSets && <p data-slot="budget-on-ad-sets" className="text-sm text-muted-foreground">This campaign&rsquo;s budget is set on its ad sets. Change an ad set&rsquo;s budget under &ldquo;Ad set&rdquo; below.</p>}
      {!detail.outside && writableFields.length === 0 && <p className="text-sm text-muted-foreground">Peakhour can pause or resume this campaign. Every other setting is changed in <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">{manager}</a>.</p>}
      {writableFields.includes("name") && (
        <div className="divide-y rounded-lg border">
          <div className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
            <span className="text-muted-foreground">Name</span>
            <LiveFieldEditor channel={detail.channel} field="name" value={changes.name ?? detail.current.name} onChange={(v) => set("name", v)} />
          </div>
        </div>
      )}
      {isPending && <LoadingState shape="list" label="Loading the settings" />}
      {isError && <ErrorState what="the channel settings" onRetry={refetch} />}
      {spec && <SpecChecked spec={spec} />}
      {spec && groupedRows(spec).map((g) => (
        <div key={g.title} className="space-y-1">
          <h3 className="font-display text-sm font-semibold">{g.title}</h3>
          <div className="divide-y rounded-lg border">{g.rows.map(renderRow)}</div>
        </div>
      ))}
      {detail.channel === "google" && <GoogleBiddingHistory detail={detail} />}
      {detail.channel === "google" && <GoogleTargetingSection gt={gt} campaignId={detail.id} adAccountId={detail.adAccountId} canSpend={canSpend} />}
      {detail.channel === "meta" && (
        <MetaAdSetSettings
          detail={detail} edits={adSetEdits} setEdits={setAdSetEdits} money={money}
          extraRows={manyAdSets && spec ? (adSet) => groupedRows(spec).flatMap((g) => g.rows).flatMap((r) => {
            const key = fieldsForRow(detail.channel, r, detail.current, writableFields).length === 0 && !r.flags.includes("locked") ? extraKeyFor(r, apiKeys) : undefined;
            return key && AD_SET_LEVEL_EXTRAS.has(key) ? [{ row: r, key }] : [];
          }).map(({ row, key }) => (
            <div key={row.key} className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
              <span className="text-muted-foreground">{row.label}</span>
              <span className="min-w-0 space-y-0.5"><ExtraRow row={row} channel={detail.channel} campaignId={detail.id} apiKey={key} audience={audience} plan={plan} currency={detail.currency} money={money} extras={extras} setExtras={setExtras} adSet={adSet} /></span>
            </div>
          )) : undefined}
        />
      )}
    </section>
  );
}

/**
 * One setting edited through its spec row's own editor (the api lists its key as writable now; the page has no live editor of its own for it). The channel's routes do not
 * answer a setting's live value here, so the value shown is the one the plan started it with ("as started"); a campaign not made from a plan has none, and says so. What is sent
 * carries that value as "what it was", or null, so the change is logged and a clear refusal comes from the api when it cannot be undone.
 */
/** The changes list: answered from the database at once (the api never waits on a platform here); every reader shares one entry. */
export function changesQuery(channel: SettingsChannelKey, id: string) {
  return { queryKey: ["growth-campaign-changes", channel, id], retry: false, staleTime: 15_000, queryFn: () => campaignEditApi.changes(channel, id) } as const;
}

/** The channels whose own manager Peakhour checks for changes made there (the others have no such values to read). */
const SYNCED = new Set<string>(["meta", "google"]);
/** The manager's name in "Couldn't check ... for changes": the app, never "Meta" alone. */
export const SYNC_NAME: Record<string, string> = { meta: "Facebook Ads Manager", google: "Google Ads" };

/**
 * ★CHANGES MADE IN THE CHANNEL'S OWN MANAGER: asked for once when the page opens (and again on Retry), in the background. When it answers the changes list is read again. A check that could not be made
 * ("unreadable", a request that failed, or no ad account for Facebook) is said on the Changes tab; it is never shown as "no changes".
 */
/** The quiet line for a check that could not be made: never "no changes". */
export function SyncFailedLine({ channel, manager, onRetry }: { channel: string; manager: string; onRetry?: () => void }) {
  return <p className="text-xs text-muted-foreground" data-slot="sync-failed" role="status">Couldn&rsquo;t check {SYNC_NAME[channel] ?? manager} for changes · <button type="button" className="underline" onClick={onRetry}>Retry</button></p>;
}

/** ★A "busy" ANSWER IS NOT A CHECK (review round, 2026-12-23): the page opened while a save held the campaign, so nothing was read. Ask once more after a few seconds; still busy is said as a failed check. */
export const BUSY_RETRY_MS = 3000;
export function useNativeSync(detail: CampaignDetail, opts: { busyRetryMs?: number } = {}) {
  const qc = useQueryClient();
  const busyRetryMs = opts.busyRetryMs ?? BUSY_RETRY_MS;
  const m = useMutation({
    mutationFn: async () => {
      const first = await campaignEditApi.sync(detail.channel, detail.id, detail.account);
      if (first.outcome !== "busy") return first;
      await new Promise((r) => setTimeout(r, busyRetryMs));
      return campaignEditApi.sync(detail.channel, detail.id, detail.account);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["growth-campaign-changes", detail.channel, detail.id] }),
  });
  const fired = React.useRef("");
  const key = `${detail.channel}:${detail.id}:${detail.account ?? ""}`;
  const { mutate } = m;
  React.useEffect(() => {
    if (!SYNCED.has(detail.channel) || fired.current === key) return;
    fired.current = key;
    mutate();
  }, [key, detail.channel, mutate]);
  const failed = SYNCED.has(detail.channel) && !m.isPending && (m.isError || (m.isSuccess && (m.data?.outcome === "unreadable" || m.data?.outcome === "busy")));
  return { failed, retry: () => m.mutate() };
}

function ExtraRow({ row, channel, campaignId, apiKey, audience, plan, currency, money, extras, setExtras, adSet }: { adSet?: { id: string; name: string }; audience: { rows: Record<string, SettingValue>; known: boolean }; row: SettingRow; channel: SettingsChannelKey; campaignId: string; apiKey: string; plan: CampaignPlan | undefined; currency: string | undefined; money: (n: number) => string; extras: ExtraChanges; setExtras: React.Dispatch<React.SetStateAction<ExtraChanges>> }) {
  const [editing, setEditing] = React.useState(false);
  const plannedAt = plan ? ownValue(plan, channel, row) : undefined;
  // "What it was" is the newest change saved for this setting (the same changes list the Changes tab reads, one cache), and only without one the value the plan started it with.
  const log = useQuery(changesQuery(channel, campaignId));
  // For one ad set, only the changes made on that ad set say what it was.
  const logged = (log.data?.entries ?? []).filter((e) => !e.undone && (adSet ? e.adSetId === adSet.id : true)).map((e) => e.changes.find((c) => c.setting === apiKey)).find((c) => c !== undefined);
  // A LinkedIn audience row is one part of the campaign's single `targeting`: its value is read out of the audience the campaign holds, and "not set" is the row's own words.
  const inTargeting = apiKey === "targeting";
  const storeKey = adSet ? adSetExtraKey(adSet.id, storeKeyOf(row, apiKey)) : storeKeyOf(row, apiKey);
  const started: SettingValue | null | undefined = inTargeting ? (audience.known ? (audience.rows[row.key] ?? null) : undefined) : logged ? ((logged.to ?? null) as SettingValue | null) : plannedAt;
  const pending = extras[storeKey];
  const shown = pending ? pending.to : started;
  const asText = (v: SettingValue | null | undefined) => (v === undefined ? "Not recorded here" : v === null ? (inTargeting ? row.startText : "Not recorded here") : settingValueText(row, v, money));
  const change = (to: SettingValue | undefined) => {
    setExtras((e) => {
      const next = { ...e };
      if (to === undefined || JSON.stringify(to) === JSON.stringify(started ?? null)) delete next[storeKey];
      else next[storeKey] = { to, from: started ?? null, label: adSet ? `Ad set ${adSet.name}, ${row.label.toLowerCase()}` : row.label, fromText: asText(started), toText: asText(to), learn: row.flags.includes("learn") };
      return next;
    });
  };
  return (
    <>
      <b className="block font-medium">{asText(shown)}</b>
      {pending && <span className="block text-micro text-muted-foreground">Was {pending.fromText}</span>}
      {!pending && started === undefined && <span className="block text-micro text-muted-foreground">The channel does not report this one back, and this campaign was not started from a plan Peakhour holds.</span>}
      {!pending && started !== undefined && <span className="block text-micro text-muted-foreground">{logged ? "As last changed" : "As started"}</span>}
      {editing && (
        <span className="block space-y-2 pt-1">
          <SettingEditor row={row} channel={channel} value={shown ?? undefined} currency={currency} onChange={(v) => change(v)} onClear={() => change(undefined)} />
          <SdkButton aria-label={`${AGENT_CHANNEL[channel]} done with ${row.label.toLowerCase()}`} className={SMALL_BTN_CLS} onClick={() => setEditing(false)}>Done</SdkButton>
        </span>
      )}
      {!editing && (
        <span className="flex flex-wrap gap-2 pt-0.5">
          <SdkButton aria-label={`${AGENT_CHANNEL[channel]} change ${row.label.toLowerCase()}`} className={SMALL_BTN_CLS} onClick={() => setEditing(true)}>Change</SdkButton>
          {pending && <SdkButton aria-label={`${AGENT_CHANNEL[channel]} undo ${row.label.toLowerCase()}`} className="text-sm underline" onClick={() => change(undefined)}>Undo</SdkButton>}
        </span>
      )}
    </>
  );
}

/** One logged Google targeting change, in words: what was added and taken out, and (for a keyword taken out) what an undo can and cannot put back. */
function TargetingEntry({ change }: { change: { from?: unknown; to?: unknown } }) {
  const w = targetingEntryWords(change.from, change.to);
  return (
    <li data-slot="targeting-entry">
      Targeting:
      <ul className="ml-4 list-disc">{w.lines.length === 0 ? <li>No visible difference</li> : w.lines.map((l) => <li key={l}>{l}</li>)}</ul>
      {(w.takesOutKeyword || w.addedKeyword) && <span className="block text-micro">If undone: {undoKeywordWords(change.from, change.to)}</span>}
    </li>
  );
}

/** The honest words for undoing a targeting edit: keywords it added are removed in Google for good (their history with them), keywords it took out come back as new ones. */
function undoKeywordWords(from: unknown, to: unknown): string {
  const w = targetingEntryWords(from, to);
  return [
    w.addedKeyword ? "Keywords this edit added are removed in Google Ads for good, with their history." : "",
    w.takesOutKeyword ? "Keywords this edit took out come back as new keywords: their history stays with the removed ones." : "",
  ].filter(Boolean).join(" ");
}

function ChangesTab({ syncFailed, onRetrySync, detail, money, manager, canUndo, plan, zone, zoneRead, noBusiness, onRetryBusiness }: { syncFailed?: boolean; onRetrySync?: () => void; detail: CampaignDetail; money: (n: number) => string; manager: string; canUndo: boolean; plan: CampaignPlan | undefined; zone: string | undefined; zoneRead?: CampaignZone; noBusiness?: boolean; onRetryBusiness?: () => void }) {
  const qc = useQueryClient();
  // ★The ads another business read are never this one's: the cache scan for an ad's name is scoped to this business (2026-12-23 review round 16).
  const businessId = useOptionalAuth()?.business?._id ?? "none";
  const q = useQuery(changesQuery(detail.channel, detail.id));
  const [undoing, setUndoing] = React.useState<ChangeEntry | null>(null);
  const undo = useMutation({
    mutationFn: (e: ChangeEntry) => campaignEditApi.undo(detail.channel, detail.id, e.id),
    onSuccess: () => { toast.success("Change undone."); setUndoing(null); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); },
    onError: (e) => { toast.error(refusalOf(e, "That change was not undone. Nothing changed.").message); setUndoing(null); },
  });
  // Times are the business's own: until its zone is known there is nothing true to show, so the list keeps loading (no blank times, no "Can be undone until .").
  // A failed read comes first: it is never hidden behind the wait for the zone.
  if (q.isError) return <ErrorState what="the changes" reason={q.error instanceof Error ? q.error.message : undefined} onRetry={() => void q.refetch()} />;
  if (zone === undefined && noBusiness) return <ErrorState what="the changes" reason="No business is selected, so their times cannot be dated." onRetry={() => onRetryBusiness?.()} />;
  // ★NEVER A DAY IN A STAND-IN ZONE (2026-12-23, owner decision, review round 14): a zone read that failed is an error with a retry, and a business with no zone is asked to pick one.
  if (zone === undefined && zoneRead?.status === "failed") return <ErrorState what="the business time zone" reason="The changes are dated in your business time zone, which could not be read." onRetry={() => zoneRead.retry()} />;
  if (zone === undefined && zoneRead?.status === "unset") return <section className="space-y-2 rounded-lg border bg-card p-4" data-slot="zone-unset"><h2 className="font-display text-base font-semibold">Pick your business time zone</h2><p className="text-sm text-muted-foreground">The changes are dated in your business time zone, and none is set yet. <Link className="underline" href="/dashboard/settings">Pick it in Settings</Link>.</p></section>;
  if (q.isPending || zone === undefined) return <LoadingState shape="list" label="Loading the changes" />;
  const list = q.data.entries;
  // The business's own day and hour, never the browser's.
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: zone });
  // An ad the channel listed with no name comes back as the placeholder "Ad": that is not a name. The api sends the name on each row (subject.name); the ads this page has read (the list, and the ads of any ad set that was opened) are only a fallback.
  const adName = (id: string) => {
    const a = detail.ads.find((x) => x.id === id);
    if (a && !a.unnamed) return a.name;
    return adNameFromCache(qc, businessId, id);
  };
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Changes</h2><span className="text-micro text-muted-foreground">who changed what, newest first · a change you made can be undone for 24 hours</span></header>
      {syncFailed && <SyncFailedLine channel={detail.channel} manager={manager} onRetry={onRetrySync} />}
      {plan?.start && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm" data-slot="started-entry"><b>Started from the plan <Link className="underline" href={`/dashboard/growth/campaigns/${encodeURIComponent(plan.id)}/started`}>{plan.name}</Link></b> <span className="text-micro text-muted-foreground">{when(plan.start.at)} · {CHANNEL_WORDS[detail.channel]}</span></p>
      )}
      {list.length === 0 ? (
        <EmptyState title="No changes yet" text={`Changes saved here, and the ones Peakhour makes on its own, are listed. Changes made in ${manager} are not shown.`} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.map((e) => {
            const rows = e.kind === "action" ? actionRows(e, adName) : [];
            return (
            <li key={e.id} className="space-y-1 px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{e.source === "channel" ? `Changed in ${SYNC_NAME[detail.channel] ?? manager}: ${e.changes.map((c) => c.label.toLowerCase()).join(", ")}` : e.kind === "undo" ? `${whoOf(e)} undid a change` : e.kind === "action" ? `${whoOf(e)} ${(e.changes[0]?.label ?? "made a change").replace(/^./, (ch) => ch.toLowerCase())}` : `${whoOf(e)} changed ${e.changes.map((c) => c.label.toLowerCase()).join(", ")}${e.adSetId ? ` on ad set ${detail.adSets?.find((s) => s.id === e.adSetId)?.name ?? "(not listed here)"}` : ""}`}</b>
                <span className="text-micro text-muted-foreground">{when(e.at)}</span>
                {e.changes.some((c) => c.unconfirmed) && <StatusPill tone="med">Not confirmed</StatusPill>}
                {e.relearn && <StatusPill tone="learn">Restarts learning</StatusPill>}
                {e.partial && <StatusPill tone="med">Only part was saved</StatusPill>}
                {e.undone && <StatusPill tone="med">Undone</StatusPill>}
                <span className="flex-1" />
                {e.undoable && <Button size="sm" variant="outline" disabled={!canUndo || undo.isPending} onClick={() => setUndoing(e)}>Undo</Button>}
              </div>
              {rows.length > 0 && (
                <ul className="text-muted-foreground" data-slot="action-rows">
                  {rows.map((r, i) => <li key={`${i}-${r.label}`}>{r.label}: {r.value}</li>)}
                </ul>
              )}
              {e.kind !== "action" && <ul className="text-muted-foreground">
                {e.changes.map((c) => (c.setting === "targeting" && detail.channel === "google" ? <TargetingEntry key={c.setting} change={c} /> : <li key={c.setting}>{c.label}: {valueText(c.setting, c.from, money)} to {valueText(c.setting, c.to, money)}</li>))}
              </ul>}
              {e.undoable && e.undoExpiresAt && <span className="block text-micro text-muted-foreground">Can be undone until {when(e.undoExpiresAt)}.</span>}
            </li>
            );
          })}
        </ul>
      )}
      <ConfirmAction
        open={undoing !== null}
        onOpenChange={(o) => { if (!o) setUndoing(null); }}
        title="Undo this change?"
        what={undoing ? undoing.changes.map((c) => (c.setting === "targeting" && detail.channel === "google" ? `Targeting: back to how it was before, only while Google still holds what this edit left. ${undoKeywordWords(c.from, c.to)}` : `${c.label}: back to ${valueText(c.setting, c.from, money)}.`)).join(" ") : ""}
        where={`${manager}`}
        stops="Nothing else changes"
        cost="Undoing can change what the campaign spends; the channel decides"
        confirmLabel="Undo change"
        cancelLabel="Keep it"
        pending={undo.isPending}
        onConfirm={() => undoing && undo.mutate(undoing)}
      />
    </section>
  );
}
