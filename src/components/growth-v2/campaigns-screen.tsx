"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { AdvertisingDeclarationSection } from "@/components/ads/advertising-declaration-section";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { useGrowthV2Channels, type ChannelsResponse } from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { figureText, figureValue, formatMoney, formatPercent, unitFor } from "@/lib/growth-v2-figure";
import {
  PLATFORM_APPS,
  PLATFORM_PANEL,
  campaignsCsv,
  efficiencyText,
  filterCampaigns,
  growthWindow,
  moneyCurrency,
  spendByPlatform,
  statusTone,
  type CampaignFilter,
  type CampaignRow,
} from "@/lib/growth-console";
import { BilledInLabel } from "./billed-in-label";
import { CampaignManage } from "./campaign-manage";
import { CampaignsTabs } from "./campaigns-tabs";

/**
 * Campaigns (T2 inside a T4 shell): one table across channels, ad spend in the plan's currency (each campaign says what it is billed in
 * when that differs), one window, ad spend by channel and the lead form card. Everything the old Ads page and Ad channels page could do
 * stays: a row's Manage link opens that channel's panel below (connect, create, start or pause, edit, lead forms).
 *
 * Works without a Growth plan: the table needs the plan's numbers, so it says so, and the panels below still run manual campaigns.
 */
export function CampaignsScreen() {
  const w = useWindow();
  const gw = growthWindow(w);
  const q = useGrowthV2Channels(gw.key);
  // A sample (501 NOT_BUILT) is not the merchant's data: never map its campaigns, spend or CSV (the gap is stated below).
  const isSample = !!q.data && "data" in q.data && q.data.preview === true;
  const data = q.data && "data" in q.data && !isSample ? q.data.data : undefined;
  const refused = q.data && "refusal" in q.data ? q.data.refusal : undefined;
  const [filter, setFilter] = useState<CampaignFilter>("all");
  const [search, setSearch] = useState("");

  const rows = useMemo(() => data?.campaigns ?? [], [data]);
  const shown = useMemo(() => filterCampaigns(rows, filter, search), [rows, filter, search]);
  const chips = useMemo(() => {
    const platforms = (Object.keys(PLATFORM_APPS) as Array<keyof typeof PLATFORM_APPS>).filter((p) => rows.some((c) => c.platform === p));
    return [
      { key: "all", label: "All", count: rows.length },
      ...platforms.map((p) => ({ key: p, label: PLATFORM_APPS[p].label, count: rows.filter((c) => c.platform === p).length })),
      { key: "running", label: "Running", count: filterCampaigns(rows, "running", "").length },
    ];
  }, [rows]);

  const downloadCsv = () => {
    if (!data) return;
    const blob = new Blob([campaignsCsv(shown, data.efficiency.metric)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campaigns.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PageShell width="wide">
      <OAuthConnectResult />
      <PageHeader
        title="Campaigns"
        description={`Every paid campaign on your connected channels in one list, ad spend in one currency over one window${gw.follows ? "" : ` (${gw.words}: the ads figures read whole months)`}.`}
        actions={
          <>
            <WindowPicker />
            <Button variant="outline" onClick={downloadCsv} disabled={!data || shown.length === 0}>
              <Download aria-hidden /> Download CSV
            </Button>
            <Button asChild>
              <Link href={`${CAMPAIGNS_ROUTE}/new`}>
                <Plus aria-hidden /> New campaign
              </Link>
            </Button>
          </>
        }
      />
      <CampaignsTabs counts={data ? { campaigns: rows.length } : undefined} />
      <AdvertisingDeclarationSection />

      {q.isError && !q.data ? (
        <ErrorState what="your campaigns" onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState shape="table" label="Loading your campaigns" />
      ) : isSample ? (
        <NotAvailableYet what="the campaigns table. The campaigns read is not built yet, so nothing here is your own data. You can still create and manage campaigns on each channel below" />
      ) : refused ? (
        <NotAvailableYet
          what={
            refused === "NO_MANDATE"
              ? "the campaigns table. It shows your results once Growth is set up. You can still create and manage campaigns on each channel below"
              : "the campaigns table. Set your business time zone first. You can still manage campaigns on each channel below"
          }
        />
      ) : data ? (
        <>
          <Toolbar chips={chips} value={filter} onChange={(k) => setFilter(k as CampaignFilter)} search={{ value: search, onChange: setSearch, placeholder: "Search campaigns" }} />
          <CampaignTable data={data} rows={shown} />
          <div className="grid gap-3.5 lg:grid-cols-2">
            <SpendByChannel data={data} windowWords={gw.words} />
            <LeadFormCard />
          </div>
        </>
      ) : null}

      <CampaignManage />
    </PageShell>
  );
}

function CampaignTable({ data, rows }: { data: ChannelsResponse; rows: CampaignRow[] }) {
  const unit = unitFor(data.outcome.kind);
  const metric = data.efficiency.metric;
  const planCurrency = moneyCurrency(data.totals.spend, data.pacing.spentThisMonth);
  const columns: BreakdownColumn<CampaignRow>[] = [
    {
      key: "name",
      header: "Campaign",
      sortValue: (c) => c.name.toLowerCase(),
      render: (c) => (
        <Link href={`${CAMPAIGNS_ROUTE}/${encodeURIComponent(c.id)}?channel=${PLATFORM_PANEL[c.platform]}`} className="font-semibold hover:underline" aria-label={`${c.name}: manage on ${PLATFORM_APPS[c.platform].label}`}>
          {c.name}
        </Link>
      ),
    },
    {
      key: "channel",
      header: "Channel",
      render: (c) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <ChannelLogoStack channels={PLATFORM_APPS[c.platform].logos} size={13} />
          {PLATFORM_APPS[c.platform].label}
        </span>
      ),
    },
    { key: "status", header: "Status", render: (c) => <StatusPill tone={statusTone(c.status)}>{c.status.charAt(0).toUpperCase() + c.status.slice(1)}</StatusPill> },
    {
      key: "spend",
      header: "Ad spend",
      numeric: true,
      sortValue: (c) => figureValue(c.spend) ?? -1,
      render: (c) => (
        <span className="inline-flex flex-col items-end">
          {figureText(c.spend, (n) => formatMoney(n, planCurrency))}
          <BilledInLabel billedIn={c.billedIn} planCurrency={planCurrency} money={c.spend} currencyNotRecorded={c.currencyNotRecorded} note={c.billedNote} surface="campaign" />
        </span>
      ),
    },
    {
      key: "outcomes",
      header: `${unit.many.charAt(0).toUpperCase()}${unit.many.slice(1)}`,
      numeric: true,
      sortValue: (c) => figureValue(c.outcomes) ?? -1,
      render: (c) => (figureValue(c.outcomes) === undefined ? <span className="text-muted-foreground">–</span> : figureText(c.outcomes)),
    },
    {
      key: "efficiency",
      header: metric === "roas" ? "Return" : "Cost per result",
      numeric: true,
      sortValue: (c) => figureValue(c.efficiency) ?? -1,
      render: (c) => efficiencyText(metric, c.efficiency, planCurrency, unit.one),
    },
    {
      key: "manage",
      header: "Manage",
      render: (c) => (
        <Link href={`${CAMPAIGNS_ROUTE}/${encodeURIComponent(c.id)}?channel=${PLATFORM_PANEL[c.platform]}`} className="text-state-info-on-tint hover:underline">
          Start, pause or edit
        </Link>
      ),
    },
  ];
  const totalOutcomes = figureValue(data.totals.outcomes);
  return (
    <div className="flex flex-col gap-1.5">
      <BreakdownTable
        caption={`Campaigns, ${data.campaignsBasis}`}
        columns={columns}
        rows={rows}
        rowKey={(c) => `${c.platform}:${c.id}`}
        initialSort={{ key: "spend", dir: "desc" }}
        empty={<p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No campaigns match. Connect a channel or create one below.</p>}
      />
      <p className="text-sm text-muted-foreground" data-slot="campaigns-total">
        <strong className="font-semibold text-foreground">Total</strong> · {rows.length} {rows.length === 1 ? "campaign" : "campaigns"} listed · whole business: ad spend {figureText(data.totals.spend, (n) => formatMoney(n, planCurrency))}
        {totalOutcomes !== undefined ? ` · ${figureText(data.totals.outcomes)} ${unit.many}` : ""} · {efficiencyText(metric, data.totals.efficiency, planCurrency, unit.one)}
      </p>
      <p className="text-micro text-muted-foreground">Sales and return are not listed per campaign: they are not read per campaign yet.</p>
    </div>
  );
}

function SpendByChannel({ data, windowWords }: { data: ChannelsResponse; windowWords: string }) {
  const rows = spendByPlatform(data);
  const currency = moneyCurrency(data.totals.spend);
  const unit = unitFor(data.outcome.kind);
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="spend-by-channel">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Ad spend by channel</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          {figureText(data.totals.spend, (n) => formatMoney(n, currency))} · {windowWords}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No ad spend in this window yet.</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.platform} className="flex flex-wrap items-center gap-3 border-t py-2 text-sm first:border-t-0">
              <span className="flex min-w-40 flex-1 flex-col gap-1">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ChannelLogoStack channels={PLATFORM_APPS[r.platform].logos} size={13} /> {PLATFORM_APPS[r.platform].label}
                </span>
                <span role="img" aria-label={`${PLATFORM_APPS[r.platform].label} ${formatPercent(r.share)} of ad spend`} className="block h-2 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full bg-pillar-growth" style={{ width: `${Math.round(r.share * 100)}%` }} />
                </span>
              </span>
              <span className="text-muted-foreground">
                {formatMoney(r.spend, currency)} · {efficiencyText(data.efficiency.metric, r.efficiency, currency, unit.one)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The lead form card: lead forms are made and edited in the LinkedIn panel; leads themselves arrive in Leads. */
function LeadFormCard() {
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="lead-form-card">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Lead forms</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          LinkedIn ·{" "}
          <Link href="/dashboard/leads" className="text-state-info-on-tint hover:underline">
            Open in Leads
          </Link>
        </span>
      </div>
      <p className="text-sm text-muted-foreground">A lead form reports leads and cost per lead, never sales. Create, edit and check your forms in the LinkedIn panel below.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={`${CAMPAIGNS_ROUTE}?channel=linkedin#manage-campaigns`}>Edit forms</Link>
        </Button>
      </div>
      <p className="text-micro text-muted-foreground">Not available yet: leads per form and a test lead need the Leads feed.</p>
    </section>
  );
}
