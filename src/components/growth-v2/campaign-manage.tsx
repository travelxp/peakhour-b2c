"use client";

/**
 * "Manage a channel": the per-channel panels the old Ads page held, kept whole under the Campaigns table so nothing a merchant could
 * do there is lost (connect, create, start or pause, edit, lead forms, conversions). One channel shows at a time, chosen with
 * `?channel=linkedin|x|meta|google` (a row's Manage link sets it, and so does a deep link from another page).
 *
 * The panels own their connection gates: "connected" means something different per channel (see `ads-channels.ts`).
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState } from "@/components/console/page-states";
import { Toolbar } from "@/components/console/toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ADS_CHANNELS,
  ADS_CHANNEL_PARAM,
  connectedAdsProviderKeys,
  getAdsChannel,
  isAdsChannelKey,
  nextAdsHubSearch,
  resolveAdsChannel,
  type AdsChannelKey,
} from "@/app/(site)/dashboard/ads/ads-channels";

// Only the selected channel's panel is mounted, so each one loads on demand.
const LinkedInAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("@/app/(site)/dashboard/ads/_components/linkedin-ads-panel").then((mod) => mod.LinkedInAdsPanel));
const XAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("@/app/(site)/dashboard/ads/_components/x-ads-panel").then((mod) => mod.XAdsPanel));
// The Meta panel takes no props (it reads the business's accounts itself); it is typed as the panel contract only so PANELS stays one total Record.
const MetaAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("@/app/(site)/dashboard/ads/_components/meta-ads-panel").then((mod) => mod.MetaAdsPanel));
const GoogleAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("@/app/(site)/dashboard/ads/_components/google-ads-panel").then((mod) => mod.GoogleAdsPanel));

interface ApiIntegration {
  provider: string;
  connected?: boolean;
  status?: string;
  /** Carries the Meta capability toggles and ad accounts the expansion reads. */
  account?: { extra?: Record<string, unknown> };
}

/** Typed as a total Record so adding a key to ADS_CHANNELS without a panel is a compile error, not a blank section. */
const PANELS: Record<AdsChannelKey, React.ComponentType<{ channelKey: AdsChannelKey }>> = {
  linkedin: LinkedInAdsPanel,
  x: XAdsPanel,
  meta: MetaAdsPanel,
  google: GoogleAdsPanel,
};

/** The apps each panel manages, for its chip logos. Meta's panel covers Instagram and Facebook. */
const PANEL_LOGOS: Record<AdsChannelKey, string[]> = { linkedin: ["linkedin"], x: ["x"], meta: ["instagram", "facebook"], google: ["google_search"] };
/** What a merchant calls each panel's channel. */
const PANEL_NAME: Record<AdsChannelKey, string> = { linkedin: "LinkedIn", x: "X", meta: "Instagram and Facebook", google: "Google" };

export function CampaignManage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: ApiIntegration[] }>("/v1/integrations"),
    staleTime: 30_000,
  });

  // needs_reauth counts as connected for channel-picking: the connection exists, and the panel shows a reconnect banner.
  // The Meta `facebook` row is expanded into its capability rows first, or `meta_ads` is never found.
  const integrationList = integrations.data?.integrations;
  const connectedProviderKeys = useMemo(() => connectedAdsProviderKeys(integrationList ?? []), [integrationList]);
  // Errored (not merely pending) means we cannot assert connected-ness either way.
  const connectionStateKnown = !integrations.isPending && !integrations.isError;

  const paramChannel = params.get(ADS_CHANNEL_PARAM);
  const hasExplicitChannel = isAdsChannelKey(paramChannel);

  // The channel just clicked, held until the URL catches up (router.replace commits in a transition, so the outgoing panel would stay mounted).
  const [pendingChannel, setPendingChannel] = useState<AdsChannelKey | null>(null);
  if (pendingChannel !== null && paramChannel === pendingChannel) setPendingChannel(null);

  // Without a valid `?channel=` the default depends on what is connected, so hold the panel until connections resolve.
  const selected: AdsChannelKey | null = pendingChannel ?? (!hasExplicitChannel && integrations.isPending ? null : resolveAdsChannel(paramChannel, connectedProviderKeys));
  const channel = selected ? getAdsChannel(selected) : null;

  const navigate = useCallback(
    (next: AdsChannelKey, mode: "push" | "replace") => {
      const url = `${pathname}?${nextAdsHubSearch(params, next)}`;
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [params, pathname, router],
  );

  const changeChannel = useCallback(
    (next: string) => {
      if (!isAdsChannelKey(next)) return;
      setPendingChannel(next);
      navigate(next, "push");
    },
    [navigate, setPendingChannel],
  );

  // Pin the resolved channel into the URL once connections are KNOWN, so the panel cannot silently switch under the person after a refetch.
  // Gated on connectionStateKnown: a transient error must not become a permanent choice.
  useEffect(() => {
    if (!hasExplicitChannel && selected && connectionStateKnown) navigate(selected, "replace");
  }, [hasExplicitChannel, selected, connectionStateKnown, navigate]);

  const Panel = selected ? PANELS[selected] : null;

  return (
    <section id="manage-campaigns" aria-label="Manage a channel" className="flex scroll-mt-16 flex-col gap-3" data-slot="campaign-manage">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-display text-[0.9375rem] font-semibold">Manage a channel</h2>
        <p className="text-sm text-muted-foreground">{channel?.description ?? "Connect, create, start, pause and edit campaigns on each channel."}</p>
      </div>
      {integrations.isError && !integrations.data ? <ErrorState what="your ad connections" reason="So no channel is called connected or not." onRetry={() => void integrations.refetch()} /> : null}
      <Toolbar
        value={selected ?? ""}
        onChange={changeChannel}
        chips={ADS_CHANNELS.map((c) => ({
          key: c.key,
          label: `${PANEL_NAME[c.key]}${connectionStateKnown && !connectedProviderKeys.has(c.providerKey) ? " · Not connected" : ""}`,
        }))}
      />
      {selected ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <ChannelLogoStack channels={PANEL_LOGOS[selected]} size={14} />
          {PANEL_NAME[selected]}
        </p>
      ) : null}
      {Panel && selected ? <Panel key={selected} channelKey={selected} /> : <Skeleton className="h-64 w-full" />}
    </section>
  );
}
