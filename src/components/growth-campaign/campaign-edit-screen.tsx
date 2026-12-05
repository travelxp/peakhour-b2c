"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { useCanSpend } from "@/hooks/use-can-spend";
import { googleAdsApi } from "@/lib/api/google-ads";
import { linkedInAdsApi } from "@/lib/api/linkedin-ads";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { xAdsApi } from "@/lib/api/x-ads";
import { BIDDING_WORDS, campaignEditApi, refusalOf, valueText, whoOf, type ChangeEntry, type RelearnAnswer } from "@/lib/api/campaign-edit";
import { CHANNEL_SETTINGS_SPEC, FLAG_WORDS, lockedWayOut, type SettingRow } from "@/lib/channel-settings-spec";
import {
  AD_MANAGER, WRITABLE_FIELDS, budgetRaise, changeCount, changesToBody, effectiveChanges, extraSpend, fieldsForRow, mayRestartLearning, parseCampaignRef,
  type BiddingChoice, type CampaignChanges, type NetworkChoice,
} from "@/lib/campaign-edit";
import { cn } from "@/lib/utils";
import { BackLink } from "./ui-bits";
import { useCampaignDetail, type CampaignDetail } from "./use-campaign-detail";

function moneyIn(currency: string | undefined) {
  // Unknown currency: the number alone, never a guessed symbol.
  return (n: number) => new Intl.NumberFormat(undefined, currency ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 }).format(n);
}

const FIELD_LABEL: Record<keyof CampaignChanges, string> = { name: "Name", dailyBudget: "Daily budget", lifetimeBudget: "Total budget", endDate: "End date", startDate: "Start date", countries: "Countries", ageMin: "Youngest age", ageMax: "Oldest age", network: "Networks", bidding: "Bidding" };

function fieldText(f: keyof CampaignChanges, v: unknown, money: (n: number) => string): string {
  return valueText(f, v, money);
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
  const spec = CHANNEL_SETTINGS_SPEC[detail.channel];
  const manager = AD_MANAGER[detail.channel];
  const money = React.useMemo(() => moneyIn(detail.currency), [detail.currency]);
  const [changes, setChanges] = React.useState<CampaignChanges>({});
  const [reviewing, setReviewing] = React.useState(false);
  const [pausing, setPausing] = React.useState(false);
  const eff = effectiveChanges(changes, detail.current);
  const n = changeCount(changes, detail.current);
  const raise = budgetRaise(eff, detail.current);
  const extra = extraSpend(eff, detail.current, new Date());
  const restarts = mayRestartLearning(detail.channel, eff, detail.current);
  const active = detail.status === "active" || detail.status === "enabled";

  const body = changesToBody(eff, detail.current);
  const saveInput = (dryRun: boolean) => ({ changes: body, ...(detail.adSetId ? { adSetId: detail.adSetId } : {}), ...(detail.currency ? { currency: detail.currency } : {}), ...(dryRun ? { dryRun: true } : {}) });
  /** The api's answer to "does this restart learning?", read before the review opens (it writes nothing). */
  const [preview, setPreview] = React.useState<RelearnAnswer | null>(null);
  const review = useMutation({
    mutationFn: () => campaignEditApi.save(detail.channel, detail.id, saveInput(true)),
    onSuccess: (r) => { setPreview(r.relearn); setReviewing(true); },
    onError: (e) => toast.error(refusalOf(e, "We could not check those changes. Nothing changed.").message),
  });
  const save = useMutation({
    mutationFn: () => campaignEditApi.save(detail.channel, detail.id, saveInput(false)),
    onSuccess: () => { toast.success("Changes saved."); setChanges({}); setReviewing(false); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); },
    onError: (e) => {
      const r = refusalOf(e, "Those changes were not saved. Nothing changed.");
      toast.error(r.message);
      setReviewing(false);
      // Part of the batch may have landed: show the campaign as the channel now holds it.
      if (r.partial) { void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); refetch(); }
    },
  });

  const setStatus = useMutation({
    mutationFn: async (next: "active" | "paused") => {
      if (detail.channel === "meta") await metaAdsApi.setStatus("campaign", detail.id, next === "active" ? "ACTIVE" : "PAUSED");
      else if (detail.channel === "google") await googleAdsApi.setStatus(detail.id, next === "active" ? "ACTIVE" : "PAUSED");
      else if (detail.channel === "linkedin") await linkedInAdsApi.setStatus(detail.id, next);
      else if (detail.account) await xAdsApi.setCampaignStatus(detail.account, detail.id, next === "active" ? "ACTIVE" : "PAUSED");
    },
    onSuccess: (_d, next) => { toast.success(next === "paused" ? "Campaign paused." : "Campaign resumed."); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); refetch(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "The status did not change."),
  });

  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "settings", label: "Settings" },
    { key: "ads", label: "Ads", count: detail.ads.length },
    { key: "changes", label: "Changes" },
  ];
  // A settings write can raise spend, so the api lets only the owner or an admin save (and undo).
  const blockedRaise = canSpend !== true;
  const whatLines = [
    ...(Object.keys(eff) as Array<keyof CampaignChanges>).map((f) => `${FIELD_LABEL[f]}: ${fieldText(f, detail.current[f as keyof typeof detail.current], money)} to ${fieldText(f, eff[f], money)}.`),
    raise.raises ? (extra === null ? "The raise has no end date, so it keeps spending the higher amount until you stop it." : `Up to ${money(extra)} more ad spend before it ends.`) : "No increase in ad spend.",
    ...(preview?.will ? preview.reasons : restarts && !preview ? ["The channel will relearn for about a week; results may wobble."] : []),
  ].filter(Boolean).join(" ");

  return (
    <PageShell width="wide">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader
          title={detail.name}
          description={<span className="inline-flex flex-wrap items-center gap-1.5"><ChannelLogoStack channels={spec.logos} size={14} />{spec.label}{detail.objective ? ` · ${detail.objective}` : ""}{detail.spent !== undefined ? ` · ${money(detail.spent)} spent` : ""}{detail.current.endDate ? ` · ends ${detail.current.endDate}` : ""}</span>}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={active ? "ok" : "med"}>{active ? "Running" : detail.status.charAt(0).toUpperCase() + detail.status.slice(1)}</StatusPill>
              {active ? <Button variant="outline" size="sm" disabled={setStatus.isPending} onClick={() => setPausing(true)}>Pause</Button> : <Button variant="outline" size="sm" disabled={setStatus.isPending || canSpend !== true} onClick={() => setStatus.mutate("active")}>Resume</Button>}
              <Button asChild variant="ghost" size="sm"><a href={manager.url} target="_blank" rel="noreferrer noopener">Open in {manager.name} <ExternalLink className="size-3.5" aria-hidden /></a></Button>
            </div>
          }
        />
      </div>
      <TabsStrip label="Campaign sections" pinnedTitle={detail.name} tabs={tabs} />

      {n > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-brand-soft px-4 py-2.5 text-sm text-brand-ink">
          <b>{n} {n === 1 ? "change" : "changes"} not saved yet.</b>
          {restarts && <span>One of them can restart the channel&rsquo;s learning for about a week.</span>}
          <span className="flex-1" />
          <Button size="sm" variant="outline" onClick={() => setChanges({})}>Discard</Button>
          <Button size="sm" disabled={blockedRaise || review.isPending} onClick={() => review.mutate()}>Review and save</Button>
          {blockedRaise && <span className="w-full text-micro">Changing a running campaign needs the owner or an admin.</span>}
        </div>
      )}

      {tab === "overview" && <Overview detail={detail} money={money} />}
      {tab === "settings" && <SettingsTab detail={detail} changes={changes} setChanges={setChanges} money={money} manager={manager.name} managerUrl={manager.url} />}
      {tab === "ads" && (
        detail.ads.length === 0 ? <EmptyState title="No ads listed" text={`${manager.name} reported no ads for this campaign.`} /> : (
          <ul className="divide-y rounded-lg border bg-card">
            {detail.ads.map((a) => <li key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm"><b className="min-w-0 flex-1 truncate">{a.name}</b><StatusPill tone={a.status === "active" || a.status === "enabled" ? "ok" : "med"}>{a.status}</StatusPill></li>)}
            <li className="px-4 py-3 text-sm text-muted-foreground">Ad text, button, link and enhancements are changed in {manager.name}. <Link className="underline" href="/dashboard/growth/campaigns/creatives">Ad creatives</Link> holds the ads Peakhour wrote.</li>
          </ul>
        )
      )}
      {tab === "changes" && <ChangesTab detail={detail} money={money} manager={manager.name} canUndo={canSpend === true} />}

      <ConfirmAction
        open={reviewing}
        onOpenChange={(o) => { setReviewing(o); if (!o) setPreview(null); }}
        title={`Save ${n} ${n === 1 ? "change" : "changes"}?`}
        what={whatLines}
        where={`${spec.label}, in ${manager.name}`}
        stops={detail.current.endDate ? `Runs until ${detail.current.endDate}` : "Runs until you stop it"}
        cost={raise.raises ? (extra === null ? "A higher daily budget with no end date" : `Up to ${money(extra)} more ad spend`) : "No increase in ad spend"}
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
        where={`${spec.label}, in ${manager.name}`}
        stops="Until you resume it"
        cost="Pausing costs nothing"
        confirmLabel="Pause campaign"
        cancelLabel="Not now"
        onConfirm={() => setStatus.mutate("paused")}
      />
    </PageShell>
  );
}

function Overview({ detail, money }: { detail: CampaignDetail; money: (n: number) => string }) {
  const w = useWindow();
  const insights = useQuery({
    queryKey: ["growth-campaign-insights", detail.channel, detail.id, w.from, w.to],
    enabled: detail.channel === "meta",
    retry: false,
    queryFn: () => metaAdsApi.insights([detail.id], w.from, w.to),
  });
  const m = insights.data?.[0];
  const reason = (what: string) => (detail.channel === "meta" ? (insights.isError ? `${what} could not be read just now` : insights.isPending ? "Loading" : `Meta did not report ${what.toLowerCase()}`) : `${what} is not read for this channel yet`);
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><WindowPicker /></div>
      <TileGrid>
        <Tile label="Ad spend" value={m?.spend !== undefined ? money(m.spend) : undefined} na={m?.spend === undefined ? reason("Spend") : undefined} source={detail.channel === "meta" ? w.label : undefined} />
        <Tile label="Impressions" value={m?.impressions?.toLocaleString()} na={m?.impressions === undefined ? reason("Impressions") : undefined} />
        <Tile label="Clicks" value={m?.clicks?.toLocaleString()} na={m?.clicks === undefined ? reason("Clicks") : undefined} />
        <Tile label="Budget" value={detail.current.dailyBudget !== undefined ? `${money(detail.current.dailyBudget)} a day` : detail.current.lifetimeBudget !== undefined ? `${money(detail.current.lifetimeBudget)} in all` : undefined} na={detail.current.dailyBudget === undefined && detail.current.lifetimeBudget === undefined ? "The channel reported no budget" : undefined} />
      </TileGrid>
      {insights.isError && <ErrorState what="this campaign's results" onRetry={() => void insights.refetch()} />}
    </div>
  );
}

function SettingsTab({ detail, changes, setChanges, money, manager, managerUrl }: { detail: CampaignDetail; changes: CampaignChanges; setChanges: React.Dispatch<React.SetStateAction<CampaignChanges>>; money: (n: number) => string; manager: string; managerUrl: string }) {
  const spec = CHANNEL_SETTINGS_SPEC[detail.channel];
  const [open, setOpen] = React.useState<string | null>(null);
  const writableFields = WRITABLE_FIELDS[detail.channel];
  const set = (f: keyof CampaignChanges, v: unknown) => setChanges((c) => ({ ...c, [f]: v as never }));
  const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

  const editor = (f: keyof CampaignChanges) => {
    const cur = changes[f] !== undefined ? changes[f] : detail.current[f as keyof typeof detail.current];
    const common = { "aria-label": FIELD_LABEL[f], className: "h-8 w-44" };
    if (f === "endDate" || f === "startDate") return <Input key={f} type="date" {...common} value={(cur as string | null | undefined) ?? ""} onChange={(e) => set(f, e.target.value || (f === "endDate" && detail.channel !== "meta" ? null : undefined))} />;
    if (f === "network") {
      const n = (cur as NetworkChoice | undefined) ?? { searchPartners: false, displayNetwork: false };
      return (
        <span key={f} className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={n.searchPartners} onChange={(e) => set(f, { ...n, searchPartners: e.target.checked })} />Search partners</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={n.displayNetwork} onChange={(e) => set(f, { ...n, displayNetwork: e.target.checked })} />Display network</label>
        </span>
      );
    }
    if (f === "bidding") {
      const b = cur as BiddingChoice | undefined;
      if (!b) return <span key={f} className="text-muted-foreground">Google has not reported this campaign&rsquo;s bidding, so it is changed in Google Ads.</span>;
      return (
        <span key={f} className="flex flex-wrap items-center gap-2">
          <select aria-label="Bidding strategy" className="h-8 rounded-md border bg-background px-2 text-sm" value={b.strategy} onChange={(e) => set(f, { ...b, strategy: e.target.value as BiddingChoice["strategy"], ...(e.target.value === "MAXIMIZE_CONVERSIONS" ? { target: undefined } : {}) })}>
            {Object.entries(BIDDING_WORDS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}
          </select>
          {b.strategy !== "MAXIMIZE_CONVERSIONS" && <Input aria-label="Bidding target" className="h-8 w-28" inputMode="decimal" value={b.target === undefined ? "" : String(b.target)} onChange={(e) => set(f, { ...b, target: num(e.target.value) })} />}
        </span>
      );
    }
    if (f === "countries") return <Input key={f} {...common} placeholder="IN, GB" value={((cur as string[] | undefined) ?? []).join(", ")} onChange={(e) => set(f, e.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))} />;
    return <Input key={f} {...common} inputMode="decimal" value={cur === undefined ? "" : String(cur)} onChange={(e) => set(f, num(e.target.value))} />;
  };

  const renderRow = (r: SettingRow) => {
    const fields = fieldsForRow(detail.channel, r.key, detail.current);
    const locked = r.flags?.includes("locked");
    const editing = open === r.key;
    const changed = fields.some((f) => changes[f] !== undefined && JSON.stringify(changes[f]) !== JSON.stringify(detail.current[f as keyof typeof detail.current]));
    return (
      <div key={r.key} className={cn("grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_auto]", changed && "bg-brand-soft/60")}>
        <span className="text-muted-foreground">{r.label}</span>
        <span className="min-w-0 space-y-0.5">
          {fields.length > 0 ? (
            <>
              <b className="block font-medium">{fields.map((f) => fieldText(f, changes[f] !== undefined ? changes[f] : detail.current[f as keyof typeof detail.current], money)).join(" · ")}</b>
              {editing && <span className="flex flex-wrap gap-2 pt-1">{fields.map(editor)}<Button size="sm" onClick={() => setOpen(null)}>Done</Button></span>}
              {changed && <span className="block text-micro text-muted-foreground">Was {fields.map((f) => fieldText(f, detail.current[f as keyof typeof detail.current], money)).join(" · ")}</span>}
            </>
          ) : r.availability === "not_offered" ? (
            <><b className="block font-medium">{r.start}</b><span className="block text-muted-foreground">{r.reason}</span></>
          ) : locked ? (
            <span className="block text-muted-foreground">{lockedWayOut()}</span>
          ) : (
            <span className="block text-muted-foreground">Set in {manager}. <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">Change in {manager}</a></span>
          )}
        </span>
        <span className="flex flex-wrap items-start gap-1.5 sm:justify-end">
          {r.flags?.map((f) => <StatusPill key={f} tone={FLAG_WORDS[f].tone}>{FLAG_WORDS[f].editText}</StatusPill>)}
          {fields.length > 0 && !editing && !locked && <Button size="sm" variant="outline" onClick={() => setOpen(r.key)}>Change</Button>}
          {changed && <Button size="sm" variant="ghost" onClick={() => setChanges((c) => { const next = { ...c }; for (const f of fields) delete next[f]; return next; })}>Undo</Button>}
        </span>
      </div>
    );
  };

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Settings</h2><span className="text-micro text-muted-foreground">every setting {spec.label} offers · grey ones are locked after start</span></header>
      {writableFields.length === 0 && <p className="text-sm text-muted-foreground">Peakhour can pause or resume this campaign. Every other setting is changed in <a className="underline" href={managerUrl} target="_blank" rel="noreferrer noopener">{manager}</a>.</p>}
      {writableFields.includes("name") && (
        <div className="divide-y rounded-lg border">
          <div className="grid gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:grid-cols-[11rem_minmax(0,1fr)]">
            <span className="text-muted-foreground">Name</span>
            <Input aria-label="Campaign name" className="h-8 max-w-sm" value={changes.name ?? detail.current.name} onChange={(e) => set("name", e.target.value)} />
          </div>
        </div>
      )}
      {spec.groups.map((g) => (
        <div key={g.title} className="space-y-1">
          <h3 className="font-display text-sm font-semibold">{g.title}</h3>
          <div className="divide-y rounded-lg border">{g.rows.map(renderRow)}</div>
        </div>
      ))}
    </section>
  );
}

function ChangesTab({ detail, money, manager, canUndo }: { detail: CampaignDetail; money: (n: number) => string; manager: string; canUndo: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["growth-campaign-changes", detail.channel, detail.id], retry: false, staleTime: 15_000, queryFn: () => campaignEditApi.changes(detail.channel, detail.id) });
  const [undoing, setUndoing] = React.useState<ChangeEntry | null>(null);
  const undo = useMutation({
    mutationFn: (e: ChangeEntry) => campaignEditApi.undo(detail.channel, detail.id, e.id),
    onSuccess: () => { toast.success("Change undone."); setUndoing(null); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); },
    onError: (e) => { toast.error(refusalOf(e, "That change was not undone. Nothing changed.").message); setUndoing(null); },
  });
  if (q.isPending) return <LoadingState shape="list" label="Loading the changes" />;
  if (q.isError) return <ErrorState what="the changes" reason={q.error instanceof Error ? q.error.message : undefined} onRetry={() => void q.refetch()} />;
  const list = q.data;
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <header className="flex items-baseline gap-2"><h2 className="font-display text-base font-semibold">Changes</h2><span className="text-micro text-muted-foreground">who changed what, newest first · a change you made can be undone for 24 hours</span></header>
      {list.length === 0 ? (
        <EmptyState title="No changes yet" text={`Changes saved here, and the ones Peakhour makes on its own, are listed. Changes made in ${manager} are not shown.`} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.map((e) => (
            <li key={e.id} className="space-y-1 px-3 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{e.kind === "undo" ? `${whoOf(e)} undid a change` : `${whoOf(e)} changed ${e.changes.map((c) => c.label.toLowerCase()).join(", ")}`}</b>
                <span className="text-micro text-muted-foreground">{when(e.at)}</span>
                {e.relearn && <StatusPill tone="learn">Restarts learning</StatusPill>}
                {e.partial && <StatusPill tone="med">Only part was saved</StatusPill>}
                {e.undone && <StatusPill tone="med">Undone</StatusPill>}
                <span className="flex-1" />
                {e.undoable && <Button size="sm" variant="outline" disabled={!canUndo || undo.isPending} onClick={() => setUndoing(e)}>Undo</Button>}
              </div>
              <ul className="text-muted-foreground">
                {e.changes.map((c) => <li key={c.setting}>{c.label}: {valueText(c.setting, c.from, money)} to {valueText(c.setting, c.to, money)}</li>)}
              </ul>
              {e.undoable && e.undoExpiresAt && <span className="block text-micro text-muted-foreground">Can be undone until {when(e.undoExpiresAt)}.</span>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmAction
        open={undoing !== null}
        onOpenChange={(o) => { if (!o) setUndoing(null); }}
        title="Undo this change?"
        what={undoing ? undoing.changes.map((c) => `${c.label}: back to ${valueText(c.setting, c.from, money)}.`).join(" ") : ""}
        where={`${CHANNEL_SETTINGS_SPEC[detail.channel].label}, in ${manager}`}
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
