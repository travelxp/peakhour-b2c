"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState } from "@/components/console/page-states";
import { getAdsChannel, panelConnection, type AdsChannelKey, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { googleAdsApi } from "@/lib/api/google-ads";
import { metaAdsApi } from "@/lib/api/meta-ads";
import { enabledAccounts } from "@/lib/ad-account-choice";
import { googleBareId } from "@/lib/google-ads-accounts";
import { classifyMetaAccounts } from "@/lib/meta-ads-view";
import { MetaDatasetCard } from "./meta-dataset-card";
import { GoogleConversionTrackingSection } from "./google-conversion-section";
import { GoogleWebsiteConversionSection } from "./google-website-conversion-section";

const STALE_MS = 60_000;

/** A channel's conversion setup, or one line saying where to connect it. Nothing renders while connections load, so the page does not jump. */
function useConnected(key: AdsChannelKey) {
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  const connection = panelConnection(integrations.data?.integrations ?? [], getAdsChannel(key));
  return { pending: integrations.isPending, failed: integrations.isError, isConnected: connection.isConnected, retry: () => void integrations.refetch() };
}

/** The session has no business yet: nothing can be read, so say so rather than leave a skeleton up. */
function NoBusiness() {
  return (
    <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground" data-slot="conversion-no-business">
      Pick a business to set up conversions.
    </p>
  );
}

function NotConnected({ app, logos }: { app: string; logos: string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground" data-slot="conversion-not-connected">
      <ChannelLogoStack channels={logos} size={14} />
      {app} conversions are set up once {app} is connected. Connect it in{" "}
      <Link href="/dashboard/integrations" className="underline underline-offset-2">
        Connected accounts
      </Link>
      .
    </p>
  );
}

/** Instagram and Facebook: the dataset purchases are sent to (one per ad account the business enabled). */
export function MetaConversionSetup() {
  const { business } = useAuth();
  const link = useConnected("meta");
  const accounts = useQuery({
    queryKey: ["meta-ads-accounts", business?._id ?? "none"],
    queryFn: () => metaAdsApi.listAdAccounts(),
    enabled: link.isConnected && !!business,
    retry: false,
    staleTime: STALE_MS,
  });
  if (link.failed) return <ErrorState what="your connected accounts" onRetry={link.retry} />;
  if (link.pending || (link.isConnected && accounts.isPending && !!business)) return <Skeleton className="h-28 w-full" />;
  if (!link.isConnected) return <NotConnected app="Instagram and Facebook" logos={["instagram", "facebook"]} />;
  if (!business) return <NoBusiness />;
  if (accounts.isError) return <ErrorState what="your Instagram and Facebook ad accounts" onRetry={() => void accounts.refetch()} />;
  const { enabled, defaultId } = classifyMetaAccounts(accounts.data);
  if (enabled.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground" data-slot="conversion-no-account">
        Choose the ad accounts Peakhour may use in{" "}
        <Link href="/dashboard/integrations" className="underline underline-offset-2">
          Connected accounts
        </Link>{" "}
        to choose where Instagram and Facebook purchases are sent.
      </p>
    );
  }
  return <MetaDatasetCard accounts={enabled} defaultAccountId={defaultId} />;
}

/** Google: the conversion action purchases are sent to, and the website tag, for one enabled ad account at a time. */
export function GoogleConversionSetup() {
  const { business } = useAuth();
  const link = useConnected("google");
  const [pick, setPick] = useState("");
  const accounts = useQuery({
    queryKey: ["google-ads-accounts", business?._id ?? "none"],
    queryFn: () => googleAdsApi.listAdAccounts(),
    enabled: link.isConnected && !!business,
    retry: false,
    staleTime: STALE_MS,
  });
  if (link.failed) return <ErrorState what="your connected accounts" onRetry={link.retry} />;
  if (link.pending || (link.isConnected && accounts.isPending && !!business)) return <Skeleton className="h-28 w-full" />;
  if (!link.isConnected) return <NotConnected app="Google" logos={["google_search"]} />;
  if (!business) return <NoBusiness />;
  if (accounts.isError || !accounts.data) return <ErrorState what="your Google ad accounts" onRetry={() => void accounts.refetch()} />;
  const list = enabledAccounts({ accounts: accounts.data.adAccounts, enabledIds: accounts.data.enabledIds, defaultId: accounts.data.defaultId }, googleBareId);
  if (list.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground" data-slot="conversion-no-account">
        Choose the ad accounts Peakhour may use in{" "}
        <Link href="/dashboard/integrations" className="underline underline-offset-2">
          Connected accounts
        </Link>{" "}
        to set up Google conversions.
      </p>
    );
  }
  const account = list.find((a) => googleBareId(a.id) === googleBareId(pick)) ?? list[0]!;
  return (
    <div className="space-y-3" data-slot="google-conversion-setup">
      {list.length > 1 ? (
        <div className="space-y-1.5">
          <Label className="text-xs uppercase tracking-wide text-muted-foreground">Google Ads account</Label>
          <Select value={account.id} onValueChange={setPick}>
            <SelectTrigger aria-label="Google Ads account" className="w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {list.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                  {a.currencyCode ? ` (${a.currencyCode})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {/* Keyed by account: a pick made for one account never carries to another. */}
      <GoogleConversionTrackingSection key={`conv-${account.id}`} account={account} />
      <GoogleWebsiteConversionSection key={`web-conv-${account.id}`} account={account} />
    </div>
  );
}

/** Growth › Tracking: where each ad channel's purchases are reported back to it. */
export function ConversionSetup() {
  return (
    <div className="space-y-3" data-slot="conversion-setup">
      <MetaConversionSetup />
      <GoogleConversionSetup />
    </div>
  );
}
