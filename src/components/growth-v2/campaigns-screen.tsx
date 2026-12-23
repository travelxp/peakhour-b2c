"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { AdvertisingDeclarationSection } from "@/components/ads/advertising-declaration-section";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { useBusinessZone } from "@/hooks/use-business-zone";
import { useGrowthV2Channels, type ChannelsResponse } from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { figureText, figureValue, formatMoney, formatPercent, unitFor } from "@/lib/growth-v2-figure";
import {
  PLATFORM_APPS,
  campaignPageHref,
  campaignsCsv,
  efficiencyText,
  channelWords,
  planResultOf,
  resultHeader,
  GOAL_WORDS,
  filterCampaigns,
  growthWindow,
  moneyCurrency,
  spendByPlatform,
  statusTone,
  statusWord,
  STATUS_GROUPS,
  goalsIn,
  campaignCells,
  planDraftRows,
  totalCells,
  windowRangeWords,
  type CampaignFilter,
  type CampaignRow,
  type MoreFilters,
  type StatusGroup,
} from "@/lib/growth-console";
import type { CampaignGoalKey } from "@/lib/api/growth-v2";
import { usePlanDrafts, useStartedPlans } from "@/components/growth-campaign/use-plan-drafts";
import { groupByPlan, hasMadeChannel, isListNarrowed, type PlanGroup } from "@/lib/campaign-plan-group";
import { channelStateWord } from "@/lib/api/campaign-plan";
import { startedPill } from "@/components/growth-campaign/started-screen";
import { BilledInLabel } from "./billed-in-label";
import { LeadFormCard } from "./lead-form-card";
import { CampaignsNoClock } from "./campaigns-no-clock";
import { useXOutsideCampaigns } from "./use-x-outside-campaigns";
import { LinkedInCampaignsNotice } from "@/components/growth-campaign/linkedin-campaign-parts";
import { CampaignsTabs } from "./campaigns-tabs";
import { CAMPAIGNS_COUNT_WINDOW, campaignsCountKey } from "./use-campaign-tab-counts";
import { useAuth } from "@/providers/auth-provider";
import { ChoiceSelect } from "@/components/growth-campaign/setting-editors/parts";
import { filterByMetaAccount, metaLiveKey, type MetaLive } from "@/lib/meta-live-campaigns";
import { MetaRowManage } from "./meta-row-actions";
import { useMetaLiveCampaigns } from "./use-meta-live-campaigns";

/**
 * Campaigns (T2 inside a T4 shell): one table across channels, ad spend in the plan's currency (each campaign says what it is billed in
 * when that differs), one window, ad spend by channel and the lead form card. Each campaign opens its own page (status, edit); a new one
 * starts from New campaign; the ad account is chosen in Connected accounts; conversion tracking is under Tracking.
 */
export function CampaignsScreen() {
  // The picker's "today" is the business's own day, never the browser's.
  const zone = useBusinessZone();
  const w = useWindow(zone);
  const gw = growthWindow(w);
  const q = useGrowthV2Channels(gw.key, gw.range);
  const data = q.data && "data" in q.data ? q.data.data : undefined;
  const refused = q.data && "refusal" in q.data ? q.data.refusal : undefined;
  const [filter, setFilter] = useState<CampaignFilter>("all");
  const [search, setSearch] = useState("");
  const [more, setMore] = useState<MoreFilters>({});

  const base = useMemo(() => data?.campaigns ?? [], [data]);
  // Instagram and Facebook rows made live: Meta's status now, and the campaigns made in Meta Ads Manager as extra rows. One bounded read per ad account, only when Instagram and Facebook are connected.
  const metaConnected = !!data?.health.some((h) => h.platform === "meta" && h.state !== "not_connected");
  const meta = useMetaLiveCampaigns(metaConnected, base, w.from, w.to);
  // X campaigns made in X Ads Manager, in the ad accounts this business has enabled: one bounded read, only when X is connected.
  const xConnected = !!data?.health.some((h) => h.platform === "x" && h.state !== "not_connected");
  const outside = useXOutsideCampaigns(xConnected);
  const [account, setAccount] = useState("");
  // Plans drafted and waiting for Start are rows too (no spend, nothing started): read from the plans engine's own list, which the started plans share.
  const drafts = usePlanDrafts();
  const planCurrency = data ? moneyCurrency(data.totals.spend, data.pacing.spentThisMonth) : "";
  const waiting = useMemo(() => planDraftRows(drafts.drafts, planCurrency), [drafts.drafts, planCurrency]);
  const rows = useMemo<CampaignRow[]>(() => [...meta.rows, ...outside.rows, ...waiting], [meta.rows, outside.rows, waiting]);
  const filtered = useMemo(() => filterByMetaAccount(filterCampaigns(rows, filter, search, more), meta.live, account), [rows, filter, search, more, meta.live, account]);
  // Leave the number of rows listed where the other tabs read it, so the badge is the same on every tab.
  const queryClient = useQueryClient();
  const { business } = useAuth();
  // Not while the plans waiting for Start could not be read: the number would leave rows out.
  // ★A COUNT IS PUBLISHED ONLY WHEN EVERY READ BEHIND THE LIST HAS FINISHED AND NONE FAILED: a list missing Meta's or X's own campaigns would put a short number on the tab.
  const metaDone = !metaConnected || (meta.ready && !meta.failed);
  const xDone = !xConnected || (outside.ready && !outside.failed);
  const listedCount = data && !q.isError && drafts.ready && !drafts.isError && metaDone && xDone ? rows.length : undefined;
  // ★ONLY ON THE DEFAULT WINDOW: a count over 7 days (rows that spent in it) would stand on the other tabs as "the number of campaigns". It is published under one window-free key.
  const onDefaultWindow = gw.key === CAMPAIGNS_COUNT_WINDOW;
  useEffect(() => {
    if (listedCount !== undefined && onDefaultWindow) queryClient.setQueryData(campaignsCountKey(business?._id), listedCount);
    // Republished on every refetch of the list (the dataUpdatedAt moves), so the strip on the other tabs follows what this page last listed.
  }, [listedCount, onDefaultWindow, q.dataUpdatedAt, queryClient, business?._id]);
  // ★A FAILED READ OVERRIDES THE CACHED NUMBER on this page: the strip shows no number, not the last one another visit published.
  const anyReadFailed = q.isError || drafts.isError || meta.failed || outside.failed;
  const started = useStartedPlans();
  // ★A FILTER, A SEARCH, A MORE-FILTER, AN AD ACCOUNT OR A NON-DEFAULT WINDOW NARROWS THE LIST (round 11): a starting plan's campaigns may only be filtered out, so its header-only group is not drawn then.
  const narrowed = isListNarrowed({ filter, search, more, account, onDefaultWindow });
  // Campaigns a plan made sit together under the plan; the table keeps every other campaign.
  const { groups, rest: shown } = useMemo(() => groupByPlan(filtered, started.plans, { listEmptyStarting: !narrowed }), [filtered, started.plans, narrowed]);
  // The chip counts follow the More filters and the ad account too, so a number is what the chip would list (search is not applied: it is the box above the table).
  const chips = useMemo(() => {
    const platforms = (Object.keys(PLATFORM_APPS) as Array<keyof typeof PLATFORM_APPS>).filter((p) => rows.some((c) => (c.waiting ? c.waiting.channels.includes(p) : c.platform === p)));
    const n = (key: CampaignFilter) => filterByMetaAccount(filterCampaigns(rows, key, "", more), meta.live, account).length;
    return [
      { key: "all", label: "All", count: n("all") },
      ...platforms.map((p) => ({ key: p, label: PLATFORM_APPS[p].label, count: n(p) })),
      { key: "running", label: "Running", count: n("running") },
    ];
  }, [rows, more, meta.live, account]);

  const downloadCsv = () => {
    if (!data) return;
    const blob = new Blob([campaignsCsv(filtered, moneyCurrency(data.totals.spend, data.pacing.spentThisMonth), planResultOf(data))], { type: "text/csv;charset=utf-8" });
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
        description={`Every paid campaign on your connected channels in one list. Ad spend in ${data ? moneyCurrency(data.totals.spend, data.pacing.spentThisMonth) || "each campaign's own currency" : "one currency"}, all over the same window: ${gw.words}.`}
        actions={
          <>
            <WindowPicker compare={false} noFuture timeZone={zone} />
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
      <CampaignsTabs counts={anyReadFailed ? { campaigns: null } : listedCount !== undefined && onDefaultWindow ? { campaigns: listedCount } : undefined} />
      <AdvertisingDeclarationSection />
      <LinkedInCampaignsNotice />

      {q.isError && !q.data ? (
        <ErrorState what="your campaigns" onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState shape="table" label="Loading your campaigns" />
      ) : refused ? (
        <CampaignsNoClock reason={refused === "NO_BUSINESS_CLOCK" ? "NO_BUSINESS_CLOCK" : "NO_MANDATE"} />
      ) : data ? (
        <>
          <Toolbar
            chips={chips}
            value={filter}
            onChange={(k) => setFilter(k as CampaignFilter)}
            search={{ value: search, onChange: setSearch, placeholder: "Search campaigns" }}
            moreFilters={<MoreFiltersPanel rows={rows} more={more} onMore={setMore} accounts={meta.accounts} account={account} onAccount={setAccount} />}
          />
          {drafts.isError && <p role="status" className="text-sm text-muted-foreground" data-slot="drafts-failed">Your plans waiting for Start could not be read just now, so they may be missing from this list.</p>}
          {meta.failed && <p role="status" className="text-sm text-muted-foreground" data-slot="meta-live-failed">Some Instagram and Facebook ad accounts could not be read just now, so campaigns made in Meta Ads Manager may be missing from this list.</p>}
          {outside.failed && <p role="status" className="text-sm text-muted-foreground" data-slot="x-outside-failed">Some X ad accounts could not be read just now, so campaigns made outside Peakhour may be missing from this list.</p>}
          <PlanGroups groups={groups} data={data} now={started.clock} />
          <CampaignTable data={data} rows={shown} listed={filtered.length} live={meta.live} liveReady={meta.ready && !meta.failed} businessId={meta.businessId} />
          <div className="grid gap-3.5 lg:grid-cols-2">
            <SpendByChannel data={data} windowWords={gw.words} />
            <LeadFormCard />
          </div>
        </>
      ) : null}
      {/* The lead form card is not a figure: it is there whether or not the table could be built. */}
      {!data && <LeadFormCard />}
    </PageShell>
  );
}

/**
 * Campaigns started from a plan, grouped under the plan (phase 4, G8): its name, whether it is fully started, and one line per channel campaign with its own status and spend.
 * A plan with no campaign in the list is not shown, EXCEPT a `starting` plan while nothing narrows the list: it is a header-only group so a fresh Start is always listed ("No campaign is made yet" when no channel is made, "Its campaigns are not in this list yet" when one is). Spend is summed only when every campaign reports it in one currency.
 */
export function PlanGroups({ groups, data, now }: { groups: PlanGroup[]; data: ChannelsResponse; /** the server's time (`useStartedPlans().clock`) */ now: number }) {
  if (groups.length === 0) return null;
  const planCurrency = moneyCurrency(data.totals.spend, data.pacing.spentThisMonth);
  return (
    <section aria-label="Campaigns started from a plan" className="flex flex-col gap-2" data-slot="plan-groups">
      {groups.map((g) => {
        const pill = startedPill(g.plan, now);
        return (
          <div key={g.plan.id} className="rounded-lg border bg-card" data-plan-id={g.plan.id}>
            <header className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <h2 className="font-display text-[0.9375rem] font-semibold">{g.plan.name}</h2>
              <StatusPill tone={pill.tone}>{pill.word}</StatusPill>
              <span className="text-sm text-muted-foreground">{g.items.length === 0 ? (hasMadeChannel(g.plan) ? "Its campaigns are not in this list yet" : "No campaign is made yet") : `${g.items.length} ${g.items.length === 1 ? "campaign" : "campaigns"} from one plan`}{g.spend ? ` · ${formatMoney(g.spend.value, g.spend.currency || planCurrency)} ad spend` : ""}</span>
              <Link className="ml-auto text-sm text-state-info-on-tint hover:underline" href={`${CAMPAIGNS_ROUTE}/${encodeURIComponent(g.plan.id)}/started`}>What Start did</Link>
            </header>
            {g.items.length > 0 && <ul className="divide-y border-t">
              {g.items.map(({ channel, row, result }) => (
                <li key={`${channel}:${row.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                  <span className="inline-flex min-w-40 items-center gap-1.5 whitespace-nowrap"><ChannelLogoStack channels={PLATFORM_APPS[row.platform].logos} size={13} />{PLATFORM_APPS[row.platform].label}</span>
                  <Link href={campaignPageHref(row)} className="min-w-0 flex-1 truncate font-semibold hover:underline">{row.name}</Link>
                  <StatusPill tone={statusTone(row.status)}>{statusWord(row)}</StatusPill>
                  <span className="text-muted-foreground" title={channelStateWord(result.state).word}>{figureText(row.spend, (n) => formatMoney(n, moneyCurrency(row.spend) || planCurrency))}</span>
                </li>
              ))}
            </ul>}
          </div>
        );
      })}
    </section>
  );
}

/**
 * Lead rows sort apart from order rows: a lead and an order are different units, never ranked against each other. The column's `group` keeps the lead rows BELOW the order rows in both
 * sort directions (a value offset would put them on top when ascending); `sortApart` orders within a group. A missing figure is `null`, which `sortRows` puts last in BOTH directions (a -1 would lead the ascending sort).
 */
export const leadGroup = (c: CampaignRow): number => (c.goal?.key === "leads" ? 1 : 0);
function sortApart(c: CampaignRow, orderValue: number | undefined, leadValue: number | undefined): number | null {
  return (c.goal?.key === "leads" ? leadValue : orderValue) ?? null;
}

/** What "More filters" holds: status, goal and, with more than one Instagram and Facebook ad account, the account. Each is a plain choice; nothing here changes a campaign. */
function MoreFiltersPanel({ rows, more, onMore, accounts, account, onAccount }: { rows: readonly CampaignRow[]; more: MoreFilters; onMore: (m: MoreFilters) => void; accounts: ReadonlyArray<{ id: string; name?: string }>; account: string; onAccount: (a: string) => void }) {
  const goals = goalsIn(rows);
  return (
    <div className="flex flex-col gap-3" data-slot="more-filters">
      <ChoiceSelect label="Status" items={[{ value: "any", label: "Any status" }, ...STATUS_GROUPS.map((g) => ({ value: g.key, label: g.label }))]} value={more.status ?? "any"} onChange={(v) => onMore({ ...more, status: v === "any" ? undefined : (v as StatusGroup) })} />
      {(goals.length > 0 || more.goal) && <ChoiceSelect label="Goal" items={[{ value: "any", label: "Any goal" }, ...(more.goal && !goals.some((g) => g.key === more.goal) ? [{ value: more.goal, label: GOAL_WORDS[more.goal] }] : []), ...goals.map((g) => ({ value: g.key, label: g.label }))]} value={more.goal ?? "any"} onChange={(v) => onMore({ ...more, goal: v === "any" ? undefined : (v as CampaignGoalKey) })} />}
      {accounts.length > 1 && <ChoiceSelect label="Instagram and Facebook ad account" items={[{ value: "all", label: "All ad accounts" }, ...accounts.map((a) => ({ value: a.id, label: a.name || a.id }))]} value={account || "all"} onChange={(v) => onAccount(v === "all" ? "" : v)} />}
    </div>
  );
}

function CampaignTable({ data, rows, listed, live, liveReady, businessId }: { data: ChannelsResponse; rows: CampaignRow[]; /** Campaigns in the list, including the ones shown under a plan above. */ listed: number; /** What Meta says now about each Instagram and Facebook row. */ live: ReadonlyMap<string, MetaLive>; /** The live read finished without a failure, so a Meta row with nothing from it is in an account the business has not enabled. */ liveReady: boolean; businessId: string }) {
  const planCurrency = moneyCurrency(data.totals.spend, data.pacing.spentThisMonth);
  // No Growth plan: nothing is counted, so the results are dashes that say why. Spend is in each campaign's own currency.
  const noPlan = data.mandate === "none";
  // A Peakhour-run Instagram and Facebook campaign opens in the ad account Meta says it is in.
  const pageHref = (c: CampaignRow) => {
    if (c.waiting) return c.waiting.href;
    const l = live.get(metaLiveKey(c));
    return l && !c.outside ? `${campaignPageHref(c)}&account=${encodeURIComponent(l.account)}` : campaignPageHref(c);
  };
  /** A cell: its text, with the reason as a tooltip and a note for a screen reader when it is a dash. */
  const cell = (c: { text: string; why?: string }) => (c.why ? <span className="text-muted-foreground" title={c.why}>{c.text}<span className="sr-only">. {c.why}</span></span> : c.text);
  const plan = planResultOf(data);
  const cells = (c: CampaignRow) => campaignCells(c, planCurrency, plan);
  const columns: BreakdownColumn<CampaignRow>[] = [
    {
      key: "name",
      header: "Campaign",
      sortValue: (c) => c.name.toLowerCase(),
      render: (c) => (
        <span className="inline-flex flex-col">
          <Link href={pageHref(c)} className="font-semibold hover:underline" aria-label={`${c.name}: ${c.outside ? "open" : "manage"} on ${channelWords(c)}`}>
            {c.name}
          </Link>
          {c.outside && <span data-slot="outside-note" className="text-micro text-muted-foreground">{c.platform === "meta" ? `Made in Meta Ads Manager · ${c.outside.accountName}.` : `Made outside Peakhour · ${c.outside.accountName}. Change it in X Ads Manager.`}</span>}
        </span>
      ),
    },
    {
      key: "channel",
      header: "Channel",
      render: (c) => {
        if (c.waiting && c.waiting.channels.length === 0) return <span className="whitespace-nowrap text-muted-foreground">{channelWords(c)}</span>;
        const platforms = c.waiting ? c.waiting.channels : [c.platform];
        return (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <ChannelLogoStack channels={[...new Set(platforms.flatMap((p) => PLATFORM_APPS[p].logos))]} size={13} />
            {channelWords(c)}
          </span>
        );
      },
    },
    { key: "goal", header: "Goal", sortValue: (c) => c.goal?.label ?? null, render: (c) => (c.goal ? c.goal.label : <span className="text-muted-foreground" title="This campaign records no goal">–</span>) },
    { key: "status", header: "Status", sortValue: (c) => statusWord(c), render: (c) => (c.waiting ? <Link href={c.waiting.href} className="no-underline"><StatusPill tone="high">{statusWord(c)}</StatusPill></Link> : <StatusPill tone={statusTone(c.status)}>{statusWord(c)}</StatusPill>) },
    {
      key: "spend",
      header: "Ad spend",
      numeric: true,
      sortValue: (c) => figureValue(c.spend) ?? null,
      render: (c) => (
        <span className="inline-flex flex-col items-end">
          {figureText(c.spend, (n) => formatMoney(n, moneyCurrency(c.spend) || planCurrency))}
          <BilledInLabel billedIn={c.billedIn} planCurrency={planCurrency} money={c.spend} currencyNotRecorded={c.currencyNotRecorded} note={c.billedNote} surface="campaign" />
        </span>
      ),
    },
    { key: "sales", header: "Sales", numeric: true, sortValue: (c) => figureValue(c.sales) ?? null, render: (c) => cell(cells(c).sales) },
    { key: "orders", header: resultHeader(data), numeric: true, group: leadGroup, sortValue: (c) => sortApart(c, plan && plan.kind !== "sales" ? figureValue(c.outcomes) : figureValue(c.orders), figureValue(c.leads)), render: (c) => cell(cells(c).orders) },
    { key: "return", header: "Return", numeric: true, sortValue: (c) => figureValue(c.roas) ?? null, render: (c) => cell(cells(c).ret) },
    { key: "cost", header: "Cost per result", numeric: true, group: leadGroup, sortValue: (c) => sortApart(c, plan && plan.kind !== "sales" ? figureValue(c.efficiency) : figureValue(c.costPerOrder), figureValue(c.costPerLead)), render: (c) => cell(cells(c).cost) },
    {
      key: "manage",
      header: "Manage",
      render: (c) => {
        const l = live.get(metaLiveKey(c));
        return (
          <span className="inline-flex flex-wrap items-center gap-2">
            <Link href={pageHref(c)} className="text-state-info-on-tint hover:underline">
              {c.waiting ? "Open the plan" : c.outside ? "View" : "Start, pause or edit"}
            </Link>
            {c.platform === "meta" && !c.waiting && <MetaRowManage row={c} live={l} liveReady={liveReady} businessId={businessId} />}
          </span>
        );
      },
    },
  ];
  const t = totalCells(data, planCurrency);
  const total = (k: { text: string; why?: string }) => (k.why ? <span title={k.why}>{k.text}<span className="sr-only">. {k.why}</span></span> : k.text);
  return (
    <div className="flex flex-col gap-1.5">
      <BreakdownTable
        caption={`Campaigns, ${data.campaignsBasis}`}
        columns={columns}
        rows={rows}
        rowKey={(c) => `${c.platform}:${c.id}`}
        initialSort={{ key: "spend", dir: "desc" }}
        // Nothing left for the table but plans above hold the rest: "No campaigns match" would be false.
        empty={rows.length === 0 && listed > 0 ? null : <p className="p-6 text-center text-sm text-muted-foreground">No campaigns match. Connect a channel or create one below.</p>}
        footer={[
          { span: 4, content: <span>Whole business <span className="font-normal text-muted-foreground">· {windowRangeWords(data.window.from, data.window.to)} · {listed} {listed === 1 ? "campaign" : "campaigns"} listed</span></span> },
          { numeric: true, content: total(t.spend) },
          { numeric: true, content: total(t.sales) },
          { numeric: true, content: total(t.orders) },
          { numeric: true, content: total(t.ret) },
          { numeric: true, content: total(t.cost) },
          { content: null },
        ]}
      />
      <p className="text-micro text-muted-foreground">
        {noPlan
          ? "Results are counted once Growth is set up. Spend is shown in each campaign's own currency."
          : "The total is the whole business. Orders are credited to a channel, not to a campaign, so a campaign shows sales, orders and return only when it is the only one spending on its channel. A lead campaign shows the leads its channel reports."}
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
                {noPlan ? "" : data.efficiency.metric === "roas" && r.roas !== undefined ? ` · ${r.roas.toFixed(1)}×` : ` · ${efficiencyText(data.efficiency.metric, r.efficiency, currency, unit.one)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
