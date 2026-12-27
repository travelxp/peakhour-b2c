"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelLogo } from "@/components/console/channel-logo";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useLocale } from "@/hooks/use-locale";
import { versionName } from "@/lib/content-create-versions";
import type { CreateDraftRow } from "@/lib/api/content-create";
import { cn } from "@/lib/utils";
import { useCreateDrafts, useDiscardDraft } from "./use-create-drafts";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** What Delete says under its button: how many versions go, and that scheduled and posted ones are never touched. A draft with a scheduled version stays: the api refuses it, so the box says so and offers no button. */
export function DeleteBox({ d, onDone, discard: all }: { d: CreateDraftRow; onDone: () => void; discard: ReturnType<typeof useDiscardDraft> }) {
  // ★the mutation lives in DraftsPanel (and its follow-up on the hook), so closing this popover mid-request cannot lose it; the state shown here is this row's own
  const mine = all.variables === d.id;
  const discard = { isPending: mine && all.isPending, isError: mine && all.isError, error: all.error, mutate: all.mutate };
  if (d.scheduled > 0) {
    return (
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">This draft stays</h3>
        <p className="text-xs text-muted-foreground">{plural(d.scheduled, "version")} of it {d.scheduled === 1 ? "is" : "are"} scheduled. Cancel {d.scheduled === 1 ? "it" : "them"} in Calendar first, then delete the draft.</p>
        <Button size="sm" variant="ghost" onClick={onDone}>Close</Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Delete this draft?</h3>
      <p className="text-xs text-muted-foreground">Its {plural(d.deletable, "version")} {d.deletable === 1 ? "goes" : "go"} too. Scheduled and posted versions are not touched.</p>
      {discard.isError && <p role="alert" className="text-xs text-destructive-on-tint">{discard.error instanceof Error ? discard.error.message : "The draft could not be deleted."} It is still here.</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="destructive" disabled={discard.isPending} onClick={() => discard.mutate(d.id, { onSuccess: onDone })}>{discard.isPending ? "Deleting" : "Delete draft"}</Button>
        <Button size="sm" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </div>
  );
}

function Row({ d, onOpen, discard, disabled }: { d: CreateDraftRow; onOpen: (id: string) => void; discard: ReturnType<typeof useDiscardDraft>; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const { formatRelativeTime } = useLocale();
  const names = d.channels.map(versionName).join(", ");
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1 py-3 text-sm max-sm:grid-cols-1">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{d.title}</span>
        <span className="block text-xs text-muted-foreground">{d.updatedAt ? `Saved ${formatRelativeTime(d.updatedAt)} · ` : ""}{d.savedBy?.name ?? "Unknown"}{d.mine ? " (you)" : ""}</span>
      </span>
      <span className="flex items-center gap-1.5" role="img" aria-label={`Versions for ${names}`} title={names}>
        {d.channels.map((c) => <ChannelLogo key={c} channel={c} size={16} />)}
      </span>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => onOpen(d.id)} aria-label={`Open ${d.title}`}>Open</Button>
        {d.canWrite && d.deletable === 0 && d.scheduled === 0 ? (
          <span className="self-center text-xs text-muted-foreground">Every version is already posted; nothing to delete.</span>
        ) : d.canWrite ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button size="sm" variant="ghost" disabled={disabled} aria-label={`Delete ${d.title}`}>Delete</Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72"><DeleteBox d={d} onDone={() => setOpen(false)} discard={discard} /></PopoverContent>
          </Popover>
        ) : (
          <Button size="sm" variant="ghost" disabled title="Only its author, an owner or an admin can delete this draft." aria-label={`Delete ${d.title} (only its author, an owner or an admin can)`}>Delete</Button>
        )}
      </span>
    </li>
  );
}

/**
 * The Drafts list: every saved draft of this business (first line, the channels it has versions for, when it was saved and by whom). Open loads it straight away, with no banner. Mine / Everyone
 * share the api's counts, which are the numbers on Needs your OK's "Your drafts" tile. Scheduled and posted versions are on the Calendar, not here.
 */
export function DraftsPanel({ onOpen, onNew, onBack, unsaved = false, busy = false, onSaveDraft, onDeleted }: { onOpen: (id: string) => void; onNew: () => void; onBack: () => void; /** Words on the page that no saved draft holds: Open and New post ask first. */ unsaved?: boolean; /** A save, a schedule, a publish or a write is running: nothing here may move the page. */ busy?: boolean; onSaveDraft?: () => Promise<boolean>; onDeleted?: (id: string) => void }) {
  const [mine, setMine] = useState(false);
  const discard = useDiscardDraft(onDeleted);
  const [ask, setAsk] = useState<{ kind: "open"; id: string } | { kind: "new" } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const go = (a: NonNullable<typeof ask>) => { setAsk(null); setSaveFailed(false); if (a.kind === "open") onOpen(a.id); else onNew(); };
  // ★Unsaved words are never dropped without a say: a small confirm under the buttons, the draft opens only after "Save draft and open" worked or "Open without saving" was pressed
  const request = (a: NonNullable<typeof ask>) => { if (busy) return; if (unsaved) { setAsk(a); setSaveFailed(false); } else go(a); };
  const list = useCreateDrafts(mine);
  const counts = list.counts;
  const chip = (on: boolean) => cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", on ? "border-foreground bg-foreground text-background" : "hover:border-muted-foreground");
  return (
    <section aria-label="Drafts" className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-lg font-semibold">Drafts</h2>
        {counts && <span className="text-xs text-muted-foreground">{plural(counts.all, "draft")} · this business</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Whose drafts" className="flex gap-2">
          <button type="button" className={chip(mine)} aria-pressed={mine} onClick={() => setMine(true)}>Mine{counts ? <em className="not-italic opacity-70">{counts.mine}</em> : null}</button>
          <button type="button" className={chip(!mine)} aria-pressed={!mine} onClick={() => setMine(false)}>Everyone{counts ? <em className="not-italic opacity-70">{counts.all}</em> : null}</button>
        </div>
        <span className="flex-1" />
        <Button size="sm" variant="outline" disabled={busy} onClick={() => request({ kind: "new" })}>New post</Button>
        <Button size="sm" variant="ghost" onClick={onBack}>← Back to Create</Button>
      </div>
      {ask && (
        <div role="group" aria-label="Unsaved changes" className="space-y-2 rounded-lg border bg-muted/50 p-3">
          <p className="text-sm font-semibold">Your changes here are not saved.</p>
          {saveFailed && <p role="alert" className="text-xs text-destructive-on-tint">The draft could not be saved, so nothing was opened.</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => void (async () => { if (onSaveDraft && (await onSaveDraft())) go(ask); else setSaveFailed(true); })()}>Save draft and open</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => go(ask)}>Open without saving</Button>
            <Button size="sm" variant="ghost" onClick={() => { setAsk(null); setSaveFailed(false); }}>Cancel</Button>
          </div>
        </div>
      )}
      {list.loading ? (
        <LoadingState shape="list" label="Loading drafts" />
      ) : list.error ? (
        <ErrorState what="your drafts" reason={list.error} onRetry={list.retry} />
      ) : list.drafts.length === 0 ? (
        <EmptyState title={mine && counts && counts.all > 0 ? "None of the drafts are yours" : "No drafts"} text={mine && counts && counts.all > 0 ? "Switch to Everyone to see your team’s." : "Posts you start and do not schedule are kept here."} />
      ) : (
        <ul className="divide-y">{list.drafts.map((d) => <Row key={d.id} d={d} onOpen={(id) => request({ kind: "open", id })} discard={discard} disabled={busy} />)}</ul>
      )}
      {list.more && <Button size="sm" variant="outline" disabled={list.loadingMore} onClick={list.loadMore}>{list.loadingMore ? "Loading" : "Show more"}</Button>}
      <p className="text-xs text-muted-foreground">Scheduled and posted versions are on the Calendar, not here.</p>
    </section>
  );
}
