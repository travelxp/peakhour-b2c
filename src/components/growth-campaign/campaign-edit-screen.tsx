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
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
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
import { PLAN_API_GAPS } from "@/lib/api/campaign-plan";
import { CHANNEL_SETTINGS_SPEC, FLAG_WORDS, lockedWayOut, type SettingRow } from "@/lib/channel-settings-spec";
import {
  AD_MANAGER, WRITABLE_FIELDS, budgetRaise, changeCount, effectiveChanges, extraSpend, fieldsForRow, googleSettingsBody, mayRestartLearning, metaEditBodies, parseCampaignRef,
  type CampaignChanges,
} from "@/lib/campaign-edit";
import { cn } from "@/lib/utils";
import { BackLink } from "./ui-bits";
import { useCampaignDetail, type CampaignDetail } from "./use-campaign-detail";

function moneyIn(currency: string | undefined) {
  // Unknown currency: the number alone, never a guessed symbol.
  return (n: number) => new Intl.NumberFormat(undefined, currency ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 }).format(n);
}

const FIELD_LABEL: Record<keyof CampaignChanges, string> = { name: "Name", dailyBudget: "Daily budget", lifetimeBudget: "Total budget", endDate: "End date", startDate: "Start date", countries: "Countries", ageMin: "Youngest age", ageMax: "Oldest age" };

function fieldText(f: keyof CampaignChanges, v: unknown, money: (n: number) => string): string {
  if (v === undefined || v === null || v === "") return f === "endDate" ? "Runs until stopped" : "Not set";
  if (f === "dailyBudget") return `${money(v as number)} a day`;
  if (f === "lifetimeBudget") return `${money(v as number)} in all`;
  if (f === "countries") return (v as string[]).join(", ");
  return String(v);
}

/** Edit a running campaign (T4): Overview, Settings, Ads, Changes. Only what the channel's routes can write is editable; the rest reads "Change in <ads manager>". */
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

  const save = useMutation({
    mutationFn: async () => {
      if (detail.channel === "meta") {
        const b = metaEditBodies(eff, detail.currency ?? "");
        if (b.campaign) await metaAdsApi.editCampaign(detail.id, b.campaign);
        if (b.adSet && detail.adSetId) await metaAdsApi.editAdSet(detail.adSetId, b.adSet);
      } else if (detail.channel === "google") {
        await googleAdsApi.setSettings(detail.id, googleSettingsBody(eff));
      }
    },
    onSuccess: () => { toast.success("Changes saved."); setChanges({}); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); refetch(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Those changes were not saved. Nothing changed."),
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
  const blockedRaise = raise.raises && canSpend !== true;
  const whatLines = [
    ...(Object.keys(eff) as Array<keyof CampaignChanges>).map((f) => `${FIELD_LABEL[f]}: ${fieldText(f, detail.current[f as keyof typeof detail.current], money)} to ${fieldText(f, eff[f], money)}.`),
    raise.raises ? (extra === null ? "The raise has no end date, so it keeps spending the higher amount until you stop it." : `Up to ${money(extra)} more ad spend before it ends.`) : "No increase in ad spend.",
    restarts ? "The channel will relearn for about a week; results may wobble." : "",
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
          <Button size="sm" disabled={blockedRaise} onClick={() => setReviewing(true)}>Review and save</Button>
          {blockedRaise && <span className="w-full text-micro">Raising spend needs the owner or an admin.</span>}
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
      {tab === "changes" && <NotAvailableYet what={`${PLAN_API_GAPS.changes!.need} (${PLAN_API_GAPS.changes!.row}). Changes made in ${manager.name} are not shown here yet`} title="Changes" />}

      <ConfirmAction
        open={reviewing}
        onOpenChange={setReviewing}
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
    if (f === "endDate" || f === "startDate") return <Input key={f} type="date" {...common} value={(cur as string | null | undefined) ?? ""} onChange={(e) => set(f, e.target.value || (f === "endDate" ? null : undefined))} />;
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
