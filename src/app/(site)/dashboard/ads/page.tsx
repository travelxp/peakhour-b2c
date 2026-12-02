"use client";

/**
 * Ads hub — ONE surface for every ad channel, selected with a tab filter
 * rather than a route per platform (`?channel=linkedin|x|meta|google`). Each channel
 * contributes a panel under `_components/` and an entry in
 * `ads-channels.ts`; the Content hub's "Manage" deep-links here with the
 * channel pre-selected.
 *
 * The hub owns the header and the selector. Each panel owns
 * its own connection gate and empty states, because "connected" means something
 * different per channel: LinkedIn Ads lists local campaign rows and stays
 * usable while needs_reauth, whereas X Ads reads everything live from X and
 * additionally needs an ad account, so a stale connection lists nothing.
 */

import dynamic from "next/dynamic";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { BusinessProfileSummary } from "@/components/audience/business-profile-summary";
import { AdvertisingDeclarationSection } from "@/components/ads/advertising-declaration-section";
import { GuardrailsCard } from "@/components/ads/guardrails-card";
import { NewCampaignButton } from "@/components/growth-v2/new-campaign-button";
import { CreativesReviewEntry } from "@/components/ads/creatives-review-entry";
import { AudienceExclusionsCard } from "@/components/ads/audience-exclusions-card";
import {
  ADS_CHANNELS,
  ADS_CHANNEL_PARAM,
  connectedAdsProviderKeys,
  getAdsChannel,
  isAdsChannelKey,
  nextAdsHubSearch,
  resolveAdsChannel,
  type AdsChannelKey,
} from "./ads-channels";

// Only the selected channel's panel is mounted, so each one loads on demand.
const LinkedInAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("./_components/linkedin-ads-panel").then((mod) => mod.LinkedInAdsPanel));
const XAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("./_components/x-ads-panel").then((mod) => mod.XAdsPanel));
// The Meta panel takes no props (it reads the business's accounts itself) and ignores the hub's `channelKey`; it is typed
// as the hub's panel contract only so PANELS stays one total Record.
const MetaAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("./_components/meta-ads-panel").then((mod) => mod.MetaAdsPanel));
const GoogleAdsPanel = dynamic<{ channelKey: AdsChannelKey }>(() => import("./_components/google-ads-panel").then((mod) => mod.GoogleAdsPanel));

interface ApiIntegration {
  provider: string;
  connected?: boolean;
  status?: string;
  /** Carries the Meta capability toggles and ad accounts the expansion reads. */
  account?: { extra?: Record<string, unknown> };
}

/**
 * Panel per channel. Typed as a total Record so adding a key to
 * ADS_CHANNELS without a panel is a compile error, not a blank tab. Each
 * panel that needs it receives its own key (the Meta panel needs none) rather than hardcoding it, so renaming a
 * channel can't silently break a panel's "am I the visible one?" check.
 */
const PANELS: Record<
  AdsChannelKey,
  React.ComponentType<{ channelKey: AdsChannelKey }>
> = {
  linkedin: LinkedInAdsPanel,
  x: XAdsPanel,
  meta: MetaAdsPanel,
  google: GoogleAdsPanel,
};

export default function AdsHubPage() {
  // useSearchParams needs a Suspense boundary or the route bails out of
  // static rendering at build time. The fallback carries the header so
  // hydration doesn't shift the page down.
  return (
    <Suspense
      fallback={
        <PageShell>
          <HubHeader />
          <HubSkeleton />
        </PageShell>
      }
    >
      <AdsHub />
    </Suspense>
  );
}

function AdsHub() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: ApiIntegration[] }>("/v1/integrations"),
    staleTime: 30_000,
  });

  // needs_reauth counts as connected for channel-picking: the connection
  // exists, and the panel shows a reconnect banner rather than a dead end.
  // ★M-16: the Meta `facebook` row is EXPANDED into its capability rows first,
  //  or `meta_ads` is never found — see `connectedAdsProviderKeys`.
  const integrationList = integrations.data?.integrations;
  const connectedProviderKeys = useMemo(
    () => connectedAdsProviderKeys(integrationList ?? []),
    [integrationList],
  );

  // Errored (not merely pending) means we can't assert connected-ness either
  // way; `isPending` is false on error in TanStack v5, so check both.
  const connectionStateKnown = !integrations.isPending && !integrations.isError;

  // NC-1: the header's New campaign button can point at the channel already on screen (same route, only `new=1` appears). The panels
  // read `?new=1` once, on mount, so each arrival of it remounts the panel (a rising edge, adjusted during render like `pendingChannel`).
  const urlWantsNew = params.get("new") === "1";
  const [seenNew, setSeenNew] = useState(urlWantsNew);
  const [newSeq, setNewSeq] = useState(0);
  if (urlWantsNew !== seenNew) {
    setSeenNew(urlWantsNew);
    if (urlWantsNew) setNewSeq((n) => n + 1);
  }

  const paramChannel = params.get(ADS_CHANNEL_PARAM);
  const hasExplicitChannel = isAdsChannelKey(paramChannel);

  // The channel the user just clicked, held until the URL catches up.
  // router.push/replace commit in a transition, during which useSearchParams
  // still returns the OLD params — so without this the outgoing panel stays
  // mounted for a beat and can write its own params back over the switch.
  const [pendingChannel, setPendingChannel] = useState<AdsChannelKey | null>(null);
  // Drop it the moment the URL agrees. Adjusted DURING RENDER, which is React's
  // documented pattern for state derived from changing inputs — a setState in an
  // effect body would cascade an extra render (and the compiler lint rejects it).
  // Equality is the only clearing rule needed: by the time a user can hit Back,
  // the navigation has long since committed and cleared this.
  if (pendingChannel !== null && paramChannel === pendingChannel) {
    setPendingChannel(null);
  }

  // Without a valid `?channel=` the default depends on what's connected, so
  // hold the panel until connections resolve — picking early would render
  // LinkedIn for a second and then swap to X under the user. All precedence
  // lives in resolveAdsChannel; don't re-implement rule 1 here.
  const selected: AdsChannelKey | null =
    pendingChannel ??
    (!hasExplicitChannel && integrations.isPending
      ? null
      : resolveAdsChannel(paramChannel, connectedProviderKeys));
  const channel = selected ? getAdsChannel(selected) : null;

  const navigate = useCallback(
    (next: AdsChannelKey, mode: "push" | "replace") => {
      const url = `${pathname}?${nextAdsHubSearch(params, next)}`;
      // A user gesture is history-worthy — Back returns to the previous tab.
      // Normalising the URL ourselves is not.
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [params, pathname, router],
  );

  // User gesture: record the optimistic pick, then navigate.
  const changeChannel = useCallback(
    (next: string) => {
      if (!isAdsChannelKey(next)) return;
      setPendingChannel(next);
      navigate(next, "push");
    },
    [navigate, setPendingChannel],
  );

  // Pin the resolved channel into the URL once connections are KNOWN. Buys
  // three things: the panel can't silently switch under the user when a
  // focus-refetch changes connection state, an invalid `?channel=tiktok` gets
  // normalised away instead of lingering, and the tab highlight stops depending
  // on a pending router transition.
  //
  // Gated on connectionStateKnown, not merely !isPending: isPending is false on
  // ERROR too, and pinning the fallback channel then would make one transient
  // 500 permanent — an X-only org would sit on the LinkedIn tab even after a
  // successful retry, because the URL had become explicit.
  // Navigates only — no setState, so this stays a pure "sync React state OUT to
  // an external system" effect. There's no optimistic pick to record either: the
  // pin makes the URL explicit for the channel already on screen.
  useEffect(() => {
    if (!hasExplicitChannel && selected && connectionStateKnown) {
      navigate(selected, "replace");
    }
  }, [hasExplicitChannel, selected, connectionStateKnown, navigate]);

  return (
    <PageShell>
      {/* Confirms a reconnect that started from this hub (its CTAs pass
          ?returnTo=/dashboard/ads?channel=linkedin) and strips the callback's
          params without disturbing ?channel=. */}
      <OAuthConnectResult />
      <HubHeader description={channel?.description} />

      {/* ★A SUMMARY AND A LINK, NOT THE PANEL ITSELF (G2). What we understand
          about a business is channel-NEUTRAL, and it turned out not to be an
          ADS thing either: Content, Support and Commerce all want to read it,
          and burying the one correctable surface in the engine under Ads is
          why nobody has ever corrected one. It moved to
          /dashboard/growth/rules/business.

          Still above the channel tabs, for the original reason — inside a
          channel panel it would read as a LinkedIn setting and would need
          copying for every channel added afterwards — and still not a new route
          off the hub (ads-hub-single-surface). */}
      {/* DC-2: the advertising declaration governs EVERY channel and the autonomous creates, so it sits above the tabs, where a
          Meta-only business finds it (it used to live on the LinkedIn tab). First, so a wording change is the first thing seen. */}
      <AdvertisingDeclarationSection />

      <BusinessProfileSummary />

      {/* D-05: the merchant's guardrails. Channel-neutral, so above the tabs
          for BusinessProfileSummary's reason. */}
      <GuardrailsCard />

      {/* D-05c: the way into creative review, which approved-assets-only needs. */}
      <CreativesReviewEntry />

      {/* D-06: who the audiences should leave out, and which compete. Beside
          the guardrails, channel-neutral for the same reason. */}
      <AudienceExclusionsCard />

      {/* <Tabs> renders only once a channel is known, so it stays controlled
          for its whole life — a value that starts undefined and later becomes
          defined trips React's uncontrolled→controlled warning. */}
      {selected === null ? (
        <HubSkeleton />
      ) : (
        <Tabs
          value={selected}
          onValueChange={changeChannel}
          // Manual activation: with the default "automatic", arrowing across
          // the tab list selects on every focus move, and each selection is a
          // router.replace — arrow-key users would fire a navigation per
          // keypress. Now focus moves freely and Enter/Space commits.
          activationMode="manual"
        >
          <TabsList>
            {ADS_CHANNELS.map((c) => (
              <TabsTrigger key={c.key} value={c.key} className="gap-2">
                {c.label}
                {/* Only claim "not connected" when connection state is actually
                    known — on a failed load we don't know either way. */}
                {connectionStateKnown && !connectedProviderKeys.has(c.providerKey) && (
                  <Badge variant="outline" className="px-1.5 py-0 text-micro font-normal">
                    Not connected
                  </Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* Panels live in TabsContent so the ACTIVE trigger's aria-controls
              resolves to a real panel. Radix mounts only the active one, so
              inactive triggers' aria-controls dangle — its documented
              behaviour, and better than having no panel at all. */}
          {ADS_CHANNELS.map((c) => {
            const Panel = PANELS[c.key];
            return (
              <TabsContent key={c.key} value={c.key} className="mt-6">
                <Panel key={newSeq} channelKey={c.key} />
              </TabsContent>
            );
          })}
        </Tabs>
      )}
    </PageShell>
  );
}

/** Shared so the Suspense fallback and the resolved page agree on layout. */
function HubHeader({ description }: { description?: string }) {
  return (
    <PageHeader
      title="Ad campaigns"
      description={description ?? "Manage paid campaigns across your connected ad channels."}
      actions={<NewCampaignButton />}
    />
  );
}

/** Tab-row + panel placeholder. */
function HubSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
