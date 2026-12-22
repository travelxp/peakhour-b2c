"use client";

import Link from "next/link";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { PLATFORM_APPS, statusTone } from "@/lib/growth-console";
import { GROWTH_HOME } from "@/lib/growth-v2-nav";
import type { ClocklessRow } from "@/lib/campaigns-no-clock";
import { useCampaignsNoClock } from "./use-campaigns-no-clock";

const WORD = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * What the Campaigns page shows when its table cannot be built because the business has no time zone: each campaign still listed (name, channel,
 * status, a link to its page, where it can be paused), figures marked "Needs your time zone", read from each channel directly.
 */
export function CampaignsNoClock({ reason }: { reason: "NO_BUSINESS_CLOCK" | "NO_MANDATE" }) {
  const { rows, loading, failed } = useCampaignsNoClock(true);
  const columns: BreakdownColumn<ClocklessRow>[] = [
    { key: "name", header: "Campaign", sortValue: (c) => c.name.toLowerCase(), render: (c) => <Link href={c.href} className="font-semibold hover:underline" aria-label={`${c.name}: manage on ${PLATFORM_APPS[c.platform].label}`}>{c.name}</Link> },
    { key: "channel", header: "Channel", render: (c) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><ChannelLogoStack channels={PLATFORM_APPS[c.platform].logos} size={13} />{PLATFORM_APPS[c.platform].label}</span> },
    { key: "status", header: "Status", render: (c) => <StatusPill tone={statusTone(c.status)}>{WORD(c.status)}</StatusPill> },
    { key: "figures", header: "Ad spend and results", render: () => <span className="text-muted-foreground">Needs your time zone</span> },
    { key: "manage", header: "Manage", render: (c) => <Link href={c.href} className="text-state-info-on-tint hover:underline">Start, pause or edit</Link> },
  ];
  return (
    <div className="flex flex-col gap-2" data-slot="campaigns-no-clock">
      <NotAvailableYet
        action={<Link href={reason === "NO_BUSINESS_CLOCK" ? "/dashboard/settings/autonomy" : `${GROWTH_HOME}/start`} className="w-fit text-state-info-on-tint hover:underline">{reason === "NO_BUSINESS_CLOCK" ? "Set time zone" : "Set up Growth"}</Link>}
        what={reason === "NO_BUSINESS_CLOCK" ? "the figures table. Set your business time zone in Rules first. Your campaigns are listed below so you can still open and pause them." : "the figures table, until Growth is set up. Your campaigns are listed below."} />
      {loading ? (
        <LoadingState shape="table" label="Loading your campaigns" />
      ) : (
        <BreakdownTable
          caption="Campaigns, without figures"
          columns={columns}
          rows={rows}
          rowKey={(c) => c.key}
          empty={<p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No campaigns found on your connected channels.</p>}
        />
      )}
      {failed && <p role="status" className="text-sm text-muted-foreground" data-slot="no-clock-failed">Some channels could not be read just now, so their campaigns may be missing from this list.</p>}
    </div>
  );
}
