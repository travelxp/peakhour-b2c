"use client";

import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Search } from "lucide-react";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Input } from "@ui-sdk/react/input";
import { ScrollArea, ScrollAreaContent, ScrollAreaScrollbar, ScrollAreaThumb, ScrollAreaViewport } from "@ui-sdk/react/scroll-area";
import { cn } from "@/lib/utils";
import { AskButton } from "@/components/ask/ask-ui";
import { LazyBoundary } from "@/components/ask/lazy-boundary";
import { clearHandoffs, clearPress, noteStandInLeaving, notePress, takeFocusFromStandIn } from "@/components/ask/ask-menu-handoff";
import { askToast } from "@/components/ask/ask-toast";
import { LoadingState, ErrorState } from "@/components/console/page-states";
import { useAskThreads, useDeleteAskThread, useRenameAskThread, type AskThreadSummary } from "@/hooks/use-ask-threads";
import { useAuth } from "@/providers/auth-provider";
import { useDebounced } from "@/hooks/use-debounced";
import { useLocale } from "@/hooks/use-locale";

const SHOWN = 8;

// LOADED ON DEMAND (bundle budget): the row menu, the rename dialog and the delete confirm. Until they arrive a stand-in of the same look shows. A press made before the
// code arrives is kept (the menu opens, or the dialog's state is already set) and shown the moment it loads. The code is also fetched when the browser is idle.
type Parts = typeof import("@/components/ask/ask-recent-parts");
let parts: Promise<Parts> | undefined;
// One import for every row; a failed one is forgotten, so the next try asks again.
const loadParts = () => (parts ??= import("@/components/ask/ask-recent-parts").catch((e) => {
  parts = undefined;
  throw e;
}));
const makeLazyMenu = () => lazy(() => loadParts().then((m) => ({ default: m.ThreadMenu })));
const makeLazyDialogs = () => lazy(() => loadParts().then((m) => ({ default: m.RecentDialogs })));
const MENU_TRIGGER_CLASS = "mt-1.5 inline-flex size-7 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-open:bg-muted";

/** The stand-in for the row menu. It tells ask-menu-handoff what it had (focus) as it goes, so the real menu keeps it. */
function MenuStandIn({ id, label, busy, failed, onPress }: { id: string; label: string; busy?: boolean; failed?: boolean; onPress: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = ref.current;
    // A stand-in that takes over from one that had focus (the retry after a failed load) keeps it. A failed one ends any press that was waiting.
    if (takeFocusFromStandIn(id)) button?.focus();
    if (failed) clearPress(id);
    return () => noteStandInLeaving(id, button);
  }, [id, failed]);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={failed ? `${label}, could not load, press to try again` : label}
      aria-haspopup="menu"
      aria-busy={busy || undefined}
      onPointerEnter={() => void loadParts().catch(() => {})}
      onFocus={() => void loadParts().catch(() => {})}
      onClick={(e) => {
        // Some browsers do not focus a button on click; the press is only kept while this button has focus, so take it.
        e.currentTarget.focus();
        notePress(id, { sticky: failed });
        onPress();
      }}
      className={MENU_TRIGGER_CLASS}
    >
      <MoreHorizontal className="size-4" aria-hidden />
    </button>
  );
}

function ThreadMenuLazy({ id, label, onAction }: { id: string; label: string; onAction: (value: "rename" | "delete") => void }) {
  // A lazy component that failed to load stays failed, so a retry makes a fresh one.
  const [Menu, setMenu] = useState(makeLazyMenu);
  const [asked, setAsked] = useState(false);
  return (
    <LazyBoundary
      fallback={(retry) => (
        <MenuStandIn
          id={id}
          label={label}
          failed
          onPress={() => {
            setMenu(makeLazyMenu);
            retry();
          }}
        />
      )}
    >
      <Suspense fallback={<MenuStandIn id={id} label={label} busy={asked} onPress={() => setAsked(true)} />}>
        <Menu label={label} threadId={id} onAction={onAction} />
      </Suspense>
    </LazyBoundary>
  );
}

/**
 * Recent conversations across the member's businesses (the api lists and searches them: `scope=all`, `q`), the business each belongs to,
 * rename and delete. A conversation of another business offers "Switch to <business>", which switches and then opens it. In the docked panel it collapses (`collapsible`) so the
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
  const [query, setQuery] = useState("");
  const q = useDebounced(query, 250);
  const threads = useAskThreads({ scope: "all", q });
  const rename = useRenameAskThread();
  const remove = useDeleteAskThread();
  const { switchBusiness } = useAuth();
  const { formatDate, formatDateTime } = useLocale(); // the BUSINESS's zone: never the browser's, never India time
  const [open, setOpen] = useState(!collapsible);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState<AskThreadSummary | null>(null);
  // Once a dialog has been wanted it stays mounted, so closing it can hand focus back to the control that opened it.
  const [partsWanted, setPartsWanted] = useState(false);
  const [Dialogs, setDialogs] = useState(makeLazyDialogs);
  useEffect(() => {
    if (editing !== null || deleting !== null) setPartsWanted(true);
  }, [editing, deleting]);
  // What a stand-in was holding dies with this list: a later visit must not open a menu from it.
  useEffect(() => clearHandoffs, []);
  // Fetch the menu and dialogs when the browser is idle, after first paint, so the first press finds them ready.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => void loadParts().catch(() => {}));
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => void loadParts().catch(() => {}), 1500);
    return () => window.clearTimeout(id);
  }, []);

  const [switching, setSwitching] = useState<string | null>(null);
  const found = threads.data?.threads ?? [];
  // The list on screen belongs to the previous search until the new answer lands: it is dimmed, and opening a row waits.
  const stale = threads.isPlaceholderData;
  const searching = query.trim().length > 0;
  const list = searching || showAll ? found : found.slice(0, SHOWN);

  // A thread of another business can only be read once that business is the open one: switch first, then open it.
  async function openThread(t: AskThreadSummary) {
    if (stale) return;
    if (t.isCurrentBusiness) return onOpen(t);
    setSwitching(t.threadId);
    try {
      await switchBusiness(t.businessId, { announce: true });
      onOpen(t);
    } catch {
      askToast("Could not switch business", "Please try again.");
    } finally {
      setSwitching(null);
    }
  }

  function save() {
    if (!editing) return;
    const { id } = editing;
    const title = editing.title.trim();
    setEditing(null);
    if (!title) return;
    rename.mutate({ threadId: id, title }, { onError: () => askToast("That conversation could not be renamed", "Please try again.") });
  }

  function confirmDelete(t: AskThreadSummary) {
    remove.mutate({ threadId: t.threadId }, { onSuccess: () => onDeleted?.(t.threadId), onError: () => askToast("That conversation could not be deleted", "Please try again.") });
  }

  const body = (
    <>
      {(found.length > 3 || searching) && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={query} onValueChange={setQuery} placeholder="Search conversations" aria-label="Search conversations" className="h-8 w-full rounded-md border bg-background pl-7 pr-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" />
        </div>
      )}
      {threads.isError ? (
        <ErrorState what="your recent conversations" onRetry={() => void threads.refetch()} />
      ) : !threads.data ? (
        <LoadingState shape="list" label="Loading recent conversations" />
      ) : found.length === 0 && !searching ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Your conversations will be listed here.</p>
      ) : found.length === 0 && stale ? null : found.length === 0 ? (
        <p className="text-sm text-muted-foreground">No conversation matches &ldquo;{query.trim()}&rdquo;.</p>
      ) : (
        <ScrollArea className={cn("max-h-72", stale && "opacity-60")} aria-busy={stale}>
          <ScrollAreaViewport aria-label="Recent conversations" className="max-h-72 overflow-y-auto">
            <ScrollAreaContent>
              <ul className="flex flex-col">
                {list.map((t) => {
                  const biz = t.businessName;
                  const away = !t.isCurrentBusiness;
                  const title = t.title ?? "Untitled conversation";
                  const when = formatDateTime(t.updatedAt);
                  return (
                    <li key={t.threadId} className="flex items-start gap-1 border-t first:border-t-0">
                      <AskButton
                        variant="ghost"
                        className={cn("h-auto min-w-0 flex-1 flex-col items-start justify-start gap-px rounded-none py-2 text-left font-normal whitespace-normal", t.threadId === activeId && "bg-muted/40")}
                        aria-current={t.threadId === activeId ? "true" : undefined}
                        disabled={stale || switching === t.threadId}
                        onClick={() => void openThread(t)}
                      >
                        <span className="w-full truncate font-semibold">{title}</span>
                        <span className="text-micro text-muted-foreground">{formatDate(t.updatedAt)}{biz ? ` · ${biz}` : ""}</span>
                        {away && <span className="text-micro font-medium text-primary">Switch to {biz ?? "that business"}</span>}
                      </AskButton>
                      <ThreadMenuLazy
                        id={t.threadId}
                        label={`Actions for ${title}, ${when}`}
                        onAction={(value) => {
                          if (value === "rename") setEditing({ id: t.threadId, title: t.title ?? "" });
                          if (value === "delete") setDeleting(t);
                        }}
                      />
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
      {!searching && !showAll && found.length > SHOWN && (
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
            {!open && found.length > 0 && <span className="text-micro font-normal text-muted-foreground">· {found.length}</span>}
          </CollapsibleTrigger>
          <CollapsiblePanel className="flex flex-col gap-1.5">{body}</CollapsiblePanel>
        </Collapsible>
      ) : (
        <>
          <h2 className="font-display text-[0.9375rem] font-semibold">Recent</h2>
          {body}
        </>
      )}

      {(editing !== null || deleting !== null || partsWanted) && (
        <LazyBoundary
          fallback={() => null}
          onError={() => {
            setEditing(null);
            setDeleting(null);
            setPartsWanted(false);
            setDialogs(makeLazyDialogs);
            askToast("Could not open that", "Please try again.");
          }}
        >
        <Suspense fallback={null}>
          <Dialogs
            editing={editing}
            onEditing={setEditing}
            onSave={save}
            deleting={deleting}
            onDeleteClose={(confirmed) => {
              if (confirmed && deleting) confirmDelete(deleting);
              setDeleting(null);
            }}
          />
        </Suspense>
        </LazyBoundary>
      )}
    </section>
  );
}
