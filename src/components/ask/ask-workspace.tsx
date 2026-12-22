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
import { AskToasts } from "@/components/ask/ask-toast";
import { cn } from "@/lib/utils";
import { useAuth } from "@/providers/auth-provider";
import { useAskThread, type AskThreadSummary } from "@/hooks/use-ask-threads";
import { LoadingState, ErrorState } from "@/components/console/page-states";
import { AskConversation } from "@/components/ask/ask-conversation";
import { askPageLabel } from "@/lib/ask-page";
import { RecentThreads } from "@/components/ask/ask-recent";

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
          data-pressed={usePage ? "" : undefined}
          onClick={() => onUsePage(!usePage)}
          aria-label={`Use ${pageLabel} as a hint`}
          className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-micro font-medium outline-none focus-visible:outline-2 focus-visible:outline-ring", usePage ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground line-through")}
        >
          {pageLabel}
          {usePage && <X className="size-3" aria-hidden />}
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

/**
 * The thread state is owned by the caller so "New conversation" can live in its header: pass `threadId` (a fresh one for a new
 * conversation) and `resume` when the id belongs to a saved thread.
 */
export function AskWorkspace({ threadId, resume, onOpenThread, onThreadDeleted, recentCollapsible = false, initialInput, sendInitial = false, autoFocus, className, showRecent = true, recentBeside = false }: {
  threadId: string;
  resume: boolean;
  onOpenThread: (t: AskThreadSummary) => void;
  /** A conversation was deleted from Recent: leave it if it was the open one. */
  onThreadDeleted?: (threadId: string) => void;
  /** The docked panel collapses Recent to keep room for the conversation. */
  recentCollapsible?: boolean;
  initialInput?: string;
  /** Send `initialInput` as the first question instead of leaving it in the composer. */
  sendInitial?: boolean;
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
    <AskConversation threadId={threadId} usePage={usePage && !!pageLabel} initialInput={initialInput} sendInitial={sendInitial} autoFocus={autoFocus} className="flex-1 overflow-hidden" />
  );
  return (
    <div data-agent-hidden="" className={cn("flex min-h-0 flex-1 gap-4", recentBeside ? "flex-col lg:flex-row" : "flex-col", className)}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card">
        <UsingChips pageLabel={pageLabel} usePage={usePage} onUsePage={setUsePage} businessCount={businesses?.length ?? 1} />
        {body}
      </div>
      {showRecent && (
        <div className={cn(recentBeside && "lg:w-72 lg:flex-none", !recentBeside && "max-h-60 overflow-y-auto")}>
          <RecentThreads onOpen={onOpenThread} onDeleted={onThreadDeleted} activeId={resume ? threadId : null} collapsible={recentCollapsible} />
        </div>
      )}
      <AskToasts />
    </div>
  );
}
