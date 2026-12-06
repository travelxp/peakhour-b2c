"use client";

import { PAUSE_SENTENCE } from "@/lib/agent-allow";
import * as React from "react";
import { AlertTriangle, Check, CircleHelp, X } from "lucide-react";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { cn } from "@/lib/utils";
import { CHANNEL_WORDS, activeApps, dailySpend, forecastReason, goalByKey, preflightSummary, startSummary, type CampaignPlan, type ForecastAnswer, type OverlapChoice, type PreflightCheck } from "@/lib/api/campaign-plan";
import { appName } from "./plan-sections";

const ICON: Record<PreflightCheck["state"], { Icon: typeof Check; cls: string; word: string }> = {
  ok: { Icon: Check, cls: "text-success", word: "Clear" },
  warn: { Icon: AlertTriangle, cls: "text-warning", word: "Check" },
  fail: { Icon: X, cls: "text-destructive", word: "Fix first" },
  unknown: { Icon: CircleHelp, cls: "text-muted-foreground", word: "Not checked" },
};

const SDK_BASE = "inline-flex h-8 items-center justify-center rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring data-[disabled]:pointer-events-none data-[disabled]:opacity-50";
const SDK_PRIMARY = `${SDK_BASE} bg-primary text-primary-foreground hover:bg-primary/90`;
const SDK_OUTLINE = `${SDK_BASE} border bg-background hover:bg-accent`;

export interface ForecastRead {
  data: ForecastAnswer | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

/** "What to expect": an ESTIMATED range from this business's own past campaigns, or "Not available yet" with the reason. Never a range the api did not give. */
export function ForecastCard({ plan, read, money }: { plan: Pick<CampaignPlan, "brief" | "currency">; read: ForecastRead; money: (n: number) => string }) {
  const f = read.data;
  const result = goalByKey(plan.brief.goal).result;
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex items-center gap-2 px-4 py-3"><h2 className="font-display text-base font-semibold">What to expect</h2><span className="ml-auto"><StatusPill tone="med">Estimated</StatusPill></span></header>
      <div className="space-y-2 border-t px-4 py-3 text-sm">
        {read.isPending ? <LoadingState shape="list" label="Working out what to expect" /> : read.isError ? <ErrorState what="what to expect" onRetry={read.refetch} /> : !f || f.results === null ? (
          <NotAvailableYet what={forecastReason(f?.reason)} title="Results and sales range" />
        ) : (
          <>
            <p><b className="text-base">{f.results.low} to {f.results.high} {result}</b></p>
            {f.sales ? <p>About <b>{f.sales.currency === plan.currency ? money(f.sales.low) : `${f.sales.low} ${f.sales.currency}`} to {f.sales.currency === plan.currency ? money(f.sales.high) : `${f.sales.high} ${f.sales.currency}`}</b> in sales</p> : <p className="text-muted-foreground">Sales are not estimated: none of these channels report a return on spend.</p>}
            <p className="text-micro text-muted-foreground">Estimated from your own past campaigns: {f.basedOn.map((b) => `${CHANNEL_WORDS[b.channel]} (${b.campaigns} ${b.campaigns === 1 ? "campaign" : "campaigns"}, ${b.results} results)`).join("; ")}. It is a range, not a promise.</p>
            {f.unmeasured.length > 0 && <p className="text-micro text-muted-foreground">Left out for want of enough past results: {f.unmeasured.map((c) => CHANNEL_WORDS[c]).join(", ")}.</p>}
          </>
        )}
      </div>
    </section>
  );
}

export function PreflightCard({ checks, overlap, onOverlap, loading, stale }: { checks: PreflightCheck[]; overlap: OverlapChoice; onOverlap: (c: OverlapChoice) => void; loading?: boolean; stale?: boolean }) {
  const s = preflightSummary(checks);
  const hasOverlap = checks.some((c) => c.id.startsWith("overlap:"));
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex items-center gap-2 px-4 py-3"><h2 className="font-display text-base font-semibold">Pre-flight check</h2><span className="ml-auto text-micro text-muted-foreground">{s.clear} of {s.total} clear</span></header>
      {loading && checks.length === 0 && <p className="border-t px-4 py-2.5 text-sm text-muted-foreground">Checking what Start would find</p>}
      <ul className={cn("divide-y border-t", stale && "opacity-60")} aria-busy={stale || undefined}>
        {checks.map((c) => {
          const { Icon, cls, word } = ICON[c.state];
          return (
            <li key={c.id} className="flex items-start gap-2.5 px-4 py-2.5 text-sm">
              <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} aria-hidden />
              <span className="min-w-0"><span className="sr-only">{word}: </span>{c.text}{c.detail && <span className="block text-muted-foreground">{c.detail}</span>}</span>
            </li>
          );
        })}
      </ul>
      {hasOverlap && (
        <div className="flex flex-wrap gap-2 border-t px-4 py-3">
          <RadioGroup aria-label="What to do with the running campaign" value={overlap} onValueChange={(v) => onOverlap(v as OverlapChoice)} className="flex flex-wrap gap-2">
            {([["pause_old", "I will pause the old one"], ["keep_both", "Keep both"]] as const).map(([k, label]) => (
              <label key={k} className={cn("cursor-pointer rounded-full border px-3 py-1 text-sm has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary has-[[data-checked]]:text-primary-foreground", overlap !== k && "hover:bg-muted")}>
                <Radio value={k} className="sr-only" />
                {label}
              </label>
            ))}
          </RadioGroup>
          <p className="w-full text-micro text-muted-foreground">Peakhour does not pause a running campaign for you. Pause it in Campaigns once this one is running.</p>
        </div>
      )}
    </section>
  );
}

/** The Start card. Only an owner or admin may start; anyone can pause. Start asks first, stating daily and total spend, and says plainly when the api refused. */
export function StartCard({ plan, canSpend, checks, money, onSavePaused, saved, onStart, starting, error, saveFailed, checking }: {
  plan: CampaignPlan;
  canSpend: boolean | undefined;
  checks: PreflightCheck[];
  money: (n: number) => string;
  onSavePaused: () => void;
  saved: boolean;
  /** Runs Start. It resolves when the api has answered; the page then opens the result. */
  onStart?: () => Promise<void> | void;
  starting?: boolean;
  /** Why Start was refused, in the api's words. */
  error?: string | null;
  /** The plan could not be saved just now, so Start would run an older copy. */
  saveFailed?: boolean;
  /** The pre-flight answer is not in yet, failed, or is being asked again after a save: Start waits. */
  checking?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const blocking = checks.filter((c) => c.state === "fail");
  const daily = dailySpend(plan.budget, plan.startDate, plan.endDate);
  const apps = activeApps(plan);
  const disabledReason = canSpend === false ? "Only the owner or an admin can start or raise spend." : saveFailed ? "The plan could not be saved just now, so it cannot start. Change anything to try saving again." : checking ? "Checking what Start would find. Start waits for it." : blocking.length ? `Fix first: ${blocking.map((b) => b.text.toLowerCase()).join("; ")}.` : undefined;
  /** The sentence an agent must show a person before it presses these: what they do to spend. */
  const startSentence = `Starts the campaign on ${apps.map(appName).join(", ") || "no channel yet"}: about ${money(daily)} a day, never more than ${money(plan.budget)} in all.`;
  const pauseSentence = PAUSE_SENTENCE;
  return (
    <section className="space-y-2.5 rounded-lg border border-primary bg-card px-4 py-3.5 shadow-lg" aria-label="Start this campaign">
      <h3 className="font-display text-[0.9375rem] font-semibold">Start this campaign?</h3>
      <p className="text-sm text-muted-foreground">{startSummary(plan, money, appName)} Each channel bills your ad account in its own currency.</p>
      <div className="flex flex-wrap gap-1.5">
        <SdkButton className={SDK_PRIMARY} data-agent-confirm={startSentence} disabled={canSpend !== true || blocking.length > 0 || apps.length === 0 || !onStart || starting || saveFailed || checking} onClick={() => setOpen(true)}>{starting ? "Starting" : "Start campaign"}</SdkButton>
        <SdkButton className={SDK_OUTLINE} data-agent-confirm={pauseSentence} onClick={onSavePaused}>{saved ? "Saved paused" : "Save paused"}</SdkButton>
      </div>
      {disabledReason && <p className="text-micro text-muted-foreground">{disabledReason}</p>}
      <p className="text-micro text-muted-foreground">Only the owner or an admin can start or raise spend. Anyone on the team can pause it.</p>
      {saved && <p className="text-micro text-muted-foreground">Saved. Nothing was created on any channel.</p>}
      {error && <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 p-2.5 text-sm text-destructive-on-tint">{error}</p>}
      <ConfirmAction
        open={open}
        onOpenChange={setOpen}
        title="Start this campaign?"
        what={`It starts spending: about ${money(daily)} a day.`}
        where={apps.map(appName).join(", ")}
        stops={`It stops on ${plan.endDate}, and never spends more than ${money(plan.budget)} in all.`}
        cost={`${money(plan.budget)} ad spend at most, billed by each channel`}
        confirmLabel={`Yes, spend up to ${money(plan.budget)}`}
        cancelLabel="Not now"
        pending={starting}
        onConfirm={() => { setOpen(false); void onStart?.(); }}
      />
    </section>
  );
}
