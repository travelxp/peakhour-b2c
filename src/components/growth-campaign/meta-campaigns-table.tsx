"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useWindow } from "@/components/console/window-picker";
import { useCanSpend } from "@/hooks/use-can-spend";
import { metaAdsApi, type MetaAdAccount, type MetaCampaign } from "@/lib/api/meta-ads";
import { PAUSE_ONLY_NOTICE } from "@/lib/ad-account-copy";
import { budgetKey } from "@/lib/meta-ads-form";
import {
  META_ALL_ACCOUNTS, classifyMetaAccounts, metaAdAccountOptionLabel, metaAdsErrorMessage, metaAdsNeedsReconnect, metaBudgetLabel, metaInsightsIds, metaCoverageLine, metaStatusToggle,
} from "@/lib/meta-ads-view";
import { useAuth } from "@/providers/auth-provider";
import { META_OUTSIDE_PEAKHOUR, figuresOf, levelState } from "./meta-insights";
import { ChoiceSelect, SMALL_BTN_CLS } from "./setting-editors/parts";
import { useCanPause } from "./use-can-pause";

/**
 * Instagram and Facebook campaigns, read live from the connected ad accounts (RV-B4): every campaign with its status, budget and, for the window, spend, reach, clicks and results,
 * a switch to pause or start it, and a link to its page (ad sets, ads, settings, changes). Campaigns made outside Peakhour are listed with no control (the api refuses them).
 * ★READS COST META'S RATE BUDGET: nothing here refetches on a bare tab focus, figures are asked for the first campaigns only (and the line below the table says so).
 * ★An ad account the business has not enabled opens pause-only: the table can pause its campaigns, never start one.
 */
const STALE = 60_000;

export function MetaCampaignsTable() {
  const { business } = useAuth();
  const accounts = useQuery({ queryKey: ["meta-ads-accounts", business?._id ?? "none"], queryFn: () => metaAdsApi.listAdAccounts(), retry: false, staleTime: STALE });
  const [chosen, setChosen] = React.useState("");
  const c = React.useMemo(() => classifyMetaAccounts(accounts.data), [accounts.data]);
  if (accounts.isLoading) return <LoadingState shape="table" label="Loading your Instagram and Facebook campaigns" />;
  if (accounts.isError && !accounts.data) {
    // A business that never connected Instagram and Facebook has nothing to list here: Integrations is where it connects.
    if (metaAdsNeedsReconnect(accounts.error)) return null;
    return <ErrorState what="your Instagram and Facebook campaigns" reason={metaAdsErrorMessage(accounts.error, "Instagram and Facebook did not return your ad accounts.")} onRetry={() => void accounts.refetch()} />;
  }
  if (c.list.length === 0 || (c.enabled.length === 0 && c.others.length === 0)) return null;
  // With none enabled the first other account opens, pause-only: a running campaign can always be stopped.
  const filter = c.resolveFilter(chosen) || c.others[0]?.id || "";
  const pauseOnly = c.others.find((a) => a.id === filter);
  const shown = pauseOnly ? [pauseOnly] : filter === META_ALL_ACCOUNTS ? c.enabled : c.enabled.filter((a) => a.id === filter);
  const items = [...(c.enabled.length > 1 ? [{ value: META_ALL_ACCOUNTS, label: "All accounts" }] : []), ...c.enabled.map((a) => ({ value: a.id, label: metaAdAccountOptionLabel(a) })), ...c.others.map((a) => ({ value: a.id, label: `${metaAdAccountOptionLabel(a)} (pause only)` }))];
  return (
    <section aria-label="Instagram and Facebook campaigns" className="flex flex-col gap-2" data-slot="meta-campaigns">
      <header className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5"><ChannelLogoStack channels={["instagram", "facebook"]} size={14} /></span>
        <h2 className="font-display text-[0.9375rem] font-semibold">Instagram and Facebook campaigns</h2>
        <span className="text-sm text-muted-foreground">read from your ad account, with the window above</span>
        <span className="flex-1" />
        {items.length > 1 && <ChoiceSelect label="Ad account filter" items={items} value={filter} onChange={setChosen} />}
      </header>
      {pauseOnly && <p className="text-sm text-muted-foreground" data-slot="pause-only-note">{PAUSE_ONLY_NOTICE}</p>}
      {c.missingCount > 0 && <p role="status" className="text-micro text-warning-on-tint">{c.missingCount === 1 ? "One of your ad accounts is no longer on your Instagram and Facebook login and is not shown." : `${c.missingCount} of your ad accounts are no longer on your Instagram and Facebook login and are not shown.`} Reconnect from Connected accounts.</p>}
      {shown.map((a) => <AccountCampaigns key={a.id} account={a} pauseOnly={pauseOnly !== undefined} showAccount={shown.length > 1} />)}
    </section>
  );
}

interface Row { campaign: MetaCampaign; account: MetaAdAccount }

function AccountCampaigns({ account, pauseOnly, showAccount }: { account: MetaAdAccount; pauseOnly: boolean; showAccount: boolean }) {
  const qc = useQueryClient();
  const w = useWindow();
  const canPause = useCanPause();
  const canSpend = useCanSpend();
  const [starting, setStarting] = React.useState<Row | null>(null);
  const list = useQuery({ queryKey: ["meta-ads-campaigns", account.id], queryFn: () => metaAdsApi.listCampaigns(account.id), retry: false, staleTime: STALE });
  // A campaign removed in Meta (a launch rolled back, or deleted in Ads Manager) is not one to show.
  const campaigns = React.useMemo(() => (list.data?.campaigns ?? []).filter((x) => x.status !== "DELETED"), [list.data]);
  const insightIds = React.useMemo(() => metaInsightsIds(campaigns.map((x) => x.id)), [campaigns]);
  const insights = useQuery({ queryKey: ["meta-ads-insights", account.id, insightIds.join(","), w.from, w.to], enabled: insightIds.length > 0, retry: false, staleTime: 5 * 60_000, queryFn: () => metaAdsApi.insights(insightIds, w.from, w.to) });
  const byId = React.useMemo(() => new Map((insights.data ?? []).map((i) => [i.campaignId, i] as const)), [insights.data]);
  const state = levelState({ isPending: insights.isPending && insightIds.length > 0, isError: insights.isError, hasData: insights.data !== undefined });
  const coverage = metaCoverageLine(insightIds.length, campaigns.length, list.data?.truncated === true);
  const setStatus = useMutation({
    mutationFn: (v: { id: string; next: "ACTIVE" | "PAUSED" }) => metaAdsApi.setStatus("campaign", v.id, v.next),
    onSuccess: (_d, v) => {
      // The row takes the new status at once, so a slow refetch can never leave a paused campaign showing as running.
      qc.setQueryData<{ campaigns: MetaCampaign[]; truncated: boolean }>(["meta-ads-campaigns", account.id], (old) => (old ? { ...old, campaigns: old.campaigns.map((x) => (x.id === v.id ? { ...x, status: v.next } : x)) } : old));
      void qc.invalidateQueries({ queryKey: ["meta-ads-campaigns", account.id] });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
      toast.success(v.next === "PAUSED" ? "Campaign paused." : "Campaign switched on.");
    },
    onError: (e) => toast.error(metaAdsErrorMessage(e, "Couldn't change that status. Nothing was changed.")),
  });

  const rows: Row[] = campaigns.map((campaign) => ({ campaign, account }));
  const href = (r: Row) => `/dashboard/growth/campaigns/${encodeURIComponent(r.campaign.id)}?channel=meta&account=${encodeURIComponent(account.id)}`;
  const columns: BreakdownColumn<Row>[] = [
    {
      key: "name", header: "Campaign", sortValue: (r) => r.campaign.name.toLowerCase(),
      render: (r) => (
        <span className="flex flex-col">
          <Link href={href(r)} className="font-semibold hover:underline" aria-label={`${r.campaign.name}: open the campaign page`}>{r.campaign.name}</Link>
          {showAccount && <span className="text-micro text-muted-foreground">{metaAdAccountOptionLabel(account)}</span>}
          {r.campaign.onRecord === false && <span className="text-micro text-muted-foreground">{META_OUTSIDE_PEAKHOUR}</span>}
        </span>
      ),
    },
    { key: "status", header: "Status", render: (r) => <StatusPill tone={r.campaign.status === "ACTIVE" ? "ok" : "med"}>{r.campaign.status === "ACTIVE" ? "Running" : r.campaign.status.charAt(0) + r.campaign.status.slice(1).toLowerCase()}</StatusPill> },
    { key: "budget", header: "Budget", numeric: true, sortValue: () => 0, render: (r) => metaBudgetLabel(r.campaign, account.currency, "campaign").text },
    ...(["spend", "reach", "clicks", "results"] as const).map((k): BreakdownColumn<Row> => ({
      key: k,
      header: k === "spend" ? "Ad spend" : k === "reach" ? "Reach" : k === "clicks" ? "Clicks" : "Results",
      numeric: true,
      sortValue: (r) => byId.get(r.campaign.id)?.[k] ?? -1,
      render: (r) => (insightIds.includes(r.campaign.id) ? figuresOf(state, byId.get(r.campaign.id), account.currency)[k] : "Not loaded"),
    })),
    {
      key: "switch", header: "Switch",
      render: (r) => {
        const t = r.campaign.onRecord === false ? null : metaStatusToggle(r.campaign.status);
        if (!t || (pauseOnly && t.next === "ACTIVE")) return null;
        return t.next === "PAUSED"
          ? <SdkButton aria-label={`Pause campaign ${r.campaign.name}`} className={SMALL_BTN_CLS} disabled={canPause === false || setStatus.isPending} onClick={() => setStatus.mutate({ id: r.campaign.id, next: "PAUSED" })}>Pause</SdkButton>
          : <SdkButton aria-label={`Switch on campaign ${r.campaign.name}`} data-agent-confirm="Switches this campaign on, so it can spend" className={SMALL_BTN_CLS} disabled={canSpend !== true || setStatus.isPending} title={canSpend === true ? undefined : "Switching a campaign on needs the owner or an admin."} onClick={() => setStarting(r)}>Switch on</SdkButton>;
      },
    },
  ];
  // The budget column sorts by nothing the table can compare; leave it unsortable.
  columns[2] = { ...columns[2]!, sortValue: undefined, numeric: false };

  return (
    <div className="flex flex-col gap-1.5" data-account-id={account.id}>
      {list.isLoading ? (
        <LoadingState shape="table" label="Loading campaigns" />
      ) : list.isError && !list.data ? (
        <ErrorState what="this ad account's campaigns" reason={metaAdsErrorMessage(list.error, "Instagram and Facebook did not return this account's campaigns.")} onRetry={() => void list.refetch()} />
      ) : (
        <BreakdownTable
          caption={`Instagram and Facebook campaigns in ${metaAdAccountOptionLabel(account)}`}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.campaign.id}
          initialSort={{ key: "name", dir: "asc" }}
          empty={<p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No campaigns on this ad account. Campaigns you run on it, from Meta Ads Manager or from Peakhour, will list here.</p>}
        />
      )}
      {list.isError && list.data && <p role="status" className="text-micro text-warning-on-tint">Couldn&rsquo;t refresh this account&rsquo;s campaigns just now. Showing what was loaded before.</p>}
      {list.data?.truncated === true && <p role="status" className="text-micro text-warning-on-tint">Showing the first {campaigns.length} campaigns. This account has more than this view reads.</p>}
      {coverage && <p role="status" className="text-micro text-muted-foreground">{coverage}</p>}
      {insights.isError && <p role="status" className="text-micro text-muted-foreground">{metaAdsErrorMessage(insights.error, "Instagram and Facebook didn't return figures just now.")}</p>}
      <p className="text-micro text-muted-foreground">Reach is not added up across campaigns, so a person reached by two counts twice. Results are Meta&rsquo;s own count for each campaign&rsquo;s goal; none shown means Meta gave none.</p>
      <ConfirmAction
        open={starting !== null}
        onOpenChange={(o) => { if (!o) setStarting(null); }}
        title={`Start campaign "${starting?.campaign.name ?? ""}"?`}
        what={`It starts spending on Instagram and Facebook at ${starting ? budgetText(starting.campaign, account) : "its set budget"}.`}
        where="Billed by Meta to your ad account"
        stops="Until you pause it, or it reaches its end date"
        cost={starting ? `${budgetText(starting.campaign, account)}, billed by Meta` : "Ad spend at its set budget"}
        confirmLabel="Yes, start it"
        pending={setStatus.isPending}
        onConfirm={() => { if (starting) setStatus.mutate({ id: starting.campaign.id, next: "ACTIVE" }); setStarting(null); }}
      />
    </div>
  );
}

function budgetText(c: MetaCampaign, account: MetaAdAccount): string {
  return budgetKey(c) ? `ad spend of ${metaBudgetLabel(c, account.currency, "campaign").text}` : "ad spend at the budgets of its ad sets";
}
