"use client";

import Link from "next/link";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { UseQueryResult } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { TrendChart } from "@/components/console/trend-chart";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import {
  mandateFor,
  useGrowthV2DecisionCounts,
  useGrowthV2HomeWithPrior,
  useGrowthV2Channels,
  useGrowthV2Learning,
  useGrowthV2Rules,
  type HomeScreenData,
  type LearningResponse,
  type V2Result,
} from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE, DECISIONS_ROUTE, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";
import { formatCount, formatDay, unitFor } from "@/lib/growth-v2-figure";
import { growthWindow, moneyCurrency, weeklyOutcomePoints, whatChangedLines, workingTiles } from "@/lib/growth-console";
import { csvWindow, downloadWorkingCsv, testChannel, testVersion, workingCsv } from "@/lib/growth-working";
import { CreativeLeaderboard } from "./creative-leaderboard";
import { EnquiryHeatmap } from "./enquiry-heatmap";
import { LiftLine, experimentLook } from "./experiment-timeline";
import { BenchmarkRows } from "./benchmark-rows";
import { GetStarted } from "./get-started";
import { NotSetUp } from "./not-set-up";
import { QueryBoundary } from "./query-boundary";
import { PreviewBanner } from "./preview-banner";

type Experiment = LearningResponse["experiments"][number];

/** What's working (T3 results): tiles, the weekly chart, Tests, what winning ads have in common, when people buy, and what changed. */
export function WorkingScreen() {
  const w = useWindow();
  const gw = growthWindow(w);
  const rules = useGrowthV2Rules();
  // One read either way: with compare on it also carries the weekly line one window earlier (`series=prior`), so the dashed line is not a second request.
  const home = useGrowthV2HomeWithPrior(gw.key, "last_period", gw.range, w.compare);
  const learning = useGrowthV2Learning();
  const counts = useGrowthV2DecisionCounts();
  // The ad platforms in use (the Channels read, shared with that page at its default window), so the tile names the apps whose ADS run here, never the organic pages.
  const channels = useGrowthV2Channels();
  const adPlatforms = new Set(channels.data && "data" in channels.data ? channels.data.data.health.filter((h) => h.state !== "not_connected").map((h) => h.platform) : []);
  if (isNotSetUp(mandateStateOf(rules.data)) || (home.data && "refusal" in home.data && home.data.refusal === "NO_MANDATE")) return <GetStarted />;
  if (home.data && "refusal" in home.data) return <NotSetUp code={home.data.refusal} />;
  if (learning.data && "refusal" in learning.data) return <NotSetUp code={learning.data.refusal} />;
  const compareVs = w.compare ? "vs the period before" : "";
  const homeResult = home.data && "data" in home.data ? (home.data as HomeScreenData) : undefined;
  const learned = learning.data && "data" in learning.data ? (learning.data as V2Result<LearningResponse>).data : undefined;
  const download = () => {
    if (!homeResult) return;
    const csv = workingCsv({ home: homeResult.data, learning: learned, unit: unitFor(homeResult.data.outcome.kind)});
    downloadWorkingCsv(csv, csvWindow(homeResult.data));
  };
  return (
    <PageShell width="wide">
      <PageHeader
        title="What's working"
        description={`Which tests, kinds of ad and times of day bring ${unitFor(homeResult?.data.outcome.kind).many} from ads, and at what cost. ${gw.follows ? w.label : `Showing ${gw.words}: the ads figures read whole months.`}`}
        actions={
          <>
            <WindowPicker />
            <Button type="button" variant="outline" onClick={download} disabled={!homeResult}>
              <Download aria-hidden /> Download CSV
            </Button>
          </>
        }
      />
      <QueryBoundary query={home as unknown as UseQueryResult<HomeScreenData>} what="your ads results" shape="tiles">
        {(r) => (
          <>
            <TileGrid>
              {workingTiles(r.data, compareVs, gw.words, adPlatforms).map((t) => (
                <Tile key={t.label} {...t} />
              ))}
            </TileGrid>
            <WeeklyChart home={r.data} priorLabel={w.compare ? `prior ${w.days} days` : undefined} />
          </>
        )}
      </QueryBoundary>
      {learning.isError && !learning.data ? (
        <ErrorState what="your tests and patterns" onRetry={() => void learning.refetch()} />
      ) : !learning.data ? (
        <LoadingState shape="table" label="Loading your tests and patterns" />
      ) : "data" in learning.data ? (
        <LearningBlocks result={learning.data as V2Result<LearningResponse>} currency={mandateFor(rules.data, learning.data.preview)?.currency ?? moneyCurrency(homeResult?.data.pacing.spentThisMonth)} unitPlural={unitFor(homeResult?.data.outcome.kind ?? mandateFor(rules.data, learning.data.preview)?.outcome.kind).many} unitObj={unitFor(homeResult?.data.outcome.kind ?? mandateFor(rules.data, learning.data.preview)?.outcome.kind)} />
      ) : null}
      {homeResult ? <WhatChanged lines={whatChangedLines(homeResult.data, counts.data?.data.open, gw.words)} /> : null}
    </PageShell>
  );
}

function WeeklyChart({ home, priorLabel }: { home: HomeScreenData["data"]; priorLabel?: string }) {
  const points = weeklyOutcomePoints(home);
  const unit = unitFor(home.outcome.kind);
  const hasPrior = points.some((p) => p.prior !== undefined);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-slot="weekly-chart">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{unit.many.charAt(0).toUpperCase() + unit.many.slice(1)} from ads by week</h2>
        <span className="ml-auto text-sm text-muted-foreground">
          the 8 weeks ending {formatDay(home.window.to)}
          {hasPrior && priorLabel ? <span data-slot="prior-key"> · dashed: {priorLabel}</span> : null}
        </span>
      </div>
      {points.length < 2 ? (
        <p className="text-sm text-muted-foreground" data-absent="">
          Not enough weeks we could read to draw a trend.
        </p>
      ) : (
        <TrendChart
          data={points}
          pillar="growth"
          label={`${unit.many} from ads`}
          ariaLabel={`${unit.many} from ads by week, from ${formatCount(points[0].value)} to ${formatCount(points[points.length - 1].value)} over ${points.length} weeks`}
          valueFormatter={(v) => formatCount(v)}
          {...(priorLabel ? { priorLabel: `Prior ${priorLabel.replace(/^prior /, "")}` } : {})}
        />
      )}
    </section>
  );
}

export function LearningBlocks({ result, currency, unitPlural, unitObj }: { result: V2Result<LearningResponse>; currency: string; unitPlural: string; unitObj: { one: string; many: string } }) {
  const l = result.data;
  const columns: BreakdownColumn<Experiment>[] = [
    {
      key: "title",
      header: "Test",
      sortValue: (e) => e.title.toLowerCase(),
      render: (e) => (
        <span className="grid gap-0.5">
          <span className="font-semibold">{e.title}</span>
          <span className="text-micro text-muted-foreground">{e.test ? "Two versions compared" : e.kind === "holdout" ? "Ads vs no ads" : "Peakhour Summit bet"}</span>
        </span>
      ),
    },
    { key: "channel", header: "Channel", sortValue: (e) => testChannel(e), render: (e) => testChannel(e) },
    { key: "a", header: "Version A", render: (e) => <VersionCell e={e} side="a" unit={unitObj} /> },
    { key: "b", header: "Version B", render: (e) => <VersionCell e={e} side="b" unit={unitObj} /> },
    { key: "started", header: "Started", sortValue: (e) => e.startedAt ?? "", render: (e) => (e.startedAt ? formatDay(e.startedAt) : "–") },
    {
      key: "result",
      header: "Result",
      render: (e) => {
        const look = experimentLook(e);
        return (
          <span className="grid gap-1">
            <StatusPill tone={look.tone === "good" ? "ok" : look.tone === "bad" ? "crit" : look.tone === "warn" || look.tone === "info" ? "info" : "med"}>{look.label}</StatusPill>
            {e.test ? null : (
              <span className="text-micro text-muted-foreground">
                <LiftLine e={e} />
              </span>
            )}
          </span>
        );
      },
    },
  ];
  return (
    <>
      {result.preview ? <PreviewBanner row={result.row} /> : null}
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-slot="tests">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-[0.9375rem] font-semibold">Tests</h2>
          <span className="ml-auto text-sm text-muted-foreground">{l.basis.experiments}</span>
        </div>
        <BreakdownTable
          caption="Tests"
          columns={columns}
          rows={l.experiments}
          rowKey={(e) => e.id}
          empty={<p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No tests yet. Peakhour starts one when it has something worth comparing.</p>}
        />
      </section>
      <div className="grid gap-3.5 lg:grid-cols-2">
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="ads-in-common">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-display text-[0.9375rem] font-semibold">What ads have in common</h2>
            <Link href={`${CAMPAIGNS_ROUTE}/creatives`} className="ml-auto text-sm text-state-info-on-tint hover:underline">
              See Ad creatives
            </Link>
          </div>
          <CreativeLeaderboard patterns={l.creativePatterns} unitPlural={unitPlural} emptyReason={l.basis.creativePatterns} />
        </section>
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="when-people-buy">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="font-display text-[0.9375rem] font-semibold">When people buy</h2>
            <span className="ml-auto text-sm text-muted-foreground">credited {unitPlural}</span>
          </div>
          <EnquiryHeatmap heatmap={l.heatmap} unitPlural={`credited ${unitPlural}`} />
          <p className="text-micro text-muted-foreground">{l.basis.heatmap}</p>
        </section>
      </div>
      <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="benchmarks">
        <h2 className="font-display text-[0.9375rem] font-semibold">You compared with businesses like you</h2>
        <p className="text-sm text-muted-foreground">{l.basis.benchmarks}</p>
        <BenchmarkRows benchmarks={l.benchmarks} currency={currency} />
      </section>
    </>
  );
}

/** One version of a test: its name, what it had, and that it won. A row that is not a test of two versions has none. */
function VersionCell({ e, side, unit }: { e: Experiment; side: "a" | "b"; unit: { one: string; many: string } }) {
  const v = testVersion(e, side, unit);
  if (!v) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="grid gap-0.5">
      <span className="font-medium">{v.name}</span>
      <span className="text-micro text-muted-foreground">
        {v.figure}
        {v.won ? " · won" : ""}
      </span>
    </span>
  );
}

function WhatChanged({ lines }: { lines: string[] }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-slot="what-changed">
      <h2 className="font-display text-[0.9375rem] font-semibold">What changed</h2>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has moved enough to report in this window.</p>
      ) : (
        <ul className="flex flex-col">
          {lines.map((l) => (
            <li key={l} className="border-t py-2 text-sm first:border-t-0">
              {l.includes("waiting on you") ? (
                <>
                  <Link href={DECISIONS_ROUTE} className="text-state-info-on-tint hover:underline">
                    {l}
                  </Link>
                </>
              ) : (
                l
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
