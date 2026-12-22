"use client";

import { useBusinessZone } from "@/hooks/use-business-zone";
import { PickZonePrompt, useBusinessZoneStatus } from "@/providers/business-zone-provider";
import { useState } from "react";
import { CheckCircle2, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { useWindow } from "@/components/console/window-picker";
import { useWaAnalytics } from "@/hooks/use-wa-analytics";
import { useWaOrderOnlyOn } from "@/hooks/use-inbox-desk";
import { useCsatSetting, useSupportResults } from "@/hooks/use-support-results";
import { ApiError } from "@/lib/api";
import { downloadConversationExport } from "@/lib/wa-conversation-export";
import {
  CSAT_SWITCH_HELP,
  CSAT_SWITCH_LABEL,
  DEFINITIONS,
  ORDER_CHANNELS,
  barWidths,
  busiestHour,
  channelOrders,
  csatSwitchFailure,
  firstReplyNote,
  formatPercent,
  formatRating,
  formatWait,
  hourLabel,
  paramsOfWindow,
  personTarget,
  rangeProblem,
  ordersHelpedTile,
  ratingNote,
  reasonLine,
  resolvedNote,
  revenueHeadline,
  salesSplit,
  supportExportPath,
  targetTile,
  whatChanged,
  type OrderChannelKey,
  type PersonResult,
  type SupportMetrics,
} from "@/lib/support-results";

interface ChannelRow {
  key: string;
  channel: string;
  /** Null for a channel whose conversations the api does not measure yet (the DMs): shown as "Not measured", never 0. */
  conversations: number | null;
  resolved: number | null;
  firstReplyMs: number | null;
  rating: number | null;
  /** Null when the api did not read the channel's orders. */
  orders: number | null;
}

const rowOf = (key: OrderChannelKey, channel: string, m: SupportMetrics, orders: number | null): ChannelRow => ({
  key,
  channel,
  conversations: key === "whatsapp" ? m.conversations.whatsapp : m.conversations.storefront,
  resolved: m.aiResolved.share,
  firstReplyMs: m.firstReply.medianMs,
  rating: m.csat.average,
  orders,
});

const NOT_MEASURED = "Not measured";

const PEOPLE_COLUMNS: BreakdownColumn<PersonResult>[] = [
  { key: "name", header: "Teammate" },
  { key: "replies", header: "Replies", numeric: true, render: (r) => r.replies.toLocaleString() },
  { key: "conversations", header: "Conversations", numeric: true, render: (r) => r.conversations.toLocaleString() },
  { key: "firstReply", header: "First reply (median)", numeric: true, sortValue: (r) => r.firstReply.medianMs ?? Number.POSITIVE_INFINITY, render: (r) => (r.firstReply.medianMs === null ? "None yet" : formatWait(r.firstReply.medianMs)) },
];
/** Added only when the business saved a first-reply target (the tile's own rule). */
const TARGET_COLUMN: BreakdownColumn<PersonResult> = {
  key: "withinTarget",
  header: "Within your target",
  numeric: true,
  sortValue: (r) => r.firstReplyTarget?.share ?? -1,
  render: (r) => personTarget(r),
};

const COLUMNS: BreakdownColumn<ChannelRow>[] = [
  { key: "channel", header: "Channel" },
  { key: "conversations", header: "Conversations", numeric: true, sortValue: (r) => r.conversations ?? -1, render: (r) => (r.conversations === null ? NOT_MEASURED : r.conversations.toLocaleString()) },
  { key: "resolved", header: "Resolved by the assistant", numeric: true, render: (r) => (r.conversations === null ? NOT_MEASURED : formatPercent(r.resolved)) },
  { key: "firstReply", header: "First reply by a person", numeric: true, sortValue: (r) => r.firstReplyMs ?? Number.POSITIVE_INFINITY, render: (r) => (r.conversations === null ? NOT_MEASURED : r.firstReplyMs === null ? "None yet" : formatWait(r.firstReplyMs)) },
  { key: "rating", header: "Rating", numeric: true, render: (r) => (r.conversations === null ? NOT_MEASURED : r.rating === null ? "None yet" : r.rating.toFixed(1)) },
  { key: "orders", header: "Orders from chats", numeric: true, sortValue: (r) => r.orders ?? -1, render: (r) => (r.orders === null ? NOT_MEASURED : r.orders.toLocaleString()) },
];

/**
 * Inbox › Support results (T3). One window picker for the whole page; every figure is the api's (`/v1/meta/whatsapp/support-analytics`,
 * read for this window, the window before it, and each channel). "Orders the assistant helped with" is an order count, never money: the orders behind the
 * sales card, on every channel (WhatsApp, website chat, Instagram, Messenger, X), estimated. A channel that cannot be read says so and offers Try again, so the table is never quietly low.
 */
export function ResultsView() {
  const w = useWindow();
  // TZONE (A1-6): the window's days are the BUSINESS days (its own zone), never the browser's
  const timeZone = useBusinessZone();
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const problem = rangeProblem(w.from, w.to);
  // ★NO ZONE, NO QUERY: the window's days are the business's own, so nothing is asked until the zone is known (never UTC or the browser's zone)
  const zoneStatus = useBusinessZoneStatus();
  const ok = !problem && Boolean(timeZone);
  const now = paramsOfWindow(w.from, w.to, "all", timeZone ?? "");
  const prior = paramsOfWindow(w.prevFrom, w.prevTo, "all", timeZone ?? "");
  const results = useSupportResults(now, ok);
  const priorResults = useSupportResults(prior, ok && w.compare && w.prevFrom !== null);
  const wa = useSupportResults({ ...now, channel: "whatsapp" }, ok);
  const sf = useSupportResults({ ...now, channel: "storefront" }, ok);
  const outcomes = useWaAnalytics(w.days);
  const csat = useCsatSetting();
  const orderOnly = useWaOrderOnlyOn();

  const m = results.data?.metrics;
  const pm = priorResults.data?.metrics;
  const revenue = results.data?.revenue;
  const csatEnabled = results.data?.csatEnabled ?? false;
  const vs = w.compareLabel;

  async function exportCsv() {
    setExporting(true);
    setExportMessage(null);
    const out = await downloadConversationExport(supportExportPath(now), "support-results.csv");
    setExporting(false);
    if (!out.ok) setExportMessage(out.message);
  }

  if (problem) return <ErrorState what="support results" reason={problem} />;
  if (!timeZone) return zoneStatus === "pending" ? <LoadingState shape="tiles" label="Loading support results" /> : <PickZonePrompt />;
  if (results.isPending) return <LoadingState shape="tiles" label="Loading support results" />;
  if (results.isError || !m || !revenue) return <ErrorState what="support results" reason="Your conversations are not affected." onRetry={() => void results.refetch()} />;

  const hourly = m.volume.byHour.map((h) => h.whatsapp + h.storefront);
  const bars = barWidths(hourly);
  const peak = busiestHour(m.volume.byHour);
  const total = hourly.reduce((a, b) => a + b, 0);
  const switchError = csat.error instanceof ApiError ? csatSwitchFailure(csat.error.status) : csat.error ? csatSwitchFailure(500) : null;
  const channelRows: ChannelRow[] = [];
  const failed: Array<{ name: string; retry: () => void }> = [];
  for (const [key, name, q] of [["whatsapp", "WhatsApp", wa], ["storefront", "Website chat", sf]] as const) {
    if (q.data) channelRows.push(rowOf(key, name, q.data.metrics, channelOrders(revenue, key)));
    else if (q.isError) failed.push({ name, retry: () => void q.refetch() });
  }
  // The DM channels: only when an order came through one. Their conversations are not measured here yet, and the row says so rather than showing zeros.
  for (const c of ORDER_CHANNELS) {
    const n = c.key === "whatsapp" || c.key === "storefront" ? null : channelOrders(revenue, c.key);
    if (n !== null && n > 0) channelRows.push({ key: c.key, channel: c.label, conversations: null, resolved: null, firstReplyMs: null, rating: null, orders: n });
  }
  const changes = whatChanged(m, pm);
  const target = targetTile(m);
  const pt = pm ? targetTile(pm) : null;
  const split = salesSplit(revenue);
  const ordersTile = ordersHelpedTile(revenue);
  const ratingBars = barWidths([5, 4, 3, 2, 1].map((s) => m.csat.distribution[String(s) as "1"]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={exportCsv} disabled={exporting}>
          <Download aria-hidden="true" /> {exporting ? "Preparing…" : "Download CSV"}
        </Button>
        <span className="text-xs text-muted-foreground">Your own test messages in your store chat are never counted.</span>
      </div>
      {exportMessage && <p role="alert" className="text-sm text-destructive-on-tint">{exportMessage}</p>}
      {m.truncated && (
        <p role="status" className="text-sm text-muted-foreground">
          There are more conversations in this window than can be read at once, so these figures cover the most recent part. Choose a shorter window for exact numbers.
        </p>
      )}

      <TileGrid>
        <Tile
          label="Resolved by the assistant"
          value={formatPercent(m.aiResolved.share)}
          na={m.aiResolved.share === null ? resolvedNote(m) : undefined}
          delta={deltaOf(m.aiResolved.share === null ? null : m.aiResolved.share * 100, pm?.aiResolved.share == null ? null : pm.aiResolved.share * 100, { asPoints: true, vs })}
          source={m.aiResolved.share === null ? undefined : `${m.aiResolved.count.toLocaleString()} of ${m.aiResolved.settled.toLocaleString()} settled conversations`}
        />
        <Tile
          label="First reply by a person"
          value={formatWait(m.firstReply.medianMs)}
          na={m.firstReply.medianMs === null ? firstReplyNote(m.firstReply) : undefined}
          delta={deltaOf(m.firstReply.medianMs, pm?.firstReply.medianMs, { higherIsBetter: false, vs })}
          source={m.firstReply.medianMs === null ? undefined : `median, ${m.firstReply.count.toLocaleString()} conversations a person answered`}
        />
        <Tile
          label="Customer rating"
          value={m.csat.average === null ? undefined : `${m.csat.average.toFixed(1)} / 5`}
          na={m.csat.average === null ? ratingNote(m, csatEnabled) : undefined}
          delta={deltaOf(m.csat.average, pm?.csat.average, { asPoints: true, vs })}
          source={m.csat.average === null ? undefined : ratingNote(m, csatEnabled)}
        />
        {target && (
          <Tile
            label={target.label}
            value={target.value ?? undefined}
            na={target.na ?? undefined}
            delta={deltaOf(m.firstReplyTarget?.share == null ? null : m.firstReplyTarget.share * 100, pt && pm?.firstReplyTarget?.minutes === m.firstReplyTarget?.minutes && pm?.firstReplyTarget?.share != null ? pm.firstReplyTarget.share * 100 : null, { asPoints: true, vs })}
            source={target.source ?? undefined}
          />
        )}
        <Tile label="Orders the assistant helped with" value={ordersTile.value} unit="orders" source={ordersTile.source} />
      </TileGrid>

      <section className="rounded-lg border bg-card p-4" aria-label="Messages by hour of day">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Messages by hour of day</h2>
          <span className="text-xs text-muted-foreground">
            {total.toLocaleString()} messages · WhatsApp {m.volume.byChannel.whatsapp.toLocaleString()} · Website chat {m.volume.byChannel.storefront.toLocaleString()} · hours in {m.timeZone}
          </span>
        </div>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">No customer messages in this window.</p>
        ) : (
          <>
            <div
              className="flex h-28 items-end gap-0.5"
              role="img"
              aria-label={`Customer messages by hour of the day, ${total} in all${peak ? `; the busiest hour is ${hourLabel(peak.hour)} with ${peak.count}` : ""}`}
            >
              {m.volume.byHour.map((h, i) => (
                <div key={h.hour} className="flex h-full flex-1 items-end" title={`${hourLabel(h.hour)}: ${hourly[i]}`}>
                  <div className="w-full rounded-sm bg-pillar-support" style={{ height: `${bars[i] ?? 0}%`, minHeight: (hourly[i] ?? 0) > 0 ? 2 : 0 }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-micro text-muted-foreground">
              <span>{hourLabel(0)}</span>
              <span>{hourLabel(12)}</span>
              <span>{hourLabel(23)}</span>
            </div>
          </>
        )}
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 text-base font-semibold">By channel</h2>
        <BreakdownTable caption="Support results by channel" columns={COLUMNS} rows={channelRows} rowKey={(r) => r.key} empty="No channel could be read." />
        {failed.map((f) => (
          <div key={f.name} role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            <span><b>Couldn&apos;t load {f.name}.</b> Its row is missing above, so the table is not the whole picture.</span>
            <Button size="sm" variant="outline" onClick={f.retry}>Try again</Button>
          </div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-2 text-base font-semibold">By person</h2>
          {results.data?.people === undefined ? (
            <p className="text-sm text-muted-foreground">Results per teammate are not available from the server yet.</p>
          ) : (
            <BreakdownTable caption="Support results by teammate" columns={target ? [...PEOPLE_COLUMNS, TARGET_COLUMN] : PEOPLE_COLUMNS} rows={results.data.people} rowKey={(r) => r.userId ?? "no-author"} empty="No teammate replied in this window." />
          )}
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-2 text-base font-semibold">What changed</h2>
          {!w.compare ? (
            <p className="text-sm text-muted-foreground">Compare is off. Turn it on to see how this window moved.</p>
          ) : priorResults.isError ? (
            <p className="text-sm text-muted-foreground">Couldn&apos;t load the window before, so nothing is compared.</p>
          ) : changes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing moved much against the window before.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-base font-semibold">Handed over</h2>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{m.handOver.count.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground">
            {m.handOver.rate === null ? "No conversations in this window." : `${formatPercent(m.handOver.rate)} of ${m.conversations.total.toLocaleString()} conversations.`}
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            {m.handOver.reasons.length === 0 && <li className="text-muted-foreground">Nothing was handed over in this window.</li>}
            {m.handOver.reasons.map((r) => (
              <li key={r.reason}>{reasonLine(r)}</li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 aria-hidden="true" className="size-4 text-muted-foreground" /> Time to resolve</h2>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{formatWait(m.resolution.medianMs).replace("No replies yet", "Nothing marked done")}</p>
          <p className="text-xs text-muted-foreground">
            {m.resolution.count === 0
              ? "No conversation was marked done by a person in this window."
              : `Middle time from a customer's first message to a person marking it done (${m.resolution.count.toLocaleString()} conversations). 9 in 10 took less than ${formatWait(m.resolution.p90Ms)}.`}
          </p>
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-base font-semibold">Ratings</h2>
          <div className="mt-3 space-y-1.5">
            {[5, 4, 3, 2, 1].map((s, i) => (
              <div key={s} className="flex items-center gap-3 text-sm">
                <span className="w-14 shrink-0">{s} out of 5</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${ratingBars[i] ?? 0}%` }} />
                </div>
                <span className="w-10 shrink-0 text-right tabular-nums">{m.csat.distribution[String(s) as "1"]}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Closed by the assistant: {formatRating(m.csat.byResolvedBy.ai.average)} ({m.csat.byResolvedBy.ai.responses}). Closed by a person: {formatRating(m.csat.byResolvedBy.human.average)} ({m.csat.byResolvedBy.human.responses}).
          </p>
        </section>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-base font-semibold">Revenue from chats <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-micro font-medium">Estimated</span></h2>
          <p className="mt-2 font-display text-2xl font-semibold tabular-nums">{revenueHeadline(revenue).value}</p>
          <p className="text-xs text-muted-foreground">{revenueHeadline(revenue).note}</p>
        </section>
        {split && (
          <section className="rounded-lg border bg-card p-4" aria-label="Sales from conversations">
            <h2 className="text-base font-semibold">Sales from conversations <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-micro font-medium">Estimated</span></h2>
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">Assistant alone</dt><dd className="font-display text-lg font-semibold tabular-nums">{split.assistant}</dd></div>
              <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">With a person</dt><dd className="font-display text-lg font-semibold tabular-nums">{split.person}</dd></div>
            </dl>
            {split.unsplit && <p className="mt-2 text-xs text-muted-foreground">{split.unsplit}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{split.note}</p>
          </section>
        )}
      </div>

      <section className="space-y-3" aria-label="What the assistant reached">
        <div>
          <h2 className="text-base font-semibold">What the assistant reached, last {outcomes.data?.windowDays ?? w.days} days</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {orderOnly === false ? "What your WhatsApp assistant reached." : "Counts from your WhatsApp conversations."} These are counts for your information. Peaks are used for the work the assistant does, such as each reply, not for these results.
          </p>
        </div>
        <TileGrid>
          {outcomes.data ? <Tile label="Resolved conversations" value={outcomes.data.resolved.count.toLocaleString()} source="WhatsApp conversations" /> : <Tile label="Resolved conversations" na={outcomes.isError ? "Couldn't load this number." : "Loading…"} />}
        </TileGrid>
      </section>

      <section className="rounded-lg border bg-card p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-medium">{CSAT_SWITCH_LABEL}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{CSAT_SWITCH_HELP}</p>
          </div>
          <Switch aria-label={CSAT_SWITCH_LABEL} checked={csat.isPending ? !csatEnabled : csatEnabled} disabled={csat.isPending} onCheckedChange={(on) => csat.mutate(on)} />
        </div>
        {switchError && <p role="alert" className="mt-2 text-sm text-destructive-on-tint">{switchError}</p>}
      </section>

      <section className="rounded-lg border bg-card p-4">
        <h2 className="text-sm font-medium">How these are counted</h2>
        <dl className="mt-3 space-y-2 text-sm">
          {DEFINITIONS.map((d) => (
            <div key={d.term}>
              <dt className="font-medium">{d.term}</dt>
              <dd className="text-muted-foreground">{d.text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
