"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { NEW_CAMPAIGN_SAVE_NOTE, newCampaignActionLabel, newCampaignOptions, type NewCampaignOption } from "@/lib/growth-v2-setup";
import type { AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

/**
 * NC-1: what the menu holds. One row per channel (the same five, the same order, from `newCampaignOptions`), then one line that
 * is true of every row. On an error the rows are replaced by the failure: nothing is called "not connected" for connections we
 * could not read (Console Blueprint S1).
 */
export function NewCampaignMenuBody({ options, error, onNavigate }: { options: NewCampaignOption[] | undefined; error?: boolean; onNavigate?: () => void }) {
  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="text-sm text-muted-foreground">
          We couldn&apos;t read your connections just now. Try again in a moment.
        </p>
      ) : !options ? null : (
        <ul className="divide-y rounded-md border">
          {options.map((o) => (
            <li key={o.key} data-state={o.state} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{o.label}</p>
                {o.note ? <p className="text-xs text-muted-foreground">{o.note}</p> : null}
              </div>
              {o.href ? (
                <Button asChild size="sm" variant={o.state === "connected" ? "default" : "outline"}>
                  <Link href={o.href} onClick={onNavigate}>
                    {newCampaignActionLabel(o)}
                  </Link>
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled>
                  {newCampaignActionLabel(o)}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{NEW_CAMPAIGN_SAVE_NOTE}</p>
    </div>
  );
}

/** The button and its menu, with the connections handed in. `loading` disables it; `error` keeps it usable and says why there are no rows. */
export function NewCampaignButtonView({ integrations, loading = false, error = false }: { integrations: readonly AdsIntegrationRow[] | undefined; loading?: boolean; error?: boolean }) {
  // On the Ads hub the rows keep the account the merchant is looking at (the channel's own params), read when the menu opens.
  const onHub = usePathname() === CAMPAIGNS_ROUTE;
  const [hubSearch, setHubSearch] = useState<URLSearchParams | undefined>();
  const options = integrations ? newCampaignOptions(integrations, onHub ? hubSearch : undefined) : undefined;
  // Closed on a pick: the header outlives a same-route navigation (Ads hub), so an open menu would cover the form it just opened.
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next && onHub) setHubSearch(new URLSearchParams(window.location.search));
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" disabled={loading} data-testid="new-campaign-button">
          <Plus aria-hidden className="size-4" />
          New campaign
          <ChevronDown aria-hidden className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96">
        <NewCampaignMenuBody options={options} error={error} onNavigate={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** The one New campaign button for every ad channel, wired to the connections (the same read the Ads hub and Get started use). */
export function NewCampaignButton() {
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
    staleTime: 30_000,
  });
  return <NewCampaignButtonView integrations={integrations.data?.integrations} loading={integrations.isPending} error={integrations.isError && !integrations.data} />;
}
