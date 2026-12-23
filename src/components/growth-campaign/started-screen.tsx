"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { useChannelSettingsSpec } from "@/hooks/use-channel-settings-spec";
import { specRows } from "@/lib/channel-settings-spec";
import { useCanSpend } from "@/hooks/use-can-spend";
import { ApiError } from "@/lib/api";
import { CHANNEL_WORDS, channelStateWord, dailySpend, type CampaignPlan, type PlanChannelResult, type PlanEvent, type PlanResult } from "@/lib/api/campaign-plan";
import { PLATFORM_APPS } from "@/lib/growth-console";
import { campaignHref, canRetryChannel, createdWords, fixHref, fixLabel, openIdsOf, refusalLine, nextWords, exclusionLines, reviewOfAds, reviewWords, startedHeadline, startRunning, startStalled } from "@/lib/plan-started";
import { AGENT_CHANNEL, SMALL_BTN_CLS } from "./setting-editors/parts";
import { BackLink, PlanCard, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { usePlan, usePlanEvents, useRetryChannel, useUndoPlanEvent } from "./use-plan-drafts";
import { useStartClock } from "./use-start-clock";
import { useCampaignDetail } from "./use-campaign-detail";

/** The status pill for the whole plan: what Start left behind, in a word. */
export function startedPill(plan: Pick<CampaignPlan, "status" | "start">, now: number = 0): { word: string; tone: "ok" | "med" | "crit" } {
  if (plan.status === "started") return { word: "Started", tone: "ok" };
  if (startStalled(plan, now)) return { word: "Taking longer", tone: "med" };
  if (startRunning(plan)) return { word: "Starting", tone: "med" };
  if (plan.status === "start_failed") {
    if (plan.start?.channels.some((c) => c.state === "started")) return { word: "Partly started", tone: "med" };
    return { word: plan.start?.outcome === "rolled_back" ? "Rolled back" : "Not started", tone: "crit" };
  }
  return { word: "Not started", tone: "med" };
}

const LOGOS: Record<PlanChannelResult["channel"], string[]> = {
  meta: PLATFORM_APPS.meta.logos,
  google: PLATFORM_APPS.google_ads.logos,
  linkedin: PLATFORM_APPS.linkedin.logos,
  x: PLATFORM_APPS.x.logos,
  tiktok: ["tiktok"],
};

/**
 * Step 3: what was actually created. One block per channel from the api's own record of Start: what it made, the review state in plain words, the channel's own refusal
 * ("Instagram and Facebook says: ..." only when the platform itself refused), a Fix link to the setting that caused it and a Retry for that channel only. It never claims a start the record does not hold. Retry is the Start route
 * with one channel, so its role gate is Start's: only an owner or an admin can press it (everyone else sees why).
 */
export function StartedScreen({ id }: { id: string }) {
  const q = usePlan(id);
  const clock = useStartClock(q.data, q.dataUpdatedAt);
  const { money } = usePlanContext();
  const canSpend = useCanSpend();
  const retry = useRetryChannel(id);
  const [asking, setAsking] = React.useState<PlanChannelResult | null>(null);
  if (q.isPending) return <PageShell width="narrow"><h1 className="sr-only">Campaign</h1><LoadingState shape="list" label="Loading" /></PageShell>;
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
  const exclusions = exclusionLines(plan);
  const pill = startedPill(plan, clock);
  const planHref = `/dashboard/growth/campaigns/new/plan?draft=${encodeURIComponent(plan.id)}`;
  const doRetry = (c: PlanChannelResult) => {
    retry.mutate(c.channel, {
      onSuccess: (r) => {
        const now = r.plan?.start?.channels.find((x) => x.channel === c.channel);
        if (now?.state === "started") toast.success(`${CHANNEL_WORDS[c.channel]} is started.`);
        else toast.error(refusalLine(now ?? { channel: c.channel, state: "refused" }) ?? `${CHANNEL_WORDS[c.channel]} did not start. Nothing is spending on it.`);
      },
      onError: (e) => toast.error(e instanceof ApiError ? e.message : "We could not retry that channel. Check Campaigns for anything that was made."),
    });
  };
  return (
    <PageShell width="narrow">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title={plan.name} description={`${money(plan.budget)} over ${plan.startDate} to ${plan.endDate}${dailySpend(plan.budget, plan.startDate, plan.endDate) > 0 ? ` (${money(dailySpend(plan.budget, plan.startDate, plan.endDate))} a day)` : ""}${plan.startedByName ? ` · started by ${plan.startedByName}` : ""}`} actions={<StatusPill tone={pill.tone}>{pill.word}</StatusPill>} />
      </div>
      <Steps current="start" allDone={plan.status === "started"} hrefs={{ say: "/dashboard/growth/campaigns/new", check: planHref }} />
      <PlanCard title="On each channel" right={plan.start ? "what Start did" : undefined}>
        {plan.start ? (
          <>
            <p role="status" className="px-4 py-3 text-sm text-muted-foreground">{startedHeadline(plan, clock)}</p>
            {plan.start.channels.map((c) => <ChannelBlock key={c.channel} plan={plan} c={c} money={money} canSpend={canSpend} retrying={retry.isPending && retry.variables === c.channel} busy={retry.isPending} onRetry={() => setAsking(c)} />)}
          </>
        ) : (
          <div className="px-4 py-3 text-sm"><b className="font-medium">Nothing has been created from this plan</b><p className="text-muted-foreground">Start it from the plan, and what each channel did shows here.</p></div>
        )}
      </PlanCard>
      {exclusions.length > 0 && (
        <PlanCard title="People who bought recently">
          <ul aria-label="People who bought recently" className="space-y-1 px-4 py-3 text-sm text-muted-foreground">{exclusions.map((w, i) => <li key={`${w.channel}:${i}`}>{w.message}</li>)}</ul>
        </PlanCard>
      )}
      {nextWords(plan).length > 0 && (
        <PlanCard title="What happens next">
          <ul className="space-y-1 px-4 py-3 text-sm text-muted-foreground">{nextWords(plan).map((w) => <li key={w}>{w}</li>)}</ul>
        </PlanCard>
      )}
      {plan.result && <PlanResultCard result={plan.result} money={money} />}
      {plan.start && plan.start.channels.some((c) => c.state === "started" || c.state === "created_paused") && <PlanEventsCard id={plan.id} canSpend={canSpend} />}
      <div className="flex flex-wrap gap-2">
        {plan.status !== "started" && (!startRunning(plan) || startStalled(plan, clock)) && <Button asChild><Link href={planHref}>Back to the plan</Link></Button>}
        <Button asChild variant={plan.status === "started" ? "default" : "outline"}><Link href="/dashboard/growth/campaigns">Back to Campaigns</Link></Button>
      </div>
      <ConfirmAction
        open={asking !== null}
        onOpenChange={(o) => { if (!o) setAsking(null); }}
        title={asking ? `Try ${CHANNEL_WORDS[asking.channel]} again?` : "Try again?"}
        what={asking ? `Peakhour checks ${CHANNEL_WORDS[asking.channel]} again, makes its campaign and switches it on. The other channels are not touched.` : ""}
        where={asking ? CHANNEL_WORDS[asking.channel] : undefined}
        stops={`Runs until ${plan.endDate}, or until you pause it`}
        cost={asking?.budget !== undefined ? `Up to ${money(asking.budget)} ad spend on this channel` : `Up to ${money(plan.budget)} ad spend across the plan`}
        confirmLabel="Start this channel"
        cancelLabel="Not now"
        pending={retry.isPending}
        onConfirm={() => { if (asking) doRetry(asking); setAsking(null); }}
      />
    </PageShell>
  );
}

/** The label of a settings row the Fix link goes to, from the channel's own spec ("Fix: Locations"). Undefined while the spec loads. */
function useSettingLabel(channel: PlanChannelResult["channel"], key: string | undefined): string | undefined {
  const { spec } = useChannelSettingsSpec();
  if (!key) return undefined;
  return specRows(spec, channel).find((r) => r.key === key)?.label;
}

function ChannelBlock({ plan, c, money, canSpend, retrying, busy, onRetry }: { plan: CampaignPlan; c: PlanChannelResult; money: (n: number) => string; canSpend: boolean | undefined; retrying: boolean; busy: boolean; onRetry: () => void }) {
  const w = channelStateWord(c.state);
  const refusal = refusalLine(c);
  const settingLabel = useSettingLabel(c.channel, c.fix?.settingKey);
  const made = createdWords(c, money);
  const ids = openIdsOf(c);
  const made1 = c.state === "started" || c.state === "created_paused" || c.state === "rollback_failed";
  // Meta and X review their ads after Start, so the saved word is out of date by the time the page is opened: read it live, and fall back to the saved one.
  const live = useCampaignDetail(made1 && (c.channel === "meta" || c.channel === "x") && ids[0] ? c.channel : null, ids[0] ?? "");
  const liveWord = live.kind === "ready" ? reviewOfAds(live.detail.ads) : undefined;
  const review = reviewWords(liveWord ?? c.reviewState);
  const fix = fixHref(plan.id, c);
  const mayRetry = canRetryChannel(plan, c);
  const name = AGENT_CHANNEL[c.channel];
  return (
    <section aria-label={CHANNEL_WORDS[c.channel]} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 text-sm" data-channel={c.channel}>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <ChannelLogoStack channels={LOGOS[c.channel]} size={14} />
          <b className="font-medium">{CHANNEL_WORDS[c.channel]}</b>
          <StatusPill tone={w.tone}>{w.word}</StatusPill>
        </div>
        {made && <p className="text-muted-foreground">{made}.</p>}
        {made1 && <p className="text-muted-foreground">Review: {review ?? "the channel has not reported one yet"}.</p>}
        {refusal && <p className={c.state === "refused" || c.state === "needs" || c.state === "not_available" || c.state === "rollback_failed" ? "text-foreground" : "text-muted-foreground"}>{refusal}</p>}
        {!made && c.budget !== undefined && <p className="text-micro text-muted-foreground">Its share would be {money(c.budget)}.</p>}
        {ids.length > 0 && (
          <p className="flex flex-wrap gap-x-3">
            {ids.map((cid, i) => <Link key={cid} className="underline" href={campaignHref(c.channel, cid)}>{ids.length > 1 ? `Open campaign ${i + 1}` : "Open the campaign"}</Link>)}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {c.fix && fix && <Link className={SMALL_BTN_CLS} href={fix} aria-label={`${name} ${fixLabel(c.fix, settingLabel).toLowerCase()}`}>{fixLabel(c.fix, settingLabel)}</Link>}
        {mayRetry && (
          <SdkButton
            aria-label={`${name} retry`}
            className={SMALL_BTN_CLS}
            data-agent-confirm={`Try ${CHANNEL_WORDS[c.channel]} again: makes its campaign and switches it on, spending up to ${c.budget !== undefined ? money(c.budget) : "its share"}`}
            disabled={canSpend !== true || busy}
            onClick={onRetry}
          >
            {retrying ? "Retrying" : `Retry ${CHANNEL_WORDS[c.channel]}`}
          </SdkButton>
        )}
      </div>
      {mayRetry && canSpend === false && <p className="w-full text-micro text-muted-foreground">Only the owner or an admin can start a channel. Ask one of them to retry it.</p>}
    </section>
  );
}

/** How the plan ended: the figures the channels reported (a missing one is not shown as zero), and the held-back region's lift only when the test had the power to say one. */
export function PlanResultCard({ result, money }: { result: PlanResult; money: (n: number) => string }) {
  const h = result.holdout;
  return (
    <PlanCard title="How it ended" right={result.at.slice(0, 10)}>
      <div className="space-y-1 px-4 py-3 text-sm">
        <p>{result.summary}</p>
        {result.spend !== undefined && <p className="text-muted-foreground">Spent {money(result.spend)}.</p>}
        {result.results !== undefined && <p className="text-muted-foreground">{result.results} results{result.costPerResult !== undefined ? `, ${money(result.costPerResult)} each` : ""}.</p>}
        {h && h.power === "ok" && h.incremental !== undefined && (
          <p>Against {h.label}, which was held back, the plan added about {Math.round(h.incremental)} in sales{h.low !== undefined && h.high !== undefined ? ` (somewhere between ${Math.round(h.low)} and ${Math.round(h.high)})` : ""}.</p>
        )}
        {h && h.power === "low" && <p className="text-muted-foreground">{h.lowReason ?? `There is not enough data from ${h.label} to say how much the plan added.`}</p>}
        {!h && result.holdoutNote && <p className="text-muted-foreground">{result.holdoutNote}</p>}
      </div>
    </PlanCard>
  );
}

/** What switched on its own while the plan ran (stock pauses, weekly moves, the result), each with an Undo while its 24 hours last. */
function PlanEventsCard({ id, canSpend }: { id: string; canSpend: boolean | undefined }) {
  const q = usePlanEvents(id);
  const undo = useUndoPlanEvent(id);
  const events: PlanEvent[] = q.data ?? [];
  if (events.length === 0) return null;
  return (
    <PlanCard title="What happened since" right={`${events.length}`}>
      <ul>
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3 text-sm" data-needs-you={e.needsYou || undefined}>
            <div className="min-w-0 flex-1">
              <b className="font-medium">{e.title}</b>{e.undone && <span className="text-muted-foreground"> (undone)</span>}
              {e.detail && <p className="text-muted-foreground">{e.detail}</p>}
              <p className="text-micro text-muted-foreground">{e.at.slice(0, 10)}</p>
            </div>
            {e.undoable && !e.undone && (
              <SdkButton
                aria-label={`Undo ${e.title}`}
                className={SMALL_BTN_CLS}
                data-agent-confirm={`Undo: ${e.title}. Puts back what Peakhour changed`}
                disabled={canSpend !== true || undo.isPending}
                onClick={() => undo.mutate(e.id, { onSuccess: () => toast.success("Undone."), onError: (er) => toast.error(er instanceof ApiError ? er.message : "We could not undo that. Nothing was changed.") })}
              >Undo</SdkButton>
            )}
          </li>
        ))}
      </ul>
    </PlanCard>
  );
}
