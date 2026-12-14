"use client";

/**
 * Google Ads account scope for the account-level screens (Ad creatives callouts, Campaigns reports).
 *
 * Carried over from the old Google panel: the connection gate (not connected, stale connection banner), the ad accounts the business
 * enabled (default first), the login's other accounts (pause-only: nothing new is written there), the "choose your ad accounts"
 * notice, and the account picker kept in `?customer=`.
 *
 * Every read is keyed by the session's business, so a business switch never shows the last one's accounts.
 */
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { googleAdsApi, type GoogleAdAccount } from "@/lib/api/google-ads";
import { CHOOSE_AD_ACCOUNTS, PAUSE_ONLY_NOTICE } from "@/lib/ad-account-copy";
import { enabledAccounts } from "@/lib/ad-account-choice";
import { googleBareId, googleSelectedAccountId, otherGoogleAccounts } from "@/lib/google-ads-accounts";
import { googleAdsErrorMessage, googleAdsNeedsReconnect } from "@/lib/google-ads-view";
import { useAuth } from "@/providers/auth-provider";
import { getAdsChannel, panelConnection, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

const ACCOUNT_PARAM = "customer";
const LIST_STALE_MS = 60_000;

export interface GoogleAccountContext {
  account: GoogleAdAccount;
  /** The login's account the business did not enable: reads only, nothing new is written there. */
  pauseOnly: boolean;
}

function ConnectLink({ children }: { children: React.ReactNode }) {
  return (
    <Link href="/dashboard/integrations" className="font-medium underline underline-offset-4">
      {children}
    </Link>
  );
}

/** The one place the Google account is chosen on an account-level screen. `quiet` renders nothing (instead of a how-to-connect card) when there is nothing to scope to. */
export function GoogleAccountScope({ children, quiet = false }: { children: (ctx: GoogleAccountContext) => React.ReactNode; quiet?: boolean }) {
  const { business } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  const { isConnected, needsReauth } = React.useMemo(
    () => panelConnection(integrations.data?.integrations ?? [], getAdsChannel("google")),
    [integrations.data],
  );
  const accounts = useQuery({
    // Scoped by business: another business's answer is never served for this one.
    queryKey: ["google-ads-accounts", business?._id ?? "none"],
    queryFn: () => googleAdsApi.listAdAccounts(),
    enabled: !!business && isConnected,
    retry: false,
    staleTime: LIST_STALE_MS,
  });

  const requested = params?.get(ACCOUNT_PARAM) ?? null;
  const allListed = React.useMemo(() => accounts.data?.adAccounts.filter((a) => a.id.length > 0) ?? [], [accounts.data]);
  const list = React.useMemo(
    () => enabledAccounts(accounts.data ? { accounts: accounts.data.adAccounts, enabledIds: accounts.data.enabledIds, defaultId: accounts.data.defaultId } : undefined, googleBareId),
    [accounts.data],
  );
  const others = React.useMemo(() => otherGoogleAccounts(accounts.data), [accounts.data]);
  const accountId = googleSelectedAccountId(list, others, requested);
  const account = [...list, ...others].find((a) => a.id === accountId);
  const pauseOnly = accountId !== null && !list.some((a) => a.id === accountId);

  const setAccount = (next: string) => {
    const search = new URLSearchParams(params?.toString() ?? "");
    search.set(ACCOUNT_PARAM, next);
    router.replace(`${pathname}?${search.toString()}`, { scroll: false });
  };

  if (integrations.isPending) return quiet ? null : <LoadingState shape="table" label="Checking your Google Ads connection" />;
  if (integrations.isError) return quiet ? null : <ErrorState what="your connections" onRetry={() => void integrations.refetch()} />;
  if (!isConnected) {
    if (quiet) return null;
    return (
      <EmptyState
        title="Connect Google Ads"
        text="Connect the Google account that manages your Google Ads and its callouts and reports show here."
        action={<ConnectLink>Connect Google Ads</ConnectLink>}
      />
    );
  }
  if (accounts.isPending) return quiet ? null : <LoadingState shape="table" label="Loading your Google Ads accounts" />;
  if (accounts.isError) {
    if (quiet) return null;
    return (
      <ErrorState
        what="your Google Ads accounts"
        reason={googleAdsErrorMessage(accounts.error, "Google Ads didn't return your accounts. Try again in a moment.")}
        onRetry={googleAdsNeedsReconnect(accounts.error) ? undefined : () => void accounts.refetch()}
      />
    );
  }
  if (allListed.length === 0) {
    if (quiet) return null;
    return <EmptyState title="No Google Ads accounts found" text="The Google account you connected manages no Google Ads accounts. Create one in Google Ads, then reconnect." />;
  }

  return (
    <div className="space-y-3" data-slot="google-account-scope">
      {needsReauth ? (
        <p role="status" className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
          Your Google Ads connection is <b>stale</b>. Reading and changing things in Google Ads needs it reconnected. <ConnectLink>Reconnect</ConnectLink>
        </p>
      ) : null}
      {list.length === 0 ? (
        <p role="status" className="rounded-lg border bg-card p-3 text-sm">
          <b>Choose your ad accounts.</b> {allListed.length > 1 ? `${CHOOSE_AD_ACCOUNTS} Your Google login reaches more than one.` : "Choose the ad account this business may use in Connected accounts."}{" "}
          <ConnectLink>Choose ad accounts</ConnectLink>
        </p>
      ) : null}
      {allListed.length > 1 ? <AccountPicker account={account} list={list} others={others} onChange={setAccount} /> : null}
      {account ? (
        <>
          {pauseOnly ? <p className="text-sm text-muted-foreground">{PAUSE_ONLY_NOTICE}</p> : null}
          {/* Keyed by account: nothing typed or picked for one account carries to another. */}
          <React.Fragment key={account.id}>{children({ account, pauseOnly })}</React.Fragment>
        </>
      ) : null}
    </div>
  );
}

function accountLabel(a: GoogleAdAccount): string {
  return `${a.name}${a.currencyCode ? ` (${a.currencyCode})` : ""}${a.testAccount ? " — test account" : ""}`;
}

function AccountPicker({ account, list, others, onChange }: { account: GoogleAdAccount | undefined; list: GoogleAdAccount[]; others: GoogleAdAccount[]; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <ChannelLogo channel="google" size={16} />
      <span className="font-medium">Google Ads account</span>
      <Select value={account?.id} onValueChange={onChange}>
        <SelectTrigger aria-label="Google Ads account" className="w-80 max-w-full">
          <SelectValue placeholder="Choose an account" />
        </SelectTrigger>
        <SelectContent>
          {list.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {accountLabel(a)}
            </SelectItem>
          ))}
          {others.length > 0 ? (
            <SelectGroup>
              <SelectLabel>Other accounts on your Google login</SelectLabel>
              {others.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {accountLabel(a)}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
        </SelectContent>
      </Select>
    </div>
  );
}
