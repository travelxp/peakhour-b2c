"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Toolbar } from "@/components/console/toolbar";
import { deleteIdea, setIdeaStarred } from "@/lib/api/content";
import { CONTENT_CALENDAR } from "@/lib/content-nav";
import { formatRelative } from "@/lib/scheduler/format";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { useUrlParam } from "@/hooks/use-url-param";
import { STAGE_LABEL, planApi, planKeys, type PlanRecord, type PlanStage } from "../_lib/plan-api";
import { usePlanCadence } from "../_lib/use-plan-cadence";
import { backBanner, type BoardFilter } from "../_lib/board-view";
import { GetIdeasBox } from "../_components/get-ideas-box";
import { PlanTabs } from "../_components/plan-tabs";

import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * Content > Plan > By stage: the same records as Ideas, by how far the work has got. Cards move by themselves as the work moves (the api derives the stage
 * from the real draft, OK and Calendar slot); nobody drags a card forward. The ⋯ menu holds the rare moves and opens only when pressed.
 */
const FILTERS: BoardFilter[] = ["all", "mine", "kept", "stuck"];
const SHOWN_COLUMNS: PlanStage[] = ["idea", "outline_ready", "being_written", "waiting_ok", "scheduled"];
const ACTION: Record<PlanStage, string> = { idea: "Draft it", outline_ready: "Write it", being_written: "Continue", waiting_ok: "Review", scheduled: "See in Calendar", posted: "See how it did" };

export default function PlanByStagePage() {
  const qc = useQueryClient();
  const [filterParam, setFilter] = useUrlParam("filter", "all");
  const [q, setQ] = useState("");
  const [ideasBox, setIdeasBox] = useState(false);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [banner, setBanner] = useState<{ text: string; calendar?: boolean } | null>(null);
  const [deleting, setDeleting] = useState<PlanRecord | null>(null);
  const ideasRef = useRef<HTMLButtonElement>(null);
  const ideasNote = useRoleNote("edit", "get ideas");
  const cadence = usePlanCadence();
  const filter: BoardFilter = (FILTERS as string[]).includes(filterParam) ? (filterParam as BoardFilter) : "all";

  // Kept, Stuck over 5 days and the search run on the api over every record, so a match past the first 20 in a column is never hidden.
  const deferredQ = useDeferredValue(q);
  const bf = { kept: filter === "kept", stuck: filter === "stuck", q: deferredQ, ...(filter === "mine" ? { mine: true } : {}) };
  const board = useQuery({ queryKey: planKeys.board(bf), queryFn: async () => ({ ...(await planApi.board(bf)), forFilter: filter }), staleTime: 15_000, retry: false, placeholderData: keepPreviousData });
  // A search keeps the last answer on screen while it loads; a new Everyone's/Mine/Kept/Stuck must not show another list's cards under its chip.
  const switching = board.isPlaceholderData && board.data?.forFilter !== filter;
  const searching = deferredQ.trim().length > 0;
  const mine = filter === "mine";
  const refresh = () => void qc.invalidateQueries({ queryKey: planKeys.all });

  const back = useMutation({
    mutationFn: (r: PlanRecord) => planApi.backToIdeas(r.kind, r.id),
    onSuccess: () => { setBanner(null); refresh(); toast.success("Moved back to Ideas. The draft is kept."); },
    onError: (err) => {
      const b = backBanner(err);
      if (b) setBanner(b);
      else toast.error("Couldn't move that back. Nothing changed.");
    },
  });
  const keep = useMutation({
    mutationFn: (r: PlanRecord) => setIdeaStarred(r.id, !r.starred),
    onSuccess: refresh,
    onError: () => toast.error("Couldn't update Keep."),
  });
  const notNow = useMutation({
    mutationFn: (r: PlanRecord) => planApi.setAside(r.id),
    onSuccess: () => { refresh(); toast.success("Set aside. It will not come back on its own."); },
    onError: () => toast.error("Couldn't set that aside."),
  });
  const del = useMutation({
    mutationFn: (r: PlanRecord) => deleteIdea(r.id),
    onSuccess: () => { setDeleting(null); refresh(); toast.success("Deleted."); },
    onError: () => { setDeleting(null); toast.error("Couldn't delete that. It is still on the board."); },
  });

  const columns = useMemo(
    () => (board.data?.columns ?? []).filter((c) => SHOWN_COLUMNS.includes(c.stage)).map((c) => ({ ...c, shown: c.items })),
    [board.data],
  );
  const postedCol = board.data?.columns.find((c) => c.stage === "posted");
  const postedCount = postedCol?.count ?? 0;
  const postedLabel = `${postedCount}${postedCol?.countIsFloor ? "+" : ""}`;
  const total = board.data?.columns.reduce((n, c) => n + c.count, 0) ?? 0;
  const ideaCount = board.data?.columns.find((c) => c.stage === "idea")?.count;

  return (
    <PageShell width="full">
      <PageHeader
        title="Plan"
        description="Every idea and post by how far along it is."
        actions={
          <Button ref={ideasRef} type="button" aria-expanded={ideasBox} disabled={!!ideasNote || ideasBusy} title={ideasNote ?? undefined} onClick={() => setIdeasBox((v) => !v)}>
            Get ideas
          </Button>
        }
      />
      <PlanTabs />
      <GetIdeasBox open={ideasBox} onClose={() => setIdeasBox(false)} onBusy={setIdeasBusy} label="Get ideas" returnFocusTo={ideasRef} />

      {banner ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">{banner.text}</span>
          {banner.calendar ? <Button asChild size="sm" variant="outline"><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button> : null}
          <Button size="sm" variant="ghost" onClick={() => setBanner(null)}>Dismiss</Button>
        </div>
      ) : null}

      <Toolbar
        chips={[{ key: "all", label: "Everyone's" }, { key: "mine", label: "Mine" }, { key: "kept", label: "★ Kept" }, { key: "stuck", label: "Stuck over 5 days" }]}
        value={filter}
        onChange={setFilter}
        search={{ value: q, onChange: setQ, placeholder: "Search by title" }}
      />
      <p className="text-sm text-muted-foreground">Cards move by themselves as the work moves.</p>

      {(board.isPending && !board.data) || switching ? (
        <LoadingState shape="split" label="Loading your ideas" />
      ) : board.isError || (mine && board.data && !board.isPlaceholderData && board.data.mine !== true) ? (
        <ErrorState what={mine ? "your cards" : "your ideas"} reason="Nothing is lost." onRetry={() => void board.refetch()} />
      ) : total === 0 && mine && !searching ? (
        <EmptyState title="Nothing of yours here yet." text="Ideas you made show here, and posts you sent for an OK." />
      ) : total === 0 && (filter !== "all" || searching) ? (
        <EmptyState title="Nothing matches" text="Try another filter or clear the search." />
      ) : total === 0 ? (
        <EmptyState title="No ideas yet" text={`${cadence}. Ask Peakhour for the first batch, or add one of your own.`} action={<Button disabled={!!ideasNote} title={ideasNote ?? undefined} onClick={() => setIdeasBox(true)}>Get ideas</Button>} />
      ) : (
        <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {columns.map((col) => (
            <section key={col.stage} aria-labelledby={`col-${col.stage}`} className="flex min-w-0 flex-col gap-2 rounded-xl bg-muted/40 p-3">
              <h2 id={`col-${col.stage}`} className="text-sm font-semibold">
                {STAGE_LABEL[col.stage]} <span className="font-normal text-muted-foreground">{col.count}</span>
              </h2>
              {col.shown.length === 0 ? <p className="text-sm text-muted-foreground">{col.count === 0 ? "Nothing here." : "Nothing matches."}</p> : null}
              {col.shown.map((r) => (
                <Card
                  key={r.key}
                  record={r}
                  busy={back.isPending || keep.isPending || notNow.isPending}
                  onBack={() => back.mutate(r)}
                  onKeep={() => keep.mutate(r)}
                  onNotNow={() => notNow.mutate(r)}
                  onDelete={() => setDeleting(r)}
                />
              ))}
              {mine ? (
                col.count > col.items.length ? <p className="text-sm text-muted-foreground">Showing {col.items.length} of {col.count}</p> : null
              ) : col.count > col.items.length ? (
                <Button asChild size="sm" variant="ghost" className="self-start">
                  <Link href={col.stage === "idea" ? "/dashboard/content/plan" : CONTENT_CALENDAR}>See all {col.count}{col.stage === "idea" ? " in Ideas" : ""}</Link>
                </Button>
              ) : col.stage === "idea" && ideaCount ? (
                <Button asChild size="sm" variant="ghost" className="self-start"><Link href="/dashboard/content/plan">See all {ideaCount} in Ideas</Link></Button>
              ) : null}
            </section>
          ))}
        </div>
      )}
      {board.data && !switching && postedCount > 0 ? (
        <p className="text-sm text-muted-foreground">{mine ? `${postedLabel} of yours went out. ` : `${postedLabel} went out. `}<Link className="underline" href="/dashboard/content/results">See how they did</Link></p>
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleting?.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>The idea and its draft leave your list, and Peakhour learns you did not want it. To keep it for later, choose Not now.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={del.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={del.isPending} onClick={(e) => { e.preventDefault(); if (deleting) del.mutate(deleting); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
}

function Card({ record: r, busy, onBack, onKeep, onNotNow, onDelete }: { record: PlanRecord; busy: boolean; onBack: () => void; onKeep: () => void; onNotNow: () => void; onDelete: () => void }) {
  const isIdea = r.kind === "idea";
  const canBack = isIdea && r.stage !== "idea" && !r.approved && r.stage !== "posted";
  // Not now and Delete are for an idea that has not been written or approved: never on a card that is waiting, going out or approved
  const notStarted = isIdea && !r.approved && (r.stage === "idea" || r.stage === "outline_ready");
  const meta = [r.channels.join(", "), r.expiresAt ? `expires ${formatInBusinessZone(r.expiresAt, "en-GB", { weekday: "short" })}` : ""].filter(Boolean).join(" · ");
  return (
    <article aria-label={r.title} className="flex flex-col gap-1 rounded-lg border bg-card px-3 py-2.5">
      <div className="flex items-start gap-1">
        <b className="min-w-0 flex-1 text-sm font-medium">{r.starred ? <span aria-label="Kept">★ </span> : null}{r.title}</b>
        {isIdea ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="-mr-1 size-7" aria-label={`More for ${r.title}`}><MoreHorizontal className="size-4" aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canBack ? <DropdownMenuItem disabled={busy} onSelect={onBack}>Back to Ideas <span className="ml-2 text-micro text-muted-foreground">the draft is kept</span></DropdownMenuItem> : null}
              <DropdownMenuItem disabled={busy} onSelect={onKeep}>{r.starred ? "Stop keeping" : "★ Keep"}</DropdownMenuItem>
              {notStarted && r.stage === "idea" ? <DropdownMenuItem disabled={busy} onSelect={onNotNow}>Not now</DropdownMenuItem> : null}
              {notStarted ? <DropdownMenuSeparator /> : null}
              {notStarted ? <DropdownMenuItem disabled={busy || !!r.starred} className="text-destructive focus:text-destructive" onSelect={onDelete}>Delete…</DropdownMenuItem> : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {meta ? <span className="text-micro text-muted-foreground">{meta}</span> : null}
      {r.problem === "failed" ? <span className="text-micro font-medium text-destructive">Did not post. Open Calendar to fix it.</span> : null}
      {r.movedAt && r.movedBy === "auto" && r.stage !== "idea" ? <span className="text-micro text-muted-foreground">Moved here by itself · {formatRelative(r.movedAt)}</span> : null}
      <Link href={isIdea && (r.stage === "idea" || r.stage === "outline_ready") ? `/dashboard/strategist/${r.id}` : r.href} className="self-start pt-0.5 text-sm font-medium underline-offset-2 hover:underline">{ACTION[r.stage]}</Link>
    </article>
  );
}
