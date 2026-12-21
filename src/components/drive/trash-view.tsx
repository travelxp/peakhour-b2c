"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, LoadingState } from "@/components/console";
import { getDriveSummary, listMedia, restoreMedia, type MediaItem } from "@/lib/api/media";
import { canChangeFile } from "@/lib/drive/files-state";
import { invalidateDrive } from "@/lib/drive/invalidate";
import { restoreFailure, trashLeft, trashMeta, trashSummaryLine, type RestoreFailure } from "@/lib/drive/tab-copy";
import { useDebounced } from "@/hooks/use-debounced";

/**
 * Trash (Drive tabs). Files stay 30 days, do not count against the storage, and come back until the last day. The ones about to go come first
 * ("Going soon", three days or fewer): the list is read soonest-to-go first, so a file on its last day is never at the bottom. A shared file
 * comes back only through an admin: the others are told so, and the api would answer 403.
 *
 * There is NO "Empty trash": it is not possible today, and files here cost nothing, so the page does not offer it.
 */

export function TrashRow({
  item,
  now,
  canRestore,
  restoring,
  failure,
  onRestore,
}: {
  item: MediaItem;
  now: Date;
  canRestore: boolean;
  restoring: boolean;
  failure: RestoreFailure | undefined;
  onRestore: () => void;
}) {
  const left = trashLeft(item, now);
  return (
    <li className="flex flex-col gap-1.5 border-b px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="truncate text-[15px] font-medium">{item.name}</div>
          <div className="mt-0.5 text-[13px] text-muted-foreground">{trashMeta(item)}</div>
        </div>
        <div className="flex items-center gap-3">
          <span className={left.soon ? "text-sm font-medium text-foreground" : "text-sm text-muted-foreground"}>{left.text}</span>
          {canRestore ? (
            <Button type="button" variant="outline" size="sm" disabled={restoring} onClick={onRestore} aria-label={`Bring back ${item.name}`}>
              {restoring ? "Bringing back…" : "Bring back"}
            </Button>
          ) : (
            <span className="max-w-40 text-xs text-muted-foreground">{item.shared ? "An admin can bring it back" : "Ask an editor"}</span>
          )}
        </div>
      </div>
      {failure && (
        <p role="alert" className="text-sm text-destructive-on-tint">
          {failure.text}{" "}
          {failure.kind === "space" && (
            <Link href="/dashboard/drive?tab=storage" className="underline underline-offset-2">
              See storage
            </Link>
          )}
          {failure.kind === "version" && (
            <Link href="/dashboard/drive" className="underline underline-offset-2">
              Open Files
            </Link>
          )}
        </p>
      )}
    </li>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border bg-card">
      <div className="flex items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

/** The two lists, from items already read soonest-to-go first. */
export function TrashList({
  items,
  now,
  canRestore,
  restoringId,
  failures,
  onRestore,
}: {
  items: MediaItem[];
  now: Date;
  canRestore: (item: MediaItem) => boolean;
  restoringId: string | null;
  failures: Record<string, RestoreFailure>;
  onRestore: (id: string) => void;
}) {
  const soon = items.filter((i) => trashLeft(i, now).soon);
  const rest = items.filter((i) => !trashLeft(i, now).soon);
  const row = (it: MediaItem) => <TrashRow key={it.id} item={it} now={now} canRestore={canRestore(it)} restoring={restoringId === it.id} failure={failures[it.id]} onRestore={() => onRestore(it.id)} />;
  return (
    <div className="flex flex-col gap-3.5">
      {soon.length > 0 && (
        <Group title="Going soon" note={`${soon.length} ${soon.length === 1 ? "file leaves" : "files leave"} within 3 days`}>
          {soon.map(row)}
        </Group>
      )}
      {rest.length > 0 && <Group title={soon.length > 0 ? "Everything else" : "In Trash"}>{rest.map(row)}</Group>}
    </div>
  );
}

/**
 * The Trash list for one search. `keepPreviousData` keeps the last answer on screen while a new search loads, so the page never drops back to its loading
 * state: the search box stays mounted and keeps the focus while someone types.
 */
export function trashQueryOptions(search: string) {
  return infiniteQueryOptions({
    queryKey: ["drive", "trash", search],
    queryFn: ({ pageParam }) => listMedia({ status: "deleted", sort: "expiring", page: pageParam, limit: 40, ...(search ? { q: search } : {}) }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta.hasMore ? last.meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

export function TrashView({ abilities }: { abilities: { canEdit: boolean; isAdmin: boolean } }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState("");
  const search = useDebounced(typed, 300).trim();
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [failures, setFailures] = useState<Record<string, RestoreFailure>>({});
  const summary = useQuery({ queryKey: ["drive", "summary"], queryFn: getDriveSummary, staleTime: 30_000 });
  const q = useInfiniteQuery(trashQueryOptions(search));
  const restore = useMutation({
    mutationFn: (item: MediaItem) => {
      setRestoringId(item.id);
      return restoreMedia(item.id);
    },
    onSuccess: (_r, item) => {
      setFailures((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== item.id)));
      toast.success(`${item.name} is back in your files.`, { action: { label: "Open Files", onClick: () => window.location.assign("/dashboard/drive") } });
      invalidateDrive(qc);
    },
    onError: (e, item) => setFailures((f) => ({ ...f, [item.id]: restoreFailure(e) })),
    onSettled: () => setRestoringId(null),
  });

  const now = useMemo(() => new Date(), [q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps -- the clock moves when the list is read again
  if (q.isPending) {
    return q.fetchStatus === "paused" ? <ErrorState what="Trash" reason="You look to be offline. It will load when the connection is back." report={false} /> : <LoadingState shape="list" label="Loading Trash…" />;
  }
  if (q.isError) return <ErrorState what="Trash" reason="Nothing was changed." onRetry={() => void q.refetch()} />;

  const items = q.data.pages.flatMap((p) => p.items);
  const total = q.data.pages[0]?.meta.total ?? items.length;
  const everything = !search && total === 0;
  return (
    <div className="flex max-w-4xl flex-col gap-3.5">
      {!abilities.canEdit && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">You can look, not bring files back. Ask an editor.</p>}
      {summary.data ? (
        <p className="text-sm text-muted-foreground">{trashSummaryLine(summary.data.trashCount, summary.data.trashBytes)}</p>
      ) : (
        <p className="text-sm text-muted-foreground">They don&apos;t count towards your storage. Each one is removed for good 30 days after it was moved here.</p>
      )}
      {everything ? (
        <EmptyState title="Trash is empty" text="Files you remove wait here for 30 days." />
      ) : (
        <>
          <form role="search" onSubmit={(e) => e.preventDefault()} className="relative max-w-sm">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search Trash…" aria-label="Search Trash" className="pl-9" />
          </form>
          {items.length === 0 ? (
            <EmptyState title="Nothing in Trash matches that" text="Try other words." />
          ) : (
            <TrashList items={items} now={now} canRestore={(it) => canChangeFile(it, abilities)} restoringId={restoringId} failures={failures} onRestore={(id) => restore.mutate(items.find((i) => i.id === id)!)} />
          )}
          {q.hasNextPage && (
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                {q.isFetchingNextPage ? "Loading…" : "Show more"}
              </Button>
              <span className="text-sm text-muted-foreground">
                Showing {items.length} of {total}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
