"use client";

import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { PLAN_API_GAPS } from "@/lib/api/campaign-plan";
import { BackLink, PlanCard, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { usePlanDrafts } from "./use-plan-drafts";

/**
 * Step 3: what was actually created. One row per channel from the fan-out at Start, with each channel's own review state in its words.
 * No api creates the campaign on every channel yet (CA-3), so this page never claims a start: it says what is missing and links back.
 */
export function StartedScreen({ id }: { id: string }) {
  const { drafts, ready } = usePlanDrafts();
  const { money } = usePlanContext(null);
  const plan = drafts.find((p) => p.id === id) ?? null;
  if (!ready) return <PageShell width="narrow"><LoadingState shape="list" label="Loading" /></PageShell>;
  if (!plan) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="Campaign" description="This campaign is not on this device." />
        <EmptyState title="Nothing to show for that link" text="Plans are saved on the device that drafted them. Open Campaigns to see what is running." action={<Button asChild size="sm"><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>} />
      </PageShell>
    );
  }
  return (
    <PageShell width="narrow">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title={plan.name} description={`${money(plan.budget)} over ${plan.startDate} to ${plan.endDate}`} actions={<StatusPill tone="med">Not started</StatusPill>} />
      </div>
      <Steps current="start" hrefs={{ say: "/dashboard/growth/campaigns/new", check: `/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(plan.id)}` }} />
      <PlanCard title="On each channel" right="created from your plan">
        <div className="px-4 py-3"><NotAvailableYet what={`${PLAN_API_GAPS.started!.need} (${PLAN_API_GAPS.started!.row}). Nothing has been created or spent from this plan`} title="Creating the campaign on each channel" /></div>
      </PlanCard>
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href={`/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(plan.id)}`}>Back to the plan</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>
      </div>
    </PageShell>
  );
}
