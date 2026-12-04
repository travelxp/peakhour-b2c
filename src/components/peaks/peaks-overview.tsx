"use client";

import { useState } from "react";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { Tile, TileGrid } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useCreditCharges, useCreditsBalance, useCreditsHistory, useCreditsRateCard, spendableCap } from "@/hooks/use-credits";
import { paceOf, peaksByPillar, weeklyPeaks } from "@/lib/peaks-overview";

const fmt = (n: number) => n.toLocaleString("en-US");
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Tiles (balance, used, most used by, pace), use by pillar and use by week. Peaks only: no currency beside a Peaks figure. */
export function PeaksOverview() {
  const [now] = useState(() => Date.now());
  const balance = useCreditsBalance();
  const history = useCreditsHistory();
  const charges = useCreditCharges();
  const rate = useCreditsRateCard();

  const b = balance.data;
  const metered = b && !b.unlimited && b.state !== "no_plan" ? b : null;
  const pillars = peaksByPillar(charges.data?.pages.flatMap((p) => p.charges) ?? [], rate.data?.useCases);
  const pace = metered ? paceOf(metered, now, fmtDay) : null;
  const weeks = weeklyPeaks(history.data?.days ?? []);
  const top = pillars[0];
  const maxPillar = pillars.reduce((m, p) => Math.max(m, p.peaks), 1);

  if (balance.isError) return <ErrorState what="your Peaks" onRetry={() => void balance.refetch()} />;
  if (balance.isLoading) return <LoadingState shape="tiles" label="Loading Peaks" />;

  return (
    <div className="grid gap-4">
      <TileGrid>
        <Tile label="Balance" value={metered ? fmt(metered.remaining) : b?.unlimited ? "Unlimited" : undefined} unit={metered ? "Peaks" : undefined} na={metered || b?.unlimited ? undefined : "No subscription is active"} source={metered ? `of ${fmt(spendableCap(metered))} you can spend` : undefined} />
        <Tile label="Used this period" value={metered ? fmt(metered.used) : undefined} unit="Peaks" na={metered ? undefined : "Not counted without a metered balance"} source={metered?.resetAt ? `resets ${fmtDay(metered.resetAt)}` : undefined} />
        <Tile label="Most used by" value={top?.label} na={top ? undefined : charges.isError ? "Charges could not be read" : "No charges yet"} source={top ? `${fmt(top.peaks)} Peaks in the charges shown` : undefined} />
        <Tile label="Pace" value={pace ? (pace.tone === "bad" ? "Running fast" : "On pace") : undefined} na={pace ? undefined : "Needs two days of use in the period"} source={pace?.line} />
      </TileGrid>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Peaks by pillar</CardTitle>
          <CardDescription>From the charge record below, matched to the rate card. It covers the charges loaded, not the whole period.</CardDescription>
        </CardHeader>
        <CardContent>
          {charges.isError ? (
            <ErrorState what="the charges" onRetry={() => void charges.refetch()} />
          ) : charges.isLoading ? (
            <LoadingState shape="chart" />
          ) : pillars.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Peaks have been charged yet.</p>
          ) : (
            <ul className="grid gap-2" role="img" aria-label={`Peaks by pillar. ${pillars.map((p) => `${p.label} ${fmt(p.peaks)}`).join(", ")}`}>
              {pillars.map((p) => (
                <li key={p.pillar} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
                  <span>{p.label}</span>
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
          <CardTitle className="text-base">Peaks by week</CardTitle>
          <CardDescription>The last 30 days of use, in weeks.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.isError ? (
            <ErrorState what="your usage" onRetry={() => void history.refetch()} />
          ) : history.isLoading ? (
            <LoadingState shape="chart" />
          ) : weeks.length === 0 ? (
            <NotAvailableYet what="a weekly chart, because no Peaks were used in the last 30 days" />
          ) : (
            <TrendChart data={weeks} pillar="growth" label="Peaks" ariaLabel={`Peaks used each week over the last 30 days. Latest week ${fmt(weeks[weeks.length - 1].value)}.`} valueFormatter={fmt} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
