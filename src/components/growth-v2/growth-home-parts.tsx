"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleDot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { NeedsYouList, type NeedsYouRow } from "@/components/console/needs-you-list";
import type { HomeResponse, HomeRulesResponse } from "@/lib/api/growth-v2";
import type { TrackingSummary } from "@/lib/api/growth";
import { formatMoney } from "@/lib/growth-v2-figure";
import type { OutcomeKind } from "@/lib/api/growth-v2";
import { GET_STARTED_ROUTE, GOALS_ROUTE } from "@/lib/growth-v2-nav";
import type { SpendPace } from "@/lib/growth-console";
import {
  BUSINESS_TYPE_WORDS,
  STARTING_PLAN,
  TRACKING_ROUTE,
  WANT_MORE_OF,
  startPlanHref,
  goalChips,
  limitsView,
  ruleRows,
  stepsLeftWords,
  trackingCard,
  type RuleRow,
} from "@/lib/growth-home";

import { formatInBusinessZone } from "@/lib/zoned-format";
/** The header button while setup is incomplete: "Get started · 2 steps left". Nothing shows once every step is done (or while they are unknown). */
export function GetStartedButton({ left }: { left: number | undefined }) {
  if (!left) return null;
  return (
    <Button asChild variant="outline" data-testid="get-started-button">
      <Link href={GET_STARTED_ROUTE}>Get started · {stepsLeftWords(left)}</Link>
    </Button>
  );
}

/** "Do next": the api's ranked list, each with the one sentence why and one action; plus any fixes the shared Needs you read holds. */
export function DoNextCard({ rows, status, onRetry, summary }: { rows: NeedsYouRow[]; status: "ok" | "loading" | "error"; onRetry?: () => void; summary?: React.ReactNode }) {
  return <NeedsYouList title="Do next" items={rows} status={status} onRetry={onRetry} summary={summary} emptyText="Nothing to do next. Peakhour will tell you here when something needs you." />;
}

export const doNextFixRow = (f: { id: string; title: string; meta?: string; href: string; verb: string }): NeedsYouRow => ({ id: f.id, icon: <CircleDot className="size-4" />, title: f.title, meta: f.meta, verb: f.verb, href: f.href });

/** One chip per goal: its name, what it counts and how far it is this month. */
export function GoalStrip({ home }: { home: HomeResponse }) {
  const chips = goalChips(home);
  if (chips.length === 0) return null;
  return (
    <section aria-label="Your goals" data-slot="goal-strip" className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Link
          key={c.id}
          href={GOALS_ROUTE}
          data-primary={c.primary ? "" : undefined}
          className="flex items-baseline gap-1.5 rounded-full border bg-card px-3 py-1 text-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="font-medium">{c.label}</span>
          <span className="text-micro text-muted-foreground">
            {c.kindWord} · {c.progress}
            {c.status === "scheduled" ? " · scheduled" : ""}
          </span>
        </Link>
      ))}
    </section>
  );
}

/** The month's spend against its ceiling, with the plan's limits (planned ceiling, daily cap, outside spend, the estimate and the channels not counted). */
export function SpendCard({ pace, pacing, onConfirmCeiling, confirming, canConfirm }: { pace: SpendPace | undefined; pacing: HomeResponse["pacing"]; onConfirmCeiling?: (amount: number) => void; confirming?: boolean; canConfirm?: boolean }) {
  // the business's month; with no zone known the title says "This month" (never the browser's)
  const month = formatInBusinessZone(new Date(), "en-US", { month: "long" }) || "This month";
  const lim = limitsView(pacing.limits);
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
      {lim ? (
        <dl className="grid gap-x-6 gap-y-1.5 border-t pt-2.5 text-sm sm:grid-cols-2" data-slot="spend-limits">
          {lim.plannedCeiling ? (
            <div data-testid="planned-ceiling">
              <dt className="text-muted-foreground">Planned ceiling</dt>
              <dd className="font-medium">
                {lim.plannedCeiling.amount} <span className="font-normal text-muted-foreground">({lim.plannedCeiling.percent}% of {lim.plannedCeiling.ceiling}: Peakhour plans to this and stops raising budgets at it)</span>
              </dd>
            </div>
          ) : null}
          {lim.dailyCap ? (
            <div data-testid="daily-cap">
              <dt className="text-muted-foreground">Daily cap</dt>
              <dd className="font-medium">
                {lim.dailyCap.amount} <span className="font-normal text-muted-foreground">a day · {lim.dailyCap.sourceWords}</span>
              </dd>
              {lim.dailyCap.basis.map((b) => (
                <dd key={b} className="text-micro text-muted-foreground">
                  {b}
                </dd>
              ))}
            </div>
          ) : null}
          <div data-testid="outside-spend">
            <dt className="text-muted-foreground">Spent outside Peakhour</dt>
            <dd className="font-medium">
              {lim.outside.amount ?? <span className="font-normal text-muted-foreground">{lim.outside.reason}</span>}
              {lim.outside.amount ? <span className="font-normal text-muted-foreground"> through yesterday, on your ad accounts beyond Peakhour&apos;s campaigns</span> : null}
            </dd>
          </div>
          {lim.today ? (
            <div data-testid="today-estimate">
              <dt className="text-muted-foreground">Today so far</dt>
              <dd className="font-medium">
                {lim.today.amount} <span className="font-normal text-muted-foreground">estimated from your daily budgets</span> <StatusPill tone="med">Estimated</StatusPill>
              </dd>
            </div>
          ) : null}
          {lim.notCounted.length > 0 ? (
            <div className="sm:col-span-2" data-testid="not-counted">
              <dt className="text-muted-foreground">Not counted</dt>
              {lim.notCounted.map((n) => (
                <dd key={n} className="text-micro text-muted-foreground">
                  {n}
                </dd>
              ))}
            </div>
          ) : null}
          {lim.stateWords ? <p className="text-micro text-muted-foreground sm:col-span-2">{lim.stateWords}.</p> : null}
        </dl>
      ) : null}
      {lim?.proposal ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm" data-testid="ceiling-proposal">
          <span className="min-w-0 flex-1">
            Peakhour suggests a monthly ceiling of <strong>{lim.proposal.amountText}</strong>. {lim.proposal.basis.join(" ")}
          </span>
          <Button size="sm" onClick={() => onConfirmCeiling?.(lim.proposal!.amount)} disabled={!canConfirm || confirming || !onConfirmCeiling} title={canConfirm ? undefined : "Only an owner or admin can change the ceiling."}>
            {confirming ? "Saving…" : "Use this ceiling"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** What each channel's reading of the orders means for "latest click wins": how orders from ads are counted. */
export function TrackingCard({ summary, status, onRetry }: { summary: TrackingSummary | undefined; status: "ok" | "loading" | "error"; onRetry?: () => void }) {
  const m = trackingCard(summary);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" data-slot="tracking-card">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">How orders from ads are counted</h2>
        <Link href={TRACKING_ROUTE} className="ml-auto text-sm text-state-info-on-tint hover:underline">
          Open Tracking
        </Link>
      </div>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading how orders are counted" />
      ) : status === "error" || !m ? (
        <ErrorState what="how orders from ads are counted" onRetry={onRetry} />
      ) : (
        <>
          <p className="text-sm font-semibold">{m.headline}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
            {m.lines.map((l) => (
              <li key={l.id}>{l.text}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function RuleList({ rows }: { rows: RuleRow[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
      {rows.map((r) => (
        <div key={r.label}>
          <dt className="text-muted-foreground">{r.label}</dt>
          <dd className="font-medium">
            {r.value} {r.isDefault ? <StatusPill tone="med">Starting rule</StatusPill> : null}
          </dd>
          {r.basis.map((b) => (
            <dd key={b} className="text-micro text-muted-foreground">
              {b}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

/** "The rules behind each automatic action": per active goal, the numbers the engine uses for THIS business, each with where it came from. */
export function RulesCard({ rules, status, onRetry }: { rules: HomeRulesResponse | undefined; status: "ok" | "loading" | "error"; onRetry?: () => void }) {
  const goals = rules ? ruleRows(rules) : undefined;
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-slot="rules-card">
      <h2 className="font-display text-[0.9375rem] font-semibold">The rules behind each automatic action</h2>
      {status === "loading" ? (
        <LoadingState shape="list" label="Loading the rules" />
      ) : status === "error" || !goals ? (
        <ErrorState what="the rules behind each automatic action" onRetry={onRetry} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          {goals.map((g) => (
            <div key={g.goalId} className="flex flex-col gap-3" data-testid="goal-rules" data-goal={g.goalId}>
              {goals.length > 1 ? (
                <h3 className="font-semibold">
                  {g.label} {g.primary ? <StatusPill tone="ok">Main goal</StatusPill> : null}
                </h3>
              ) : null}
              <div data-testid="pause-rule">
                <h4 className="mb-1 font-medium">Pausing an ad that costs too much</h4>
                {"absent" in g.pause ? <p className="text-muted-foreground">Not set for this goal: {g.pause.absent}</p> : <RuleList rows={g.pause} />}
                {g.basedOn ? <p className="mt-1 text-micro text-muted-foreground">{g.basedOn}</p> : null}
              </div>
              <div data-testid="test-rule">
                <h4 className="mb-1 font-medium">Keeping the winner of a test</h4>
                <RuleList rows={g.test} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** A plan with nothing running yet: the starting plan by type of business, "What do you want more of?", and the proposed ceiling to confirm. No tiles, no charts. */
export function NewBusinessCard({ pacing, canConfirm, onConfirmCeiling, confirming }: { pacing: HomeResponse["pacing"]; canConfirm?: boolean; onConfirmCeiling?: (amount: number) => void; confirming?: boolean }) {
  const lim = limitsView(pacing.limits);
  const type = lim?.businessTypeWords?.type ?? "other";
  const plan = STARTING_PLAN[type];
  const [picked, setPicked] = useState<string>();
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" data-slot="new-business">
      <div>
        <h2 className="font-display text-[0.9375rem] font-semibold">Nothing is running yet</h2>
        <p className="text-sm text-muted-foreground">Results and charts appear here once your first ads have run. Until then, this is where Peakhour starts.</p>
      </div>
      <div data-testid="starting-plan">
        <h3 className="text-sm font-semibold">{plan.headline}</h3>
        <ul className="list-disc pl-5 text-sm text-muted-foreground">
          {plan.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {lim?.businessTypeWords ? (
          <p className="text-micro text-muted-foreground">
            Business type: {BUSINESS_TYPE_WORDS[type]}
            {lim.businessTypeWords.defaultUsed ? " (a guess: change it in your plan)" : ""}. {lim.businessTypeWords.basis.join(" ")}
          </p>
        ) : null}
      </div>
      <div data-testid="want-more-of">
        <h3 className="text-sm font-semibold">What do you want more of?</h3>
        <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="What do you want more of?">
          {WANT_MORE_OF.map((o) => (
            <Button key={o.kind} size="sm" variant={picked === o.kind ? "default" : "outline"} aria-pressed={picked === o.kind} onClick={() => setPicked(o.kind)}>
              {o.label}
            </Button>
          ))}
        </div>
        {picked ? (
          <p className="mt-1.5 text-sm text-muted-foreground">
            <Link href={startPlanHref(picked as OutcomeKind)} className="text-state-info-on-tint hover:underline">
              Set up your plan for {WANT_MORE_OF.find((o) => o.kind === picked)?.label.toLowerCase()}
            </Link>
          </p>
        ) : null}
      </div>
      {lim?.proposal ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm" data-testid="ceiling-proposal">
          <span className="min-w-0 flex-1">
            Peakhour suggests a monthly ceiling of <strong>{lim.proposal.amountText}</strong>. {lim.proposal.basis.join(" ")}
          </span>
          <Button size="sm" onClick={() => onConfirmCeiling?.(lim.proposal!.amount)} disabled={!canConfirm || confirming || !onConfirmCeiling} title={canConfirm === false ? "Only an owner or admin can change the ceiling." : undefined}>
            {confirming ? "Saving…" : "Use this ceiling"}
          </Button>
        </div>
      ) : (
        <p className="text-micro text-muted-foreground" data-testid="no-proposal">
          No ceiling is suggested yet: there is no sales history to base one on. Set your own in Settings › Autonomy.
        </p>
      )}
    </section>
  );
}
