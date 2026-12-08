"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldAlert, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { connectedAdsProviderKeys, hasAnyAdsChannelConnected, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import { useOrgRole } from "@/components/ads/advertising-declaration-dialog";
import { canDeclareForBusiness, declarationBannerScope } from "@/lib/ads-declaration-gate";
import { useAuth } from "@/providers/auth-provider";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

export const DECLARATION_BANNER_HREF = `${CAMPAIGNS_ROUTE}#advertising-declaration`;

/**
 * DC-2: tells the business, wherever it is, that new ads cannot run until the advertising declaration is confirmed, so the
 * first it hears of it is not a refusal after a finished campaign form.
 *
 * Shown only when an ads channel is connected (a business that runs no ads has nothing waiting) AND the api's
 * `declarationStatus` says a create would be refused. Dismissal is for the session, in component state, like the trial banner.
 * The integrations read shares the Ads hub's key, so it costs nothing on a page that already loaded it.
 */
export function AdvertisingDeclarationBanner() {
  const { business } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const role = useOrgRole();
  // Only someone who can act on it is told (the api enforces owner/admin on declaration changes). An unknown role is shown it.
  const canAct = canDeclareForBusiness(role);
  const { state, needsConfirming } = useAdvertisingDeclarationStatus({ enabled: !dismissed && !!business && canAct });
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
    enabled: !dismissed && !!business && canAct && needsConfirming,
  });

  if (dismissed || !canAct || !needsConfirming) return null;
  const rows = integrations.data?.integrations ?? [];
  // ★ONLY WHEN IT BLOCKS SOMETHING: Meta creates refuse on any not-ok state; autonomous creates on every channel go NOT_DECLARED
  // when it is missing or superseded. (`declarationBannerScope` is the one rule, tested.)
  const scope = declarationBannerScope(state, {
    meta: connectedAdsProviderKeys(rows).has("meta_ads"),
    any: hasAnyAdsChannelConnected(rows),
  });
  if (!scope) return null;

  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-warning-on-tint sm:flex-row sm:items-center sm:gap-3"
      role="status"
      aria-live="polite"
    >
      <ShieldAlert className="size-4 shrink-0" />
      <div className="flex-1 text-sm">
        {scope === "meta"
          ? "Your advertising declaration needs confirming before new Meta ads can run."
          : "Your advertising declaration needs confirming before new ads can run."}
      </div>
      <Button size="sm" variant="outline" asChild>
        <Link href={DECLARATION_BANNER_HREF}>Confirm declaration</Link>
      </Button>
      <Button size="icon" variant="ghost" className="size-7" aria-label="Dismiss" onClick={() => setDismissed(true)}>
        <X className="size-4" />
      </Button>
    </div>
  );
}
