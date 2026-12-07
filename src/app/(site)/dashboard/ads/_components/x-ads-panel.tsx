"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNewCampaignRequest } from "./use-new-campaign-request";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { CeilingRefusalButton } from "@/components/ads/ceiling-refusal-button";
import { ceilingRefusalFixOf, type CeilingRefusalFix } from "@/lib/ads-ceiling-refusal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ConfirmAction } from "@/components/console/confirm-action";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/molecules/empty-state";
import { Megaphone, Plus, RefreshCw } from "lucide-react";
import {
  xAdsApi,
  dollarsToMicros,
  microsToDollars,
  type XCampaign,
} from "@/lib/api/x-ads";
import {
  ADS_CHANNEL_PARAM,
  getAdsChannel,
  panelConnection,
  type AdsChannelKey,
  type AdsIntegrationRow,
} from "../ads-channels";
import { formatMoneyOrNumber } from "@/lib/outcome-value";
import { xAdsAccountChoice } from "@/lib/x-ads-accounts-view";
import { CHOOSE_AD_ACCOUNTS } from "@/lib/ad-account-copy";
import {
  campaignCurrency,
  currencyForCampaign,
  deriveAccountCurrency,
  fundingNotice,
  fundingOptions,
  dailyBudgetLine,
  fundingSelection,
  normalizeCurrency,
  totalsCurrency,
} from "./x-ads-money";

/**
 * X Ads panel, rendered inside the shared Ads hub
 * (`/dashboard/ads?channel=x`). The hub owns the page header, channel
 * selector; this component owns everything below it,
 * including its own connection gate and ad-account selector.
 */

const ACCOUNT_PARAM = "account";
const ANALYTICS_RANGE_DAYS = 30;

export function XAdsPanel({ channelKey }: { channelKey: AdsChannelKey }) {
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () =>
      api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });

  // ★THE HUB'S RULE (D-03b): `panelConnection`, over the state the hub picks
  //  this tab by, so the two cannot disagree.
  const { isConnected, needsReauth } = useMemo(
    () => panelConnection(integrations.data?.integrations ?? [], getAdsChannel("x")),
    [integrations.data]
  );
  // A stale connection is still a connection — show the panel with a reconnect
  // banner, not the "Connect X Ads" empty state, matching what the hub's
  // channel picker assumes when it counts needs_reauth as connected. NOTE the
  // asymmetry with LinkedIn Ads: its campaign list is a local DB read, so it
  // keeps working while stale, whereas every X list is fetched live through a
  // connection the api requires to be "active" — hence the different banner
  // copy and the accounts error branch below.

  if (integrations.isLoading) {
    return <PanelShell loading />;
  }

  // isPending/isLoading are false on error in TanStack v5, so without this an
  // API blip would tell an already-connected customer to "Connect X Ads".
  if (integrations.isError) {
    return (
      <PanelShell>
        <EmptyState
          icon={Megaphone}
          title="Couldn't check your connections"
          description="We couldn't load your integration status just now. Refresh in a moment — your campaigns are unaffected."
        />
      </PanelShell>
    );
  }

  if (!isConnected) {
    return (
      <PanelShell>
        <EmptyState
          icon={Megaphone}
          title="Connect X Ads to launch campaigns"
          description="Once connected, you can create and manage promoted-tweet campaigns from here."
          action={{ label: "Connect X Ads", href: "/dashboard/integrations" }}
        />
      </PanelShell>
    );
  }

  return (
    <PanelShell>
      {needsReauth ? (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex items-center justify-between gap-4 p-4 text-sm">
            <span>
              Your X Ads connection is <span className="font-medium">stale</span>.
              Reconnect to load your ad accounts and campaigns — unlike LinkedIn
              Ads, X campaigns are read live from X, so nothing lists until the
              connection is refreshed.
            </span>
            <Link
              href="/dashboard/integrations"
              className="font-medium text-warning-on-tint underline underline-offset-4"
            >
              Reconnect
            </Link>
          </CardContent>
        </Card>
      ) : null}
      <ConnectedView channelKey={channelKey} />
    </PanelShell>
  );
}

function ConnectedView({ channelKey }: { channelKey: AdsChannelKey }) {
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const queryAccountId = params.get(ACCOUNT_PARAM) ?? null;
  // `?new=1` (the New campaign button) opens the New campaign dialog straight away, on arrival and whenever it appears while this
  // panel is on screen. It is dropped from the URL, so closing it, a reload or Back never reopens it (the Meta panel's rule).
  const newRequest = useNewCampaignRequest(channelKey);
  const openNewCampaign = newRequest.requested;

  const accounts = useQuery({
    queryKey: ["x-ads-accounts"],
    queryFn: () => xAdsApi.listAccounts(),
  });

  // Build every URL from useSearchParams, never window.location: the hub
  // writes the same URL (the `channel` param), and router navigation commits in
  // a transition, so a window.location read can still hold the superseded URL —
  // this effect would then clobber a channel switch the user just made.
  //
  // isActiveChannel covers the OTHER window: on a cold load the hub is still
  // pinning `?channel=` while this panel is already mounted, and writing
  // `account` from those param-less searchParams would drop the channel the pin
  // is about to add. (A switch AWAY from X is handled by the hub unmounting this
  // panel synchronously via its pendingChannel state, not by this guard.)
  const isActiveChannel = params.get(ADS_CHANNEL_PARAM) === channelKey;
  const replaceSearch = newRequest.replaceSearch;
  const setAccountParam = useCallback((next: string) => replaceSearch((search) => search.set(ACCOUNT_PARAM, next)), [replaceSearch]);

  // ★THE BUSINESS'S OWN CHOICE COMES FROM THE API WITH THE LIST (`enabledIds`, `defaultId`), and the page opens on its default,
  // never the first listed (MR-G3). Enabled accounts get full controls; every OTHER account on the login stays reachable in a
  // pause-only view, because stopping spend is never cut off. Depend on the id (a primitive), not on accounts.data (a fresh
  // array on every refetch), so the effect doesn't refire on every refetch.
  const choice = xAdsAccountChoice(accounts.data?.accounts ?? [], accounts.data?.enabledIds ?? [], accounts.data?.defaultId, queryAccountId);
  const preselectId = choice.preselectId;
  useEffect(() => {
    if (isActiveChannel && !queryAccountId && preselectId) {
      setAccountParam(preselectId);
    }
  }, [isActiveChannel, queryAccountId, preselectId, setAccountParam]);

  const accountId = choice.selectedId;
  // ★A `?account=` THE LOGIN DOES NOT LIST IS REWRITTEN TO THE ACCOUNT SHOWN, so the address bar never names one thing while the
  // page shows another. Only once the list has loaded (an empty list is not "unlisted"), and only on this channel's own URL.
  const listedIds = (accounts.data?.accounts ?? []).map((a) => a.id).join(",");
  useEffect(() => {
    if (isActiveChannel && accounts.data && queryAccountId && accountId && queryAccountId !== accountId && !listedIds.split(",").includes(queryAccountId)) {
      setAccountParam(accountId);
    }
  }, [isActiveChannel, accounts.data, queryAccountId, accountId, listedIds, setAccountParam]);
  // The selected account is not one this business runs new spend in: pause switches and analytics only.
  const pauseOnly = !choice.selectedEnabled;
  // With no dialog to open (no account, or a pause-only one) a New campaign request is spent, so a later switch never opens it unasked.
  if (openNewCampaign && accounts.data && (!accountId || pauseOnly)) newRequest.consume();

  const campaigns = useQuery({
    queryKey: ["x-ads-campaigns", accountId],
    queryFn: () => xAdsApi.listCampaigns(accountId!),
    enabled: !!accountId,
  });

  // X's account object has no currency; it lives on funding instruments. Same
  // key as CreateCampaignDialog's query, so the dialog reuses this one request.
  const fundingInstruments = useQuery({
    queryKey: ["x-ads-funding", accountId],
    queryFn: () => xAdsApi.listFundingInstruments(accountId!),
    enabled: !!accountId,
  });
  const accountCurrency = deriveAccountCurrency(fundingInstruments.data);

  const analytics = useQuery({
    queryKey: [
      "x-ads-analytics",
      accountId,
      campaigns.data?.map((c) => c.id).join(","),
    ],
    queryFn: () => {
      const ids = (campaigns.data ?? []).map((c) => c.id);
      if (ids.length === 0) {
        return Promise.resolve([]);
      }
      const end = new Date();
      const start = new Date(
        end.getTime() - ANALYTICS_RANGE_DAYS * 24 * 60 * 60 * 1000
      );
      return xAdsApi.analytics({
        accountId: accountId!,
        campaignIds: ids,
        // Date-only: the api validates ^\d{4}-\d{2}-\d{2}$, so a full ISO
        // timestamp 400s and every KPI silently renders "—".
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      });
    },
    enabled: !!accountId && (campaigns.data?.length ?? 0) > 0,
  });

  // Capture accountId in mutation variables (not the outer closure) so a
  // mid-flight account switch can't redirect onSuccess invalidation to the
  // newly-selected account's cache while the response was for the previous one.
  const setStatus = useMutation({
    mutationFn: ({
      accountId: forAccount,
      campaignId,
      status,
    }: {
      accountId: string;
      campaignId: string;
      status: "ACTIVE" | "PAUSED";
    }) => xAdsApi.setCampaignStatus(forAccount, campaignId, status),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["x-ads-campaigns", variables.accountId],
      });
    },
    onError: (err: unknown) => {
      // Rendering the server's message IS correct here, unlike on the
      // LinkedIn surfaces. The x-ads route sanitizes upstream errors at
      // the boundary (`failFrom`, routes/x-ads/index.ts) — X's raw body
      // is logged, never returned — so every message that reaches this
      // point is curated copy: "X is rate-limiting us — try again in a
      // minute.", "Your X Ads connection needs to be reconnected."
      // Replacing it with a generic toast would LOSE information.
      const message = err instanceof ApiError ? err.message : "Couldn't update campaign status.";
      toast.error(message);
    },
  });

  const totals = useMemo(() => {
    const list = analytics.data ?? [];
    if (list.length === 0) return null;
    return list.reduce(
      (acc, a) => {
        acc.spend += a.spend;
        acc.impressions += a.impressions;
        acc.engagements += a.engagements;
        return acc;
      },
      { spend: 0, impressions: 0, engagements: 0 }
    );
  }, [analytics.data]);

  // Each campaign bills in ITS funding instrument's currency, not the account's.
  const currencyByCampaign = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const c of campaigns.data ?? []) {
      map.set(c.id, campaignCurrency(c, fundingInstruments.data, accountCurrency));
    }
    return map;
  }, [campaigns.data, fundingInstruments.data, accountCurrency]);

  // The tiles sum across campaigns, which is only a figure when they all bill
  // in one currency. A row with no matching campaign takes the account's.
  const spendCurrency = totalsCurrency(
    (analytics.data ?? []).map((a) => ({
      currency: currencyForCampaign(currencyByCampaign, a.id, accountCurrency),
      spend: a.spend,
    })),
    accountCurrency
  );

  const cpe = totals && totals.engagements > 0 ? totals.spend / totals.engagements : null;
  // Money waits on the funding list too: before it lands, the currency is not
  // yet known, and a bare number would flash where a symbol belongs. "pending"
  // rather than isLoading: a query paused offline with no data is pending but
  // NOT loading in react-query v5, and would otherwise render bare.
  const fundingPending = fundingInstruments.status === "pending";
  const moneyLoading = analytics.isLoading || fundingPending;
  // Only when there is no list: a failed BACKGROUND refetch keeps the old one,
  // whose currencies are still good (same rule as fundingNotice's "error").
  const currencyNote =
    fundingPending && fundingInstruments.fetchStatus === "paused"
      ? "Offline — currency will show when you reconnect"
      : fundingInstruments.isError && !fundingInstruments.data
        ? "Currency unknown — couldn't load funding sources"
        : null;

  if (accounts.isLoading) {
    return <SkeletonStack />;
  }

  // A failed fetch is NOT "no ad accounts". /ad-accounts requires a connection
  // with status "active", so a stale (needs_reauth) connection fails here with
  // NOT_CONNECTED — as does any upstream X error — both of which used to render
  // as "your X account doesn't have any ad accounts", sending the user to
  // ads.x.com for nothing.
  // ★ONLY WHEN THERE IS NOTHING TO SHOW: a failed BACKGROUND refetch keeps the accounts it already has, and the pause switches with them.
  if (accounts.isError && !accounts.data) {
    return (
      <EmptyState
        icon={RefreshCw}
        title="Couldn't load your ad accounts"
        description="X didn't return your ad accounts. If your X Ads connection is stale, reconnect it — otherwise try again in a moment."
        action={{ label: "Check connection", href: "/dashboard/integrations" }}
      />
    );
  }

  if ((accounts.data?.accounts ?? []).length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title="No ad accounts found"
        description="Your X account doesn't have any ad accounts associated. Set one up at ads.x.com first."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* ★NOTHING ENABLED: say so, and still show the accounts and what is running (pause-only below). */}
      {choice.enabled.length === 0 ? (
        <Card className="border-warning/30 bg-warning/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <span>
              <span className="font-medium">Choose your X ad accounts.</span> {CHOOSE_AD_ACCOUNTS}
            </span>
            <Link href="/dashboard/integrations" className="font-medium text-warning-on-tint underline underline-offset-4">
              Open Connected accounts
            </Link>
          </CardContent>
        </Card>
      ) : choice.needsDefault ? (
        <p className="text-xs text-muted-foreground" role="status">
          Pick a default in Connected accounts.
        </p>
      ) : null}
      {/* Account selector + KPIs */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">
            Ad account
          </Label>
          <div className="flex items-center gap-2">
          <Select value={accountId ?? undefined} onValueChange={setAccountParam}>
            <SelectTrigger aria-label="Ad account" className="w-72">
              <SelectValue placeholder="Choose an ad account" />
            </SelectTrigger>
            <SelectContent>
              {/* The item text is the NAME only, so the closed trigger shows just the name; "Default" is a pill beside it. */}
              {choice.enabled.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
              {choice.others.length > 0 ? (
                <>
                  {choice.enabled.length > 0 ? <SelectSeparator /> : null}
                  <SelectGroup>
                    <SelectLabel>Other accounts on your X login</SelectLabel>
                    {choice.others.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </>
              ) : null}
            </SelectContent>
          </Select>
          {accountId !== null && accountId === accounts.data?.defaultId && choice.enabled.length > 1 ? (
            <Badge variant="secondary">Default</Badge>
          ) : null}
          </div>
        </div>
        {accountId && !pauseOnly && (
          // Keyed by account: switching accounts remounts the dialog, so no
          // funding id (or half-typed form) from the previous account survives.
          <CreateCampaignDialog
            key={accountId}
            accountId={accountId}
            openRequest={openNewCampaign}
            onRequestSpent={newRequest.consume}
            onCreated={() =>
              queryClient.invalidateQueries({ queryKey: ["x-ads-campaigns", accountId] })
            }
          />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title={`Spend (${ANALYTICS_RANGE_DAYS}d)`}
          value={
            !totals
              ? undefined
              : spendCurrency.kind === "mixed"
                ? "Mixed currencies"
                : formatMoneyOrNumber(totals.spend, spendCurrency.currency)
          }
          loading={moneyLoading}
        />
        <KpiCard
          title="Impressions"
          value={totals ? compact(totals.impressions) : undefined}
          loading={analytics.isLoading}
        />
        <KpiCard
          title="Engagements"
          value={totals ? compact(totals.engagements) : undefined}
          loading={analytics.isLoading}
        />
        <KpiCard
          title="CPE"
          value={
            cpe == null || spendCurrency.kind === "mixed"
              ? "—"
              : formatMoneyOrNumber(cpe, spendCurrency.currency)
          }
          subtitle={
            cpe != null && spendCurrency.kind === "mixed"
              ? "Cost per engagement · mixed currencies"
              : "Cost per engagement"
          }
          loading={moneyLoading}
        />
      </div>
      {/* Under the tiles, not in their subtitles: a loading tile shows only a
          skeleton, and the offline note has to be read WHILE they load. */}
      {currencyNote ? (
        <p className="-mt-3 text-xs text-muted-foreground" role="status">
          {currencyNote}
        </p>
      ) : null}

      {pauseOnly ? (
        <p className="text-sm text-muted-foreground" role="status">
          Peakhour does not run new spend in this account. You can pause what is running.
        </p>
      ) : null}

      {/* Campaigns table */}
      <Card>
        <CardContent className="p-0">
          {campaigns.isLoading ? (
            <div className="p-5">
              <Skeleton className="h-48 w-full" />
            </div>
          ) : campaigns.isError ? (
            // A failed fetch is not "no campaigns". Same trap the ad-accounts
            // list had: telling someone with live campaigns to create their
            // first one. Reachable when the api refuses the chosen account
            // (403) or X is briefly unavailable.
            <div className="p-8">
              <EmptyState
                icon={RefreshCw}
                title="Couldn't load campaigns"
                description="X didn't return this account's campaigns. Try again in a moment, or pick a different ad account."
              />
            </div>
          ) : (campaigns.data ?? []).length === 0 ? (
            <div className="p-8">
              <EmptyState
                icon={Megaphone}
                title="No campaigns yet"
                description={pauseOnly ? "Nothing is running in this account." : "Create your first campaign to start promoting tweets."}
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 bg-background">Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Daily budget</TableHead>
                  <TableHead className="text-right">Spend (30d)</TableHead>
                  <TableHead className="w-24 text-right">Active</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(campaigns.data ?? []).map((c) => (
                  <CampaignRow
                    key={c.id}
                    campaign={c}
                    spend={analytics.data?.find((a) => a.id === c.id)?.spend}
                    currency={currencyForCampaign(currencyByCampaign, c.id, accountCurrency)}
                    moneyLoading={moneyLoading}
                    pauseOnly={pauseOnly}
                    onToggle={(next) =>
                      setStatus.mutate({ accountId: accountId!, campaignId: c.id, status: next })
                    }
                    pending={
                      setStatus.isPending && setStatus.variables?.campaignId === c.id
                    }
                  />
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {pauseOnly ? null : (
        <p className="text-xs text-muted-foreground">
          Drilldowns into line items, promoted tweets, and per-campaign analytics
          are coming. Pause/resume and campaign creation are live.
        </p>
      )}
    </div>
  );
}

function CampaignRow({
  campaign,
  spend,
  currency,
  moneyLoading,
  pauseOnly,
  onToggle,
  pending,
}: {
  campaign: XCampaign;
  spend: number | undefined;
  currency: string | null;
  moneyLoading: boolean;
  /** Not an account this business runs new spend in: the switch can pause a running campaign and nothing else. */
  pauseOnly: boolean;
  onToggle: (next: "ACTIVE" | "PAUSED") => void;
  pending: boolean;
}) {
  const isActive = campaign.status === "ACTIVE";
  // Made outside Peakhour: the api answers a status change only for a campaign it has on record, so no switch is offered (an older api omits the flag: on record).
  const outside = campaign.onRecord === false;
  // CA-0a: starting spend is confirmed; pausing is not (anyone can pause, at once).
  const [confirmingStart, setConfirmingStart] = useState(false);
  const money = (amount: number) =>
    moneyLoading ? (
      <Skeleton className="ml-auto h-4 w-16" />
    ) : (
      formatMoneyOrNumber(amount, currency)
    );
  return (
    <TableRow>
      <TableCell className="sticky left-0 z-10 bg-background font-medium">
        {campaign.name}
        {outside ? <span className="block text-xs font-normal text-muted-foreground">{X_OUTSIDE_PEAKHOUR}</span> : null}
      </TableCell>
      <TableCell>
        <Badge variant={isActive ? "default" : "secondary"}>
          {campaign.status}
        </Badge>
      </TableCell>
      <TableCell className="hidden text-right tabular-nums md:table-cell">
        {money(microsToDollars(campaign.dailyBudgetAmountLocalMicro))}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {spend != null ? money(spend) : "—"}
      </TableCell>
      <TableCell className="text-right">
        {outside ? null : (
          <Switch
            checked={isActive}
            onCheckedChange={(next) => (next ? setConfirmingStart(true) : onToggle("PAUSED"))}
            disabled={pending || (pauseOnly && !isActive)}
            aria-label={`${isActive ? "Pause" : "Activate"} campaign ${campaign.name}`}
          />
        )}
        <ConfirmAction
          open={confirmingStart}
          onOpenChange={setConfirmingStart}
          title={`Start campaign "${campaign.name}"?`}
          what={`It starts spending on X at its daily budget of ${formatMoneyOrNumber(microsToDollars(campaign.dailyBudgetAmountLocalMicro), currency)}.`}
          where="Billed by X to your ad account"
          stops="Until you pause it, or it reaches its end date"
          cost={`${formatMoneyOrNumber(microsToDollars(campaign.dailyBudgetAmountLocalMicro), currency)} ad spend a day, billed by X`}
          confirmLabel="Yes, start it"
          pending={pending}
          onConfirm={() => onToggle("ACTIVE")}
        />
      </TableCell>
    </TableRow>
  );
}

/** The one line on a campaign Peakhour did not make: Pause and Activate are not offered, because the api would refuse them. */
export const X_OUTSIDE_PEAKHOUR = "Made outside Peakhour. Change it in X Ads Manager.";

function CreateCampaignDialog({
  accountId,
  onCreated,
  openRequest = false,
  onRequestSpent,
}: {
  accountId: string;
  onCreated: () => void;
  /** Opens the dialog, on mount or whenever it turns true (the `?new=1` request). */
  openRequest?: boolean;
  /** The request opened the dialog: spent, so a remount (another account) never opens it again. */
  onRequestSpent?: () => void;
}) {
  const [open, setOpen] = useState(openRequest);
  useEffect(() => {
    if (!openRequest) return;
    setOpen(true);
    void fundingInstruments.refetch({ cancelRefetch: false });
    onRequestSpent?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a request is spent when it opens the dialog
  }, [openRequest]);
  const [name, setName] = useState("");
  const [fundingId, setFundingId] = useState<string>("");
  const [dailyBudget, setDailyBudget] = useState("10");
  const [error, setError] = useState<string | null>(null);
  const [ceilingFix, setCeilingFix] = useState<CeilingRefusalFix | undefined>();
  const fundingInstruments = useQuery({
    queryKey: ["x-ads-funding", accountId],
    queryFn: () => xAdsApi.listFundingInstruments(accountId),
  });
  const notice = fundingNotice(fundingInstruments);
  const options = fundingOptions(fundingInstruments.data);
  // Read against the CURRENT list: an id it no longer holds is no selection,
  // and a refetch can turn the chosen card inactive — then Create disables
  // (instead of earning a 400) and the note below says why.
  const selection = fundingSelection(fundingInstruments.data, fundingId);
  const selected = fundingInstruments.data?.find((f) => f.id === fundingId);
  const fundingCurrency =
    selection === "none" ? null : normalizeCurrency(selected?.currency);

  // The list is shared with the panel and may be stale by now — the notices
  // below send people to X Ads Manager to fix their cards, and coming back
  // must show the result. cancelRefetch: false joins a fetch already running.
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) void fundingInstruments.refetch({ cancelRefetch: false });
  };

  const create = useMutation({
    mutationFn: () =>
      xAdsApi.createCampaign({
        accountId,
        name: name.trim(),
        fundingInstrumentId: fundingId,
        dailyBudgetAmountLocalMicro: dollarsToMicros(parseFloat(dailyBudget)),
        status: "PAUSED",
        startTime: new Date().toISOString(),
      }),
    onSuccess: () => {
      setOpen(false);
      setName("");
      setFundingId("");
      setDailyBudget("10");
      setCeilingFix(undefined);
      setError(null);
      onCreated();
    },
    onError: (err: unknown) => {
      setError(err instanceof ApiError ? err.message : "Failed to create campaign.");
      setCeilingFix(ceilingRefusalFixOf(err));
      // The card changed between load and submit (peakhour-api#1557): the
      // message above says so, and a fresh list shows what can be billed now.
      if (
        err instanceof ApiError &&
        (err.code === "FUNDING_INSTRUMENT_NOT_ACTIVE" ||
          err.code === "FUNDING_INSTRUMENT_NOT_FOUND")
      ) {
        void fundingInstruments.refetch();
      }
    },
  });

  const dailyDollars = parseFloat(dailyBudget);
  const valid =
    name.trim().length > 0 &&
    selection === "billable" &&
    Number.isFinite(dailyDollars) &&
    dailyDollars > 0;

  // Both amounts when the funding source bills in another currency than the plan; it never blocks Create.
  // ★NO REQUEST PER KEYSTROKE, NO FLICKER (MR-G3 Q7): the typed amount is debounced 400 ms, and the previous answer stays on
  // screen while the next one loads.
  const settledDollars = useDebouncedValue(Number.isFinite(dailyDollars) ? dailyDollars : null, 400);
  const planBudget = useQuery({
    queryKey: ["x-ads-budget-plan", fundingCurrency, settledDollars],
    queryFn: () => xAdsApi.budgetInPlanCurrency(settledDollars!, fundingCurrency!),
    enabled: open && !!fundingCurrency && settledDollars !== null && settledDollars > 0,
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 5 * 60_000,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4 mr-1.5" />
          New X campaign
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New campaign</DialogTitle>
          <DialogDescription>
            Starts paused so you can attach line items and promoted tweets before going live.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="x-camp-name">Name</Label>
            <Input
              id="x-camp-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. April brand awareness"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="x-camp-funding">Funding instrument</Label>
            <Select
              value={selection === "none" ? "" : fundingId}
              onValueChange={setFundingId}
            >
              <SelectTrigger id="x-camp-funding">
                <SelectValue placeholder={
                  fundingInstruments.isLoading
                    ? "Loading…"
                    : notice === "offline"
                      ? "Waiting for a connection…"
                      : "Choose a funding source"
                } />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o.id} value={o.id} disabled={!o.selectable}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {notice === "empty" ? (
              <FundingSetupNote lead="This X ads account has no funding source yet. Add a payment method in" />
            ) : notice === "none-active" ? (
              <FundingSetupNote lead="This X ads account has no active funding source. Reactivate or add a payment method in" />
            ) : selection === "inactive" ? (
              <p className="text-xs text-destructive" role="status">
                That funding source is no longer active — pick another.
              </p>
            ) : notice === "error" ? (
              // Offered in place, not left to "close and reopen": a retry the
              // merchant can see beats one they have to know about.
              <p className="text-xs text-destructive" role="status">
                Couldn&apos;t load funding sources.{" "}
                <button
                  type="button"
                  onClick={() => fundingInstruments.refetch()}
                  disabled={fundingInstruments.isFetching}
                  className="font-medium underline underline-offset-4 disabled:opacity-50"
                >
                  {fundingInstruments.isFetching ? "Retrying…" : "Try again"}
                </button>
              </p>
            ) : notice === "offline" ? (
              <p className="text-xs text-muted-foreground" role="status">
                You&apos;re offline — funding sources will load when you reconnect.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="x-camp-budget">Daily budget</Label>
            <Input
              id="x-camp-budget"
              type="number"
              min="1"
              step="1"
              value={dailyBudget}
              onChange={(e) => setDailyBudget(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {fundingCurrency
                ? `In ${fundingCurrency}, the funding source's currency.`
                : "In the funding instrument's currency."}{" "}
              Stored as micros server-side.
            </p>
            {/* The whole line follows the settled amount, so the number and its "(about ...)" always agree and nothing flickers. */}
            {fundingCurrency && settledDollars !== null && settledDollars > 0 ? (
              <p className="text-xs text-muted-foreground" role="status">
                {dailyBudgetLine(settledDollars, fundingCurrency, planBudget.isPlaceholderData ? undefined : planBudget.data, formatMoneyOrNumber)}
              </p>
            ) : null}
          </div>

          {error && (
            <p className="text-sm text-destructive" role="status">{error}</p>
          )}
          {error && ceilingFix ? <CeilingRefusalButton fix={ceilingFix} /> : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => create.mutate()}
            disabled={!valid || create.isPending}
            aria-busy={create.isPending}
          >
            {create.isPending ? "Creating…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** `value`, once it has stopped changing for `ms`. */
function useDebouncedValue<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** A funding-setup note ending in the X Ads Manager link; `lead` is the sentence before it. */
function FundingSetupNote({ lead }: { lead: string }) {
  return (
    <p className="text-xs text-muted-foreground" role="status">
      {lead}{" "}
      <a
        href="https://ads.x.com"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium underline underline-offset-4"
      >
        X Ads Manager (ads.x.com)
      </a>
      , then come back to create a campaign.
    </p>
  );
}

/** Panel-level wrapper. Header now lives in the Ads hub shell. */
function PanelShell({ children, loading }: { children?: React.ReactNode; loading?: boolean }) {
  return <div className="space-y-6">{loading ? <SkeletonStack /> : children}</div>;
}

function SkeletonStack() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  loading,
}: {
  title: string;
  value?: string | number;
  subtitle?: string;
  loading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-16" />
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {title}
            </p>
            <p className="text-2xl font-bold mt-1 tabular-nums">{value ?? "—"}</p>
            {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function compact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}
