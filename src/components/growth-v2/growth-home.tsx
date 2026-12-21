"use client";

import Link from "next/link";
import { CircleDot } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import type { NeedsYouRow } from "@/components/console/needs-you-list";
import { StatusPill } from "@/components/console/status-pill";
import { TileGrid, Tile } from "@/components/console/tile";
import { WindowPicker, useWindow } from "@/components/console/window-picker";
import { WorkLog, type WorkLogRow } from "@/components/console/work-log";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { useCanSpend } from "@/hooks/use-can-spend";
import { useTrackingSummary } from "@/hooks/use-tracking-summary";
import {
  useGrowthV2Channels,
  useGrowthV2DecisionCounts,
  useGrowthV2Decisions,
  useGrowthV2Home,
  useGrowthV2HomeRules,
  useGrowthV2Rules,
  usePatchRules,
  type ChannelsResponse,
  type DoNextItem,
  type HomeResponse,
  type HomeScreenData,
  type HomeWindowKey,
  type WindowRange,
} from "@/lib/api/growth-v2";
import { DECISIONS_ROUTE, CAMPAIGNS_ROUTE, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";
import { formatMoney, figureText, figureValue, formatCount, unitFor } from "@/lib/growth-v2-figure";
import { PLATFORM_APPS, efficiencyText, growthWindow, moneyCurrency, spendPace, type SpendPace } from "@/lib/growth-console";
import { AUTONOMY_WORDS, RAN_MODE_WORDS, doNextRows, goalTiles, isNewBusiness, mergeDoNext } from "@/lib/growth-home";
import { useGrowthSetup } from "@/hooks/use-growth-setup";
import { isAnswerable } from "@/lib/growth-v2-decisions";
import { GetStarted } from "./get-started";
import { NotSetUp } from "./not-set-up";
import { NewCampaignButton } from "./new-campaign-button";
import { DoNextCard, GetStartedButton, GoalStrip, NewBusinessCard, RulesCard, SpendCard, TrackingCard, doNextFixRow } from "./growth-home-parts";
import { QueryBoundary } from "./query-boundary";

/** Needs you rows for Growth: the open decisions (a verb each) and anything Growth needs fixed (a reconnect). */
export function growthNeedsYouRows(decisions: Array<{ id: string; title: string; summary: string }>, fixes: Array<{ id: string; title: string; meta?: string; href: string; verb: string }>): NeedsYouRow[] {
  return [
    ...decisions.map((d) => ({ id: d.id, icon: <CircleDot className="size-4" />, title: d.title, meta: d.summary, verb: "Review", href: `${DECISIONS_ROUTE}?item=${encodeURIComponent(d.id)}` })),
    ...fixes.map((f) => ({ id: f.id, icon: <CircleDot className="size-4" />, title: f.title, meta: f.meta, verb: f.verb, href: f.href })),
  ];
}

/** Growth home (T1 pillar home): Do next, the goals and four totals by goal kind, the month's spend against its limits, how orders are counted, the rules, What Peakhour did, and a tile per channel. */
export function GrowthHome() {
  const w = useWindow();
  const gw = growthWindow(w);
  const rules = useGrowthV2Rules();
  const home = useGrowthV2Home(gw.key, "last_period", gw.range);
  const setup = useGrowthSetup();
  // Setup comes first (GM-2): "no plan" is an ANSWER; a failed read is not, and keeps the page's own error handling.
  if (isNotSetUp(mandateStateOf(rules.data)) || (home.data && "refusal" in home.data && home.data.refusal === "NO_MANDATE")) return <GetStarted />;
  if (home.data && "refusal" in home.data) return <NotSetUp code={home.data.refusal} />;
  const homeData = home.data && "data" in home.data ? home.data.data : undefined;
  return (
    <PageShell width="wide">
      <PageHeader
        title="Growth"
        description={`Ads and boosts on your connected channels. ${w.label}`}
        actions={
          <>
            <WindowPicker />
            <GetStartedButton left={setup.left} />
            <NewCampaignButton />
          </>
        }
      />
      <GrowthDoNext doNext={homeData?.doNext} homeStatus={home.isError && !home.data ? "error" : !home.data ? "loading" : "ok"} />
      <QueryBoundary query={home as unknown as UseQueryResult<HomeScreenData>} what="your ads results" shape="tiles">
        {(r) => <HomeBody result={r as HomeScreenData} compareVs={w.compare ? "vs the period before" : ""} windowWords={gw.words} />}
      </QueryBoundary>
      <ChannelTiles windowKey={gw.key} range={gw.range} />
    </PageShell>
  );
}

/**
 * "Do next": the api's ranked list (`doNext`), in its order, each with its why and one action. While the home read is on its way, or if it failed, the open decisions and fixes
 * stand in (they were this card's rows before), so a failed home never hides a decision that is waiting. An older api with no `doNext` reads the same way.
 */
export function GrowthDoNext({ doNext, homeStatus }: { doNext: DoNextItem[] | undefined; homeStatus: "ok" | "loading" | "error" }) {
  return homeStatus === "ok" && doNext !== undefined ? <DoNextFromApi doNext={doNext} /> : <DoNextFallback />;
}

function useDoNextSummary() {
  const counts = useGrowthV2DecisionCounts();
  const n = counts.data?.data.waiting ?? counts.data?.data.open;
  const summary = (
    <>
      {n === undefined ? "Decisions" : `${n} ${n === 1 ? "decision" : "decisions"}`} ·{" "}
      <Link href={DECISIONS_ROUTE} className="text-state-info-on-tint hover:underline">
        See all
      </Link>
    </>
  );
  return summary;
}

/** The api's list as it came (it ranks, caps at five and holds the decisions). Only a fix it does not already list is added, and the card never shows more than five rows. */
function DoNextFromApi({ doNext }: { doNext: DoNextItem[] }) {
  const needs = useNeedsYou();
  const rulesRead = useGrowthV2Rules();
  const summary = useDoNextSummary();
  const timeZone = rulesRead.data && !rulesRead.data.preview ? rulesRead.data.data.guardrails.timeZone : null;
  const rows = mergeDoNext(doNextRows(doNext, timeZone), needs.byPillar.growth.filter((x) => x.kind === "fix").map(doNextFixRow));
  return <DoNextCard rows={rows} status="ok" summary={summary} />;
}

/** While the home read is on its way, or if it failed: the open decisions and fixes stand in, so a failed home never hides a decision that is waiting. */
function DoNextFallback() {
  const decisions = useGrowthV2Decisions("open");
  const needs = useNeedsYou();
  const summary = useDoNextSummary();
  const status = decisions.isError && !decisions.data ? "error" : !decisions.data ? "loading" : "ok";
  const open = decisions.data?.data.decisions.filter((d) => isAnswerable(d)) ?? [];
  const rows = growthNeedsYouRows(
    open.slice(0, 5),
    needs.byPillar.growth.filter((x) => x.kind === "fix").map((f) => ({ id: f.id, title: f.title, meta: f.meta, href: f.href, verb: f.verb })),
  );
  return <DoNextCard rows={rows} status={status} onRetry={() => void decisions.refetch()} summary={summary} />;
}

export function HomeBody({ result, compareVs, windowWords }: { result: HomeScreenData; compareVs: string; windowWords: string }) {
  const home: HomeResponse = result.data;
  const fresh = isNewBusiness(home);
  const tiles = goalTiles(home, compareVs, windowWords);
  const pace = spendPace(home.pacing);
  return (
    <>
      <GoalStrip home={home} />
      {fresh ? (
        <HomeNewBusiness pacing={home.pacing} />
      ) : (
        <>
          <TileGrid>
            {tiles.map((t) => (
              <Tile key={t.label} {...t} />
            ))}
          </TileGrid>
          <HomeSpend pace={pace} pacing={home.pacing} />
        </>
      )}
      <HomeTracking />
      <HomeRules />
      <HomeFeed feed={home.feed} windowWords={windowWords} />
    </>
  );
}

/** Confirm the proposed ceiling: the same plan change the Rules page makes (an owner or admin's applies at once; anyone else's goes to WhatsApp first). */
function useConfirmCeiling() {
  const patch = usePatchRules();
  const canSpend = useCanSpend();
  return {
    canConfirm: canSpend === true,
    confirming: patch.isPending,
    confirm: (amount: number) =>
      patch.mutate(
        { mandate: { monthlyCeiling: amount } },
        { onSuccess: () => toast.success("Ceiling saved."), onError: (e) => toast.error("The ceiling was not saved.", { description: e instanceof Error ? e.message : undefined }) },
      ),
  };
}

function HomeSpend({ pace, pacing }: { pace: SpendPace | undefined; pacing: HomeResponse["pacing"] }) {
  const c = useConfirmCeiling();
  return <SpendCard pace={pace} pacing={pacing} onConfirmCeiling={c.confirm} confirming={c.confirming} canConfirm={c.canConfirm} />;
}

function HomeNewBusiness({ pacing }: { pacing: HomeResponse["pacing"] }) {
  const c = useConfirmCeiling();
  return <NewBusinessCard pacing={pacing} onConfirmCeiling={c.confirm} confirming={c.confirming} canConfirm={c.canConfirm} />;
}

function HomeTracking() {
  const q = useTrackingSummary("28d");
  return <TrackingCard summary={q.data} status={q.isError && !q.data ? "error" : !q.data ? "loading" : "ok"} onRetry={() => void q.refetch()} />;
}

function HomeRules() {
  const q = useGrowthV2HomeRules();
  return <RulesCard rules={q.data} status={q.isError && !q.data ? "error" : !q.data ? "loading" : "ok"} onRetry={() => void q.refetch()} />;
}

/** What Peakhour did, with each decision-backed row saying whether it ran on its own or after you said yes (the api's `ranMode`), and the autonomy level it ran under. */
function HomeFeed({ feed, windowWords }: { feed: HomeResponse["feed"]; windowWords: string }) {
  const rules = useGrowthV2Rules();
  const level = rules.data && !rules.data.preview ? rules.data.data.mandate?.autonomy.level : undefined;
  const rows: WorkLogRow[] = feed.map((f, i) => {
    const meta = [f.detail, f.ranMode ? RAN_MODE_WORDS[f.ranMode] : undefined].filter(Boolean).join(" · ");
    return {
      id: `${f.at}-${i}`,
      title: f.title,
      meta: meta || undefined,
      ...(f.decisionId ? { href: `${DECISIONS_ROUTE}?item=${encodeURIComponent(f.decisionId)}`, linkLabel: "See the decision" } : {}),
    };
  });
  return (
    <div className="grid gap-1.5">
      {level !== undefined ? (
        <p className="text-sm text-muted-foreground" data-testid="autonomy-line">
          Peakhour is set to <strong>{AUTONOMY_WORDS[level]}</strong>.{" "}
          <Link href="/dashboard/settings/autonomy" className="text-state-info-on-tint hover:underline">
            Change in Settings › Autonomy
          </Link>
        </p>
      ) : null}
      <WorkLog rows={rows} windowLabel={windowWords} emptyText="Peakhour has not changed anything in this window." />
    </div>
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
  const data = q.data && "data" in q.data ? q.data : undefined;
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
                href={CAMPAIGNS_ROUTE}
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
