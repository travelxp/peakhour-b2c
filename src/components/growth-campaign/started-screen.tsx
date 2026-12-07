"use client";

import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { CHANNEL_WORDS, channelStateWord, startHeadline, type CampaignPlan } from "@/lib/api/campaign-plan";
import { BackLink, PlanCard, PlanRow, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { usePlan } from "./use-plan-drafts";

/** The status pill for the whole plan: what Start left behind, in a word. */
export function startedPill(plan: Pick<CampaignPlan, "status" | "start">): { word: string; tone: "ok" | "med" | "crit" } {
  if (plan.status === "started") return { word: "Started", tone: "ok" };
  if (plan.status === "starting") return { word: "Starting", tone: "med" };
  if (plan.status === "start_failed") return { word: plan.start?.outcome === "rolled_back" ? "Rolled back" : "Not started", tone: "crit" };
  return { word: "Not started", tone: "med" };
}

/**
 * Step 3: what was actually created. One row per channel from the api's own record of Start, each in its own words and with the reason the api gave when a channel
 * refused or needs something. It never claims a start the record does not hold.
 */
export function StartedScreen({ id }: { id: string }) {
  const q = usePlan(id);
  const { money } = usePlanContext();
  if (q.isPending) return <PageShell width="narrow"><LoadingState shape="list" label="Loading" /></PageShell>;
  if (q.isError && !(q.error instanceof ApiError && q.error.status === 404)) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="Campaign" />
        <ErrorState what="the campaign" onRetry={() => void q.refetch()} />
      </PageShell>
    );
  }
  const plan = q.data;
  if (!plan) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="Campaign" description="That campaign is not here." />
        <EmptyState title="Nothing to show for that link" text="It may belong to another business. Open Campaigns to see what is running." action={<Button asChild size="sm"><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>} />
      </PageShell>
    );
  }
  const pill = startedPill(plan);
  const planHref = `/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(plan.id)}`;
  return (
    <PageShell width="narrow">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title={plan.name} description={`${money(plan.budget)} over ${plan.startDate} to ${plan.endDate}`} actions={<StatusPill tone={pill.tone}>{pill.word}</StatusPill>} />
      </div>
      <Steps current="start" allDone={plan.status === "started"} hrefs={{ say: "/dashboard/growth/campaigns/new", check: planHref }} />
      <PlanCard title="On each channel" right={plan.start ? "what Start did" : undefined}>
        {plan.start ? (
          <>
            <PlanRow note={<span role="status">{startHeadline(plan.start.outcome)}</span>} />
            {plan.start.channels.map((c) => {
              const w = channelStateWord(c.state);
              return (
                <PlanRow
                  key={c.channel}
                  title={CHANNEL_WORDS[c.channel]}
                  note={<>{c.message ?? ""}{c.reviewState ? ` Review: ${c.reviewState}.` : ""}{c.budget !== undefined ? ` Budget ${money(c.budget)}.` : ""}</>}
                  action={<span className="flex flex-col items-end gap-1"><StatusPill tone={w.tone}>{w.word}</StatusPill>{c.campaignId && <Link className="text-sm underline" href={`/dashboard/growth/campaigns/${encodeURIComponent(c.campaignId)}${c.channel === "tiktok" ? "?channel=tiktok" : ""}`}>Open</Link>}</span>}
                />
              );
            })}
          </>
        ) : (
          <PlanRow title="Nothing has been created from this plan" note="Start it from the plan, and what each channel did shows here." />
        )}
      </PlanCard>
      <div className="flex flex-wrap gap-2">
        {plan.status !== "started" && plan.status !== "starting" && <Button asChild><Link href={planHref}>Back to the plan</Link></Button>}
        <Button asChild variant={plan.status === "started" ? "default" : "outline"}><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>
      </div>
    </PageShell>
  );
}
