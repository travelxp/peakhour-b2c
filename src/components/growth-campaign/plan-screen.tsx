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
import { mergePlans, planProblems, serverWords } from "@/lib/plan-merge";
import { clearStashes, readStashes, scopeEpoch, stashEdits, stashScope, type Kept } from "@/lib/plan-stash";
import { driveAbilities } from "@/lib/drive/files-state";
import { withSettingValue } from "@/lib/channel-setting-values";
import { ChannelSettingsPanel } from "./channel-settings-panel";
import { AdsCard, BudgetCard, GoalCard, LandCard, MeasuredCard, OfferCard, WhereCard, WhoCard, type CoverRead, type FactsRead } from "./plan-sections";
import { ForecastCard, PreflightCard, StartCard } from "./plan-rail";
import { PlanWords } from "./plan-words";
import { DraftBasisCard } from "./draft-basis";
import { ActionButton } from "./sdk-controls";
import { openAsk } from "@/lib/dashboard-events";
import { BackLink, Steps } from "./ui-bits";
import { usePlanContext } from "./use-plan-context";
import { START_SLOW_LINE, startRunning, startStalled } from "@/lib/plan-started";
import { useStartClock } from "./use-start-clock";
import { usePlan, usePlanCover, usePlanFacts, usePlanForecast, usePlanPreflight, useProfitGuard, useSavePlan, useStartPlan } from "./use-plan-drafts";

/** What the estimate depends on. The forecast reads the SAVED plan, so it is asked again after a save that changed any of these. */
export function forecastFingerprint(p: Pick<CampaignPlan, "budget" | "currency" | "apps">): string {
  return `${p.budget}|${p.currency}|${activeApps(p).join(",")}`;
}

/** What Start's refusal says. The api's own sentence leads; a role or lock gets words that say what to do. */
export function startErrorLine(err: unknown, held: string[] = []): string {
  // a merge that does not fit is held: the person fixes the named fields first, whatever the api said
  if (held.length > 0) return `Fix ${conflictWords(held)} first, then start again. Nothing was created or spent.`;
  if (err instanceof ApiError) {
    if (err.code === "FORBIDDEN") return "Only the owner or an admin can start a campaign. Nothing was created or spent.";
    if (err.code === "PLAN_CHANGED") return "The plan was changed somewhere else, so Peakhour loaded the change. Check it, then start again. Nothing was created or spent.";
    if (err.code === "PLAN_NOT_STARTABLE") return `${err.message} Nothing new was created.`;
    if (err.status && err.status < 500) return `${err.message} Nothing was created or spent.`;
  }
  return "We could not finish starting this plan. Check Campaigns for anything that was made, then try again. Nothing is spending without your say.";
}

function conflictWords(fields: string[]): string {
  return fields.length > 1 ? `${fields.slice(0, -1).join(", ")} and ${fields.at(-1)}` : fields[0]!;
}
/** The line for a merge that cannot be saved: what to change, and what the saved plan has there, so the person is not choosing blind. */
function invalidLine(fields: string[], theirs: CampaignPlan, money: (n: number) => string): string {
  return `This plan was changed somewhere else, and its changes do not fit your edits to ${conflictWords(fields)}. Your edits are still here and were not saved. The saved plan has: ${serverWords(fields, theirs, money).join("; ")}. Change ${conflictWords(fields)} to go on.`;
}
function changedLine(conflicts: string[]): string {
  const base = "This plan was changed somewhere else (for example from Ask). Your page now has that change and your edits.";
  return conflicts.length ? `${base} ${conflictWords(conflicts).replace(/^./, (c) => c.toUpperCase())} changed in both places, so the other version was kept.` : base;
}

/** The plan: numbered cards 1-8, every channel setting, and a rail with What to expect, the pre-flight check and Start. */
export function PlanScreen() {
  const draftId = useSearchParams()?.get("draft") ?? "";
  const q = usePlan(draftId);
  const clock = useStartClock(q.data, q.dataUpdatedAt);
  if (q.isPending) return <PageShell width="wide"><h1 className="sr-only">Campaign plan</h1><LoadingState shape="form" label="Loading the plan" /></PageShell>;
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
  // ★A START THAT IS STILL RUNNING locks the plan like a started one: its status is `starting` (the api writes the status and the in_progress record in the SAME claim), so the editor is never opened under it
  if (q.data.status === "started" || startRunning(q.data)) {
    return (
      <PageShell width="narrow">
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title={q.data.name} description={startStalled(q.data, clock) ? START_SLOW_LINE : "This plan has been started, so it can no longer be changed here."} />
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
  const { org, orgs, user, business } = useAuth();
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
  /** The fields a merge made invalid and the person has not fixed yet. While any is left nothing is saved (a save would only be refused). */
  const invalid = React.useRef<string[]>([]);
  /** This visit's stash id, and the ids of the stashes this visit merged: a successful save removes exactly those. */
  const sid = React.useRef(Math.random().toString(36).slice(2, 10));
  const restored = React.useRef<string[]>([]);
  /** Whose stashes these are (user, org, business); the time of the person's last edit orders them and ages them out. */
  const scope = stashScope(user?._id, org?._id, business?._id);
  const scopeRef = React.useRef(scope);
  scopeRef.current = scope;
  const editedAt = React.useRef(0);
  /** The scope epoch this page was opened in: once a switch of org or business (or a logout) has begun, this page neither sends nor stashes anything. */
  const epoch = React.useRef(scopeEpoch());
  const keep = React.useCallback((kept: Kept) => epoch.current === scopeEpoch() && stashEdits(scopeRef.current, kept, sid.current, restored.current, editedAt.current || Date.now()), []);
  const moneyRef = React.useRef(money);
  moneyRef.current = money;

  /**
   * Hold a merge that cannot be saved. The page shows the merged plan (the person's edits on top of the server copy), the server copy becomes the BASE and its stamp the one a
   * later save carries, so a field the person fixes next is a plain edit on top of the server copy and does not conflict again; the stamp is still checked by the api.
   */
  const holdInvalid = React.useCallback((merged: { plan: CampaignPlan; invalid: string[] }, server: CampaignPlan) => {
    clearTimeout(timer.current);
    latest.current = merged.plan;
    base.current = server;
    seen.current = server.updatedAt;
    invalid.current = merged.invalid;
    dirty.current = true;
    setUnsaved(true);
    setPlan(merged.plan);
    setChangedNote(invalidLine(merged.invalid, server, moneyRef.current));
    setSaveFailed(false);
    keep({ base: server, mine: merged.plan }); // always: a reload must not lose a merge the person has not fixed yet
  }, [keep]);

  /** Save what is on screen now. Resolves when it is saved (or there was nothing to save); rejects when the api refused. */
  const flush = React.useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (epoch.current !== scopeEpoch()) return; // the person is switching workspace: nothing from this page goes out under the new one
    if (saving.current) await saving.current.catch(() => undefined);
    if (!dirty.current) {
      setUnsaved(false);
      return;
    }
    // a merge that does not fit is not sent, not even by Start: the person fixes the named field first
    if (invalid.current.length > 0) throw new ApiError("PLAN_CHANGED", "The plan has changes that do not fit together yet.", 409);
    const sent = latest.current;
    dirty.current = false;
    const run = save.mutateAsync(sent).then(
      (saved) => {
        // The server's stamp after this save is the precondition of the next one (an edit made while this was saving is still waiting).
        latest.current = { ...latest.current, updatedAt: saved.updatedAt };
        base.current = saved;
        seen.current = saved.updatedAt;
        clearStashes(scopeRef.current, saved.id, [...restored.current, sid.current]); // what this save merged or included must not come back; a stash another visit wrote since stays
        restored.current = [];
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
              // The two versions cannot be combined into a plan the api would accept: nothing is saved and nothing is overwritten. The line names what to choose and shows the
              // saved plan's value; the server copy is the new base, so the person's next edit is a plain one on top of it.
              holdInvalid(merged, fresh);
              throw err;
            }
            latest.current = merged.plan;
            base.current = fresh;
            seen.current = fresh.updatedAt;
            setPlan(latest.current);
            setChangedNote(changedLine(merged.conflicts));
            setSaveFailed(false);
            // never start a timer once the page is gone: the edits are kept for the next visit instead
            if (gone.current) keep({ base: fresh, mine: latest.current });
            else timer.current = setTimeout(() => void flush().catch(() => undefined), SAVE_AFTER_MS);
            throw err;
          }
          // the plan could not be read again: keep the edits so a reload or a later visit can merge them
          keep({ base: base.current, mine: latest.current });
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
  }, [save, holdInvalid, keep]);

  const update = React.useCallback((patch: Partial<CampaignPlan>) => {
    // `updatedAt` stays the server's stamp: it is the precondition of the save, so an edit must not move it.
    const next = { ...latest.current, ...patch, updatedAt: latest.current.updatedAt };
    latest.current = next;
    editedAt.current = Date.now();
    dirty.current = true;
    setUnsaved(true);
    setPlan(next);
    setStartError(null);
    clearTimeout(timer.current);
    if (invalid.current.length > 0) {
      // fixing a named field is a plain edit on the server copy; until every one is fixed nothing is saved
      const now = planProblems(next);
      const left = invalid.current.filter((f) => now.has(f));
      invalid.current = left;
      if (left.length > 0) {
        setChangedNote(invalidLine(left, base.current, moneyRef.current));
        keep({ base: base.current, mine: next });
        return;
      }
      setChangedNote(null);
    }
    timer.current = setTimeout(() => void flush().catch(() => undefined), SAVE_AFTER_MS);
  }, [flush, keep]);

  // Leaving the page with an unsaved change saves it (the request is sent outside the component, so it survives the unmount).
  React.useEffect(() => () => {
    gone.current = true;
    clearTimeout(timer.current);
    if (epoch.current !== scopeEpoch()) return; // a switch or logout began: the edits are dropped on purpose, not sent and not stashed
    if (dirty.current && invalid.current.length > 0) {
      keep({ base: base.current, mine: latest.current }); // does not fit the saved plan yet: kept for the next visit, not sent
    } else if (dirty.current) {
      // ★FUP: a leave-save the api refuses (the plan changed meanwhile) must not lose the edit: it is kept for the next visit, with the copy it was made from.
      const kept = { base: base.current, mine: latest.current };
      const mySid = sid.current, merged = restored.current, sc = scopeRef.current, at = editedAt.current || Date.now();
      void planApi.update(latest.current).then((r) => clearStashes(sc, r.plan.id, [...merged, mySid]), () => { if (epoch.current === scopeEpoch()) stashEdits(sc, kept, mySid, merged, at); });
    }
  }, [keep]);

  // The edits a leave-save could not keep are put back, merged into the plan as it is now, with one line saying so.
  React.useEffect(() => {
    const found = readStashes(scopeRef.current, initial.id); // newest edit first
    if (found.length === 0) return;
    restored.current = found.map((f) => f.sid);
    editedAt.current = 0; // a restored stash that fails again is written with the time of THAT write: the 24h window restarts once the person is back at it
    // The newest edit wins per field: each stash is merged into the plan as it stands (the server's copy plus the newer stashes), so on a clash between two of the person's own
    // stashes the newer value stays. Only a clash with the SAVED plan is reported ("the other version was kept").
    const all = new Set<string>();
    let cur = initial;
    for (const f of found) {
      mergePlans(f.kept.base, f.kept.mine, initial).conflicts.forEach((c) => all.add(c));
      cur = mergePlans(f.kept.base, f.kept.mine, cur).plan;
    }
    const merged = { plan: cur, conflicts: [...all] };
    // a stash can hold a plan that did not fit the saved one: it stays unsaved until the named field is fixed (what the saved plan already had wrong is not blocked here)
    const wrong = [...planProblems(merged.plan)].filter((f) => !planProblems(initial).has(f));
    if (wrong.length > 0) {
      holdInvalid({ plan: merged.plan, invalid: wrong }, initial);
      return;
    }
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
  // ★A CHECK THAT IS BEING READ AGAIN (or is the last answer kept while the new one loads) is not the answer for what is on the screen: its rows are dimmed.
  const checksReading = pre.isPlaceholderData || pre.isFetching;
  const savedPaused = plan.status === "saved_paused";
  // The plan's products by name with their days of stock. Read from the SAVED plan's products (the page has no editor for them), so it is asked once per product list.
  const coverQ = usePlanCover(plan.id, plan.productIds ?? [], true, savedStamp);
  const factsQ = usePlanFacts(plan.id, savedStamp);
  const facts: FactsRead = { data: factsQ.data, isPending: factsQ.isPending, isFetching: factsQ.isFetching, isPlaceholderData: factsQ.isPlaceholderData, isError: factsQ.isError, refetch: () => void factsQ.refetch() };
  const cover: CoverRead = { data: coverQ.data, isPending: coverQ.isPending && (plan.productIds?.length ?? 0) > 0, isError: coverQ.isError, hasProducts: (plan.productIds?.length ?? 0) > 0, isPlaceholderData: coverQ.isPlaceholderData, refetch: () => void coverQ.refetch() };

  async function runStart() {
    setStartError(null);
    try {
      await flush();
      await start.mutateAsync(plan.id);
      router.push(`/dashboard/growth/campaigns/${encodeURIComponent(plan.id)}/started`);
    } catch (err) {
      setStartError(startErrorLine(err, invalid.current));
    }
  }

  return (
    <PageShell width="wide">
      <div>
        <BackLink href="/dashboard/growth/campaigns/new">New campaign</BackLink>
        <PageHeader
          title={plan.name}
          description={plan.brief.text ? `Drafted by Peakhour from “${plan.brief.text}”. Change any part in words, or open a section.` : "Drafted by Peakhour from your goal. Change any part in words, or open a section."}
          actions={
            <>
              <StatusPill tone="med">{plan.status === "start_failed" ? "Not started · nothing spends" : "Draft · nothing spends"}</StatusPill>
              <ActionButton size="sm" variant="outline" data-agent-free="" onClick={() => openAsk()}>✦ Ask</ActionButton>
            </>
          }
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
          <GoalCard plan={plan} update={update} guard={{ data: guard.data, isPending: guard.isPending, isError: guard.isError, refetch: () => void guard.refetch() }} money={money} cover={cover} />
          <BudgetCard plan={plan} update={update} money={money} cover={cover} facts={facts} shipByStale={(unsaved && plan.endDate !== base.current.endDate) || factsQ.isPlaceholderData || factsQ.isFetching} />
          <WhereCard plan={plan} update={update} money={money} connections={planCtx.connections} />
          <WhoCard plan={plan} update={update} facts={facts} />
          <AdsCard plan={plan} />
          <OfferCard plan={plan} update={update} offerCheck={checks.find((c) => c.id === "offer")} checkStale={checksReading || unsaved && (JSON.stringify(plan.offer ?? null) !== JSON.stringify(base.current.offer ?? null) || (plan.brief.offer ?? "") !== (base.current.brief.offer ?? ""))} />
          <LandCard plan={plan} update={update} cover={cover} landingCheck={checks.find((c) => c.id === "landing")} checkStale={checksReading || unsaved && plan.landingUrl !== base.current.landingUrl} />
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
