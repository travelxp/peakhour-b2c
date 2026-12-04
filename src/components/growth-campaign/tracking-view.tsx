"use client";

import Link from "next/link";
import { ErrorState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { ChannelLogo } from "@/components/console/channel-logo";
import { MeasurementHealthPanel } from "@/components/growth/measurement-health-panel";
import { useSignals, useSiteTag } from "@/hooks/use-signals";
import { useLocale } from "@/hooks/use-locale";
import type { SignalState } from "@/lib/api/signals";
import { SignalsPanel } from "./signals-panel";

/** What a tag's state says, in words beside the colour. */
export function tagStatus(state: SignalState | undefined, fired: boolean): { tone: "ok" | "high" | "med"; word: string } {
  if (!state) return { tone: "med", word: "Not checked" };
  if (state === "firing") return { tone: "ok", word: "Working" };
  if (state === "not_seen_recently") return { tone: "high", word: "Not seen recently" };
  return { tone: "med", word: fired ? "Not seen recently" : "Never seen" };
}

const GAP = "an order-attribution summary: orders Peakhour could place, orders credited to a campaign, orders it could not place and why, and events received";

/** Tracking: can Peakhour see what your ads sell? Real tag evidence from Peakhour's site tag and the LinkedIn Insight tag, the measurement checks, and the setup cards. */
export function TrackingView() {
  const { formatDateTime } = useLocale();
  const signals = useSignals();
  const site = useSiteTag();
  const linkedin = signals.data?.signals.find((s) => s.provider === "linkedin_insight");
  const naReason = "Needs the order-attribution summary (not available yet)";

  return (
    <div className="space-y-4">
      <TileGrid>
        <Tile label="Orders Peakhour could place" na={naReason} />
        <Tile label="Credited to a campaign" na={naReason} />
        <Tile label="Could not be placed" na={naReason} />
        <Tile label="Events received" na={naReason} />
      </TileGrid>

      <section aria-labelledby="tags-h" className="overflow-x-auto rounded-lg border bg-card">
        <h2 id="tags-h" className="px-4 pt-3 font-display text-base font-semibold">Tags on your site</h2>
        <table className="w-full text-sm">
          <caption className="sr-only">Tracking tags and when each was last seen</caption>
          <thead><tr className="text-left text-muted-foreground"><th scope="col" className="px-4 py-2 font-medium">Channel</th><th scope="col" className="px-4 py-2 font-medium">Last event</th><th scope="col" className="px-4 py-2 font-medium">Status</th></tr></thead>
          <tbody className="divide-y">
            <tr>
              <th scope="row" className="px-4 py-2 text-left font-medium">Peakhour site tag</th>
              <td className="px-4 py-2">{site.isError ? "Could not be read" : site.data?.lastFiredAt ? formatDateTime(site.data.lastFiredAt) : site.isPending ? "Loading" : "Not seen yet"}</td>
              <td className="px-4 py-2">{site.isError ? <StatusPill tone="high">Could not check</StatusPill> : site.isPending ? null : <StatusPill tone={tagStatus(site.data?.state, !!site.data?.lastFiredAt).tone}>{tagStatus(site.data?.state, !!site.data?.lastFiredAt).word}</StatusPill>}</td>
            </tr>
            <tr>
              <th scope="row" className="px-4 py-2 text-left font-medium"><span className="inline-flex items-center gap-1.5"><ChannelLogo channel="linkedin" size={14} />LinkedIn Insight tag</span></th>
              <td className="px-4 py-2">{signals.isError ? "Could not be read" : linkedin?.verification?.lastFiredAt ? formatDateTime(linkedin.verification.lastFiredAt) : signals.isPending ? "Loading" : linkedin ? "Not seen yet" : "Not set up"}</td>
              <td className="px-4 py-2">{signals.isError ? <StatusPill tone="high">Could not check</StatusPill> : signals.isPending ? null : linkedin ? <StatusPill tone={tagStatus(linkedin.state, !!linkedin.verification).tone}>{tagStatus(linkedin.state, !!linkedin.verification).word}</StatusPill> : <StatusPill tone="med">Not set up</StatusPill>}</td>
            </tr>
          </tbody>
        </table>
        {(site.isError || signals.isError) && <div className="p-3"><ErrorState what="the tag check" onRetry={() => { void site.refetch(); void signals.refetch(); }} /></div>}
        <div className="border-t p-3"><NotAvailableYet what="the Instagram and Facebook, Google, TikTok and X tags: whether each is installed and when it last fired" title="Other channels' tags" /></div>
      </section>

      <NotAvailableYet what={GAP} title="Order attribution" />

      <section aria-labelledby="credit-h" className="rounded-lg border bg-card">
        <h2 id="credit-h" className="px-4 pt-3 font-display text-base font-semibold">How orders are credited</h2>
        <ol className="divide-y text-sm">
          <li className="flex gap-3 px-4 py-3"><span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-micro font-semibold">1</span><span><b>A paid click in the last 7 days</b><span className="block text-muted-foreground">Growth gets the order. If two channels were clicked, the latest click wins.</span></span></li>
          <li className="flex gap-3 px-4 py-3"><span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-micro font-semibold">2</span><span><b>Otherwise a tagged link from a post or email</b><span className="block text-muted-foreground">Content gets the order.</span></span></li>
          <li className="flex gap-3 px-4 py-3"><span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-micro font-semibold">3</span><span><b>Otherwise the store</b><span className="block text-muted-foreground">Commerce gets the order.</span></span></li>
        </ol>
      </section>

      <section aria-labelledby="health-h" className="space-y-2">
        <h2 id="health-h" className="font-display text-base font-semibold">Can the numbers be believed?</h2>
        <MeasurementHealthPanel manageHref="/dashboard/integrations" />
      </section>

      <section aria-labelledby="setup-h" className="space-y-2">
        <h2 id="setup-h" className="font-display text-base font-semibold">Set up tags</h2>
        <SignalsPanel />
        <p className="text-micro text-muted-foreground">Meta&rsquo;s pixel and Google&rsquo;s conversions are set up in <Link className="underline" href="/dashboard/integrations">Connected accounts</Link>.</p>
      </section>
    </div>
  );
}
