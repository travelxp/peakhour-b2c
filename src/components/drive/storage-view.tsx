"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ConfirmAction, ErrorState, LoadingState } from "@/components/console";
import { buyStoragePack, cancelStoragePack, getCleanup, getStorageUsage, type StoragePackView, type StorageUsage } from "@/lib/api/media";
import { CREDITS_KEY, isNoPlan, useCreditsBalance } from "@/hooks/use-credits";
import { NO_PLAN_ACTION, NO_PLAN_COPY, NO_PLAN_HREF } from "@/lib/no-plan";
import { cleanupTotals } from "@/lib/drive/copy";
import { onePress } from "@/lib/one-press";
import { gbText, longDate, packErrorMessage } from "@/lib/storage-copy";
import { addConfirm, addLabel, almostFullLine, fileCountText, gbShort, notEnoughPeaks, packChoices, packState, removeConfirm, roomLine, roomLeft } from "@/lib/drive/tab-copy";
import { cn } from "@/lib/utils";
import { fmtNum } from "@/lib/number-format";

/**
 * The Storage tab (Drive tabs). It answers "do I need more?": how much is left in photos and videos, the free way first (Clean up), then the packs.
 * Space is paid in Peaks only: every paid button says its price on it, with no money beside it. Nothing is charged until the person has chosen a
 * size and pressed the one confirm.
 *
 * The packs and their prices are the api's catalog (the same rows the Peaks page shows); the figures are the organisation's pool, which its businesses
 * share. The meter the sidebar shows is a separate component and is not changed.
 */

const BAR: Array<{ label: string; className: string; bytes: (u: StorageUsage) => number }> = [
  { label: "Videos", className: "bg-primary", bytes: (u) => u.byKind?.video.bytes ?? 0 },
  { label: "Images", className: "bg-state-info", bytes: (u) => u.byKind?.image.bytes ?? 0 },
  { label: "Documents and fonts", className: "bg-warning", bytes: (u) => (u.byKind?.document.bytes ?? 0) + (u.byKind?.font.bytes ?? 0) },
];

export interface StoragePanelProps {
  usage: StorageUsage;
  /** What Clean up could move, or null when it could not be read (the rest of the page does not wait for it). */
  cleanup: { count: number; bytes: number } | null;
  /** Spendable Peaks, or null when unknown or unlimited. */
  balance: number | null;
  noPlan: boolean;
  canEdit: boolean;
  /** The size chosen in the picker (GB), and what the page is doing. */
  picked: number | null;
  onPick: (gb: number) => void;
  onAdd: () => void;
  onRemove: (pack: StoragePackView) => void;
  /** A sentence from the last add or remove that did not go through. */
  problem: string | null;
}

export function StoragePanel({ usage, cleanup, balance, noPlan, canEdit, picked, onPick, onAdd, onRemove, problem }: StoragePanelProps) {
  const limit = usage.limitBytes;
  const left = roomLeft(usage);
  const pct = limit && limit > 0 ? Math.min(100, (usage.totalBytes / limit) * 100) : usage.limitBytes === 0 ? 100 : 0;
  const choices = packChoices(usage, balance);
  const choice = choices.find((c) => c.gb === picked) ?? null;
  const full = almostFullLine(usage);
  const pausedPack = usage.packs.some((p) => p.paused && !p.cancelAtPeriodEnd);
  const canAdd = canEdit && !noPlan && usage.canBuyPacks && choices.length > 0 && limit !== null && !usage.paused;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-3.5">
        {pausedPack && (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive-on-tint">
            <span className="min-w-0 flex-1">Added space is paused: not enough Peaks to renew. New uploads are stopped; your files stay online.</span>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/peaks">Add Peaks</Link>
            </Button>
          </div>
        )}
        {full && !pausedPack && (
          <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm">
            <span className="min-w-0 flex-1">{full}</span>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/drive?tab=cleanup">Free up space</Link>
            </Button>
          </div>
        )}

        <section aria-label="What is using your storage" className="flex flex-col gap-3.5 rounded-xl border bg-card p-5">
          {left ? (
            <>
              <div>
                <h2 className="text-2xl font-semibold tabular-nums">You have {gbShort(left.freeBytes)} left</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {gbShort(usage.totalBytes)} of {gbShort(limit ?? 0)} used
                </p>
              </div>
              <p className="text-[15px]">{roomLine(usage)}</p>
              <Progress value={pct} className="h-2" aria-label={`Storage ${Math.round(pct)} percent used`} />
            </>
          ) : (
            <div>
              <h2 className="text-2xl font-semibold tabular-nums">{gbShort(usage.totalBytes)} used</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">No limit on your account. Nothing to add.</p>
            </div>
          )}
          {usage.byKind && usage.totalBytes > 0 && (
            <>
              <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-lg bg-muted" role="img" aria-label="Storage by kind of file">
                {BAR.map((b) => (
                  <div key={b.label} className={b.className} style={{ width: `${(b.bytes(usage) / usage.totalBytes) * 100}%` }} />
                ))}
              </div>
              <ul className="grid grid-cols-1 gap-x-7 gap-y-2 sm:grid-cols-3">
                {BAR.map((b) => (
                  <li key={b.label} className="flex items-center gap-2.5 text-sm">
                    <span className={cn("size-3 rounded-[3px]", b.className)} aria-hidden />
                    <span className="flex-1">{b.label}</span>
                    <span className="text-muted-foreground tabular-nums">{gbShort(b.bytes(usage))}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {cleanup && cleanup.count > 0 && (
          <section aria-label="Free up space first" className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">
                Free up space first <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">free</span>
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Clean up can free {gbShort(cleanup.bytes)}: {fileCountText(cleanup.count)} nobody is using. Trash doesn&apos;t count towards your storage.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/drive?tab=cleanup">Review Clean up</Link>
            </Button>
          </section>
        )}

        {usage.perBusiness.length > 1 && (
          <section aria-label="By business" className="rounded-xl border bg-card p-4">
            <h2 className="text-[15px] font-semibold">By business</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {usage.perBusiness.map((b) => (
                <li key={b.businessId} className="flex justify-between gap-3">
                  <span>{b.name || "Your business"}</span>
                  <span className="text-muted-foreground tabular-nums">{gbShort(b.bytes)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-xs text-muted-foreground">Your businesses share one {gbText(usage.limitGb ?? 0)} GB. Each business on a paid subscription adds its own space.</p>
          </section>
        )}
      </div>

      <aside className="flex min-w-0 flex-col gap-3.5">
        {limit !== null && (
          <section aria-label="Add space" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <h2 className="text-[15px] font-semibold">Add space</h2>
            {noPlan ? (
              <p className="text-sm">
                {NO_PLAN_COPY}{" "}
                <Link href={NO_PLAN_HREF} className="underline underline-offset-2">
                  {NO_PLAN_ACTION}
                </Link>
              </p>
            ) : !canEdit ? (
              <p className="text-sm text-muted-foreground">You can look, not add space. Ask an editor, admin or the owner.</p>
            ) : usage.paused && usage.canBuyPacks ? (
              <p className="text-sm">
                Top up your Peaks to add space.{" "}
                <Link href="/dashboard/peaks" className="underline underline-offset-2">
                  Add Peaks
                </Link>
              </p>
            ) : !canAdd ? (
              <p className="text-sm text-muted-foreground">{usage.source === "trial" ? "More space comes with a subscription." : "More space is not on offer for your account."}</p>
            ) : (
              <>
                <div role="radiogroup" aria-label="How much space to add" className="flex flex-wrap gap-1.5">
                  {choices.map((c) => (
                    <button
                      key={c.gb}
                      type="button"
                      role="radio"
                      aria-checked={picked === c.gb}
                      onClick={() => onPick(c.gb)}
                      className={cn(
                        "min-h-9 rounded-full border px-3.5 text-sm transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                        picked === c.gb ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent",
                      )}
                    >
                      {c.gb} GB
                    </button>
                  ))}
                </div>
                {choice ? (
                  <>
                    <p className="text-sm">
                      <strong className="font-semibold">{choice.gb} GB more</strong>
                      {choice.totalGb !== null && <> · {choice.totalGb} GB in all</>} · {fmtNum(choice.peaksPerMonth)} Peaks a month
                    </p>
                    {choice.short > 0 && balance !== null ? (
                      <p role="alert" className="text-sm text-muted-foreground">
                        {notEnoughPeaks(choice, balance)}{" "}
                        <Link href="/dashboard/peaks" className="underline underline-offset-2">
                          Add Peaks
                        </Link>
                      </p>
                    ) : (
                      <Button type="button" onClick={onAdd} className="w-full">
                        {addLabel(choice)}
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Choose a size to see what it costs.</p>
                )}
                <p className="text-xs text-muted-foreground">Taken from your Peaks every 30 days. Remove it any time and keep the space until the period ends.</p>
              </>
            )}
            {problem && (
              <p role="alert" className="text-sm text-destructive-on-tint">
                {problem}
              </p>
            )}
          </section>
        )}

        {usage.packs.length > 0 && (
          <section aria-label="Space you added" className="rounded-xl border bg-card p-4">
            <h2 className="text-[15px] font-semibold">Space you added</h2>
            <ul className="mt-2 space-y-2.5">
              {usage.packs.map((p) => {
                const st = packState(p);
                return (
                  <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                    <div>
                      <div className="font-medium">{p.gb} GB</div>
                      <div className={cn("text-xs", st.paused ? "text-destructive-on-tint" : "text-muted-foreground")}>{st.line}</div>
                    </div>
                    {!st.removed && canEdit && (
                      <Button type="button" variant="outline" size="sm" onClick={() => onRemove(p)} aria-label={`Remove ${p.gb} GB`}>
                        Remove…
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}

export function StorageView({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const usage = useQuery({ queryKey: ["storage-usage"], queryFn: getStorageUsage, staleTime: 60_000 });
  // The Clean up line is secondary: when it cannot be read the page still shows the storage.
  const cleanup = useQuery({ queryKey: ["drive", "cleanup"], queryFn: getCleanup, staleTime: 30_000 });
  const { data: credits } = useCreditsBalance();
  const balance = credits ? (credits.unlimited || credits.state === "no_plan" ? null : credits.remaining) : null;
  const noPlan = isNoPlan(credits);

  const [picked, setPicked] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<"add" | StoragePackView | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // ★ONE PRESS, as on the Peaks page: a double click on the confirm must never charge twice. The api locks and de-duplicates as well.
  const [press] = useState(onePress);

  if (usage.isPending) {
    return usage.fetchStatus === "paused" ? <ErrorState what="your storage" reason="You look to be offline. It will load when the connection is back." report={false} /> : <LoadingState shape="split" label="Loading your storage…" />;
  }
  if (usage.isError) return <ErrorState what="your storage" reason="Nothing was changed." onRetry={() => void usage.refetch()} />;

  const u = usage.data;
  const groups = cleanup.data?.groups ?? [];
  const totals = cleanupTotals(groups, new Set(groups.filter((g) => g.trashable).map((g) => g.kind)));
  const choice = packChoices(u, balance).find((c) => c.gb === picked) ?? null;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["storage-usage"] });
    void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
  };
  const run = async (fn: () => Promise<void>) => {
    if (!press.take()) return;
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (err) {
      setProblem(packErrorMessage(err));
      refresh();
    } finally {
      setBusy(false);
      press.release();
      setConfirming(null);
    }
  };
  const add = () =>
    run(async () => {
      if (!choice) return;
      const r = await buyStoragePack(choice.gb);
      toast.success(r.duplicate ? "That space is already added." : `${r.pack.gb} GB added to your Drive.`);
      setPicked(null);
      refresh();
    });
  const remove = (p: StoragePackView) =>
    run(async () => {
      const r = await cancelStoragePack(p.id);
      toast.success(r.spaceEndsNow ? "That space has ended. Your files are not deleted." : `Removed. You keep it until ${longDate(p.nextChargeAt)}.`);
      refresh();
    });

  const addCopy = choice ? addConfirm(choice, balance) : null;
  const removeCopy = confirming && confirming !== "add" ? removeConfirm(confirming) : null;
  return (
    <>
      <StoragePanel
        usage={u}
        cleanup={cleanup.data ? { count: groups.filter((g) => g.trashable).reduce((n, g) => n + g.count, 0), bytes: totals.bytes } : null}
        balance={balance}
        noPlan={noPlan}
        canEdit={canEdit}
        picked={picked}
        onPick={(gb) => {
          setPicked(gb);
          setProblem(null);
        }}
        onAdd={() => setConfirming("add")}
        onRemove={(p) => {
          setProblem(null);
          setConfirming(p);
        }}
        problem={problem}
      />
      {addCopy && (
        <ConfirmAction
          open={confirming === "add"}
          onOpenChange={(o) => !o && !busy && setConfirming(null)}
          title={addCopy.title}
          what={addCopy.what}
          confirmLabel={addCopy.confirmLabel}
          pending={busy}
          onConfirm={() => void add()}
        />
      )}
      {removeCopy && confirming && confirming !== "add" && (
        <ConfirmAction
          open
          onOpenChange={(o) => !o && !busy && setConfirming(null)}
          title={removeCopy.title}
          what={removeCopy.what}
          cost={0}
          confirmLabel="Remove it"
          cancelLabel="Keep it"
          destructive
          pending={busy}
          onConfirm={() => void remove(confirming)}
        />
      )}
    </>
  );
}
