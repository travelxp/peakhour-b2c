"use client";

import Link from "next/link";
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
  useGrowthV2Home,
  useGrowthV2Learning,
  useGrowthV2Rules,
  type HomeScreenData,
  type LearningResponse,
  type V2Result,
} from "@/lib/api/growth-v2";
import { CAMPAIGNS_ROUTE, DECISIONS_ROUTE, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";
import { formatCount, formatDay, unitFor } from "@/lib/growth-v2-figure";
import { growthWindow, moneyCurrency, weeklyOutcomePoints, whatChangedLines, workingTiles } from "@/lib/growth-console";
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
  const home = useGrowthV2Home(gw.key, "last_period", gw.range);
  const learning = useGrowthV2Learning();
  const counts = useGrowthV2DecisionCounts();
  if (isNotSetUp(mandateStateOf(rules.data)) || (home.data && "refusal" in home.data && home.data.refusal === "NO_MANDATE")) return <GetStarted />;
  if (home.data && "refusal" in home.data) return <NotSetUp code={home.data.refusal} />;
  if (learning.data && "refusal" in learning.data) return <NotSetUp code={learning.data.refusal} />;
  const compareVs = w.compare ? "vs the period before" : "";
  const homeResult = home.data && "data" in home.data ? (home.data as HomeScreenData) : undefined;
  return (
    <PageShell width="wide">
      <PageHeader
        title="What's working"
        description={`Which tests, kinds of ad and times of day bring ${unitFor(homeResult?.data.outcome.kind).many} from ads, and at what cost. ${gw.follows ? w.label : `Showing ${gw.words}: the ads figures read whole months.`}`}
        actions={<WindowPicker />}
      />
      <QueryBoundary query={home as unknown as UseQueryResult<HomeScreenData>} what="your ads results" shape="tiles">
        {(r) => (
          <>
            <TileGrid>
              {workingTiles(r.data, compareVs, gw.words).map((t) => (
                <Tile key={t.label} {...t} />
              ))}
            </TileGrid>
            <WeeklyChart home={r.data} />
          </>
        )}
      </QueryBoundary>
      {learning.isError && !learning.data ? (
        <ErrorState what="your tests and patterns" onRetry={() => void learning.refetch()} />
      ) : !learning.data ? (
        <LoadingState shape="table" label="Loading your tests and patterns" />
      ) : "data" in learning.data ? (
        <LearningBlocks result={learning.data as V2Result<LearningResponse>} currency={mandateFor(rules.data, learning.data.preview)?.currency ?? moneyCurrency(homeResult?.data.pacing.spentThisMonth)} unitPlural={unitFor(homeResult?.data.outcome.kind ?? mandateFor(rules.data, learning.data.preview)?.outcome.kind).many} />
      ) : null}
      {homeResult ? <WhatChanged lines={whatChangedLines(homeResult.data, counts.data?.data.open, gw.words)} /> : null}
    </PageShell>
  );
}

function WeeklyChart({ home }: { home: HomeScreenData["data"] }) {
  const points = weeklyOutcomePoints(home);
  const unit = unitFor(home.outcome.kind);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-slot="weekly-chart">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{unit.many.charAt(0).toUpperCase() + unit.many.slice(1)} from ads by week</h2>
        <span className="ml-auto text-sm text-muted-foreground">the 8 weeks ending {formatDay(home.window.to)}</span>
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
        />
      )}
    </section>
  );
}

function LearningBlocks({ result, currency, unitPlural }: { result: V2Result<LearningResponse>; currency: string; unitPlural: string }) {
  const l = result.data;
  const columns: BreakdownColumn<Experiment>[] = [
    { key: "title", header: "Test", sortValue: (e) => e.title.toLowerCase(), render: (e) => <span className="font-semibold">{e.title}</span> },
    { key: "kind", header: "Kind", render: (e) => (e.kind === "holdout" ? "Ads vs no ads" : "Peakhour Summit bet") },
    { key: "started", header: "Started", sortValue: (e) => e.startedAt ?? "", render: (e) => (e.startedAt ? formatDay(e.startedAt) : "–") },
    { key: "lift", header: "Result", render: (e) => <span className="text-sm"><LiftLine e={e} /></span> },
    {
      key: "status",
      header: "Status",
      render: (e) => {
        const look = experimentLook(e);
        return <StatusPill tone={look.tone === "good" ? "ok" : look.tone === "bad" ? "crit" : look.tone === "warn" || look.tone === "info" ? "info" : "med"}>{look.label}</StatusPill>;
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
