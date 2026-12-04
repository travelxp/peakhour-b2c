"use client";

/**
 * Ask Peakhour: the conversation component shared by the docked panel and the full-page /dashboard/ask deep link.
 * Top: the "Using:" chips ("this page" is a hint the member can take off; the answer is always about the whole org), the thread and
 * composer. Below (or beside, on the full page): Recent conversations. Opening one re-opens it with its messages.
 */

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { UIMessage } from "ai";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import { useAskThread, useAskThreads, type AskThreadSummary } from "@/hooks/use-ask-threads";
import { LoadingState, ErrorState } from "@/components/console/page-states";
import { AskConversation } from "@/components/ask/ask-conversation";
import { askPageLabel } from "@/lib/ask-page";
import { formatDate } from "@/lib/locale";

export function newThreadId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `ask-${crypto.randomUUID()}`;
  return `ask-${Math.random().toString(36).slice(2)}${Date.now()}`;
}

/** "Using: [this page ✕] [Whole org · N businesses]". The page chip is a toggle; the org chip is the scope and is always on. */
export function UsingChips({ pageLabel, usePage, onUsePage, businessCount }: { pageLabel: string | null; usePage: boolean; onUsePage: (on: boolean) => void; businessCount: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b px-4 py-2 text-sm" data-slot="ask-using">
      <span className="text-muted-foreground">Using:</span>
      {pageLabel && (
        <button
          type="button"
          aria-pressed={usePage}
          onClick={() => onUsePage(!usePage)}
          className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-micro font-medium focus-visible:outline-2 focus-visible:outline-ring", usePage ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground line-through")}
        >
          {pageLabel}
          {usePage && <X className="size-3" aria-label="Stop using this page" />}
        </button>
      )}
      <span className="rounded-full border bg-card px-2.5 py-0.5 text-micro font-medium">
        Whole org{businessCount > 1 ? ` · ${businessCount} businesses` : ""}
      </span>
    </div>
  );
}

/** The saved thread being re-opened. Waits for its messages, then mounts the conversation seeded with them. */
function ResumedConversation({ threadId, usePage, className }: { threadId: string; usePage: boolean; className?: string }) {
  const thread = useAskThread(threadId);
  if (thread.isError) return <ErrorState what="this conversation" onRetry={() => void thread.refetch()} className={className} />;
  if (!thread.data) return <LoadingState shape="list" label="Opening the conversation" className={className} />;
  return <AskConversation key={threadId} threadId={threadId} usePage={usePage} initialMessages={thread.data.messages as UIMessage[]} className={className} autoFocus={false} />;
}

export function RecentThreads({ onOpen, activeId }: { onOpen: (t: AskThreadSummary) => void; activeId?: string | null }) {
  const threads = useAskThreads();
  return (
    <section data-slot="ask-recent" className="flex flex-col gap-1.5 rounded-lg border bg-card px-4 py-3.5">
      <h2 className="font-display text-[0.9375rem] font-semibold">Recent</h2>
      {threads.isError ? (
        <ErrorState what="your recent conversations" onRetry={() => void threads.refetch()} />
      ) : !threads.data ? (
        <LoadingState shape="list" label="Loading recent conversations" />
      ) : threads.data.threads.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet. Your conversations will be listed here.</p>
      ) : (
        <ul className="flex flex-col">
          {threads.data.threads.slice(0, 8).map((t) => (
            <li key={t.threadId} className="border-t first:border-t-0">
              <button type="button" onClick={() => onOpen(t)} aria-current={t.threadId === activeId ? "true" : undefined} className="flex w-full flex-col gap-px py-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring">
                <span className="font-semibold">{t.title ?? "Untitled conversation"}</span>
                <span className="text-micro text-muted-foreground">{formatDate(t.updatedAt, null)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The thread state is owned by the caller so "New conversation" can live in its header: pass `threadId` (a fresh one for a new
 * conversation) and `resume` when the id belongs to a saved thread.
 */
export function AskWorkspace({ threadId, resume, onOpenThread, initialInput, autoFocus, className, showRecent = true, recentBeside = false }: {
  threadId: string;
  resume: boolean;
  onOpenThread: (t: AskThreadSummary) => void;
  initialInput?: string;
  autoFocus?: boolean;
  className?: string;
  showRecent?: boolean;
  /** Full page: Recent beside the conversation (from lg up). */
  recentBeside?: boolean;
}) {
  const pathname = usePathname();
  const { businesses } = useAuth();
  const [usePage, setUsePage] = useState(true);
  // The page Ask uses is the one the member was on, not /dashboard/ask itself.
  const pageLabel = pathname === "/dashboard/ask" ? null : askPageLabel(pathname);
  const body = resume ? (
    <ResumedConversation threadId={threadId} usePage={usePage && !!pageLabel} className="flex-1 overflow-hidden" />
  ) : (
    <AskConversation threadId={threadId} usePage={usePage && !!pageLabel} initialInput={initialInput} autoFocus={autoFocus} className="flex-1 overflow-hidden" />
  );
  return (
    <div className={cn("flex min-h-0 flex-1 gap-4", recentBeside ? "flex-col lg:flex-row" : "flex-col", className)}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card">
        <UsingChips pageLabel={pageLabel} usePage={usePage} onUsePage={setUsePage} businessCount={businesses?.length ?? 1} />
        {body}
      </div>
      {showRecent && (
        <div className={cn(recentBeside && "lg:w-72 lg:flex-none", !recentBeside && "max-h-60 overflow-y-auto")}>
          <RecentThreads onOpen={onOpenThread} activeId={resume ? threadId : null} />
        </div>
      )}
    </div>
  );
}
