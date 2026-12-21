"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ConfirmAction, EmptyState, ErrorState, LoadingState } from "@/components/console";
import { getCleanup, getStorageUsage, trashCleanup, type CleanupGroup, type CleanupKind, type StorageUsage } from "@/lib/api/media";
import { cleanupTotals } from "@/lib/drive/copy";
import { invalidateDrive } from "@/lib/drive/invalidate";
import { CLEANUP_PER_CALL, afterCleanup, bigFilesTip, cleanupRow, fileCountText, gbShort, moveButtonText, movedLine } from "@/lib/drive/tab-copy";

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
  const totals = useMemo(() => cleanupTotals(groups, chosen), [groups, chosen]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<MoveResult | null>(null);

  const move = useMutation({
    mutationFn: () => trashCleanup([...chosen].filter((k) => groups.find((g) => g.kind === k)?.trashable)),
    onMutate: () => setResult(null),
    onSuccess: (r) => {
      const line = movedLine({ deletedCount: r.deletedCount, freedBytes: r.freedBytes, blocked: r.blocked ?? 0, remaining: r.remaining ?? 0 });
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
    toggle: (k: CleanupKind) =>
      setOff((prev) => {
        const next = new Set(prev);
        if (next.has(k)) next.delete(k);
        else next.add(k);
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
}) {
  const rows = ORDER.map((k) => groups.find((g) => g.kind === k)).filter((g): g is CleanupGroup => !!g && g.count > 0);
  const big = groups.find((g) => g.kind === BIG && g.count > 0);
  const totals = cleanupTotals(groups, chosen);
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
              {rows.map((g) => {
                const copy = cleanupRow(g.kind, g.count);
                const id = `cleanup-${g.kind}`;
                return (
                  <li key={g.kind} className="flex items-center gap-3 border-b px-4 py-3.5 last:border-b-0">
                    <Checkbox id={id} checked={chosen.has(g.kind)} disabled={!canEdit || moving} onCheckedChange={() => onToggle(g.kind)} className="size-5" aria-label={copy.title} />
                    <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
                      <div className="text-[15px] font-medium">{copy.title}</div>
                      <div className="mt-0.5 text-[13px] text-muted-foreground">{copy.why}</div>
                    </label>
                    <div className="whitespace-nowrap text-sm text-foreground/80">{gbShort(g.reclaimableBytes)}</div>
                  </li>
                );
              })}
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
      <CleanupPanel groups={c.groups} capped={c.capped} chosen={c.chosen} canEdit={canEdit} moving={c.move.isPending} result={c.result} usage={usage.data ?? null} onToggle={c.toggle} />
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
