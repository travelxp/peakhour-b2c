"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PLAN_API_GAPS, preflight, type CampaignPlan } from "@/lib/api/campaign-plan";
import { useCanSpend } from "@/hooks/use-can-spend";
import Link from "next/link";
import { ChannelSettingsPanel } from "./channel-settings-panel";
import { AdsCard, BudgetCard, GoalCard, LandCard, MeasuredCard, OfferCard, WhereCard, WhoCard } from "./plan-sections";
import { ForecastCard, PreflightCard, StartCard } from "./plan-rail";
import { BackLink, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { usePlanDrafts } from "./use-plan-drafts";

/** The plan: numbered cards 1-8, every channel setting, and a rail with What to expect, the pre-flight check and Start. */
export function PlanScreen() {
  const draftId = useSearchParams()?.get("draft") ?? "";
  const { store, drafts, ready } = usePlanDrafts();
  const saved = drafts.find((p) => p.id === draftId) ?? null;
  if (!ready) return <PageShell width="wide"><LoadingState shape="form" label="Loading the plan" /></PageShell>;
  if (!saved) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader title="New campaign" description="Say what you want in your own words, and Peakhour drafts the plan." />
        <EmptyState title="That plan is not on this device" text="Plans are saved on the device that drafted them. Start a new one." action={<Button asChild size="sm"><Link href="/dashboard/growth/campaigns/new">Draft a plan</Link></Button>} />
      </PageShell>
    );
  }
  return <PlanEditor key={saved.id} initial={saved} save={(p) => store?.save(p)} />;
}

function PlanEditor({ initial, save }: { initial: CampaignPlan; save: (p: CampaignPlan) => void }) {
  const [plan, setPlan] = React.useState(initial);
  const planCtx = usePlanContext(plan);
  const canSpend = useCanSpend();
  const money = planCtx.money;

  const latest = React.useRef(plan);
  const update = React.useCallback((patch: Partial<CampaignPlan>) => {
    const next = { ...latest.current, ...patch, updatedAt: new Date().toISOString() };
    latest.current = next;
    setPlan(next);
    save(next);
  }, [save]);

  const checks = React.useMemo(() => preflight(plan, planCtx.ctx, money), [plan, planCtx.ctx, money]);
  const savedPaused = plan.status === "saved_paused";

  return (
    <PageShell width="wide">
      <div>
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader
          title={plan.name}
          description={plan.brief.text ? `Drafted from "${plan.brief.text}". Change any part, or open a section.` : "Drafted from your goal. Change any part, or open a section."}
          actions={<StatusPill tone="med">Draft · nothing spends</StatusPill>}
        />
      </div>
      <Steps current="check" hrefs={{ say: "/dashboard/growth/campaigns/new" }} />

      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <Input disabled aria-label="Change the plan in words" placeholder="Change the plan in words, for example “keep it under a set amount”" className="min-w-0 flex-1" />
        <Button disabled variant="outline">Apply</Button>
        <p className="w-full text-micro text-muted-foreground">Not available yet: {PLAN_API_GAPS.words!.need} ({PLAN_API_GAPS.words!.row}). Change any part below by hand.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <GoalCard plan={plan} update={update} />
          <BudgetCard plan={plan} update={update} money={money} />
          <WhereCard plan={plan} update={update} money={money} connections={planCtx.connections} />
          <WhoCard plan={plan} update={update} />
          <AdsCard plan={plan} />
          <OfferCard plan={plan} update={update} />
          <LandCard plan={plan} update={update} />
          <MeasuredCard plan={plan} update={update} />
          <ChannelSettingsPanel plan={plan} money={money} onOverride={(k, v) => update({ overrides: { ...plan.overrides, [k]: v } })} />
        </div>
        <aside className="flex min-w-0 flex-col gap-3.5 lg:sticky lg:top-12 lg:self-start" aria-label="Before you start">
          <ForecastCard />
          {planCtx.connectionsError ? <ErrorState what="your connected accounts" reason="The pre-flight check needs them." onRetry={() => void planCtx.refetchConnections()} /> : <PreflightCard checks={checks} overlap={plan.overlap} onOverlap={(c) => update({ overlap: c })} />}
          <StartCard plan={plan} canSpend={canSpend} checks={checks} money={money} saved={savedPaused} onSavePaused={() => update({ status: "saved_paused" })} />
          <NotAvailableYet what={`${PLAN_API_GAPS.start!.need} (${PLAN_API_GAPS.start!.row})`} title="Creating the campaign on each channel" />
        </aside>
      </div>
    </PageShell>
  );
}
