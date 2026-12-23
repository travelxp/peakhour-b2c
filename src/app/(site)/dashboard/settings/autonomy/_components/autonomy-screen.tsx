"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState, NotAvailableYet } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { AiPauseView } from "@/components/inbox/ai-pause";
import { WhatsappRepliesControl } from "@/components/inbox/whatsapp-replies";
import { useAutoWrite } from "@/components/content/auto-write-card";
import { ChannelModes } from "@/components/content/channel-modes";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useCommerceAutonomy, useSetKillSwitch, type AutonomyEntry } from "@/hooks/use-commerce-autonomy";
import { useDeskSettings, useSetAiPause } from "@/hooks/use-inbox-desk";
import { useHaltAds, useOrgRole, useSaveAutoWrite, useSaveCommerceDial, useStopScheduledPosts, type DialGuardrails } from "@/hooks/use-autonomy-page";
import { usePatchRules, useGrowthV2Rules, type RulesResponse } from "@/lib/api/growth-v2";
import { AUTO_WRITE_COPY, acceptanceFor, confirmSentence, ideasPriceLine, needsReacceptFor, priceChangedMessage, peaksWord, type AutoWriteInput, type AutoWriteJobKey, type AutoWriteStatus } from "@/lib/auto-write";
import { canPauseAssistant } from "@/lib/inbox-desk";
import { DEFAULT_QUIET_HOURS, ceilingPatchFor, guardrailPatchFor, patchErrorMessage } from "@/lib/growth-v2-rules";
import { PLATFORM_LABEL, formatMoney } from "@/lib/growth-v2-figure";
import {
  AGENTS,
  canRaiseAutonomy,
  commerceToDial,
  dialToCommerce,
  growthToDial,
  parseAmountText,
  parseCount,
  parsePercent,
  raisesToOwn,
  stopLines,
  stopStatus,
  stopSummary,
  type AgentKey,
  type Dial,
  type StopOutcome,
} from "@/lib/autonomy";
import { AgentDial } from "./agent-dial";
import { ReviewsAutonomyCard } from "./reviews-card";
import { ReviewAskAutonomyCard } from "./review-ask-card";
import { HolidayAutonomyCard } from "./holiday-card";
import { AdsLimitsFields, AgentBudgetField, AssistantBudgetField, GrowthDialControl, ReplyRulesField } from "./limits-panels";

const COMMERCE_AGENT: Record<"pricing" | "merchandising" | "assistant", string> = { pricing: "pricer", merchandising: "merchandiser", assistant: "concierge" };

/** A typed edit of a limit; absent = untouched. */
interface Edits {
  dial: Partial<Record<"pricing" | "merchandising" | "assistant", Dial>>;
  discount?: string;
  margin?: string;
  changes?: string;
  ceiling?: string;
  approvedOnly?: boolean;
  quiet?: boolean;
  cap?: string;
  jobs: Partial<Record<AutoWriteJobKey, boolean>>;
}

const meta = (k: AgentKey) => AGENTS.find((a) => a.key === k)!;

function AgentCard({ agent, status, children }: { agent: AgentKey; status?: ReactNode; children: ReactNode }) {
  const m = meta(agent);
  return (
    <Card data-agent={agent}>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{m.name}</CardTitle>
        <span className="flex items-center gap-3 text-sm">
          {status}
          <Link href={m.open.href} className="text-primary underline-offset-2 hover:underline">{m.open.label}</Link>
        </span>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
    </Card>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label className="text-sm font-medium">{label}</Label>
      {children}
      {hint ? <p className="text-micro text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function AutonomyScreen() {
  const role = useOrgRole();
  const canRaise = canRaiseAutonomy(role);
  const rulesQ = useGrowthV2Rules();
  const commerceQ = useCommerceAutonomy();
  const deskQ = useDeskSettings();
  const writeQ = useAutoWrite();

  const patchRules = usePatchRules();
  const haltAds = useHaltAds();
  const killSwitch = useSetKillSwitch();
  const setPause = useSetAiPause();
  const saveDial = useSaveCommerceDial();
  const saveWrite = useSaveAutoWrite();
  const stopScheduled = useStopScheduledPosts();

  const [edits, setEdits] = useState<Edits>({ dial: {}, jobs: {} });
  const [stopOpen, setStopOpen] = useState(false);
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  // Lifting a stop lets money be spent again, so it asks first and only an owner or admin may (E4, E10).
  const [restart, setRestart] = useState<"ads" | "commerce" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules: RulesResponse | null = rulesQ.data && !rulesQ.data.preview ? rulesQ.data.data : null;
  const board = commerceQ.data ?? null;
  const desk = deskQ.data ?? null;
  const write: AutoWriteStatus | null = writeQ.data ?? null;

  const entry = (k: "pricing" | "merchandising" | "assistant"): AutonomyEntry | undefined => board?.agents.find((a) => a.agent === COMMERCE_AGENT[k]);
  const savedDial = (k: "pricing" | "merchandising" | "assistant"): Dial => {
    const e = entry(k);
    return e ? commerceToDial(e.level) : "suggest";
  };
  const dialOf = (k: "pricing" | "merchandising" | "assistant"): Dial => edits.dial[k] ?? savedDial(k);

  const mandate = rules?.mandate;
  const g = (entry("pricing")?.guardrails ?? {}) as DialGuardrails;
  const mg = (entry("merchandising")?.guardrails ?? {}) as DialGuardrails;
  const set = (p: Partial<Edits>) => setEdits((e) => ({ ...e, ...p }));

  // What the Emergency stop touches, from what was actually read.
  const enabledJobs = write?.jobs.filter((j) => j.enabled).map((j) => j.label) ?? null;
  const stopFacts = {
    adPlatforms: rules ? rules.connections.filter((c) => c.connected).map((c) => PLATFORM_LABEL[c.platform]) : null,
    commerce: board !== null,
    assistant: desk !== null,
    contentJobs: write ? enabledJobs : null,
  };
  const status = stopStatus({
    adsHalted: rules ? rules.guardrails.adsHalted : null,
    killSwitch: board ? board.killSwitch : null,
    aiPaused: desk ? desk.settings.aiPaused : null,
  });

  async function stopEverything() {
    const jobs: Array<[StopOutcome["part"], Promise<unknown>]> = [["growth", haltAds.mutateAsync(true)]];
    let cancelled = 0;
    let channelsSetToAsk = 0;
    if (board) jobs.push(["commerce", killSwitch.mutateAsync(true)]);
    if (desk) jobs.push(["assistant", setPause.mutateAsync(true)]);
    // Content: the jobs go off AND every not-yet-sent post Peakhour scheduled by itself is cancelled (idempotent). Both must work for the part to count as stopped.
    {
      const off: AutoWriteInput["jobs"] = {};
      if (write) for (const j of write.jobs) if (j.enabled) off[j.job] = { enabled: false };
      const turnOff = Object.keys(off).length > 0 ? saveWrite.mutateAsync({ jobs: off }) : Promise.resolve(null);
      const cancel = stopScheduled.mutateAsync().then((r) => {
        cancelled = r?.cancelled ?? 0;
        channelsSetToAsk = r?.channelsSetToAsk?.length ?? 0;
      });
      jobs.push(["content", Promise.all([turnOff, cancel])]);
    }
    const settled = await Promise.allSettled(jobs.map(([, p]) => p));
    const results: StopOutcome[] = jobs.map(([part], i) => ({ part, ok: settled[i].status === "fulfilled", ...(part === "content" ? { cancelled, channelsSetToAsk } : {}) }));
    const s = stopSummary(results);
    (s.tone === "ok" ? toast.success : toast.error)(s.text);
    void rulesQ.refetch();
  }

  // --- Save ------------------------------------------------------------------------------------------------------------

  const discount = edits.discount ?? (g.maxDiscountPct !== undefined ? String(g.maxDiscountPct) : "");
  const margin = edits.margin ?? (g.marginFloorPct !== undefined ? String(g.marginFloorPct) : "");
  const changes = edits.changes ?? (mg.maxActionsPerDay !== undefined ? String(mg.maxActionsPerDay) : "");
  const ceiling = edits.ceiling ?? (mandate ? String(mandate.monthlyCeiling) : "");
  const cap = edits.cap ?? (write?.monthlyCapPeaks != null ? String(write.monthlyCapPeaks) : "");

  const dirty =
    Object.keys(edits.dial).length > 0 ||
    edits.discount !== undefined ||
    edits.margin !== undefined ||
    edits.changes !== undefined ||
    edits.ceiling !== undefined ||
    edits.approvedOnly !== undefined ||
    edits.quiet !== undefined ||
    edits.cap !== undefined ||
    Object.keys(edits.jobs).length > 0;

  /** Every change that lets something do more: these are listed in the confirm before Save runs. */
  const raises = useMemo(() => {
    const out: string[] = [];
    for (const k of ["pricing", "merchandising", "assistant"] as const) {
      const to = edits.dial[k];
      if (to && raisesToOwn(savedDial(k), to)) {
        const lim = k === "pricing" ? ` Limits: ${discount ? `up to ${discount}% off` : "no discount ceiling set"}${margin ? `, never below a ${margin}% margin` : ""}.` : "";
        out.push(`${meta(k).name}: ${meta(k).hint("own")}${lim} Each change shows in Activity and can be undone.`);
      }
    }
    if (mandate && edits.ceiling !== undefined) {
      const p = ceilingPatchFor(mandate, edits.ceiling);
      if (p && !("error" in p) && p.monthlyCeiling !== undefined && p.monthlyCeiling > mandate.monthlyCeiling) {
        out.push(`Growth ads: the monthly ad spend ceiling rises to ${formatMoney(p.monthlyCeiling, mandate.currency)} ad spend.`);
      }
    }
    // Turning these off loosens what Growth ads may do with money: it is a raise too.
    if (rules?.guardrails.approvedAssetsOnly && edits.approvedOnly === false) out.push("Growth ads may use creatives you have not approved.");
    if (rules?.guardrails.quietHours && edits.quiet === false) out.push("Growth ads may launch during quiet hours.");
    if (write) {
      const capN = Number(cap.replace(/,/g, ""));
      for (const [job, on] of Object.entries(edits.jobs)) {
        const j = write.jobs.find((x) => x.job === job);
        if (on && j && !j.enabled && j.pricePerDraftPeaks !== null && Number.isFinite(capN) && capN > 0) out.push(confirmSentence(j.label, j.pricePerDraftPeaks, capN));
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edits, board, mandate, write, discount, margin, cap, rules]);

  function validate(): string | null {
    if (edits.discount !== undefined && edits.discount.trim() !== "" && parsePercent(edits.discount) === null) return "The discount ceiling is a percent from 0 to 100.";
    if (edits.margin !== undefined && edits.margin.trim() !== "" && parsePercent(edits.margin) === null) return "The margin floor is a percent from 0 to 100.";
    if (edits.changes !== undefined && edits.changes.trim() !== "" && parseCount(edits.changes) === null) return "Most collection changes a day is a whole number from 0 to 1,000.";
    if (edits.ceiling !== undefined && parseAmountText(edits.ceiling) === null) return "Enter a monthly ad spend budget above zero.";
    if (edits.cap !== undefined && edits.cap.trim() !== "" && parseAmountText(edits.cap) === null) return "Enter the monthly Peaks budget as a whole number, 1 or more.";
    return null;
  }

  function onSave() {
    const bad = validate();
    if (bad) return setError(bad);
    setError(null);
    if (raises.length > 0) setRaiseOpen(true);
    else void applySave();
  }

  async function applySave() {
    setSaving(true);
    setError(null);
    const failures: string[] = [];
    const run = async (name: string, f: () => Promise<unknown>) => {
      try {
        await f();
      } catch (e) {
        failures.push(`${name}: ${priceChangedMessage(e) ?? (e instanceof Error && e.message ? e.message : "could not be saved")}`);
      }
    };
    if (board) {
      for (const k of ["pricing", "merchandising", "assistant"] as const) {
        const e = entry(k);
        if (!e) continue;
        const levelEdited = edits.dial[k] !== undefined;
        let guardrails: DialGuardrails | undefined;
        if (k === "pricing" && (edits.discount !== undefined || edits.margin !== undefined)) {
          guardrails = { ...(e.guardrails ?? {}) } as DialGuardrails;
          if (edits.discount !== undefined) { const v = parsePercent(edits.discount); if (v === null) delete guardrails.maxDiscountPct; else guardrails.maxDiscountPct = v; }
          if (edits.margin !== undefined) { const v = parsePercent(edits.margin); if (v === null) delete guardrails.marginFloorPct; else guardrails.marginFloorPct = v; }
        }
        if (k === "merchandising" && edits.changes !== undefined) {
          guardrails = { ...(e.guardrails ?? {}) } as DialGuardrails;
          const v = parseCount(edits.changes);
          if (v === null) delete guardrails.maxActionsPerDay; else guardrails.maxActionsPerDay = v;
        }
        if (!levelEdited && !guardrails) continue;
        await run(meta(k).name, () => saveDial.mutateAsync({ agent: e.agent, channel: board.channel, level: dialToCommerce(dialOf(k)), guardrails }));
      }
    }
    if (rules && mandate) {
      if (edits.ceiling !== undefined) {
        const p = ceilingPatchFor(mandate, edits.ceiling);
        if (p && !("error" in p)) await run("Growth ads budget", () => patchRules.mutateAsync({ mandate: p }).catch((e) => Promise.reject(new Error(patchErrorMessage(e)))));
      }
    }
    if (rules) {
      const gr = rules.guardrails;
      if (edits.approvedOnly !== undefined) {
        const r = guardrailPatchFor(gr, { kind: "approved_assets", on: edits.approvedOnly });
        if (!("error" in r)) await run("Growth ads limits", () => patchRules.mutateAsync({ guardrails: r.patch }));
      }
      if (edits.quiet !== undefined) {
        const r = guardrailPatchFor(gr, { kind: "quiet_hours", value: edits.quiet ? (gr.quietHours ?? { ...DEFAULT_QUIET_HOURS }) : null });
        if (!("error" in r)) await run("Growth ads quiet hours", () => patchRules.mutateAsync({ guardrails: r.patch }));
      }
    }
    if (write && (edits.cap !== undefined || Object.keys(edits.jobs).length > 0)) {
      const input: AutoWriteInput = {};
      if (edits.cap !== undefined) input.monthlyCapPeaks = parseAmountText(edits.cap) === null ? null : Math.round(parseAmountText(edits.cap)!);
      if (Object.keys(edits.jobs).length > 0) {
        input.jobs = {};
        for (const [job, on] of Object.entries(edits.jobs)) {
          const j = write.jobs.find((x) => x.job === job);
          input.jobs[job as AutoWriteJobKey] = on && j?.pricePerDraftPeaks != null ? acceptanceFor(write, job as AutoWriteJobKey) : { enabled: !!on };
        }
      }
      await run("Content auto-write", () => saveWrite.mutateAsync(input));
    }
    setSaving(false);
    if (failures.length === 0) {
      toast.success("Autonomy saved.");
      setEdits({ dial: {}, jobs: {} });
    } else {
      setError(`Not everything was saved. ${failures.join(" ")}`);
    }
  }

  const loading = rulesQ.isLoading && commerceQ.isLoading && deskQ.isLoading && writeQ.isLoading;
  if (loading) return <LoadingState shape="form" label="Loading autonomy" />;

  return (
    <div className="grid gap-4">
      {/* Emergency stop */}
      <Card className="border-destructive/40">
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">Emergency stop</CardTitle>
          <span className="text-micro text-muted-foreground">Stops every agent for this business</span>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <b className="text-sm">{status.title}</b>
              <p className="text-micro text-muted-foreground">Use this if something looks wrong. You can start each agent again below.</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => setStopOpen(true)}>Emergency stop</Button>
          </div>
        </CardContent>
      </Card>
      <AlertDialog open={stopOpen} onOpenChange={setStopOpen}>
        <AlertDialogContent data-slot="confirm-action">
          <AlertDialogHeader>
            <AlertDialogTitle>Stop every agent now?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="grid gap-2 text-sm">
                <p>This stops, right now:</p>
                <ul className="grid gap-1.5" aria-label="What stops">
                  {stopLines(stopFacts).map((l) => (
                    <li key={l.agent} className="rounded-md border p-2">
                      {l.text}{l.link ? <> <Link className="underline" href={l.link.href}>{l.link.label}</Link></> : null}
                    </li>
                  ))}
                </ul>
                <p>Nothing is deleted. It stays stopped until you start each agent again from its card below. Cost: free.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => void stopEverything()}>Stop everything</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Growth ads */}
      <AgentCard
        agent="growth"
        status={rules?.guardrails.adsHalted ? <StatusPill tone="crit">Halted</StatusPill> : undefined}
      >
        {rulesQ.isError ? (
          <ErrorState what="Growth ads settings" onRetry={() => void rulesQ.refetch()} />
        ) : !rules ? (
          <NotAvailableYet what="Growth ads settings (Peakhour could not read them for this business)" />
        ) : !mandate ? (
          <p className="text-sm text-muted-foreground">Growth ads are off for this business. <Link className="underline" href="/dashboard/growth/start">Set up Growth</Link> to turn them on.</p>
        ) : (
          <>
            <GrowthDialControl level={rules.autonomy.level} earned={rules.autonomy.earnedLevel ?? rules.autonomy.level} canEdit={canRaise} hint={meta("growth").hint(growthToDial(rules.autonomy.level))} />
            {rules.guardrails.adsHalted ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
                <span>Advertising is stopped. No campaign runs and no new ad starts.</span>
                <Button size="sm" variant="outline" disabled={haltAds.isPending || !canRaise} onClick={() => setRestart("ads")}>Start ads again</Button>
                {!canRaise ? <span className="basis-full text-micro text-muted-foreground">Only an owner or admin starts it again.</span> : null}
              </div>
            ) : null}
            <Field label="Monthly ad spend budget" hint={canRaise ? `In ${mandate.currency}. Peakhour can never spend more than this in a month.` : "Only an owner or admin changes the budget."}>
              <Input inputMode="numeric" className="tabular-nums" aria-label="Monthly ad spend budget" disabled={!canRaise} value={ceiling} onChange={(e) => set({ ceiling: e.target.value })} />
            </Field>
            <SwitchRow label="Only use creatives I approved" on={edits.approvedOnly ?? rules.guardrails.approvedAssetsOnly} disabled={!canRaise && rules.guardrails.approvedAssetsOnly} hint={!canRaise && rules.guardrails.approvedAssetsOnly ? "Only an owner or admin turns this off." : undefined} onChange={(v) => set({ approvedOnly: v })} />
            <SwitchRow
              label="Quiet hours"
              hint={rules.guardrails.quietHours ? `No launches ${rules.guardrails.quietHours.start} to ${rules.guardrails.quietHours.end}${!canRaise ? ". Only an owner or admin turns this off." : ""}` : undefined}
              on={edits.quiet ?? rules.guardrails.quietHours !== null}
              disabled={!canRaise && rules.guardrails.quietHours !== null}
              onChange={(v) => set({ quiet: v })}
            />
            <AdsLimitsFields canEdit={canRaise} />
          </>
        )}
      </AgentCard>

      {/* Commerce */}
      {commerceQ.isError ? (
        <AgentCard agent="pricing"><ErrorState what="Commerce settings" reason="Connect a store in Connected accounts if you have not." onRetry={() => void commerceQ.refetch()} /></AgentCard>
      ) : (
        <>
          {board?.killSwitch ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
              <span>Commerce is stopped. No price or collection changes happen. Drafts and suggestions still appear.</span>
              <Button size="sm" variant="outline" disabled={killSwitch.isPending || !canRaise} onClick={() => setRestart("commerce")}>Start Commerce again</Button>
              {!canRaise ? <span className="basis-full text-micro text-muted-foreground">Only an owner or admin starts it again.</span> : null}
            </div>
          ) : null}
          <AgentCard agent="pricing">
            {!board ? <LoadingState shape="form" /> : (
              <>
                <AgentDial label="Commerce pricing" value={dialOf("pricing")} saved={savedDial("pricing")} canRaise={canRaise} onChange={(d) => set({ dial: { ...edits.dial, pricing: d } })} hint={meta("pricing").hint(dialOf("pricing"))} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Discount ceiling (%)"><Input inputMode="decimal" aria-label="Discount ceiling" className="tabular-nums" value={discount} onChange={(e) => set({ discount: e.target.value })} /></Field>
                  <Field label="Margin floor (%)" hint={margin ? `No price goes below cost plus ${margin}%.` : undefined}><Input inputMode="decimal" aria-label="Margin floor" className="tabular-nums" value={margin} onChange={(e) => set({ margin: e.target.value })} /></Field>
                </div>
                <AgentBudgetField agent="pricing" label="Commerce pricing" canEdit={canRaise} />
              </>
            )}
          </AgentCard>
          <AgentCard agent="merchandising">
            {!board ? <LoadingState shape="form" /> : (
              <>
                <AgentDial label="Commerce merchandising" value={dialOf("merchandising")} saved={savedDial("merchandising")} canRaise={canRaise} onChange={(d) => set({ dial: { ...edits.dial, merchandising: d } })} hint={meta("merchandising").hint(dialOf("merchandising"))} />
                <Field label="Most changes a day"><Input inputMode="numeric" aria-label="Most changes a day" className="w-40 tabular-nums" value={changes} onChange={(e) => set({ changes: e.target.value })} /></Field>
                <AgentBudgetField agent="merchandising" label="Commerce merchandising" canEdit={canRaise} />
              </>
            )}
          </AgentCard>
          <AgentCard agent="assistant">
            {!board ? <LoadingState shape="form" /> : (
              <>
                <AgentDial label="Shopper assistant" value={dialOf("assistant")} saved={savedDial("assistant")} canRaise={canRaise} onChange={(d) => set({ dial: { ...edits.dial, assistant: d } })} hint={meta("assistant").hint(dialOf("assistant"))} />
                <WhatsappRepliesControl role={role} />
                <AssistantBudgetField canEdit={canRaise} />
                <ReplyRulesField kind="handToSupport" canEdit={canRaise} />
                <ReplyRulesField kind="neverPromise" canEdit={canRaise} />
              </>
            )}
          </AgentCard>
        </>
      )}

      {/* Content auto-write */}
      <AgentCard agent="content" status={write ? <StatusPill tone={write.runs ? "ok" : "info"}>{write.runs ? "Writing" : "Off"}</StatusPill> : undefined}>
        {writeQ.isError ? (
          <ErrorState what="Content auto-write settings" onRetry={() => void writeQ.refetch()} />
        ) : !write ? (
          <LoadingState shape="form" />
        ) : (
          <>
            <AgentDial label="Content auto-write" value={write.runs ? "suggest" : "watch"} readOnly hint={`${meta("content").hint("suggest")} Each job is on or off below.`} />
            <Field label="Monthly Peaks budget" hint={write.monthlyCapPeaks != null ? `${peaksWord(write.usedPeaks)} used this month.` : AUTO_WRITE_COPY.noLimit}>
              <Input inputMode="numeric" aria-label="Monthly Peaks budget" className="w-48 tabular-nums" disabled={!canRaise} value={cap} onChange={(e) => set({ cap: e.target.value })} />
            </Field>
            <div className="grid gap-1">
              {write.jobs.map((j) => (
                <SwitchRow
                  key={j.job}
                  label={j.label}
                  hint={j.pricePerDraftPeaks !== null ? `${peaksWord(j.pricePerDraftPeaks)} a draft, charged when it is written.${j.job === "weekly_plan" ? (() => { const l = ideasPriceLine(write.weeklyPlan.weekday, write.weeklyIdeas?.pricePeaks); return l ? ` ${l}.` : ""; })() : ""}` : AUTO_WRITE_COPY.noPrice}
                  on={edits.jobs[j.job] ?? (j.enabled && !needsReacceptFor(write, j))}
                  disabled={!canRaise && !j.enabled}
                  onChange={(v) => setEdits((e) => ({ ...e, jobs: { ...e.jobs, [j.job]: v } }))}
                />
              ))}
            </div>
            <ChannelModes status={write} canChange={canRaise} busy={saving || saveWrite.isPending} save={(input) => saveWrite.mutateAsync(input)} />
            {!canRaise ? <p className="text-micro text-muted-foreground">{AUTO_WRITE_COPY.adminOnly}</p> : null}
          </>
        )}
      </AgentCard>

      {/* Inbox replies */}
      <AgentCard agent="inbox" status={desk ? <StatusPill tone={desk.settings.aiPaused ? "med" : "ok"}>{desk.settings.aiPaused ? "Paused" : "Replying"}</StatusPill> : undefined}>
        {deskQ.isError ? (
          <ErrorState what="Inbox reply settings" onRetry={() => void deskQ.refetch()} />
        ) : !desk ? (
          <LoadingState shape="form" />
        ) : (
          <>
            <AgentDial label="Inbox replies" value={desk.settings.aiPaused ? "watch" : "ask"} readOnly hint={meta("inbox").hint(desk.settings.aiPaused ? "watch" : "ask")} />
            <AiPauseView
              copy={desk.aiPauseCopy}
              paused={desk.settings.aiPaused}
              canToggle={canPauseAssistant(role)}
              busy={setPause.isPending}
              variant="card"
              onToggle={(next) => (next ? setPauseOpen(true) : setPause.mutate(false, { onSuccess: () => toast.success("Shopper assistant resumed."), onError: () => toast.error("Could not resume the assistant.") }))}
            />
            <AgentBudgetField agent="inbox" label="Inbox replies" canEdit={canRaise} />
          </>
        )}
      </AgentCard>
      <ReviewsAutonomyCard />
      <ReviewAskAutonomyCard />
      <HolidayAutonomyCard />
      <ConfirmAction
        open={restart === "ads"}
        onOpenChange={(o) => { if (!o) setRestart(null); }}
        title="Start advertising again?"
        what="Campaigns can run and spend again, up to your monthly ad spend budget."
        stops="Until you stop it again here."
        cost="ad spend, within your budget"
        confirmLabel="Yes, start ads"
        cancelLabel="Not now"
        onConfirm={() => haltAds.mutate(false, { onSuccess: () => toast.success("Advertising can run again."), onError: () => toast.error("Could not start advertising again.") })}
      />
      <ConfirmAction
        open={restart === "commerce"}
        onOpenChange={(o) => { if (!o) setRestart(null); }}
        title="Start Commerce again?"
        what="Price and collection changes can happen again, within the limits above."
        stops="Until you stop it again here."
        cost="free"
        confirmLabel="Yes, start Commerce"
        cancelLabel="Not now"
        onConfirm={() => killSwitch.mutate(false, { onSuccess: () => toast.success("Commerce can act again."), onError: () => toast.error("Could not start Commerce again.") })}
      />
      <ConfirmAction
        open={pauseOpen}
        onOpenChange={setPauseOpen}
        title="Pause the shopper assistant?"
        what="It stops answering shoppers and drafting replies. New chats wait for your team in the Inbox."
        stops="Until you resume it here or in the Inbox."
        cost="free"
        confirmLabel="Pause the assistant"
        destructive
        onConfirm={() => setPause.mutate(true, { onSuccess: () => toast.success("Shopper assistant paused."), onError: () => toast.error("Could not pause the assistant.") })}
      />

      {error ? <p role="alert" className="text-sm text-destructive-on-tint">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!dirty || saving} onClick={onSave}>{saving ? "Saving" : "Save"}</Button>
        <span className="text-micro text-muted-foreground">Raising an agent to &ldquo;On its own&rdquo;, or raising what it may spend, asks you to confirm before saving.</span>
      </div>
      <ConfirmAction
        open={raiseOpen}
        onOpenChange={setRaiseOpen}
        title={raises.length === 1 ? "Allow this change?" : "Allow these changes?"}
        what={raises.join(" ")}
        stops="You can lower any of these here at any time."
        confirmLabel="Yes, save"
        cancelLabel="Keep what it is now"
        onConfirm={() => void applySave()}
      />
    </div>
  );
}

function SwitchRow({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="text-micro text-muted-foreground">{hint}</p> : null}
      </div>
      <Switch checked={on} disabled={disabled} aria-label={label} onCheckedChange={onChange} />
    </div>
  );
}

