"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, Film, Image as ImageIcon } from "lucide-react";
import Link from "next/link";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ConfirmAction, EmptyState, ErrorState, LoadingState } from "@/components/console";
import { formatBytes, getCleanup, getCleanupFiles, getStorageUsage, trashCleanup, type CleanupFile, type CleanupGroup, type CleanupKind, type StorageUsage } from "@/lib/api/media";
import { cleanupTotals, type UntickedFile } from "@/lib/drive/copy";
import { GATHER_PAGE, gatherIds, needsList, pruneUnticked, readGroups } from "@/lib/drive/cleanup-pick";
import { invalidateDrive } from "@/lib/drive/invalidate";
import { CLEANUP_PER_CALL, afterCleanup, bigFilesTip, cleanupRow, fileCountText, fileWhere, gbShort, moveButtonText, movedLine } from "@/lib/drive/tab-copy";

/**
 * Clean up (Drive tabs). Peakhour suggests, the person decides, and nothing moves without one confirm.
 *
 * ★WHAT THIS PAGE CAN AND CANNOT DO. It never lists a file that is in use or was put to use: the api reads only files with no "used in" at
 *  all, and the Trash call checks again. Nothing here removes a file for good: "Move to Trash" keeps it 30 days and it can be restored
 *  (Trash tab). The big-files tip has no checkbox and moves nothing. No word on this page says "delete".
 *
 * The state lives in `useCleanup`, called by the Drive page, because the "Move N files to Trash" button sits in the page header and the tab's
 * count sits on the tab strip. The page and the header read the same query ("drive", "cleanup"), so it is asked once.
 */

const ORDER: CleanupKind[] = ["duplicate_content_hash", "orphan_generated", "unused_90d"];
const BIG: CleanupKind = "large_5mb_plus";

export type MoveResult = { kind: "done" | "partial" | "none"; text: string } | { kind: "error"; text: string };

export function useCleanup() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["drive", "cleanup"], queryFn: getCleanup, staleTime: 120_000 });
  const groups = useMemo(() => q.data?.groups ?? [], [q.data]);
  // Everything that can be moved starts chosen; what the person turns off is remembered, so a group that arrives later is chosen too.
  const [off, setOff] = useState<Set<CleanupKind>>(new Set());
  const chosen = useMemo(() => new Set(groups.filter((g) => g.trashable && g.count > 0 && !off.has(g.kind)).map((g) => g.kind)), [groups, off]);
  // Files turned off inside a chosen group. Empty = the whole group moves by its name (no list needed).
  const [unticked, setUnticked] = useState<Map<string, UntickedFile>>(new Map());
  const totals = useMemo(() => cleanupTotals(groups, chosen, unticked), [groups, chosen, unticked]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<MoveResult | null>(null);

  const listPage = (kind: CleanupKind, cursor: string | null) => getCleanupFiles(kind, cursor, GATHER_PAGE);

  // Forget turned-off files that have left their group (moved, put to use, trashed elsewhere): on every fresh summary, and so after a move too.
  // Only the groups that hold a turned-off file are read, and only once a refresh has settled.
  const kindsOff = useMemo(() => new Set([...unticked.values()].map((f) => f.kind)), [unticked]);
  const reconcileFor = useRef(0);
  useEffect(() => {
    if (!q.isSuccess || q.isFetching || kindsOff.size === 0) return;
    const ticket = ++reconcileFor.current;
    void readGroups(groups, kindsOff, listPage)
      .then((seen) => {
        // a later refresh started another read: this answer may be older than the page
        if (ticket === reconcileFor.current) setUnticked((prev) => pruneUnticked(prev, seen));
      })
      .catch(() => undefined); // keep what is turned off; the move re-reads anyway and the api re-checks every file
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on a fresh summary only, not on every tick of a box
  }, [q.dataUpdatedAt, q.isFetching]);

  // A copy whose kept file is in the Trash starts turned off, once: if the person turns it on, a later page does not turn it off again.
  const seeded = useRef(new Set<string>());
  const seedOff = useCallback((kind: CleanupKind, files: ReadonlyArray<Pick<CleanupFile, "id" | "sizeBytes" | "keptGone">>) => {
    const fresh = files.filter((f) => f.keptGone && !seeded.current.has(f.id));
    if (fresh.length === 0) return;
    for (const f of fresh) seeded.current.add(f.id);
    setUnticked((prev) => {
      const next = new Map(prev);
      for (const f of fresh) if (!next.has(f.id)) next.set(f.id, { kind, bytes: f.sizeBytes });
      return next;
    });
  }, []);

  const move = useMutation({
    mutationFn: async () => {
      const kinds = [...chosen].filter((k) => groups.find((g) => g.kind === k)?.trashable);
      // A list is needed only when a file turned off sits in a group that is being moved; otherwise the group call does it.
      if (!needsList(unticked, chosen)) return { r: await trashCleanup(kinds), list: null as { more: boolean; seen: Map<CleanupKind, Set<string>> } | null };
      // Send exactly the files to move. The api checks each again (in use since, gone) and counts every one it did not move.
      const { ids, seen, more } = await gatherIds(groups, chosen, unticked, listPage);
      if (ids.length === 0) return { r: { deletedCount: 0, freedBytes: 0, blocked: 0, remaining: 0, skipped: 0 }, list: { more, seen } };
      return { r: await trashCleanup({ ids }), list: { more, seen } };
    },
    onMutate: () => setResult(null),
    onSuccess: ({ r, list }) => {
      const line = movedLine({ deletedCount: r.deletedCount, freedBytes: r.freedBytes, blocked: r.blocked ?? 0, skipped: r.skipped ?? 0, remaining: r.remaining ?? 0, more: list ? list.more : undefined });
      if (list) setUnticked((prev) => pruneUnticked(prev, list.seen));
      setResult({ kind: line.kind, text: line.text });
      invalidateDrive(qc);
    },
    onError: () => setResult({ kind: "error", text: "Nothing was moved. Something went wrong on our side." }),
  });

  return {
    q,
    groups,
    chosen,
    totals,
    capped: q.data?.capped ?? false,
    unticked,
    seedOff,
    toggle: (k: CleanupKind) => {
      const turningOn = off.has(k) || !groups.find((g) => g.kind === k)?.count || cleanupTotals(groups, new Set([k]), unticked).count === 0;
      setOff((prev) => {
        const next = new Set(prev);
        if (turningOn) next.delete(k);
        else next.add(k);
        return next;
      });
      // Turning a group back on takes every file back with it.
      if (turningOn) setUnticked((prev) => new Map([...prev].filter(([, f]) => f.kind !== k)));
    },
    toggleFile: (kind: CleanupKind, f: Pick<CleanupFile, "id" | "sizeBytes">) =>
      setUnticked((prev) => {
        const next = new Map(prev);
        if (next.has(f.id)) next.delete(f.id);
        else next.set(f.id, { kind, bytes: f.sizeBytes });
        return next;
      }),
    confirmOpen,
    setConfirmOpen,
    move,
    result,
    /** What the tab strip counts: every file Clean up could move. */
    movableCount: groups.filter((g) => g.trashable).reduce((n, g) => n + g.count, 0),
  };
}
export type CleanupController = ReturnType<typeof useCleanup>;

export function CleanupPanel({
  groups,
  capped,
  chosen,
  canEdit,
  moving,
  result,
  usage,
  onToggle,
  unticked = NO_FILES_OFF,
  onToggleFile,
  onSeedOff,
}: {
  groups: CleanupGroup[];
  capped: boolean;
  chosen: ReadonlySet<CleanupKind>;
  canEdit: boolean;
  moving: boolean;
  result: MoveResult | null;
  /** The storage figures for "After this clean up"; null while they load or fail (the rest of the page does not wait for them). */
  usage: StorageUsage | null;
  onToggle: (kind: CleanupKind) => void;
  /** Files turned off inside a group, and the handler that turns one off or on. Without a handler the rows show no file list. */
  unticked?: ReadonlyMap<string, UntickedFile>;
  onToggleFile?: (kind: CleanupKind, f: CleanupFile) => void;
  /** Called with each page of a group's files once it is read, so copies whose kept file is in the Trash can start turned off. */
  onSeedOff?: (kind: CleanupKind, files: ReadonlyArray<CleanupFile>) => void;
}) {
  const rows = ORDER.map((k) => groups.find((g) => g.kind === k)).filter((g): g is CleanupGroup => !!g && g.count > 0);
  const big = groups.find((g) => g.kind === BIG && g.count > 0);
  const totals = cleanupTotals(groups, chosen, unticked);
  const after = usage ? afterCleanup(usage, totals.bytes) : null;

  const resultBox = result && (
    <div role={result.kind === "error" ? "alert" : "status"} className={`flex flex-wrap items-center gap-2 rounded-xl border px-4 py-3 text-sm ${result.kind === "error" ? "border-destructive bg-destructive/10 text-destructive-on-tint" : "bg-card"}`}>
      <span className="min-w-0 flex-1">{result.text}</span>
      {result.kind !== "error" && result.kind !== "none" && (
        <Link href="/dashboard/drive?tab=trash" className="whitespace-nowrap text-brand-label underline-offset-2 hover:underline">
          Open Trash
        </Link>
      )}
    </div>
  );

  if (rows.length === 0 && !big) {
    return (
      <div className="flex max-w-3xl flex-col gap-3.5">
        {resultBox}
        <EmptyState
          title="Nothing to tidy up"
          text="We look again every week, and only suggest files that are not used anywhere."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/drive">Back to Files</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-3.5">
        {resultBox}
        {!canEdit && <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">You can look, not move files. Ask an editor to clean up.</p>}
        {rows.length > 0 && (
          <section aria-label="Files you can move to Trash" className="rounded-xl border bg-card">
            <div className="border-b px-4 py-3.5">
              <h2 className="text-lg font-semibold">You can free {gbShort(totals.bytes)}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {fileCountText(totals.count)} nobody is using. Files in use, or ever published, are never listed. What you move waits in Trash for 30 days, so you can change your mind.
              </p>
            </div>
            <ul>
              {rows.map((g) => (
                <GroupRow key={g.kind} g={g} chosen={chosen} unticked={unticked} canEdit={canEdit} moving={moving} onToggle={onToggle} onToggleFile={onToggleFile} onSeedOff={onSeedOff} />
              ))}
            </ul>
          </section>
        )}
        {capped && <p className="text-xs text-muted-foreground">There is more than one go can move. Move these first, then look again.</p>}
        {big && <BigFilesTip group={big} />}
      </div>

      <aside aria-label="After this clean up" className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:sticky lg:top-20">
        <h2 className="text-[15px] font-semibold">After this clean up</h2>
        {after && usage && usage.limitBytes !== null ? (
          <>
            <div className="text-2xl font-semibold tabular-nums">
              {gbShort(after.afterBytes)} <span className="text-[15px] font-normal text-muted-foreground">of {gbShort(usage.limitBytes)}</span>
            </div>
            <Progress value={after.pct ?? 0} className="h-2" aria-label={`Storage after this clean up: ${Math.round(after.pct ?? 0)} percent`} />
            <p className="text-sm text-muted-foreground">{after.line}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{usage && usage.limitBytes === null ? "There is no limit on your account." : "Your storage figures are not available right now."}</p>
        )}
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href="/dashboard/drive?tab=storage">Open Storage</Link>
        </Button>
      </aside>
    </div>
  );
}

const NO_FILES_OFF: ReadonlyMap<string, UntickedFile> = new Map();

/** One group: its box, its size, and (opened only when pressed) its files, each with its own box. */
function GroupRow({
  g,
  chosen,
  unticked,
  canEdit,
  moving,
  onToggle,
  onToggleFile,
  onSeedOff,
}: {
  g: CleanupGroup;
  chosen: ReadonlySet<CleanupKind>;
  unticked: ReadonlyMap<string, UntickedFile>;
  canEdit: boolean;
  moving: boolean;
  onToggle: (kind: CleanupKind) => void;
  onToggleFile?: (kind: CleanupKind, f: CleanupFile) => void;
  onSeedOff?: (kind: CleanupKind, files: ReadonlyArray<CleanupFile>) => void;
}) {
  const [open, setOpen] = useState(false);
  const copy = cleanupRow(g.kind, g.count);
  const id = `cleanup-${g.kind}`;
  const mine = [...unticked.values()].filter((f) => f.kind === g.kind);
  const groupOn = chosen.has(g.kind);
  const kept = Math.min(g.count, mine.length);
  const left = groupOn ? g.count - kept : 0;
  const bytes = groupOn ? Math.max(0, g.reclaimableBytes - mine.reduce((n, f) => n + f.bytes, 0)) : g.reclaimableBytes;
  return (
    <li className="border-b last:border-b-0">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <Checkbox id={id} checked={groupOn && left > 0} disabled={!canEdit || moving} onCheckedChange={() => onToggle(g.kind)} className="size-5" aria-label={copy.title} />
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <div className="text-[15px] font-medium">{copy.title}</div>
          <div className="mt-0.5 text-[13px] text-muted-foreground">{copy.why}</div>
          {groupOn && left < g.count && <div className="mt-0.5 text-[13px] text-foreground/80">{left === 0 ? "No files chosen" : `${fileCountText(left)} of ${g.count.toLocaleString("en-US")} chosen`}</div>}
        </label>
        <div className="whitespace-nowrap text-sm text-foreground/80">{gbShort(bytes)}</div>
        {onToggleFile && (
          <Button type="button" variant="outline" size="sm" aria-expanded={open} aria-controls={`${id}-files`} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide files" : "See files"}
            <span className="sr-only"> in {copy.title}</span>
          </Button>
        )}
      </div>
      {open && onToggleFile && (
        <GroupFiles id={`${id}-files`} kind={g.kind} title={copy.title} groupOn={groupOn} unticked={unticked} canEdit={canEdit} moving={moving} onToggleFile={onToggleFile} onSeedOff={onSeedOff} />
      )}
    </li>
  );
}

/** What the picture slot shows when there is no thumbnail. */
function FileIcon({ kind }: { kind: string }) {
  const Icon = kind === "image" ? ImageIcon : kind === "video" ? Film : FileText;
  return <Icon className="size-5 text-muted-foreground" aria-hidden />;
}

/** The files of one group, fetched only when the group is opened, a page at a time. */
function GroupFiles({
  id,
  kind,
  title,
  groupOn,
  unticked,
  canEdit,
  moving,
  onToggleFile,
  onSeedOff,
}: {
  id: string;
  kind: CleanupKind;
  title: string;
  groupOn: boolean;
  unticked: ReadonlyMap<string, UntickedFile>;
  canEdit: boolean;
  moving: boolean;
  onToggleFile: (kind: CleanupKind, f: CleanupFile) => void;
  onSeedOff?: (kind: CleanupKind, files: ReadonlyArray<CleanupFile>) => void;
}) {
  const q = useInfiniteQuery({
    queryKey: ["drive", "cleanup", "files", kind],
    queryFn: ({ pageParam }) => getCleanupFiles(kind, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 120_000,
  });
  const files = useMemo(() => q.data?.pages.flatMap((p) => p.files) ?? [], [q.data]);
  useEffect(() => {
    if (files.length > 0) onSeedOff?.(kind, files);
  }, [files, kind, onSeedOff]);
  return (
    <div id={id} role="region" aria-label={`Files in ${title}`} className="border-t bg-muted/30 px-4 py-3">
      {q.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading files…
        </p>
      ) : q.isError && files.length === 0 ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            <b className="font-medium">Couldn&apos;t load these files.</b> Nothing was changed.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </div>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted-foreground">No files are left in this group.</p>
      ) : (
        <>
          {!groupOn && <p className="mb-2 text-[13px] text-muted-foreground">Tick the group to choose files.</p>}
          <ul className="flex flex-col">
            {files.map((f) => {
              const on = groupOn && !unticked.has(f.id);
              const cid = `cleanup-file-${f.id}`;
              return (
                <li key={f.id} className="flex items-center gap-3 border-b py-2 last:border-b-0">
                  <Checkbox id={cid} checked={on} disabled={!canEdit || moving || !groupOn} onCheckedChange={() => onToggleFile(kind, f)} className="size-5" aria-label={`Move ${f.name} to Trash`} />
                  <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border bg-card">
                    {f.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a small thumbnail from the file's own address; sizing is fixed by the box
                      <img src={f.thumbnailUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                    ) : (
                      <FileIcon kind={f.kind} />
                    )}
                  </span>
                  <label htmlFor={cid} className="min-w-0 flex-1 cursor-pointer">
                    <div className="truncate text-sm font-medium">{f.name}</div>
                    <div className="truncate text-[13px] text-muted-foreground">{fileWhere(f)}</div>
                  </label>
                  <span className="whitespace-nowrap text-sm text-foreground/80">{formatBytes(f.sizeBytes)}</span>
                </li>
              );
            })}
          </ul>
          {q.isError && (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1">Couldn&apos;t load more files.</span>
              <Button type="button" variant="outline" size="sm" onClick={() => void q.fetchNextPage()}>
                Try again
              </Button>
            </div>
          )}
          {q.hasNextPage && !q.isError && (
            <Button type="button" variant="outline" size="sm" className="mt-2" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              {q.isFetchingNextPage ? "Loading…" : "Show more"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** A tip, not a row: it has no box and moves nothing. "See them in Files" opens Files with the biggest first. */
function BigFilesTip({ group }: { group: CleanupGroup }) {
  const tip = bigFilesTip(group);
  return (
    <section aria-label="Big files worth making smaller" className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed bg-card px-4 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-medium">
          Big files worth making smaller <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">only a tip</span>
        </div>
        <div className="mt-0.5 text-[13px] text-muted-foreground">
          <strong className="font-medium text-foreground">{tip.title}.</strong> {tip.text}
        </div>
      </div>
      <Button asChild variant="outline" size="sm">
        <Link href="/dashboard/drive?sort=largest">See them in Files</Link>
      </Button>
    </section>
  );
}

/** The confirm the header button and the tab share: opened only when pressed. */
export function CleanupConfirm({ c }: { c: CleanupController }) {
  return (
    <ConfirmAction
      open={c.confirmOpen}
      onOpenChange={c.setConfirmOpen}
      title={`${moveButtonText(c.totals.count)}?`}
      what={`${c.totals.count > CLEANUP_PER_CALL ? `One press moves up to ${CLEANUP_PER_CALL.toLocaleString("en-US")} files; press again for the rest. Together they free ${gbShort(c.totals.bytes)}.` : `Frees ${gbShort(c.totals.bytes)} now.`} You can bring any of them back for 30 days, then they are gone for good. Files that came into use since we last looked are left alone.`}
      cost={0}
      confirmLabel="Move to Trash"
      pending={c.move.isPending}
      onConfirm={() => c.move.mutate()}
    />
  );
}

export function CleanupView({ c, canEdit }: { c: CleanupController; canEdit: boolean }) {
  const usage = useQuery({ queryKey: ["storage-usage"], queryFn: getStorageUsage, staleTime: 60_000 });
  const q = c.q;
  if (q.isPending) {
    return q.fetchStatus === "paused" ? (
      <ErrorState what="Clean up" reason="You look to be offline. It will load when the connection is back." report={false} />
    ) : (
      <LoadingState shape="list" label="Looking for files to tidy up…" />
    );
  }
  if (q.isError) return <ErrorState what="Clean up" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  return (
    <>
      <CleanupPanel groups={c.groups} capped={c.capped} chosen={c.chosen} canEdit={canEdit} moving={c.move.isPending} result={c.result} usage={usage.data ?? null} onToggle={c.toggle} unticked={c.unticked} onToggleFile={c.toggleFile} onSeedOff={c.seedOff} />
      {c.move.isError && (
        <div className="mt-3">
          <Button type="button" variant="outline" size="sm" onClick={() => c.setConfirmOpen(true)}>
            Try again
          </Button>
        </div>
      )}
    </>
  );
}
