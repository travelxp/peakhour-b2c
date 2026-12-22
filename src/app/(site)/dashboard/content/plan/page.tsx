"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { ApiError, api, newActionKey } from "@/lib/api";
import { creativeApi } from "@/lib/api/creative";
import { usePostIdeas } from "@/hooks/use-studio";
import { useFeature } from "@/hooks/use-feature";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { STUDIO_FEATURE } from "@/lib/dashboard-nav";
import { briefHref } from "@/lib/studio";
import { dashboardOrgKey } from "@/hooks/use-dashboard-org";
import { useUrlParam } from "@/hooks/use-url-param";
import { useAuth } from "@/providers/auth-provider";
import { CONTENT_CALENDAR, CONTENT_CREATE } from "@/lib/content-nav";
import { formatRelative } from "@/lib/scheduler/format";
import { comingUp, fromStudio, type SeasonalEventRow } from "@/lib/plan-ideas";
import { comingUpIdeaWord, holidayIdeasOf, holidayMakesIdeas } from "./_lib/holiday-ideas";
import { GOAL_LABEL, GOAL_SHORT, STAGE_WORD, planApi, planKeys, type PlanIdeaRow, type PlanWeek, type WeekGoal } from "./_lib/plan-api";
import { useAutoWrite } from "@/components/content/auto-write-card";
import { usePlanCadence } from "./_lib/use-plan-cadence";
import { ideasCadence, dayName, filterCounts, filterPlanIdeas, originLabel, skipReason, type IdeaFilter } from "./_lib/plan-view";
import { PlanTabs } from "./_components/plan-tabs";
import { PressBox } from "./_components/press-box";

/**
 * Content > Plan > Ideas: post ideas for this week's goal. Header (Add an idea, New post, Plan my week), filter chips, the list of ideas not started,
 * and on the right This week, Coming up, Where ideas come from and Not suggested again. Boxes (Add an idea, Plan my week) exist only after their button is pressed.
 * Every block is its own query, so one that fails shows its own error and the rest still load.
 */
export default function ContentPlanPage() {
  return (
    <Suspense fallback={null}>
      <Plan />
    </Suspense>
  );
}

interface OrgWithTaxonomy {
  taxonomy?: { seasonalEvents?: SeasonalEventRow[] } | null;
}

/** A row of the list: an idea from the api, or one of Studio's post ideas. */
type ListIdea = PlanIdeaRow & { studio?: { id: string; seed: string } };

const FILTERS: IdeaFilter[] = ["all", "goal", "questions", "yours"];

function Plan() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const [filterParam, setFilter] = useUrlParam("filter", "all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [weekBox, setWeekBox] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const weekRef = useRef<HTMLButtonElement>(null);
  const studio = useFeature(STUDIO_FEATURE);
  const weekNote = useRoleNote("edit", "plan a week");
  // Studio's post ideas stay in this list (origin Studio); they come from Studio, so they keep their own actions and their own Not now.
  const studioIdeas = usePostIdeas({ enabled: studio.allowed });

  const ideas = useQuery({ queryKey: planKeys.ideas, queryFn: planApi.ideas, staleTime: 30_000, retry: false });
  const week = useQuery({ queryKey: planKeys.week, queryFn: planApi.week, staleTime: 30_000, retry: false });
  const filter: IdeaFilter = (FILTERS as string[]).includes(filterParam) ? (filterParam as IdeaFilter) : "all";
  const goal = week.data?.goal ?? null;

  const studioRows = useMemo<ListIdea[]>(
    () => (studio.allowed ? fromStudio(studioIdeas.data?.ideas) : []).map((s) => ({ _id: s.key, title: s.title, origin: s.kind === "holiday" ? ("holiday" as const) : ("studio" as const), reasonLine: s.why, studio: { id: s.studioId ?? "", seed: s.seed } })),
    [studio.allowed, studioIdeas.data],
  );
  const rows = useMemo<ListIdea[]>(() => [...(ideas.data ?? []), ...studioRows], [ideas.data, studioRows]);
  const counts = useMemo(() => filterCounts(rows, goal), [rows, goal]);
  const shown = useMemo(() => filterPlanIdeas(rows, filter, goal, q), [rows, filter, goal, q]);

  const addIdea = useMutation({
    mutationFn: (title: string) => api.post("/v1/content/ideas", { title }),
    onSuccess: () => {
      setNewTitle("");
      setAdding(false);
      void qc.invalidateQueries({ queryKey: planKeys.all });
    },
    onError: () => toast.error("Couldn't add the idea. Your text is still here."),
  });
  const setAside = useMutation({
    // Not now goes through Plan's own route, which stamps when it was set aside and clears its day in the week plan; a Studio idea is dismissed in Studio.
    mutationFn: (idea: ListIdea) => (idea.studio ? creativeApi.dismissPostIdea(idea.studio.id) : planApi.setAside(idea._id)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: planKeys.all });
      void studioIdeas.refetch();
      toast.success("Set aside. It will not come back on its own.");
    },
    onError: () => toast.error("Couldn't set that idea aside. It is still in your list."),
  });

  const loading = ideas.isPending && !ideas.data;
  const cadence = usePlanCadence();
  // One price, from the api's rate card, shown on the button and again in the box (the same query, so they can never differ).
  const quote = useQuery({ queryKey: planKeys.quote, queryFn: planApi.quote, staleTime: 60_000, retry: false });
  const weekPriceLabel = quote.data ? ` · ${quote.data.peaks} Peaks` : "";

  return (
    <PageShell width="wide">
      <PageHeader
        title="Plan"
        description={`Post ideas for this week's goal. ${cadence}, and on the same day when something big happens.`}
        actions={
          <>
            <Button ref={addRef} type="button" variant="outline" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
              Add an idea <span className="font-normal opacity-75">· free</span>
            </Button>
            <Button asChild variant="outline"><Link href={CONTENT_CREATE}>New post</Link></Button>
            <Button ref={weekRef} type="button" aria-expanded={weekBox} disabled={!!weekNote} title={weekNote ?? undefined} onClick={() => setWeekBox((v) => !v)}>
              Plan my week{weekPriceLabel}
            </Button>
          </>
        }
      />
      <PlanTabs />

      <PressBox open={adding} onClose={() => setAdding(false)} label="Add an idea" returnFocusTo={addRef}>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (newTitle.trim()) addIdea.mutate(newTitle.trim());
          }}
        >
          <Input aria-label="Your idea" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="What's the idea?" className="min-w-64 flex-1" />
          <Button type="submit" disabled={!newTitle.trim() || addIdea.isPending}>Add</Button>
          <Button type="button" variant="ghost" onClick={() => { setAdding(false); setNewTitle(""); }}>Cancel</Button>
        </form>
      </PressBox>

      <PlanMyWeekBox open={weekBox} onClose={() => setWeekBox(false)} weekNote={weekNote} week={week.data} quote={quote} returnFocusTo={weekRef} />

      <Toolbar
        chips={[
          { key: "all", label: "All", count: counts.all },
          { key: "goal", label: "Fits this week's goal", count: counts.goal },
          { key: "questions", label: "Customer questions", count: counts.questions },
          { key: "yours", label: "Your ideas", count: counts.yours },
        ]}
        value={filter}
        onChange={setFilter}
        search={{ value: q, onChange: setQ, placeholder: "Search ideas" }}
      />

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-2.5">
          {studio.allowed && studioIdeas.isError ? <ErrorState what="your Studio ideas" onRetry={() => void studioIdeas.refetch()} /> : null}
          {loading ? (
            <LoadingState shape="list" label="Loading your ideas" />
          ) : ideas.isError ? (
            <ErrorState what="your ideas" onRetry={() => void ideas.refetch()} />
          ) : shown.length === 0 ? (
            <EmptyState
              title={rows.length === 0 ? "No ideas yet" : "Nothing matches"}
              text={rows.length === 0 ? `${cadence}. Add one of your own, or plan your week to get some now.` : "Try another filter or clear the search."}
            />
          ) : (
            shown.map((idea) => <IdeaRow key={idea._id} idea={idea} busy={setAside.isPending && setAside.variables?._id === idea._id} onSetAside={() => setAside.mutate(idea)} />)
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3.5">
          <ThisWeek week={week} weekNote={weekNote} onOpenBox={() => setWeekBox(true)} />
          <ComingUp orgId={org?._id} businessId={business?._id} />
          <WhereIdeasComeFrom />
          <NotSuggested />
        </div>
      </div>
    </PageShell>
  );
}

function Card({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby={id}>
      <div className="flex items-baseline gap-2">
        <h2 id={id} className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        {aside ? <span className="ml-auto text-sm text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function IdeaRow({ idea, busy, onSetAside }: { idea: ListIdea; busy: boolean; onSetAside: () => void }) {
  const createHref = idea.studio ? `${CONTENT_CREATE}?text=${encodeURIComponent(idea.studio.seed)}&label=${encodeURIComponent(idea.title)}&idea=${encodeURIComponent(idea._id)}` : "";
  return (
    <article className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3" aria-label={idea.title}>
      <div className="flex items-center gap-2">
        <StatusPill tone="med">{originLabel(idea)}</StatusPill>
        {idea.createdAt ? <span className="ml-auto text-micro text-muted-foreground">added {formatRelative(idea.createdAt)}</span> : null}
      </div>
      <b className="font-medium">{idea.title}</b>
      {idea.reasonLine ?? idea.description ? <p className="text-sm text-muted-foreground">{idea.reasonLine ?? idea.description}</p> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {idea.studio ? (
          <>
            <Button asChild size="sm"><Link href={createHref}>Write it <span className="font-normal opacity-75">· free</span></Link></Button>
            {idea.studio.id ? <Button asChild size="sm" variant="outline"><Link href={briefHref(idea.studio.id)}>Make previews</Link></Button> : null}
          </>
        ) : (
          <Button asChild size="sm">
            <Link href={`/dashboard/strategist/${idea._id}`}>Draft it<ActionCostShort action="contentDraft" prefix=" · " /></Link>
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={onSetAside}>Not now</Button>
      </div>
    </article>
  );
}

const COUNTS = [3, 5, 7] as const;

function PlanMyWeekBox({ open, onClose, weekNote, week, quote, returnFocusTo }: { open: boolean; onClose: () => void; weekNote: string | null; week: PlanWeek | undefined; quote: { data?: { peaks: number }; isError: boolean }; returnFocusTo: React.RefObject<HTMLElement | null> }) {
  const qc = useQueryClient();
  const [goal, setGoal] = useState<WeekGoal | "">("");
  const [count, setCount] = useState<3 | 5 | 7 | 0>(0);
  const chosenGoal = goal || week?.goal || "";
  const chosenCount = count || week?.postCount || 0;
  const run = useMutation({
    // the price on screen is the price accepted: the api refuses it (409 PRICE_CHANGED) if the rate card moved
    mutationFn: () => planApi.planWeek({ goal: chosenGoal as WeekGoal, postCount: chosenCount as 3 | 5 | 7, ...(quote.data ? { acceptedPricePeaks: quote.data.peaks } : {}) }, newActionKey()),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: planKeys.all });
      toast.success(res.newIdeaIds.length ? `Week planned. ${res.newIdeaIds.length} new ${res.newIdeaIds.length === 1 ? "idea" : "ideas"} for empty days.` : "Week planned from your ideas.");
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === "PRICE_CHANGED") {
        void qc.invalidateQueries({ queryKey: planKeys.quote });
        const d = e.details as { pricePeaks?: unknown; peaks?: unknown } | undefined;
        const now = typeof d?.pricePeaks === "number" ? d.pricePeaks : typeof d?.peaks === "number" ? d.peaks : null;
        toast.error(now !== null ? `The price changed to ${now} Peaks. Check it and plan again. No Peaks were used.` : "The price changed. Check the new price and plan again. No Peaks were used.");
        return;
      }
      toast.error(e instanceof ApiError && e.message ? e.message : "Couldn't plan your week. No Peaks were used.");
    },
  });
  return (
    <PressBox open={open} onClose={onClose} label="Plan my week" returnFocusTo={returnFocusTo}>
      <h2 className="font-display text-[0.9375rem] font-semibold">Plan my week</h2>
      <div className="flex flex-col gap-1.5">
        <span id="plan-goal-label" className="text-sm font-medium">What should this week&apos;s posts do?</span>
        <ToggleGroup type="single" variant="outline" aria-labelledby="plan-goal-label" value={chosenGoal} onValueChange={(v) => v && setGoal(v as WeekGoal)} className="flex-wrap">
          {(Object.keys(GOAL_LABEL) as WeekGoal[]).map((g) => <ToggleGroupItem key={g} value={g}>{GOAL_LABEL[g]}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <div className="flex flex-col gap-1.5">
        <span id="plan-count-label" className="text-sm font-medium">How many posts?</span>
        <ToggleGroup type="single" variant="outline" aria-labelledby="plan-count-label" value={chosenCount ? String(chosenCount) : ""} onValueChange={(v) => v && setCount(Number(v) as 3 | 5 | 7)}>
          {COUNTS.map((n) => <ToggleGroupItem key={n} value={String(n)}>{n}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <p className="text-sm text-muted-foreground">Peakhour uses your ideas first and makes new ones only for empty days. Each post gets a day and a channel in Calendar. Nothing is written or posted.</p>
      {quote.isError ? <p role="alert" className="text-sm text-destructive">Couldn&apos;t get the price, so the week can&apos;t be planned yet. Try again in a moment.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={!!weekNote || !chosenGoal || !chosenCount || !quote.data || run.isPending} title={weekNote ?? undefined} onClick={() => run.mutate()}>
          {run.isPending ? "Planning…" : <>Plan my week{quote.data ? ` · ${quote.data.peaks} Peaks` : ""}</>}
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
      {week && !week.weeklyPlanOn ? (
        <p className="text-sm text-muted-foreground">
          Want this every week? <Link className="underline" href="/dashboard/settings/autonomy">Turn on the weekly plan</Link>{week.weeklyPrice.peaks != null ? ` · ${week.weeklyPrice.peaks} Peaks a week` : ""}
        </p>
      ) : null}
    </PressBox>
  );
}

function ThisWeek({ week, weekNote, onOpenBox }: { week: ReturnType<typeof useQuery<PlanWeek>>; weekNote: string | null; onOpenBox: () => void }) {
  const w = week.data;
  return (
    <Card
      id="plan-week"
      title="This week"
      aside={
        w ? (
          <>
            {w.goal ? <>Goal: {GOAL_SHORT[w.goal]} · </> : <>No goal yet · </>}
            <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={!!weekNote} title={weekNote ?? undefined} onClick={onOpenBox}>Change</button>
          </>
        ) : undefined
      }
    >
      {week.isError ? (
        <ErrorState what="this week" onRetry={() => void week.refetch()} />
      ) : !w ? (
        <LoadingState shape="list" label="Loading this week" />
      ) : (
        <>
          <ul className="divide-y">
            {w.days.map((d) =>
              d.items.length === 0 ? (
                <li key={d.date} className="flex items-center gap-2 py-2 text-sm">
                  <b className="w-9 font-medium">{dayName(d.date)}</b>
                  <span className="min-w-0 flex-1 text-muted-foreground">Nothing yet</span>
                  <Button size="sm" variant="outline" disabled={!!weekNote} title={weekNote ?? undefined} onClick={onOpenBox}>Fill it</Button>
                </li>
              ) : (
                d.items.map((it) => (
                  <li key={`${d.date}-${it.kind}-${it.id}`} className="flex items-center gap-2 py-2 text-sm">
                    <b className="w-9 font-medium">{dayName(d.date)}</b>
                    <Link href={it.href} className="min-w-0 flex-1 truncate hover:underline">
                      {it.title}
                      {it.channels.length ? <span className="text-muted-foreground"> · {it.channels.join(", ")}</span> : null}
                    </Link>
                    <StatusPill tone={it.stage === "scheduled" || it.stage === "posted" ? "ok" : it.stage === "waiting_ok" ? "high" : "med"}>{STAGE_WORD[it.stage]}</StatusPill>
                  </li>
                ))
              ),
            )}
          </ul>
          <p className="text-micro text-muted-foreground">The same posts as in <Link className="underline" href={CONTENT_CALENDAR}>Calendar</Link>. Change one, it changes everywhere.</p>
        </>
      )}
    </Card>
  );
}

function ComingUp({ orgId, businessId }: { orgId?: string; businessId?: string }) {
  const orgQuery = useQuery({
    queryKey: dashboardOrgKey(orgId, businessId),
    queryFn: () => api.get<OrgWithTaxonomy>("/v1/dashboard/org"),
    enabled: !!orgId && !!businessId,
    staleTime: 60_000,
  });
  // The same counts as the Holidays page. A failed read says so on the row; it is never shown as "no idea yet".
  const ideaStats = useQuery({ queryKey: planKeys.holidays, queryFn: planApi.holidays, enabled: !!orgId && !!businessId, staleTime: 30_000, retry: false });
  const upcoming = useMemo(() => comingUp(orgQuery.data?.taxonomy?.seasonalEvents ?? [], new Date()), [orgQuery.data]);
  return (
    <Card id="plan-coming" title="Coming up" aside={<>next 60 days · <Link className="underline" href="/dashboard/content/plan/holidays">All dates</Link></>}>
      {orgQuery.isError ? (
        <ErrorState what="your holidays" onRetry={() => void orgQuery.refetch()} />
      ) : orgQuery.isPending ? (
        <LoadingState shape="list" />
      ) : upcoming.length === 0 ? (
        <p className="text-sm text-muted-foreground">No holiday or event in the next 60 days.</p>
      ) : (
        <>
        <ul className="divide-y">
          {upcoming.map((u) => (
            <li key={u.key} className="py-2 text-sm">
              <b className="font-medium">{u.name}</b>
              <span className="block text-muted-foreground">{[u.when, ideaStats.isPending ? null : comingUpIdeaWord(holidayIdeasOf(ideaStats.data, ideaStats.isError, u.key), holidayMakesIdeas(ideaStats.data, u.key, u.canGetIdeas))].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
          {ideaStats.isError ? (
            <p className="flex items-center gap-2 pt-1 text-micro text-muted-foreground">
              Couldn&apos;t load the idea counts.
              <Button size="sm" variant="outline" onClick={() => void ideaStats.refetch()}>Try again</Button>
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}

const INPUT_NAME = { customer_questions: "Customer questions", goal_and_growth: "Your goal and Growth campaigns", news_and_trends: "News and search trends", posts_and_store: "Past posts and your store" } as const;

function WhereIdeasComeFrom() {
  const inputs = useQuery({ queryKey: planKeys.inputs, queryFn: planApi.inputs, staleTime: 60_000, retry: false });
  const d = inputs.data;
  const write = useAutoWrite();
  const cadenceText = ideasCadence(d?.cadence.weeklyPlanOn, write.data?.weeklyPlan?.weekday);
  return (
    <Card id="plan-inputs" title="Where ideas come from">
      {inputs.isError ? (
        <ErrorState what="where ideas come from" onRetry={() => void inputs.refetch()} />
      ) : !d ? (
        <LoadingState shape="list" />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {/* new ideas come on a Monday in the business's own time, so the day is stated, never worked out in the viewer's zone */}
            {cadenceText}. 
            {d.cadence.signalIdeasThisWeek} of {d.cadence.signalIdeasMax} same-day ideas used this week.
          </p>
          <ul className="divide-y">
            {d.inputs.map((i) => (
              <li key={i.key} className="py-2 text-sm"><b className="font-medium">{INPUT_NAME[i.key] ?? i.key}</b><span className="block text-muted-foreground">{i.detail}</span></li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function NotSuggested() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [showAside, setShowAside] = useState(false);
  const skipped = useQuery({ queryKey: planKeys.skipped, queryFn: planApi.skipped, staleTime: 60_000, retry: false });
  const aside = useQuery({
    queryKey: planKeys.setAside,
    queryFn: planApi.setAsideIdeas,
    enabled: showAside,
    retry: false,
  });
  const bringNote = useRoleNote("edit", "bring an idea back");
  const bringBack = useMutation({
    mutationFn: (idea: PlanIdeaRow) => api.patch(`/v1/content/ideas/${idea._id}/status`, { status: "brainstorm" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: planKeys.all }),
    onError: () => toast.error("Couldn't bring that idea back."),
  });
  const d = skipped.data;
  return (
    <Card id="plan-skipped" title="Not suggested again" aside={skipped.isError ? "?" : d ? `${d.items.length} this week` : undefined}>
      {skipped.isError ? (
        <ErrorState what="the ideas left out" onRetry={() => void skipped.refetch()} />
      ) : !d ? (
        <LoadingState shape="list" />
      ) : (
        <>
          <Button size="sm" variant="ghost" className="self-start" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? "Hide" : "Show"} what was left out
          </Button>
          {open ? (
            d.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing was left out this week.</p>
            ) : (
              <ul className="divide-y">
                {d.items.map((s, n) => (
                  <li key={`${s.title}-${n}`} className="py-2 text-sm">
                    <b className="font-medium">{s.title}</b>
                    <span className="block text-muted-foreground">{skipReason(s.reason)}{s.matchTitle ? `: ${s.matchTitle}` : ""}</span>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {d.setAsideCount > 0 ? (
            <Button size="sm" variant="ghost" className="self-start" aria-expanded={showAside} onClick={() => setShowAside((v) => !v)}>
              {showAside ? "Hide set-aside ideas" : "Show set-aside ideas"} <span className="text-muted-foreground">{d.setAsideCount}</span>
            </Button>
          ) : null}
          {showAside ? (
            aside.isError ? (
              <ErrorState what="the set-aside ideas" onRetry={() => void aside.refetch()} />
            ) : (
              <ul className="divide-y">
                {(aside.data ?? []).map((i) => (
                  <li key={i._id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <Button size="sm" variant="outline" disabled={bringBack.isPending || !!bringNote} title={bringNote ?? undefined} onClick={() => bringBack.mutate(i)}>Bring back</Button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </>
      )}
    </Card>
  );
}
