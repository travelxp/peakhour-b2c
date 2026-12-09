"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { activeApps, planApi, preflight, preflightBlocksStart, type CampaignPlan } from "@/lib/api/campaign-plan";
import { useCanSpend } from "@/hooks/use-can-spend";
import { useAuth } from "@/providers/auth-provider";
import { mergePlans } from "@/lib/plan-merge";
import { driveAbilities } from "@/lib/drive/files-state";
import { withSettingValue } from "@/lib/channel-setting-values";
import { ChannelSettingsPanel } from "./channel-settings-panel";
import { AdsCard, BudgetCard, GoalCard, LandCard, MeasuredCard, OfferCard, WhereCard, WhoCard } from "./plan-sections";
import { ForecastCard, PreflightCard, StartCard } from "./plan-rail";
import { PlanWords } from "./plan-words";
import { DraftBasisCard } from "./draft-basis";
import { ActionButton } from "./sdk-controls";
import { BackLink, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { usePlan, usePlanForecast, usePlanPreflight, useProfitGuard, useSavePlan, useStartPlan } from "./use-plan-drafts";

/** What the estimate depends on. The forecast reads the SAVED plan, so it is asked again after a save that changed any of these. */
export function forecastFingerprint(p: Pick<CampaignPlan, "budget" | "currency" | "apps">): string {
  return `${p.budget}|${p.currency}|${activeApps(p).join(",")}`;
}

/** What Start's refusal says. The api's own sentence leads; a role or lock gets words that say what to do. */
export function startErrorLine(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "FORBIDDEN") return "Only the owner or an admin can start a campaign. Nothing was created or spent.";
    if (err.code === "PLAN_CHANGED") return "The plan was changed somewhere else, so Peakhour loaded the change. Check it, then start again. Nothing was created or spent.";
    if (err.code === "PLAN_NOT_STARTABLE") return `${err.message} Nothing new was created.`;
    if (err.status && err.status < 500) return `${err.message} Nothing was created or spent.`;
  }
  return "We could not finish starting this plan. Check Campaigns for anything that was made, then try again. Nothing is spending without your say.";
}

const STASH = "plan-unsaved:";
function stashEdits(kept: { base: CampaignPlan; mine: CampaignPlan }): void {
  try { sessionStorage.setItem(`${STASH}${kept.mine.id}`, JSON.stringify(kept)); } catch { /* storage full or blocked: nothing more can be done at leave */ }
}
function takeStashedEdits(id: string): { base: CampaignPlan; mine: CampaignPlan } | null {
  try {
    const raw = sessionStorage.getItem(`${STASH}${id}`);
    if (!raw) return null;
    sessionStorage.removeItem(`${STASH}${id}`);
    return JSON.parse(raw) as { base: CampaignPlan; mine: CampaignPlan };
  } catch { return null; }
}
function conflictWords(fields: string[]): string {
  return fields.length > 1 ? `${fields.slice(0, -1).join(", ")} and ${fields.at(-1)}` : fields[0]!;
}
function changedLine(conflicts: string[]): string {
  const base = "This plan was changed somewhere else (for example from Ask). Your page now has that change and your edits.";
  return conflicts.length ? `${base} ${conflictWords(conflicts).replace(/^./, (c) => c.toUpperCase())} changed in both places, so the other version was kept.` : base;
}

/** The plan: numbered cards 1-8, every channel setting, and a rail with What to expect, the pre-flight check and Start. */
export function PlanScreen() {
  const draftId = useSearchParams()?.get("draft") ?? "";
  const q = usePlan(draftId);
  if (q.isPending) return <PageShell width="wide"><LoadingState shape="form" label="Loading the plan" /></PageShell>;
  if (q.isError && !(q.error instanceof ApiError && q.error.status === 404)) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader title="New campaign" description="Say what you want in your own words, and Peakhour drafts the plan." />
        <ErrorState what="the plan" onRetry={() => void q.refetch()} />
      </PageShell>
    );
  }
  if (!q.data) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader title="New campaign" description="Say what you want in your own words, and Peakhour drafts the plan." />
        <EmptyState title="That plan is not here" text="It may have been deleted, or it belongs to another business. Start a new one." action={<Button asChild size="sm"><Link href="/dashboard/growth/campaigns/new">Draft a plan</Link></Button>} />
      </PageShell>
    );
  }
  if (q.data.status === "started" || q.data.status === "starting") {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title={q.data.name} description="This plan has been started, so it can no longer be changed here." />
        <Button asChild><Link href={`/dashboard/growth/campaigns/${encodeURIComponent(q.data.id)}/started`}>See what was created</Link></Button>
      </PageShell>
    );
  }
  return <PlanEditor key={q.data.id} initial={q.data} />;
}

/** How long a pause in editing waits before the plan is saved. */
const SAVE_AFTER_MS = 800;

function PlanEditor({ initial }: { initial: CampaignPlan }) {
  const router = useRouter();
  const [plan, setPlan] = React.useState(initial);
  const planCtx = usePlanContext();
  const canSpend = useCanSpend();
  const { org, orgs } = useAuth();
  const canEdit = driveAbilities(orgs?.find((o) => o._id === org?._id)?.role).canEdit;
  const money = planCtx.money;
  const save = useSavePlan();
  const start = useStartPlan();
  const [saveFailed, setSaveFailed] = React.useState(false);
  const [savedKey, setSavedKey] = React.useState(() => forecastFingerprint(initial));
  /** Moves with every save: the pre-flight check reads the saved plan, so it asks again after one. */
  const [savedStamp, setSavedStamp] = React.useState(0);
  const [startError, setStartError] = React.useState<string | null>(null);
  /** One line when a save found the plan changed elsewhere (Ask, another tab) and the page took the change. */
  const [changedNote, setChangedNote] = React.useState<string | null>(null);

  const latest = React.useRef(plan);
  /** The server's copy this page last loaded, saved or merged: the base of the three-way merge when a save finds the plan changed (FUP). */
  const base = React.useRef<CampaignPlan>(initial);
  const seen = React.useRef(initial.updatedAt);
  /** Set when the page has been left: no timer may be started after it, and edits that could not be saved are kept for the next visit. */
  const gone = React.useRef(false);
  const dirty = React.useRef(false);
  /** An edit is waiting to save (`SAVE_AFTER_MS`) or is saving. State, so Start re-renders as disabled; the refs above cannot do that. */
  const [unsaved, setUnsaved] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = React.useRef<Promise<void> | null>(null);

  /** Save what is on screen now. Resolves when it is saved (or there was nothing to save); rejects when the api refused. */
  const flush = React.useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (saving.current) await saving.current.catch(() => undefined);
    if (!dirty.current) {
      setUnsaved(false);
      return;
    }
    const sent = latest.current;
    dirty.current = false;
    const run = save.mutateAsync(sent).then(
      (saved) => {
        // The server's stamp after this save is the precondition of the next one (an edit made while this was saving is still waiting).
        latest.current = { ...latest.current, updatedAt: saved.updatedAt };
        base.current = saved;
        seen.current = saved.updatedAt;
        setChangedNote(null);
        setSaveFailed(false);
        setSavedKey(forecastFingerprint(saved));
        setSavedStamp((n) => n + 1);
        if (!dirty.current) setUnsaved(false);
      },
      async (err) => {
        dirty.current = true;
        // ★FUP (K11 r2): the plan changed on the server since this page loaded it (Ask saved a setting, another tab saved). Read it again and merge FIELD BY FIELD
        // (base = what this page loaded, mine = its edits, theirs = the server now): what only one side changed is kept; a field both sides changed keeps the SERVER's value and
        // is named in the notice, never silently overwritten. Then it saves again with the new stamp. The error still ends a Start that was waiting on this save.
        if (err instanceof ApiError && err.code === "PLAN_CHANGED") {
          const fresh = await planApi.get(sent.id).then((r) => r.plan, () => null);
          if (fresh) {
            const merged = mergePlans(base.current, latest.current, fresh);
            if (merged.invalid.length > 0) {
              // The two versions cannot be combined into a plan the api would accept: nothing is saved and nothing is overwritten. The person's edits stay as they are, with the
              // stamp they were made on, and the line names what to choose.
              setChangedNote(`This plan was changed somewhere else, and its changes do not fit your edits to ${conflictWords(merged.invalid)}. Your edits are still here and were not saved. Change ${conflictWords(merged.invalid)} to go on.`);
              setSaveFailed(false);
              if (gone.current) stashEdits({ base: base.current, mine: latest.current });
              throw err;
            }
            latest.current = merged.plan;
            base.current = fresh;
            seen.current = fresh.updatedAt;
            setPlan(latest.current);
            setChangedNote(changedLine(merged.conflicts));
            setSaveFailed(false);
            // never start a timer once the page is gone: the edits are kept for the next visit instead
            if (gone.current) stashEdits({ base: fresh, mine: latest.current });
            else timer.current = setTimeout(() => void flush().catch(() => undefined), SAVE_AFTER_MS);
            throw err;
          }
          // the plan could not be read again: keep the edits so a reload or a later visit can merge them
          stashEdits({ base: base.current, mine: latest.current });
        }
        setSaveFailed(true);
        throw err;
      },
    );
    saving.current = run;
    try {
      await run;
    } finally {
      if (saving.current === run) saving.current = null;
    }
  }, [save]);

  const update = React.useCallback((patch: Partial<CampaignPlan>) => {
    // `updatedAt` stays the server's stamp: it is the precondition of the save, so an edit must not move it.
    const next = { ...latest.current, ...patch, updatedAt: latest.current.updatedAt };
    latest.current = next;
    dirty.current = true;
    setUnsaved(true);
    setPlan(next);
    setStartError(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush().catch(() => undefined), SAVE_AFTER_MS);
  }, [flush]);

  // Leaving the page with an unsaved change saves it (the request is sent outside the component, so it survives the unmount).
  React.useEffect(() => () => {
    gone.current = true;
    clearTimeout(timer.current);
    if (dirty.current) {
      // ★FUP: a leave-save the api refuses (the plan changed meanwhile) must not lose the edit: it is kept for the next visit, with the copy it was made from.
      const kept = { base: base.current, mine: latest.current };
      void planApi.update(latest.current).catch(() => stashEdits(kept));
    }
  }, []);

  // The edits a leave-save could not keep are put back, merged into the plan as it is now, with one line saying so.
  React.useEffect(() => {
    const stashed = takeStashedEdits(initial.id);
    if (!stashed) return;
    const merged = mergePlans(stashed.base, stashed.mine, initial);
    latest.current = merged.plan;
    base.current = initial;
    dirty.current = true;
    setUnsaved(true);
    setPlan(merged.plan);
    setChangedNote(`Your last edits were not saved because this plan changed. They are back on the page${merged.conflicts.length ? `; ${conflictWords(merged.conflicts)} changed in both places, so the other version was kept` : ""}.`);
    timer.current = setTimeout(() => void flush().catch(() => undefined), SAVE_AFTER_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The saved plan changed under the page (Ask saved one setting, then the plan query was read again): an UNTOUCHED page adopts it, so its next autosave does not write the old plan back.
  // ★FUP: a page with unsaved edits never adopts a new stamp (a focus refetch must not let this tab overwrite another with no 409): it keeps its stamp, the save is refused as
  // PLAN_CHANGED, and the three-way merge above takes the server's changes. The effect runs again when the edits are saved (`unsaved` goes false).
  React.useEffect(() => {
    // only a copy NEWER than the last one seen is adopted, never an older one (a slow refetch must not roll the page back)
    if (!(Date.parse(initial.updatedAt) > Date.parse(seen.current)) || saving.current || dirty.current) return;
    seen.current = initial.updatedAt;
    base.current = initial;
    latest.current = { ...initial };
    setPlan(latest.current);
  }, [initial, savedStamp, unsaved]);

  const replace = React.useCallback((next: CampaignPlan) => update({ ...next }), [update]);

  const guard = useProfitGuard(plan.currency);
  const forecast = usePlanForecast(plan.id, savedKey, true);
  const pre = usePlanPreflight(plan.id, savedStamp, true);
  const checks = React.useMemo(() => preflight(pre.data), [pre.data]);
  const savedPaused = plan.status === "saved_paused";

  async function runStart() {
    setStartError(null);
    try {
      await flush();
      await start.mutateAsync(plan.id);
      router.push(`/dashboard/growth/campaigns/${encodeURIComponent(plan.id)}/started`);
    } catch (err) {
      setStartError(startErrorLine(err));
    }
  }

  return (
    <PageShell width="wide">
      <div>
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader
          title={plan.name}
          description={plan.brief.text ? `Drafted from "${plan.brief.text}". Change any part, or open a section.` : "Drafted from your goal. Change any part, or open a section."}
          actions={<StatusPill tone="med">{plan.status === "start_failed" ? "Not started · nothing spends" : "Draft · nothing spends"}</StatusPill>}
        />
      </div>
      <Steps current="check" hrefs={{ say: "/dashboard/growth/campaigns/new" }} />

      {plan.status === "start_failed" && plan.start && (
        <p role="status" className="rounded-lg border p-3 text-sm">The last start did not go through. <Link className="underline" href={`/dashboard/growth/campaigns/${encodeURIComponent(plan.id)}/started`}>See what each channel said</Link>, change the plan, then start again.</p>
      )}
      {changedNote && <p role="status" className="rounded-lg border p-3 text-sm">{changedNote}</p>}
      {saveFailed && (
        <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 text-sm text-destructive-on-tint">
          Your latest change could not be saved. It is on screen, but not saved yet.
          <ActionButton size="sm" variant="outline" data-agent-free="" onClick={() => void flush().catch(() => undefined)}>Try again</ActionButton>
        </p>
      )}

      <DraftBasisCard planId={plan.id} draftedByPeakhour={!!plan.draftedBy} savedBasis={plan.draftedBy?.basis} />
      <PlanWords plan={plan} connections={planCtx.connections} canEdit={canEdit} onApply={replace} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <GoalCard plan={plan} update={update} guard={{ data: guard.data, isPending: guard.isPending, isError: guard.isError, refetch: () => void guard.refetch() }} money={money} />
          <BudgetCard plan={plan} update={update} money={money} />
          <WhereCard plan={plan} update={update} money={money} connections={planCtx.connections} />
          <WhoCard plan={plan} update={update} />
          <AdsCard plan={plan} />
          <OfferCard plan={plan} update={update} />
          <LandCard plan={plan} update={update} />
          <MeasuredCard plan={plan} update={update} holdoutCheck={checks.find((c) => c.id === "holdout")} />
          <ChannelSettingsPanel plan={plan} money={money} onSetting={(ch, key, v) => update(withSettingValue(plan, ch, key, v))} />
        </div>
        <aside className="flex min-w-0 flex-col gap-3.5 lg:sticky lg:top-12 lg:self-start" aria-label="Before you start">
          <ForecastCard plan={plan} money={money} read={{ data: forecast.data, isPending: forecast.isPending, isError: forecast.isError, refetch: () => void forecast.refetch() }} />
          {pre.isError ? <ErrorState what="the pre-flight check" reason="Start still checks everything again." onRetry={() => void pre.refetch()} /> : <PreflightCard checks={checks} loading={pre.isPending} stale={pre.isFetching} overlap={plan.overlap} onOverlap={(c) => update({ overlap: c })} />}
          <StartCard
            plan={plan}
            canSpend={canSpend}
            checks={checks}
            checking={unsaved || preflightBlocksStart(pre)}
            money={money}
            saved={savedPaused && !saveFailed}
            saveFailed={saveFailed}
            starting={start.isPending}
            error={startError}
            onStart={runStart}
            onSavePaused={() => { update({ status: "saved_paused" }); void flush().catch(() => undefined); }}
          />
        </aside>
      </div>
    </PageShell>
  );
}
