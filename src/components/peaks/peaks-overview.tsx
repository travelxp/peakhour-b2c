"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { Tile, TileGrid } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCreditsBalance, useCreditsWindow, spendableCap } from "@/hooks/use-credits";
import { useTeamClock } from "@/hooks/use-inbox-desk";
import { basedOn, chartPoints, dateLabel, peaksWindowOf, priorHasRecord, rangeLabel, useDelta, windowPace } from "@/lib/peaks-window";
import { fmtNum } from "@/lib/number-format";

const fmt = (n: number) => fmtNum(n);

const PILLAR_LABEL: Record<string, string> = {
  content: "Content",
  growth: "Growth",
  commerce: "Commerce",
  presence: "Presence",
  support: "Inbox",
  inbox: "Inbox",
  studio: "Studio",
  leads: "Leads",
};
const pillarLabel = (p: string | null): string => (p === null ? "General" : (PILLAR_LABEL[p] ?? p));

/**
 * Tiles (balance, used, most used by, at this pace), Peaks used by pillar and by week, for the window the shared picker chose, against the window before it.
 * Days are the business's own (its time zone is sent to the api). Peaks only: no currency beside a Peaks figure.
 */
export function PeaksOverview() {
  const [now] = useState(() => Date.now());
  const params = useSearchParams();
  const clock = useTeamClock();
  const w = peaksWindowOf(params ?? new URLSearchParams(), new Date(now), clock.zone);
  const balance = useCreditsBalance();
  const win = useCreditsWindow({ from: w.from, to: w.to, compare: w.compare, zone: clock.zone, ready: clock.state === "ready" || clock.state === "no-business" });

  const b = balance.data;
  const metered = b && !b.unlimited && b.state !== "no_plan" ? b : null;
  const data = win.data;
  const range = rangeLabel(w.from, w.to);
  const top = data?.current.byPillar[0];
  const delta = useDelta(data);
  const pace = data && metered ? windowPace({ total: data.current.total, days: data.current.days.length, remaining: metered.remaining, resetAt: metered.resetAt, now, basedOn: basedOn(w), resetLabel: metered.resetAt ? dateLabel(metered.resetAt, clock.zone) : undefined }) : null;
  const chart = data ? chartPoints(data) : null;
  const maxPillar = data ? data.current.byPillar.reduce((m, p) => Math.max(m, p.peaks), 1) : 1;
  const noRecord = !!data?.prior && !priorHasRecord(data);
  const priorName = w.compareLabel.replace(/^vs /, "");

  if (balance.isError) return <ErrorState what="your Peaks" onRetry={() => void balance.refetch()} />;
  if (balance.isLoading) return <LoadingState shape="tiles" label="Loading Peaks" />;

  // The business's zone decides where a day starts: when it could not be read, the use figures say so with a retry (the balance does not depend on it and stays), rather than
  // reading the days in a guessed zone or waiting for ever.
  const zoneFailed = clock.state === "failed";
  // A window the api refuses (older than its history, longer than it reads) is the person's to change, not a failure to retry: show the api's own sentence.
  const refused = win.error instanceof ApiError && win.error.status === 400 ? win.error.message : null;
  const usedNa = zoneFailed ? "Needs your business's time zone" : refused ? "This window cannot be shown" : win.isError ? "Peaks used could not be read" : undefined;
  const failure = zoneFailed ? (
    <ErrorState what="your business's time zone" onRetry={clock.retry} />
  ) : refused ? (
    <p role="alert" className="text-sm text-muted-foreground">{refused}</p>
  ) : win.isError ? (
    <ErrorState what="your Peaks use" onRetry={() => void win.refetch()} />
  ) : null;
  return (
    <div className="grid gap-4">
      <TileGrid>
        <Tile
          label="Balance"
          value={metered ? fmt(metered.remaining) : b?.unlimited ? "Unlimited" : undefined}
          unit={metered ? "Peaks" : undefined}
          na={metered || b?.unlimited ? undefined : "No subscription is active"}
          source={metered ? `of ${fmt(spendableCap(metered))} this month${metered.resetAt ? `. Resets to ${fmt(metered.hardCap)} on ${dateLabel(metered.resetAt, clock.zone)}` : ""}` : undefined}
        />
        <Tile
          label="Peaks used"
          value={data ? fmt(data.current.total) : undefined}
          na={usedNa ?? (data ? undefined : "Reading your use…")}
          delta={delta ? { value: delta.value, tone: "flat", vs: w.compareLabel, srWord: "" } : undefined}
          source={data ? `${range}, whole account, all pillars` : undefined}
        />
        <Tile
          label="Most used by"
          value={top ? pillarLabel(top.pillar) : undefined}
          na={top ? undefined : (usedNa ?? (data ? "No Peaks used in this window" : "Reading your use…"))}
          source={top && data ? `${fmt(top.peaks)} Peaks · ${Math.round((top.peaks / Math.max(1, data.current.total)) * 100)}% of all use` : undefined}
        />
        <Tile
          label="At this pace"
          value={pace?.value}
          na={pace ? undefined : (usedNa ?? (!metered ? "Needs a metered balance" : "Reading your use…"))}
          source={pace?.line}
        />
      </TileGrid>

      {data?.priorUnavailable === "history" && (
        <p role="status" className="text-sm text-muted-foreground">
          There is no earlier window to compare with: Peaks history is kept for {data.retentionDays ?? 90} days.
        </p>
      )}
      {noRecord && data?.historyFrom && (
        <p role="status" className="text-sm text-muted-foreground">
          Peaks use is recorded from {dateLabel(`${data.historyFrom}T12:00:00.000Z`, "UTC")}, so there is nothing earlier to compare with.
        </p>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Peaks used by pillar</CardTitle>
          {data && <CardDescription>{range} · {fmt(data.current.total)} Peaks</CardDescription>}
        </CardHeader>
        <CardContent>
          {failure ? (
            failure
          ) : !data ? (
            <LoadingState shape="chart" />
          ) : data.current.byPillar.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Peaks were used in this window.</p>
          ) : (
            <ul className="grid gap-2" role="img" aria-label={`Peaks used by pillar, ${range}. ${data.current.byPillar.map((p) => `${pillarLabel(p.pillar)} ${fmt(p.peaks)}`).join(", ")}`}>
              {data.current.byPillar.map((p) => (
                <li key={p.pillar ?? "general"} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
                  <span>{pillarLabel(p.pillar)}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((p.peaks / maxPillar) * 100)}%` }} /></span>
                  <span className="tabular-nums text-muted-foreground">{fmt(p.peaks)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Peaks used by {chart?.by ?? "week"}</CardTitle>
          {chart?.points.some((p) => p.prior !== undefined) && <CardDescription>Dashed: {priorName}</CardDescription>}
        </CardHeader>
        <CardContent>
          {failure ? (
            failure
          ) : !data || !chart ? (
            <LoadingState shape="chart" />
          ) : data.current.total === 0 ? (
            <NotAvailableYet what={`a chart, because no Peaks were used in ${range}`} />
          ) : (
            <TrendChart data={chart.points} pillar="growth" label="Peaks" priorLabel={priorName} ariaLabel={`Peaks used each ${chart.by}, ${range}. Latest ${chart.by} ${fmt(chart.points[chart.points.length - 1]!.value)}.`} valueFormatter={fmt} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
