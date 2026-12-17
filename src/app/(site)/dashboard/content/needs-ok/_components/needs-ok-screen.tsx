"use client";

import { RoleFence } from "@/components/role-fence";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { AutoWriteCard } from "@/components/content/auto-write-card";
import { formatDateLabel, formatRelative } from "@/lib/scheduler/format";
import { channelName } from "@/lib/channel-catalogue";
import { useUrlParam } from "@/hooks/use-url-param";
import { fetchNeedsOkPage, useNeedsOk, type NeedsOkItem } from "@/hooks/use-needs-ok";
import { allRows, badgeOf, chipCounts, decidedIn, visibleRows, type NeedsOkFilter } from "@/lib/content-needs-ok";
import { CONTENT_CREATE } from "@/lib/content-nav";
import { RepurposedReview } from "../../repurposed/[id]/_components/repurposed-review";
import { ApproveNewsSheet } from "../../plan/news/components/approve-news-sheet";
import type { NewsIdea } from "../../plan/news/types";

/** Where "New post" goes: the Create page. */
export const POST_SOMETHING_HREF = CONTENT_CREATE;

/**
 * The day an automatic draft expires, on the VIEWER's own calendar (their browser's time zone), as `Mon, 1 Jun`. An automatic draft nobody approves is closed on
 * the api's schedule and never posted; this is the day the merchant can still act.
 */
export function expiresOn(iso: string): string | null {
  const d = new Date(iso);
  // an unreadable time is no deadline at all: the row says nothing rather than "soon"
  if (Number.isNaN(d.getTime())) return null;
  return formatDateLabel(d, Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** "Peakhour wrote this from your weekly plan": the api's label, then its reason. A reason that is empty leaves just the label. */
export function autoWriteText(a: { label: string; reason: string }): string {
  const reason = a.reason.trim();
  return reason ? `${a.label} from ${reason}` : a.label;
}

const CHIPS: { key: NeedsOkFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "drafts", label: "Drafts" },
  { key: "reuse", label: "Reuse sets" },
  { key: "news", label: "News drafts" },
];

/**
 * Content > Needs your OK (template T2): the one list of content waiting for a person, a list beside the detail.
 * Reuse sets are reviewed in the detail itself (Approve or Not now, behind a confirm); news drafts open their approve-and-schedule sheet;
 * every other kind opens the screen that approves it today, and a kind decided in another pillar says so ("Decided in Studio, not here").
 * A group the api could not read is named, never dropped.
 */
export function NeedsOkScreen() {
  const query = useNeedsOk();
  const [filter, setFilter] = useUrlParam("filter", "all");
  const [q, setQ] = useState("");
  const [more, setMore] = useState<NeedsOkItem[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  const groups = query.data?.sources;
  const rows = useMemo(() => (groups ? allRows(groups, more) : []), [groups, more]);
  const active: NeedsOkFilter = CHIPS.some((c) => c.key === filter) ? (filter as NeedsOkFilter) : "all";
  const shown = useMemo(() => visibleRows(rows, active, q), [rows, active, q]);

  if (query.isLoading) return <LoadingState shape="split" label="Loading what is waiting for your OK" />;
  if (query.isError || !groups) return <ErrorState what="what is waiting for your OK" onRetry={() => void query.refetch()} />;

  const counts = chipCounts(groups);
  const unreadable = groups.filter((g) => g.failed);
  const loadedOf = (source: string, base: number) => base + more.filter((m) => m.source === source).length;
  const remaining = groups.filter((g) => !g.failed && g.count > loadedOf(g.source, g.items.length));
  const nothing = groups.every((g) => g.count === 0);

  async function showMore() {
    const g = remaining[0];
    if (!g) return;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const next = await fetchNeedsOkPage(g.source, loadedOf(g.source, g.items.length));
      const page = next.sources.find((s) => s.source === g.source);
      if (!page || page.failed) setMoreFailed(true);
      else setMore((prev) => [...prev, ...page.items]);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      {unreadable.length > 0 && (
        <ErrorState
          what={unreadable.map((g) => g.label.toLowerCase()).join(", ")}
          reason="Those are not counted here."
          onRetry={() => void query.refetch()}
        />
      )}

      {nothing && unreadable.length === 0 ? (
        <EmptyState
          title="Nothing is waiting for your OK"
          text="When Peakhour has a post, page or design ready for you, it shows up here."
          action={<Button asChild size="sm"><Link href={POST_SOMETHING_HREF}>New post</Link></Button>}
        />
      ) : nothing ? null : (
        <>
          <Toolbar
            chips={CHIPS.map((c) => ({ key: c.key, label: c.label, count: counts[c.key] }))}
            value={active}
            onChange={setFilter}
            search={{ value: q, onChange: setQ, placeholder: "Search drafts" }}
          />
          {shown.length === 0 ? (
            <EmptyState title="Nothing matches" text="Try another filter or clear the search." />
          ) : (
            <QueueSplit
              items={shown}
              itemKey={(i) => `${i.source}:${i.id}`}
              listLabel="Waiting for your OK"
              renderItem={(i) => <Row item={i} />}
              renderDetail={(i) => <Detail key={`${i.source}:${i.id}`} item={i} />}
            />
          )}
          {remaining.length > 0 && (
            <div className="flex items-center gap-3">
              <Button variant="outline" size="sm" onClick={() => void showMore()} disabled={loadingMore}>
                {loadingMore ? "Loading…" : `Show ${Math.min(remaining[0]!.count - loadedOf(remaining[0]!.source, remaining[0]!.items.length), 20)} more ${remaining[0]!.label.toLowerCase()}`}
              </Button>
              {moreFailed && <span className="text-sm text-destructive-on-tint">Couldn&apos;t load more. Try again.</span>}
            </div>
          )}
        </>
      )}

      <section aria-label="Automatic writing" className="mt-2">
        <AutoWriteCard />
      </section>
    </div>
  );
}

function Row({ item }: { item: NeedsOkItem }) {
  const expires = item.expiresAt ? expiresOn(item.expiresAt) : null;
  return (
    <>
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-micro font-semibold">{badgeOf(item.source)}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-medium">{item.title}</span>
          {expires ? <span className="ml-auto shrink-0 text-micro text-muted-foreground">expires {expires}</span> : null}
        </span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{item.why}</span>
      </span>
    </>
  );
}

function Detail({ item }: { item: NeedsOkItem }) {
  const expires = item.expiresAt ? expiresOn(item.expiresAt) : null;
  const elsewhere = decidedIn(item.source);
  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-label={item.title}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">{item.title}</h2>
        {expires ? <span className="ml-auto"><StatusPill tone="high">Expires {expires}</StatusPill></span> : null}
      </div>
      <p className="text-sm text-muted-foreground">{item.why}</p>
      {item.autoWrite ? <p className="text-sm text-muted-foreground" data-testid="needs-ok-auto-write">{autoWriteText(item.autoWrite)}</p> : null}
      <p className="text-micro text-muted-foreground">
        {item.createdAt ? `Made ${formatRelative(item.createdAt)}` : null}
        {item.createdAt && item.channel ? " · " : null}
        {item.channel ? channelName(item.channel) : null}
      </p>
      {item.source === "repurposed" ? (
        <RepurposedReview id={item.id} embedded />
      ) : item.source === "news" ? (
        <NewsApprove id={item.id} href={item.href} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant={elsewhere ? "outline" : "default"}>
            <Link href={item.href}>{elsewhere ? `Open in ${elsewhere}` : item.holdsWork ? "Review" : "Open"}</Link>
          </Button>
          {elsewhere ? <span className="text-sm text-muted-foreground">Decided in {elsewhere}, not here.</span> : null}
        </div>
      )}
    </section>
  );
}

/** A news draft: Approve opens the schedule sheet (the one place that approves it), after the draft is read. */
function NewsApprove({ id, href }: { id: string; href: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const idea = useQuery({ queryKey: ["needs-ok-news", id], queryFn: () => api.get<NewsIdea>(`/v1/content/ideas/${id}`), staleTime: 30_000, retry: false });
  if (idea.isPending) return <LoadingState shape="form" label="Loading the news draft" />;
  if (idea.isError) return <ErrorState what="this news draft" onRetry={() => void idea.refetch()} />;
  const preview = idea.data.content?.plainText ?? idea.data.description ?? "";
  return (
    <div className="flex flex-col gap-3">
      {preview ? <p className="line-clamp-6 whitespace-pre-wrap rounded-md border bg-background p-3 text-sm">{preview}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <RoleFence needs="edit" what="approve or schedule content"><Button onClick={() => setOpen(true)}>Approve</Button></RoleFence>
        <Button asChild variant="ghost"><Link href={href}>See the sources</Link></Button>
      </div>
      <ApproveNewsSheet
        idea={open ? idea.data : null}
        open={open}
        onOpenChange={setOpen}
        onApproved={() => {
          setOpen(false);
          void qc.invalidateQueries({ queryKey: ["needs-ok"] });
          void qc.invalidateQueries({ queryKey: ["pipeline-ideas"] }); // the approved idea moves on in Plan too
        }}
      />
    </div>
  );
}
