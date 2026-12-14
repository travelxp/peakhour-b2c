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
import { absentReason, figureText, figureValue, formatMoney, formatPercent, unitFor } from "@/lib/growth-v2-figure";
import {
  PLATFORM_APPS,
  campaignPageHref,
  campaignsCsv,
  efficiencyText,
  filterCampaigns,
  growthWindow,
  moneyCurrency,
  spendByPlatform,
  statusTone,
  type CampaignFilter,
  dailyBudgetText,
  type CampaignRow,
} from "@/lib/growth-console";
import { useStartedPlans } from "@/components/growth-campaign/use-plan-drafts";
import { groupByPlan, type PlanGroup } from "@/lib/campaign-plan-group";
import { channelStateWord } from "@/lib/api/campaign-plan";
import { startedPill } from "@/components/growth-campaign/started-screen";
import { BilledInLabel } from "./billed-in-label";
import { CampaignManage } from "./campaign-manage";
import { useXOutsideCampaigns } from "./use-x-outside-campaigns";
import { LinkedInCampaignsNotice } from "@/components/growth-campaign/linkedin-campaign-parts";
import { CampaignsTabs } from "./campaigns-tabs";
import { ChoiceSelect } from "@/components/growth-campaign/setting-editors/parts";
import { filterByMetaAccount, metaLiveKey, type MetaLive } from "@/lib/meta-live-campaigns";
import { MetaRowManage } from "./meta-row-actions";
import { useMetaLiveCampaigns } from "./use-meta-live-campaigns";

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
  const q = useGrowthV2Channels(gw.key, gw.range);
  const data = q.data && "data" in q.data ? q.data.data : undefined;
  const refused = q.data && "refusal" in q.data ? q.data.refusal : undefined;
  const [filter, setFilter] = useState<CampaignFilter>("all");
  const [search, setSearch] = useState("");

  const base = useMemo(() => data?.campaigns ?? [], [data]);
  // Instagram and Facebook rows made live: Meta's status now, and the campaigns made in Meta Ads Manager as extra rows. One bounded read per ad account, only when Instagram and Facebook are connected.
  const metaConnected = !!data?.health.some((h) => h.platform === "meta" && h.state !== "not_connected");
  const meta = useMetaLiveCampaigns(metaConnected, base, w.from, w.to);
  // X campaigns made in X Ads Manager, in the ad accounts this business has enabled: one bounded read, only when X is connected.
  const xConnected = !!data?.health.some((h) => h.platform === "x" && h.state !== "not_connected");
  const outside = useXOutsideCampaigns(xConnected);
  const [account, setAccount] = useState("");
  const rows = useMemo<CampaignRow[]>(() => [...meta.rows, ...outside.rows], [meta.rows, outside.rows]);
  const filtered = useMemo(() => filterByMetaAccount(filterCampaigns(rows, filter, search), meta.live, account), [rows, filter, search, meta.live, account]);
  const started = useStartedPlans();
  // Campaigns a plan made sit together under the plan; the table keeps every other campaign.
  const { groups, rest: shown } = useMemo(() => groupByPlan(filtered, started.plans), [filtered, started.plans]);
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
    const blob = new Blob([campaignsCsv(filtered, data.efficiency.metric)], { type: "text/csv;charset=utf-8" });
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
        description={`Every paid campaign on your connected channels in one list, over one window: ${gw.words}.`}
        actions={
          <>
            <WindowPicker />
            <Button variant="outline" onClick={downloadCsv} disabled={!data || filtered.length === 0}>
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
      <LinkedInCampaignsNotice />

      {q.isError && !q.data ? (
        <ErrorState what="your campaigns" onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState shape="table" label="Loading your campaigns" />
      ) : refused ? (
        <NotAvailableYet what="the campaigns table. Set your business time zone first. You can still manage campaigns on each channel below" />
      ) : data ? (
        <>
          <Toolbar
            chips={chips}
            value={filter}
            onChange={(k) => setFilter(k as CampaignFilter)}
            search={{ value: search, onChange: setSearch, placeholder: "Search campaigns" }}
            moreFilters={meta.accounts.length > 1 ? <ChoiceSelect label="Instagram and Facebook ad account" items={[{ value: "all", label: "All ad accounts" }, ...meta.accounts.map((a) => ({ value: a.id, label: a.name || a.id }))]} value={account || "all"} onChange={(v) => setAccount(v === "all" ? "" : v)} /> : undefined}
          />
          {meta.failed && <p role="status" className="text-sm text-muted-foreground" data-slot="meta-live-failed">Some Instagram and Facebook ad accounts could not be read just now, so campaigns made in Meta Ads Manager may be missing from this list.</p>}
          {outside.failed && <p role="status" className="text-sm text-muted-foreground" data-slot="x-outside-failed">Some X ad accounts could not be read just now, so campaigns made outside Peakhour may be missing from this list.</p>}
          <PlanGroups groups={groups} data={data} />
          <CampaignTable data={data} rows={shown} listed={filtered.length} live={meta.live} liveReady={meta.ready && !meta.failed} businessId={meta.businessId} />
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

/**
 * Campaigns started from a plan, grouped under the plan (phase 4, G8): its name, whether it is fully started, and one line per channel campaign with its own status and spend.
 * A plan with no campaign in the list is not shown. Spend is summed only when every campaign reports it in one currency.
 */
export function PlanGroups({ groups, data }: { groups: PlanGroup[]; data: ChannelsResponse }) {
  if (groups.length === 0) return null;
  const planCurrency = moneyCurrency(data.totals.spend, data.pacing.spentThisMonth);
  return (
    <section aria-label="Campaigns started from a plan" className="flex flex-col gap-2" data-slot="plan-groups">
      {groups.map((g) => {
        const pill = startedPill(g.plan);
        return (
          <div key={g.plan.id} className="rounded-lg border bg-card" data-plan-id={g.plan.id}>
            <header className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <h2 className="font-display text-[0.9375rem] font-semibold">{g.plan.name}</h2>
              <StatusPill tone={pill.tone}>{pill.word}</StatusPill>
              <span className="text-sm text-muted-foreground">{g.items.length} {g.items.length === 1 ? "campaign" : "campaigns"} from one plan{g.spend ? ` · ${formatMoney(g.spend.value, g.spend.currency || planCurrency)} ad spend` : ""}</span>
              <Link className="ml-auto text-sm text-state-info-on-tint hover:underline" href={`${CAMPAIGNS_ROUTE}/${encodeURIComponent(g.plan.id)}/started`}>What Start did</Link>
            </header>
            <ul className="divide-y border-t">
              {g.items.map(({ channel, row, result }) => (
                <li key={`${channel}:${row.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                  <span className="inline-flex min-w-40 items-center gap-1.5 whitespace-nowrap"><ChannelLogoStack channels={PLATFORM_APPS[row.platform].logos} size={13} />{PLATFORM_APPS[row.platform].label}</span>
                  <Link href={campaignPageHref(row)} className="min-w-0 flex-1 truncate font-semibold hover:underline">{row.name}</Link>
                  <StatusPill tone={statusTone(row.status)}>{row.status.charAt(0).toUpperCase() + row.status.slice(1)}</StatusPill>
                  <span className="text-muted-foreground" title={channelStateWord(result.state).word}>{figureText(row.spend, (n) => formatMoney(n, moneyCurrency(row.spend) || planCurrency))}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function CampaignTable({ data, rows, listed, live, liveReady, businessId }: { data: ChannelsResponse; rows: CampaignRow[]; /** Campaigns in the list, including the ones shown under a plan above. */ listed: number; /** What Meta says now about each Instagram and Facebook row. */ live: ReadonlyMap<string, MetaLive>; /** The live read finished without a failure, so a Meta row with nothing from it is in an account the business has not enabled. */ liveReady: boolean; businessId: string }) {
  const unit = unitFor(data.outcome.kind);
  const metric = data.efficiency.metric;
  const planCurrency = moneyCurrency(data.totals.spend, data.pacing.spentThisMonth);
  // No Growth plan: nothing is counted, so the results columns are left out and the table says why. Spend is in each campaign's own currency.
  const noPlan = data.mandate === "none";
  // A Peakhour-run Instagram and Facebook campaign opens in the ad account Meta says it is in.
  const pageHref = (c: CampaignRow) => {
    const l = live.get(metaLiveKey(c));
    return l && !c.outside ? `${campaignPageHref(c)}&account=${encodeURIComponent(l.account)}` : campaignPageHref(c);
  };
  const columns: BreakdownColumn<CampaignRow>[] = [
    {
      key: "name",
      header: "Campaign",
      sortValue: (c) => c.name.toLowerCase(),
      render: (c) => (
        <span className="inline-flex flex-col">
          <Link href={pageHref(c)} className="font-semibold hover:underline" aria-label={`${c.name}: ${c.outside ? "open" : "manage"} on ${PLATFORM_APPS[c.platform].label}`}>
            {c.name}
          </Link>
          {c.outside && <span data-slot="outside-note" className="text-micro text-muted-foreground">{c.platform === "meta" ? `Made in Meta Ads Manager · ${c.outside.accountName}.` : `Made outside Peakhour · ${c.outside.accountName}. Change it in X Ads Manager.`}</span>}
        </span>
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
      key: "dailyBudget",
      header: "Daily budget",
      numeric: true,
      sortValue: (c) => figureValue(c.dailyBudget) ?? -1,
      render: (c) => {
        const text = dailyBudgetText(c.dailyBudget);
        return text === undefined ? (
          <span className="text-muted-foreground" title={absentReason(c.dailyBudget) ?? "Not available yet"}>
            –
          </span>
        ) : (
          text
        );
      },
    },
    {
      key: "spend",
      header: "Ad spend",
      numeric: true,
      sortValue: (c) => figureValue(c.spend) ?? -1,
      render: (c) => (
        <span className="inline-flex flex-col items-end">
          {figureText(c.spend, (n) => formatMoney(n, moneyCurrency(c.spend) || planCurrency))}
          <BilledInLabel billedIn={c.billedIn} planCurrency={planCurrency} money={c.spend} currencyNotRecorded={c.currencyNotRecorded} note={c.billedNote} surface="campaign" />
        </span>
      ),
    },
    {
      key: "sales",
      header: "Sales",
      numeric: true,
      sortValue: (c) => figureValue(c.sales) ?? -1,
      render: (c) =>
        figureValue(c.sales) === undefined ? (
          <span className="text-muted-foreground" title={absentReason(c.sales) ?? "Not available yet"}>
            –
          </span>
        ) : (
          figureText(c.sales, (n) => formatMoney(n, moneyCurrency(c.sales) || planCurrency))
        ),
    },
    ...(noPlan
      ? []
      : ([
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
        ] as BreakdownColumn<CampaignRow>[])),
    {
      key: "manage",
      header: "Manage",
      render: (c) => {
        const l = live.get(metaLiveKey(c));
        return (
          <span className="inline-flex flex-wrap items-center gap-2">
            <Link href={pageHref(c)} className="text-state-info-on-tint hover:underline">
              {c.outside ? "View" : "Start, pause or edit"}
            </Link>
            {c.platform === "meta" && <MetaRowManage row={c} live={l} liveReady={liveReady} businessId={businessId} />}
          </span>
        );
      },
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
        <strong className="font-semibold text-foreground">Total</strong> · {listed} {listed === 1 ? "campaign" : "campaigns"} listed · whole business: ad spend {figureText(data.totals.spend, (n) => formatMoney(n, planCurrency))}
        {data.totals.sales !== undefined && figureValue(data.totals.sales) !== undefined ? ` · sales from ads ${figureText(data.totals.sales, (n) => formatMoney(n, moneyCurrency(data.totals.sales) || planCurrency))}` : ""}
        {noPlan ? "" : `${totalOutcomes !== undefined ? ` · ${figureText(data.totals.outcomes)} ${unit.many}` : ""} · ${efficiencyText(metric, data.totals.efficiency, planCurrency, unit.one)}`}
      </p>
      <p className="text-micro text-muted-foreground">
        {noPlan
          ? "Results are counted once Growth is set up. Spend is shown in each campaign's own currency."
          : "Sales credit goes to a channel, not a campaign: a campaign shows sales only when it is the only one with spend on its channel."}
      </p>
    </div>
  );
}

function SpendByChannel({ data, windowWords }: { data: ChannelsResponse; windowWords: string }) {
  const rows = spendByPlatform(data);
  const currency = moneyCurrency(data.totals.spend);
  const unit = unitFor(data.outcome.kind);
  const noPlan = data.mandate === "none";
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
                {formatMoney(r.spend, r.currency || currency)}
                {noPlan ? "" : ` · ${efficiencyText(data.efficiency.metric, r.efficiency, currency, unit.one)}`}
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
