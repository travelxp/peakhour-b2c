"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { UseQueryResult } from "@tanstack/react-query";
import {
  useGrowthV2DecisionCounts,
  useGrowthV2Home,
  useGrowthV2Rules,
  type Figure,
  type HomeCompare,
  type HomeResponse,
  type HomeScreenData,
  type HomeWindowKey,
} from "@/lib/api/growth-v2";
import { GOALS_ROUTE, GROWTH_HOME, isNotSetUp, mandateStateOf } from "@/lib/growth-v2-nav";
import { absentReason, unitFor, currencyOf, figureText, figureValue, formatCount, formatMoney, homeHeadline, moneyText, WINDOWS } from "@/lib/growth-v2-figure";
import { sparkValues } from "@/lib/growth-v2-series";
import { GetStarted } from "./get-started";
import { NotSetUp } from "./not-set-up";
import { ActivityFeed } from "./activity-feed";
import { EfficiencyBullet } from "./efficiency-bullet";
import { FigureValue } from "./figure-value";
import { KpiCard } from "./kpi-card";
import { LiftBand } from "./lift-band";
import { OutcomeFunnel } from "./outcome-funnel";
import { PacingBadge, PacingChart } from "./pacing-chart";
import { PageHead } from "./page-head";
import { NewCampaignButton } from "./new-campaign-button";
import { PageShell } from "@/components/dashboard/page-shell";
import { QueryBoundary } from "./query-boundary";
import { cn } from "@/lib/utils";
import { WhyWaterfall } from "./why-waterfall";

const COMPARES: Record<HomeCompare, string> = { last_period: "Against the last period", holdout: "Against the holdout" };

/** Growth home: "Is it working?" (plan 1, H1). */
export function HomeScreen() {
  const [window, setWindow] = useState<HomeWindowKey>("7d");
  const [compare, setCompare] = useState<HomeCompare>("last_period");
  const query = useGrowthV2Home(window, compare);
  // The api's own count of open decisions, not a count of one loaded page.
  const counts = useGrowthV2DecisionCounts();
  const open = counts.data?.data.open;
  // GM-2: setup comes first. Either read can say "no plan": the rules answer (also what the sidebar reads), or the home refusal.
  // An error is neither: it keeps the page's own error handling below, never "not set up" (Console Blueprint S1).
  const rules = useGrowthV2Rules();
  if (isNotSetUp(mandateStateOf(rules.data)) || (query.data && "refusal" in query.data && query.data.refusal === "NO_MANDATE")) return <GetStarted />;
  if (query.data && "refusal" in query.data) return <NotSetUp code={query.data.refusal} />;
  // The prototype's sample is one fixed window: controls that cannot change it would only contradict the page.
  const preview = query.data?.preview === true;
  return (
    <PageShell width="wide">
      {preview ? null : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Choice label="Window" value={window} options={WINDOWS} onChange={setWindow} text={(o) => o.choice} />
          <Choice label="Compare" value={compare} options={COMPARES} onChange={setCompare} text={(o) => o} />
        </div>
      )}
      <div aria-busy={query.isPlaceholderData} className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
        {/* A refusal returned above, so what the boundary hands on is a page. */}
        <QueryBoundary query={query as UseQueryResult<HomeScreenData>}>{(r) => <HomeBody result={r} openDecisions={open} newCampaign={<NewCampaignButton />} />}</QueryBoundary>
      </div>
    </PageShell>
  );
}

export function Choice<K extends string, O>({ label, value, options, onChange, text }: { label: string; value: K; options: Record<K, O>; onChange: (k: K) => void; text: (o: O) => string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border p-0.5">
      {(Object.keys(options) as K[]).map((k) => (
        <Button key={k} type="button" size="sm" variant={k === value ? "secondary" : "ghost"} aria-pressed={k === value} onClick={() => onChange(k)} className={cn("h-8 px-3", k === value && "shadow-none")}>
          {text(options[k])}
        </Button>
      ))}
    </div>
  );
}

const LOWER_IS_BETTER = new Set(["cost_per_outcome"]);

/** Says so when weeks we could not read cut a trend short, or hide it. */
function sparkNote(spark: Figure[] | undefined): string | undefined {
  if (!spark) return undefined;
  const read = spark.filter((f) => figureValue(f) !== undefined).length;
  if (read === 0 || read === spark.length) return undefined;
  const run = sparkValues(spark);
  return run ? `Trend covers the last ${run.length} weeks we could read in a row.` : "Not enough recent weeks to draw a trend.";
}

/** `newCampaign` is the New campaign button (NC-1), handed in so this view stays free of the connections query. */
export function HomeBody({ result, openDecisions, newCampaign }: { result: HomeScreenData; openDecisions: number | undefined; newCampaign?: ReactNode }) {
  const home: HomeResponse = result.data;
  const currency = currencyOf(home.pacing.monthlyCeiling, home.pacing.spentThisMonth);
  const unit = unitFor(home.outcome.kind);
  const words = WINDOWS[home.window.key];
  const holdout = home.window.compare === "holdout";
  const goal = home.goal;
  const soFar = figureValue(goal?.soFar);
  const pace = figureValue(goal?.paceVsGoal);
  const goalPct = goal && soFar !== undefined && goal.perMonth > 0 ? Math.min(100, Math.round((soFar / goal.perMonth) * 100)) : undefined;
  const daysInMonth = result.pacingSeries?.daysInMonth ?? 0;
  const headline = homeHeadline(home, currency);
  const outcomes = home.kpis.find((k) => k.key === "outcomes")?.figure;
  const kpiFormat = (key: string) => (n: number) =>
    key === "cost_per_outcome" || key === "spend" ? formatMoney(n, currency) : key === "roas" ? `${n.toFixed(1)}x` : formatCount(n);
  const waterfallAbsent = "absent" in home.waterfallBasis ? home.waterfallBasis.absent : undefined;
  const waterfallBasis = "basis" in home.waterfallBasis ? home.waterfallBasis.basis : undefined;
  // A reason is a sentence or a code read as one; the full stop is this card's own.
  const waterfallReason = waterfallAbsent ? (absentReason({ absent: waterfallAbsent }) ?? "").replace(/[.\s]+$/, "") : "";

  return (
    <div className="grid gap-4">
      <PageHead
        title="Is it working?"
        description={`${home.outcome.label} for ${words.title}, what Peakhour caused, and what it costs you. ${home.pacing.daysLeft} days left in the month.`}
        actions={
          <>
            {newCampaign}
            <PacingBadge spent={home.pacing.spentThisMonth} ceiling={home.pacing.monthlyCeiling} daysLeft={home.pacing.daysLeft} daysInMonth={daysInMonth} />
            <Button asChild variant="outline" size="sm">
              <Link href={`${GROWTH_HOME}/decisions`}>
                {openDecisions === undefined ? "Decisions" : `${openDecisions} ${openDecisions === 1 ? "decision needs" : "decisions need"} you`}
              </Link>
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="grid items-center gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="min-w-0">
            <p className="font-mono text-micro uppercase tracking-[0.2em] text-muted-foreground">Your outcome &middot; {home.outcome.label}</p>
            <p className="mt-2 text-4xl font-semibold leading-none tracking-tight sm:text-5xl">
              <FigureValue figure={outcomes} showReason />
              <small className="ml-2 text-lg font-medium text-muted-foreground">in {words.title}</small>
            </p>
            <p className="mt-3 max-w-prose text-[15px]">{headline}</p>
            {goal ? (
              <div className="mt-4 space-y-1.5">
                <p className="text-sm">
                  This month: <FigureValue figure={goal.soFar} showReason /> of {formatCount(goal.perMonth)} goal
                </p>
                {goalPct !== undefined ? (
                  <>
                    <Progress value={goalPct} aria-label={`${goalPct}% of the monthly goal`} indicatorClassName="bg-chart-1" className="h-2 bg-muted" />
                    <p className="text-xs text-muted-foreground">
                      {goalPct}% of goal
                      {pace !== undefined ? (
                        <>
                          {" "}
                          &middot; heading for {Math.round(pace * 100)}% of goal by month end
                          {figureValue(goal.projected) !== undefined ? ` (about ${formatCount(figureValue(goal.projected) as number)})` : ""}
                        </>
                      ) : (
                        <> &middot; pace not available yet{absentReason(goal.paceVsGoal) ? ` (${absentReason(goal.paceVsGoal)})` : ""}</>
                      )}
                    </p>
                  </>
                ) : (
                  <p data-absent="" className="text-xs text-muted-foreground">
                    Progress against the goal is not available yet.
                  </p>
                )}
              </div>
            ) : null}
          </div>
          <div className="min-w-0 space-y-2">
            <EfficiencyBullet
              metric={home.efficiency.metric}
              you={home.efficiency.you}
              target={home.efficiency.target}
              industry={home.efficiency.industry}
              currency={currency}
              unit={unit.one}
            />
            <p className="text-xs text-muted-foreground">{home.efficiency.basis}</p>
          </div>
        </CardContent>
      </Card>

      {home.goals && home.goals.items.length > 1 ? <GoalsCard goals={home.goals} currency={currency} /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {home.kpis.map((k) => (
          <KpiCard
            key={k.key}
            label={k.label}
            figure={k.figure}
            format={kpiFormat(k.key)}
            change={k.change}
            lowerIsBetter={LOWER_IS_BETTER.has(k.key)}
            changeNote={holdout && k.key === "outcomes" ? "vs the holdout" : `vs ${words.before}`}
            spark={sparkValues(k.spark)}
            note={sparkNote(k.spark)}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{home.outcome.label} with ads vs without</CardTitle>
            <CardDescription>Weekly, from the areas we advertise in (scaled) against the holdout areas.</CardDescription>
          </CardHeader>
          <CardContent>
            <LiftBand weeks={result.series?.liftWeeks} weeklyGoal={result.series?.weeklyGoal} lift={home.lift} unitPlural={unit.many} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Spend vs ceiling</CardTitle>
            <CardDescription>This month, day by day.</CardDescription>
          </CardHeader>
          <CardContent>
            <PacingChart spent={home.pacing.spentThisMonth} ceiling={home.pacing.monthlyCeiling} daysLeft={home.pacing.daysLeft} series={result.pacingSeries} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{home.efficiency.metric === "roas" ? "Why your return moved" : `Why cost per ${unit.one} moved`}</CardTitle>
            <CardDescription>From {words.before} to now, one cause at a time.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {home.waterfall.length === 0 ? (
              <p data-absent="" className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                Not available{waterfallReason ? `: ${waterfallReason}` : ""}. We only show causes we can compute.
              </p>
            ) : (
              <WhyWaterfall items={home.waterfall} currency={home.efficiency.metric === "roas" ? undefined : currency} higherIsBetter={home.efficiency.metric === "roas"} />
            )}
            {waterfallBasis ? <p className="text-xs text-muted-foreground">{waterfallBasis}</p> : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>From seen to {unit.one === "booking" ? "booked" : "done"}</CardTitle>
            <CardDescription>Organic and paid together, one window.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <OutcomeFunnel stages={home.funnel.stages} />
            <p className="text-xs text-muted-foreground">{home.funnel.basis}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>What Peakhour did</CardTitle>
          <CardDescription>Every check, change and refusal, with the reason.</CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityFeed events={home.feed} decisionsHref={`${GROWTH_HOME}/decisions`} />
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * PL-2/PL-3: a plan of several goals, each with its share, budget, target and this month so far, and their total (absent with the
 * reason when the goals count different things). The headline above stays the primary goal's.
 */
export function GoalsCard({ goals, currency }: { goals: HomeResponse["goals"]; currency: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Your goals this month</CardTitle>
        <CardDescription>
          {"value" in goals.monthSoFar ? `${formatCount(goals.monthSoFar.value)} in all so far.` : (absentReason(goals.monthSoFar) ?? "")}{" "}
          <Link href={GOALS_ROUTE} className="underline underline-offset-2">
            Change your goals
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {goals.items.map((g) => {
            const so = figureValue(g.soFar);
            const pct = g.perMonth && so !== undefined ? Math.min(100, Math.round((so / g.perMonth) * 100)) : undefined;
            return (
              <li key={g.goalId} className="grid gap-1.5 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm">{g.label}</b>
                  <span className="text-xs text-muted-foreground">{g.status === "scheduled" ? "Scheduled" : `${Math.round(g.share * 1000) / 10}% · ${moneyText(g.monthlyBudget)}`}</span>
                </div>
                <p className="text-2xl font-semibold tabular-nums">
                  {figureText(g.soFar)}
                  {g.perMonth ? <span className="text-sm font-normal text-muted-foreground"> of {formatCount(g.perMonth)}</span> : null}
                </p>
                {pct !== undefined ? <Progress value={pct} aria-label={`${g.label}: ${pct}% of the monthly goal`} /> : null}
                <p className="text-xs text-muted-foreground">
                  {unitFor(g.kind).many}, aiming at {g.target.kind === "roas" ? `${g.target.value}x return` : `${formatMoney(g.target.value, currency)} each`}
                </p>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
