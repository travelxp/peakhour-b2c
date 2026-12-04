"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { getAdsChannel, panelConnection, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

/** Where "New Meta campaign" goes: the Meta tab of Ad campaigns, with the New campaign dialog already open. */
export const CREATE_META_CAMPAIGN_HREF = "/dashboard/growth/campaigns?channel=meta&new=1";
export const CONNECT_META_HREF = "/dashboard/integrations";

/**
 * ★META ADS STANDS ON ITS OWN. Growth setup (goals, a monthly ceiling, a conversion signal, a WhatsApp confirmation) is for the
 * automatic plan; a campaign made by hand needs none of it, nor Google Ads, nor WhatsApp. So wherever Growth asks for setup, a
 * merchant with Meta Ads connected is also offered the way straight to a new campaign (it is saved paused: nothing spends).
 */
export function MetaQuickStartView({ state }: { state: "connected" | "needs_reauth" | "not_connected" }) {
  const connected = state === "connected";
  return (
    <Card data-testid="meta-quick-start">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Megaphone aria-hidden className="size-4" />
          {connected ? "Want to run a Meta campaign yourself?" : "Run Meta ads without Growth setup"}
        </CardTitle>
        <CardDescription>
          {connected
            ? "You don't need Growth setup, Google Ads or WhatsApp for this. Choose your ad account and Page, set a budget, add your ad. It's saved paused, so nothing runs or costs anything until you turn it on."
            : "Connect Meta and you can create and manage Facebook and Instagram campaigns directly. Growth setup, Google Ads and WhatsApp are not needed."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link href={connected ? CREATE_META_CAMPAIGN_HREF : CONNECT_META_HREF}>{connected ? "New Meta campaign" : state === "needs_reauth" ? "Reconnect Meta" : "Connect Meta"}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** The card, wired to the connections. Renders nothing while they load or if they can't be read: no claim either way. */
export function MetaQuickStart() {
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  if (!integrations.data) return null;
  const { isConnected, needsReauth } = panelConnection(integrations.data.integrations, getAdsChannel("meta"));
  // A stale connection cannot create anything: say reconnect, not "create".
  return <MetaQuickStartView state={!isConnected ? "not_connected" : needsReauth ? "needs_reauth" : "connected"} />;
}
