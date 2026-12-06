"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Pencil, Search, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { LoadingState, ErrorState } from "@/components/console/page-states";
import { filterThreads, useAskThreads, useDeleteAskThread, useRenameAskThread, type AskThreadSummary } from "@/hooks/use-ask-threads";
import { useAuth } from "@/providers/auth-provider";
import { formatDate } from "@/lib/locale";

const SHOWN = 8;

/**
 * Recent conversations: the business each belongs to, search, rename and delete. In the docked panel it collapses (`collapsible`) so the
 * conversation keeps the room. Delete asks once, in place.
 */
export function RecentThreads({
  onOpen,
  onDeleted,
  activeId,
  collapsible = false,
}: {
  onOpen: (t: AskThreadSummary) => void;
  /** Called after a conversation is deleted, so the caller can leave it if it was the open one. */
  onDeleted?: (threadId: string) => void;
  activeId?: string | null;
  collapsible?: boolean;
}) {
  const threads = useAskThreads();
  const rename = useRenameAskThread();
  const remove = useDeleteAskThread();
  const { businesses } = useAuth();
  const [open, setOpen] = useState(!collapsible);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const businessName = (t: AskThreadSummary) => (t.businessId ? (businesses?.find((b) => b._id === t.businessId)?.name ?? null) : null);
  const all = threads.data?.threads ?? [];
  const found = filterThreads(all, query, businessName);
  const list = query.trim() || showAll ? found : found.slice(0, SHOWN);

  function save() {
    if (!editing) return;
    const title = editing.title.trim();
    const { id } = editing;
    setEditing(null);
    if (!title) return;
    setProblem(null);
    rename.mutate({ threadId: id, title }, { onError: () => setProblem("That conversation could not be renamed. Please try again.") });
  }

  function confirmDelete(id: string) {
    setConfirming(null);
    setProblem(null);
    remove.mutate(id, { onSuccess: () => onDeleted?.(id), onError: () => setProblem("That conversation could not be deleted. Please try again.") });
  }

  return (
    <section data-slot="ask-recent" className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3.5">
      <div className="flex items-center gap-1">
        {collapsible ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex flex-1 items-center gap-1 text-left font-display text-[0.9375rem] font-semibold focus-visible:outline-2 focus-visible:outline-ring">
            {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
            Recent
            {!open && all.length > 0 && <span className="text-micro font-normal text-muted-foreground">· {all.length}</span>}
          </button>
        ) : (
          <h2 className="font-display text-[0.9375rem] font-semibold">Recent</h2>
        )}
      </div>
      {open && (
        <>
          {all.length > 3 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search conversations" aria-label="Search conversations" className="h-8 pl-7 text-sm" />
            </div>
          )}
          {problem && <p role="alert" className="text-micro text-destructive">{problem}</p>}
          {threads.isError ? (
            <ErrorState what="your recent conversations" onRetry={() => void threads.refetch()} />
          ) : !threads.data ? (
            <LoadingState shape="list" label="Loading recent conversations" />
          ) : all.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing yet. Your conversations will be listed here.</p>
          ) : found.length === 0 ? (
            <p className="text-sm text-muted-foreground">No conversation matches &ldquo;{query.trim()}&rdquo;.</p>
          ) : (
            <ul className="flex flex-col">
              {list.map((t) => {
                const biz = businessName(t);
                const isEditing = editing?.id === t.threadId;
                return (
                  <li key={t.threadId} className="group flex items-start gap-1 border-t first:border-t-0">
                    {isEditing ? (
                      <form
                        className="flex flex-1 items-center gap-1 py-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          save();
                        }}
                      >
                        <Input autoFocus value={editing.title} maxLength={120} aria-label="Conversation name" className="h-8 text-sm" onChange={(e) => setEditing({ id: t.threadId, title: e.target.value })} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} />
                        <button type="submit" aria-label="Save name" className="rounded p-1 hover:bg-muted"><Check className="size-3.5" aria-hidden /></button>
                        <button type="button" aria-label="Cancel rename" className="rounded p-1 hover:bg-muted" onClick={() => setEditing(null)}><X className="size-3.5" aria-hidden /></button>
                      </form>
                    ) : confirming === t.threadId ? (
                      <div className="flex flex-1 items-center gap-2 py-2 text-sm" role="alertdialog" aria-label="Delete this conversation?">
                        <span className="flex-1">Delete this conversation?</span>
                        <button type="button" className="rounded border border-destructive/40 px-2 py-0.5 text-micro font-medium text-destructive hover:bg-destructive/10" onClick={() => confirmDelete(t.threadId)}>Delete</button>
                        <button type="button" className="rounded border px-2 py-0.5 text-micro hover:bg-muted" onClick={() => setConfirming(null)}>Keep</button>
                      </div>
                    ) : (
                      <>
                        <button type="button" onClick={() => onOpen(t)} aria-current={t.threadId === activeId ? "true" : undefined} className={cn("flex min-w-0 flex-1 flex-col gap-px py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring", t.threadId === activeId && "bg-muted/40")}>
                          <span className="truncate font-semibold">{t.title ?? "Untitled conversation"}</span>
                          <span className="text-micro text-muted-foreground">{formatDate(t.updatedAt, null)}{biz ? ` · ${biz}` : ""}</span>
                        </button>
                        <div className="flex items-center pt-1.5 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                          <button type="button" aria-label={`Rename ${t.title ?? "conversation"}`} className="rounded p-1 hover:bg-muted" onClick={() => setEditing({ id: t.threadId, title: t.title ?? "" })}><Pencil className="size-3.5" aria-hidden /></button>
                          <button type="button" aria-label={`Delete ${t.title ?? "conversation"}`} className="rounded p-1 hover:bg-muted" onClick={() => setConfirming(t.threadId)}><Trash2 className="size-3.5" aria-hidden /></button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!query.trim() && !showAll && found.length > SHOWN && (
            <button type="button" className="self-start text-micro font-medium text-primary underline underline-offset-2" onClick={() => setShowAll(true)}>
              Show all {found.length}
            </button>
          )}
        </>
      )}
    </section>
  );
}
