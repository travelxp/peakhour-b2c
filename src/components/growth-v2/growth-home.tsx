"use client";

import Link from "next/link";
import { CircleDot } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { NeedsYouList, type NeedsYouRow } from "@/components/console/needs-you-list";
import { StatusPill } from "@/components/console/status-pill";
import { TileGrid, Tile } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog, type WorkLogRow } from "@/components/console/work-log";
import { useNeedsYou } from "@/hooks/use-needs-you";
import {
  useGrowthV2Channels,
  useGrowthV2DecisionCounts,
  useGrowthV2Decisions,
  useGrowthV2Home,
  useGrowthV2Rules,
  type ChannelsResponse,
  type HomeResponse,
  type HomeScreenData,
  type HomeWindowKey,
  type WindowRange,
} from "@/lib/api/growth-v2";
import { DECISIONS_ROUTE, CAMPAIGNS_ROUTE, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";
import { formatMoney, figureText, figureValue, formatCount, unitFor } from "@/lib/growth-v2-figure";
import { PLATFORM_APPS, efficiencyText, growthWindow, homeTiles, moneyCurrency, spendPace, type SpendPace } from "@/lib/growth-console";
import { isAnswerable } from "@/lib/growth-v2-decisions";
import { GetStarted } from "./get-started";
import { NotSetUp } from "./not-set-up";
import { QueryBoundary } from "./query-boundary";

/** Needs you rows for Growth: the open decisions (a verb each) and anything Growth needs fixed (a reconnect). */
export function growthNeedsYouRows(decisions: Array<{ id: string; title: string; summary: string }>, fixes: Array<{ id: string; title: string; meta?: string; href: string; verb: string }>): NeedsYouRow[] {
  return [
    ...decisions.map((d) => ({ id: d.id, icon: <CircleDot className="size-4" />, title: d.title, meta: d.summary, verb: "Review", href: `${DECISIONS_ROUTE}?item=${encodeURIComponent(d.id)}` })),
    ...fixes.map((f) => ({ id: f.id, icon: <CircleDot className="size-4" />, title: f.title, meta: f.meta, verb: f.verb, href: f.href })),
  ];
}

/** Growth home (T1 pillar home): Needs you, four totals, the month's spend against its ceiling, What Peakhour did, and a tile per channel. */
export function GrowthHome() {
  const w = useWindow();
  const gw = growthWindow(w);
  const rules = useGrowthV2Rules();
  const home = useGrowthV2Home(gw.key, "last_period", gw.range);
  // Setup comes first (GM-2): "no plan" is an ANSWER; a failed read is not, and keeps the page's own error handling.
  if (isNotSetUp(mandateStateOf(rules.data)) || (home.data && "refusal" in home.data && home.data.refusal === "NO_MANDATE")) return <GetStarted />;
  if (home.data && "refusal" in home.data) return <NotSetUp code={home.data.refusal} />;
  return (
    <PageShell width="wide">
      <PageHeader
        title="Growth"
        description={`Ads and boosts on your connected channels. ${w.label}`}
        actions={
          <>
            <WindowPicker />
            <Button asChild>
              <Link href={DECISIONS_ROUTE}>Open Decisions</Link>
            </Button>
          </>
        }
      />
      <GrowthNeedsYou />
      <QueryBoundary query={home as unknown as UseQueryResult<HomeScreenData>} what="your ads results" shape="tiles">
        {(r) => <HomeBody result={r as HomeScreenData} compareVs={w.compare ? "vs the period before" : ""} windowWords={gw.words} />}
      </QueryBoundary>
      <ChannelTiles windowKey={gw.key} range={gw.range} />
    </PageShell>
  );
}

function GrowthNeedsYou() {
  const decisions = useGrowthV2Decisions("open");
  const counts = useGrowthV2DecisionCounts();
  const needs = useNeedsYou();
  const status = decisions.isError && !decisions.data ? "error" : !decisions.data ? "loading" : "ok";
  const open = decisions.data?.data.decisions.filter((d) => isAnswerable(d)) ?? [];
  // A reconnect or failure for Growth, counted by the shared hook; its approvals are the decisions above, so only fixes are added.
  const fixes = needs.byPillar.growth.filter((n) => n.kind === "fix");
  const rows = growthNeedsYouRows(
    open.slice(0, 5),
    fixes.map((f) => ({ id: f.id, title: f.title, meta: f.meta, href: f.href, verb: f.verb })),
  );
  const n = counts.data?.data.open;
  return (
    <NeedsYouList
      items={rows}
      status={status}
      onRetry={() => void decisions.refetch()}
      emptyText="Nothing needs you in Growth."
      summary={
        <>
          {n === undefined ? "Decisions" : `${n} ${n === 1 ? "decision" : "decisions"}`} ·{" "}
          <Link href={DECISIONS_ROUTE} className="text-state-info-on-tint hover:underline">
            See all
          </Link>
        </>
      }
    />
  );
}

export function HomeBody({ result, compareVs, windowWords }: { result: HomeScreenData; compareVs: string; windowWords: string }) {
  const home: HomeResponse = result.data;
  const tiles = homeTiles(home, compareVs, windowWords);
  const pace = spendPace(home.pacing);
  const rows: WorkLogRow[] = home.feed.map((f, i) => ({
    id: `${f.at}-${i}`,
    title: f.title,
    meta: f.detail,
    ...(f.decisionId ? { href: `${DECISIONS_ROUTE}?item=${encodeURIComponent(f.decisionId)}`, linkLabel: "See the decision" } : {}),
  }));
  return (
    <>
      <TileGrid>
        {tiles.map((t) => (
          <Tile key={t.label} {...t} />
        ))}
      </TileGrid>
      <SpendCard pace={pace} pacing={home.pacing} />
      <WorkLog rows={rows} windowLabel={windowWords} emptyText="Peakhour has not changed anything in this window." />
    </>
  );
}

function SpendCard({ pace, pacing }: { pace: SpendPace | undefined; pacing: HomeResponse["pacing"] }) {
  const month = new Date().toLocaleString("en-US", { month: "long" });
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="spend-ceiling">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{month} spend</h2>
        {pace ? (
          <span className="ml-auto text-sm text-muted-foreground">
            ceiling {formatMoney(pace.ceiling, pace.currency)} a month ·{" "}
            <Link href="/dashboard/settings/autonomy" className="text-state-info-on-tint hover:underline">
              Change in Settings › Autonomy
            </Link>
          </span>
        ) : null}
      </div>
      {pace ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                {formatMoney(pace.spent, pace.currency)} spent{pace.day !== undefined && pace.daysInMonth !== undefined ? ` on day ${pace.day} of ${pace.daysInMonth}` : " so far this month"}
              </p>
              {pace.projected !== undefined ? (
                <p className="text-sm text-muted-foreground">
                  {pace.status === "over"
                    ? "At the ceiling. Peakhour has stopped new spend."
                    : `On course for ${formatMoney(pace.projected, pace.currency)}${pace.projected > pace.ceiling ? ", over the ceiling" : ", inside the ceiling"}.`}
                </p>
              ) : null}
            </div>
            <StatusPill tone={pace.status === "on_pace" ? "ok" : pace.status === "behind" ? "med" : "high"}>{pace.word}</StatusPill>
          </div>
          <div
            role="img"
            aria-label={`${pace.pctCeiling} percent of the ${month} ceiling used${pace.pctMonth !== undefined ? `, ${pace.pctMonth} percent of the month gone` : ""}`}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className={pace.status === "on_pace" || pace.status === "behind" ? "h-full bg-success" : "h-full bg-warning"} style={{ width: `${pace.pctCeiling}%` }} />
          </div>
          <p className="text-micro text-muted-foreground">
            {pace.pctCeiling}% of the ceiling used{pace.pctMonth !== undefined ? ` · ${pace.pctMonth}% of the month gone` : ""}. Peakhour stops new spend at the ceiling and tells you.
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground" data-absent="">
          Not available: {"absent" in pacing.spentThisMonth ? pacing.spentThisMonth.absent.replace(/_/g, " ") : "absent" in pacing.monthlyCeiling ? pacing.monthlyCeiling.absent.replace(/_/g, " ") : "no ceiling is set"}.
        </p>
      )}
    </section>
  );
}

const HEALTH_PILL: Record<ChannelsResponse["health"][number]["state"], { tone: "ok" | "high" | "crit" | "med"; word: string }> = {
  healthy: { tone: "ok", word: "Healthy" },
  watch: { tone: "high", word: "Watch" },
  problem: { tone: "crit", word: "Needs attention" },
  not_connected: { tone: "med", word: "Not connected" },
};

function ChannelTiles({ windowKey, range }: { windowKey: HomeWindowKey; range?: WindowRange }) {
  const q = useGrowthV2Channels(windowKey, range);
  // A sample (501 NOT_BUILT) is not the merchant's data: say so instead of showing its tiles.
  const isSample = !!q.data && "data" in q.data && q.data.preview === true;
  const data = q.data && "data" in q.data && !isSample ? q.data : undefined;
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="channel-tiles">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Channels</h2>
        <Link href={CAMPAIGNS_ROUTE} className="ml-auto text-sm text-state-info-on-tint hover:underline">
          Open Campaigns
        </Link>
      </div>
      {q.isError && !q.data ? (
        <ErrorState what="your ad channels" onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState shape="tiles" label="Loading your ad channels" />
      ) : isSample ? (
        <NotAvailableYet what="your channel results. The channels read is not built yet" />
      ) : !data ? (
        <p className="text-sm text-muted-foreground">Not available yet: set your business time zone so the channel figures cover whole days.</p>
      ) : (
        <TileGrid>
          {data.data.health.map((h) => {
            const app = PLATFORM_APPS[h.platform];
            const currency = moneyCurrency(h.spend);
            const unit = unitFor(data.data.outcome.kind);
            const outcomes = figureValue(h.outcomes);
            const pill = HEALTH_PILL[h.state];
            return (
              <Link
                key={h.platform}
                href={`${CAMPAIGNS_ROUTE}?channel=${h.platform === "google_ads" ? "google" : h.platform}`}
                data-slot="tile"
                className="flex min-w-0 flex-col gap-0.5 rounded-lg border bg-card px-3.5 py-3 hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <ChannelLogoStack channels={app.logos} size={14} /> {app.label} ads
                </span>
                <span className="font-display text-2xl font-semibold tabular-nums">{figureText(h.spend, (n) => formatMoney(n, currency))}</span>
                <span className="text-micro text-muted-foreground">
                  ad spend ·{" "}
                  {outcomes !== undefined ? `${formatCount(outcomes)} ${outcomes === 1 ? unit.one : unit.many}` : "orders not counted"} ·{" "}
                  {efficiencyText(data.data.efficiency.metric, h.efficiency, currency, unit.one)}
                </span>
                <span className="mt-1">
                  <StatusPill tone={pill.tone}>{pill.word}</StatusPill>
                </span>
              </Link>
            );
          })}
        </TileGrid>
      )}
    </section>
  );
}
