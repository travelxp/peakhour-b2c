"use client";

import Link from "next/link";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { ChannelLogo } from "@/components/console/channel-logo";
import { MeasurementHealthPanel } from "@/components/growth/measurement-health-panel";
import { useSignals, useSiteTag } from "@/hooks/use-signals";
import { useTrackingSummary } from "@/hooks/use-tracking-summary";
import { attributionReasonLabel, clickCaptureLine, tagWord, trackingChannelLabel } from "@/lib/tracking-copy";
import { useLocale } from "@/hooks/use-locale";
import type { SignalState } from "@/lib/api/signals";
import type { TrackingWindow } from "@/lib/api/growth";
import { SignalsPanel } from "./signals-panel";
import { ConversionSetup } from "./conversion-setup";

/** What a tag's state says, in words beside the colour. */
export function tagStatus(state: SignalState | undefined, fired: boolean): { tone: "ok" | "high" | "med"; word: string } {
  if (!state) return { tone: "med", word: "Not checked" };
  if (state === "firing") return { tone: "ok", word: "Working" };
  if (state === "not_seen_recently") return { tone: "high", word: "Not seen recently" };
  return { tone: "med", word: fired ? "Not seen recently" : "Never seen" };
}

/** Tracking: can Peakhour see what your ads sell? Order attribution, click capture, each channel's tag, the site tags, the measurement checks and the setup cards. */
export function TrackingView({ window = "28d" }: { window?: TrackingWindow }) {
  const { formatDateTime, formatNumber } = useLocale();
  const signals = useSignals();
  const site = useSiteTag();
  const summary = useTrackingSummary(window);
  const linkedin = signals.data?.signals.find((s) => s.provider === "linkedin_insight");
  const s = summary.data;
  const att = s?.attribution.available ? s.attribution : null;
  /** The reason a number is missing: from the api when it said why, else that we are still reading it or could not. */
  const missing = (part: { available: false; reason: string } | undefined): string => (part ? part.reason : summary.isError ? "Could not be read" : "Loading");
  const attNa = att ? undefined : missing(s?.attribution.available === false ? s.attribution : undefined);
  const events = s?.eventsLast24h;
  const capture = s?.clickCapture.available ? clickCaptureLine(s.clickCapture.state, s.clickCapture) : null;

  return (
    <div className="space-y-4">
      <TileGrid>
        <Tile label="Orders Peakhour could place" {...(att ? { value: formatNumber(att.decided), source: `of ${formatNumber(att.total)} in the last ${att.windowDays} days` } : { na: attNa! })} />
        <Tile label="Credited to a campaign" {...(att ? { value: formatNumber(att.credited), source: att.creditedByChannel.map((c) => `${trackingChannelLabel(c.channel)} ${formatNumber(c.count)}`).join(" · ") || undefined } : { na: attNa! })} />
        <Tile label="Could not be placed" {...(att ? { value: formatNumber(att.notPlaced), source: att.waiting > 0 ? `${formatNumber(att.waiting)} more still waiting for a verdict` : undefined } : { na: attNa! })} />
        <Tile label="Events received" {...(events?.available ? { value: formatNumber(events.count), source: "in the last 24 hours" } : { na: missing(events && !events.available ? events : undefined) })} />
      </TileGrid>

      {att && att.reasons.length > 0 && (
        <section aria-labelledby="why-h" className="rounded-lg border bg-card">
          <h2 id="why-h" className="px-4 pt-3 font-display text-base font-semibold">Why some orders could not be placed</h2>
          <ul className="divide-y text-sm">
            {att.reasons.map((r) => (
              <li key={r.reason} className="flex items-center justify-between gap-3 px-4 py-2"><span>{attributionReasonLabel(r.reason)}</span><span className="tabular-nums">{formatNumber(r.count)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {capture && s?.clickCapture.available && (
        <section aria-labelledby="capture-h" className="rounded-lg border bg-card p-4">
          <h2 id="capture-h" className="font-display text-base font-semibold">Shopify ad clicks</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm"><StatusPill tone={capture.tone}>{capture.tone === "ok" ? "Saving clicks" : capture.tone === "high" ? "Not seen" : "Not enough to say"}</StatusPill><span>{capture.text}</span></p>
        </section>
      )}
      {s && !s.clickCapture.available && (
        <p className="text-sm text-muted-foreground">Shopify ad clicks: {s.clickCapture.reason}</p>
      )}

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
      </section>

      <section aria-labelledby="sent-h" className="overflow-x-auto rounded-lg border bg-card">
        <h2 id="sent-h" className="px-4 pt-3 font-display text-base font-semibold">Orders sent back to each channel</h2>
        {s?.tags.available ? (
          <table className="w-full text-sm">
            <caption className="sr-only">Each channel and when it last accepted an order from your store</caption>
            <thead><tr className="text-left text-muted-foreground"><th scope="col" className="px-4 py-2 font-medium">Channel</th><th scope="col" className="px-4 py-2 font-medium">Last order sent</th><th scope="col" className="px-4 py-2 font-medium">Status</th></tr></thead>
            <tbody className="divide-y">
              {s.tags.channels.map((c) => {
                const w = tagWord(c.status);
                return (
                  <tr key={c.channel}>
                    <th scope="row" className="px-4 py-2 text-left font-medium"><span className="inline-flex items-center gap-1.5"><ChannelLogo channel={c.channel === "meta" ? "instagram" : c.channel} size={14} />{trackingChannelLabel(c.channel)}</span></th>
                    <td className="px-4 py-2">{c.lastSentAt ? formatDateTime(c.lastSentAt) : "Not seen yet"}</td>
                    <td className="px-4 py-2"><StatusPill tone={w.tone}>{w.word}</StatusPill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">{summary.isError ? "Could not be read" : s ? (s.tags.available ? "" : s.tags.reason) : "Loading"}</p>
        )}
        {summary.isError && <div className="p-3"><ErrorState what="the tracking summary" onRetry={() => void summary.refetch()} /></div>}
      </section>

      <section aria-labelledby="credit-h" className="rounded-lg border bg-card">
        <h2 id="credit-h" className="px-4 pt-3 font-display text-base font-semibold">How orders are credited</h2>
        <ol className="divide-y text-sm">
          <li className="flex gap-3 px-4 py-3"><span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-micro font-semibold">1</span><span><b>A paid click in the last 30 days</b><span className="block text-muted-foreground">Growth gets the order. If two channels were clicked, the latest click wins.</span></span></li>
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
      </section>

      <section aria-labelledby="conv-h" className="space-y-2" data-slot="conversions-section">
        <h2 id="conv-h" className="font-display text-base font-semibold">Send purchases back to your ads</h2>
        <p className="text-sm text-muted-foreground">Choose where Instagram, Facebook and Google are told about a purchase, so they can credit your ads. The ad accounts themselves are chosen in <Link className="underline" href="/dashboard/integrations">Connected accounts</Link>.</p>
        <ConversionSetup />
      </section>
    </div>
  );
}
