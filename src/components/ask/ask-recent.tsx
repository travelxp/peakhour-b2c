"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Search } from "lucide-react";
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@ui-sdk/react/alert-dialog";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@ui-sdk/react/scroll-area";
import { cn } from "@/lib/utils";
import { AskButton } from "@/components/ask/ask-ui";
import { askToast } from "@/components/ask/ask-toast";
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
  const [deleting, setDeleting] = useState<AskThreadSummary | null>(null);

  const businessName = (t: AskThreadSummary) => (t.businessId ? (businesses?.find((b) => b._id === t.businessId)?.name ?? null) : null);
  const all = threads.data?.threads ?? [];
  const found = filterThreads(all, query, businessName);
  const list = query.trim() || showAll ? found : found.slice(0, SHOWN);

  function save() {
    if (!editing) return;
    const { id } = editing;
    const title = editing.title.trim();
    setEditing(null);
    if (!title) return;
    rename.mutate({ threadId: id, title }, { onError: () => askToast("That conversation could not be renamed", "Please try again.") });
  }

  function confirmDelete(t: AskThreadSummary) {
    remove.mutate(t.threadId, { onSuccess: () => onDeleted?.(t.threadId), onError: () => askToast("That conversation could not be deleted", "Please try again.") });
  }

  const body = (
    <>
      {all.length > 3 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={query} onValueChange={setQuery} placeholder="Search conversations" aria-label="Search conversations" className="h-8 w-full rounded-md border bg-background pl-7 pr-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" />
        </div>
      )}
      {threads.isError ? (
        <ErrorState what="your recent conversations" onRetry={() => void threads.refetch()} />
      ) : !threads.data ? (
        <LoadingState shape="list" label="Loading recent conversations" />
      ) : all.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Your conversations will be listed here.</p>
      ) : found.length === 0 ? (
        <p className="text-sm text-muted-foreground">No conversation matches &ldquo;{query.trim()}&rdquo;.</p>
      ) : (
        <ScrollArea className="max-h-72">
          <ScrollAreaViewport aria-label="Recent conversations" className="max-h-72 overflow-y-auto">
            <ScrollAreaContent>
              <ul className="flex flex-col">
                {list.map((t) => {
                  const biz = businessName(t);
                  const title = t.title ?? "Untitled conversation";
                  const when = new Date(t.updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
                  return (
                    <li key={t.threadId} className="flex items-start gap-1 border-t first:border-t-0">
                      <AskButton
                        variant="ghost"
                        className={cn("h-auto min-w-0 flex-1 flex-col items-start justify-start gap-px rounded-none py-2 text-left font-normal whitespace-normal", t.threadId === activeId && "bg-muted/40")}
                        aria-current={t.threadId === activeId ? "true" : undefined}
                        onClick={() => onOpen(t)}
                      >
                        <span className="w-full truncate font-semibold">{title}</span>
                        <span className="text-micro text-muted-foreground">{formatDate(t.updatedAt, null)}{biz ? ` · ${biz}` : ""}</span>
                      </AskButton>
                      <Menu
                        onAction={(value) => {
                          if (value === "rename") setEditing({ id: t.threadId, title: t.title ?? "" });
                          if (value === "delete") setDeleting(t);
                        }}
                      >
                        <MenuTrigger aria-label={`Actions for ${title}, ${when}`} className="mt-1.5 inline-flex size-7 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-open:bg-muted">
                          <MoreHorizontal className="size-4" aria-hidden />
                        </MenuTrigger>
                        <MenuContent className="z-[70] min-w-36 rounded-md border bg-popover p-1 text-sm shadow-md">
                          <MenuItem value="rename" className="cursor-default rounded px-2 py-1.5 outline-none data-highlighted:bg-muted">Rename</MenuItem>
                          <MenuItem value="delete" className="cursor-default rounded px-2 py-1.5 text-destructive outline-none data-highlighted:bg-destructive/10">Delete…</MenuItem>
                        </MenuContent>
                      </Menu>
                    </li>
                  );
                })}
              </ul>
            </ScrollAreaContent>
          </ScrollAreaViewport>
          <ScrollAreaScrollbar orientation="vertical" className="w-2 p-0.5">
            <ScrollAreaThumb className="rounded-full bg-border" />
          </ScrollAreaScrollbar>
        </ScrollArea>
      )}
      {!query.trim() && !showAll && found.length > SHOWN && (
        <AskButton variant="ghost" size="xs" className="self-start text-primary" onClick={() => setShowAll(true)}>
          Show all {found.length} conversations
        </AskButton>
      )}
    </>
  );

  return (
    <section data-slot="ask-recent" className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3.5">
      {collapsible ? (
        <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-1.5">
          <CollapsibleTrigger className="flex w-full items-center gap-1 text-left font-display text-[0.9375rem] font-semibold outline-none focus-visible:outline-2 focus-visible:outline-ring">
            {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
            Recent conversations
            {!open && all.length > 0 && <span className="text-micro font-normal text-muted-foreground">· {all.length}</span>}
          </CollapsibleTrigger>
          <CollapsiblePanel className="flex flex-col gap-1.5">{body}</CollapsiblePanel>
        </Collapsible>
      ) : (
        <>
          <h2 className="font-display text-[0.9375rem] font-semibold">Recent</h2>
          {body}
        </>
      )}

      <Dialog open={editing !== null} onOpenChange={(next) => !next && setEditing(null)}>
        <DialogBackdrop className="fixed inset-0 z-[80] bg-black/40" />
        <DialogContent className="fixed top-1/2 left-1/2 z-[90] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-4 shadow-xl">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <DialogTitle className="font-display text-base font-semibold">Rename conversation</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">Give it a name you will recognise in Recent.</DialogDescription>
            <Field name="title">
              <FieldLabel className="text-sm font-medium">Conversation name</FieldLabel>
              <Input value={editing?.title ?? ""} onValueChange={(title) => setEditing((e) => (e ? { ...e, title } : e))} maxLength={120} required className="h-9 w-full rounded-md border bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" />
            </Field>
            <div className="flex justify-end gap-2">
              <DialogClose render={<AskButton />}>Cancel rename</DialogClose>
              <AskButton type="submit" variant="primary" disabled={!editing?.title.trim()}>
                Save name
              </AskButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(next, details) => {
          if (next) return;
          if (details.returnValue === "confirm" && deleting) confirmDelete(deleting);
          setDeleting(null);
        }}
      >
        <AlertDialogBackdrop className="fixed inset-0 z-[80] bg-black/40" />
        <AlertDialogContent className="fixed top-1/2 left-1/2 z-[90] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-4 shadow-xl">
          <AlertDialogTitle className="font-display text-base font-semibold">Delete this conversation?</AlertDialogTitle>
          <AlertDialogDescription className="mt-1 text-sm text-muted-foreground">
            &ldquo;{deleting?.title ?? "Untitled conversation"}&rdquo; will no longer appear in Recent.
          </AlertDialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialogClose render={<AskButton />}>Keep conversation</AlertDialogClose>
            <AlertDialogClose value="confirm" data-agent-confirm={`Deletes the conversation "${deleting?.title ?? "Untitled conversation"}"`} render={<AskButton variant="danger" />}>
              Delete forever
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
