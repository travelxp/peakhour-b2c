"use client";

/**
 * Ask Peakhour: the docked panel. There is no floating button any more: the header's "Ask or go to..." box (Cmd or Ctrl + K) is the way in,
 * and it asks this panel to open through `openAsk()` (lib/dashboard-events). Mounted once in the dashboard layout.
 *
 * It sits on the right edge beside the page the member was on (full screen on a phone) and keeps its conversation across close and
 * reopen. "Open full page" goes to /dashboard/ask, which shows the same conversation.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, Plus, Sparkles, X } from "lucide-react";
import { AskButton } from "@/components/ask/ask-ui";
import { cn } from "@/lib/utils";
import { OPEN_ASK_EVENT } from "@/lib/dashboard-events";
import { useAuth } from "@/providers/auth-provider";
import { useAskBusinessChange } from "@/hooks/use-ask-business-change";
import { askPageUrl, forgetOpenThread, recallOpenThread, rememberOpenThread, sessionThreadStorage } from "@/lib/ask-open-thread";
import { AskWorkspace, newThreadId } from "./ask-workspace";

export function AskLauncher() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Minted on first open (client only, so no hydration mismatch). Kept while closed so the conversation survives.
  const [threadId, setThreadId] = useState<string | null>(null);
  const [resume, setResume] = useState(false);
  const [seed, setSeed] = useState<string | undefined>();
  // True once the conversation exists on the server: a thread was reopened, or its first question went out. Only then is its id remembered or linked, so a refresh never
  // asks the api for an id it never saved.
  const [started, setStarted] = useState(false);
  const { user, business } = useAuth();
  const userId = user?._id;
  const businessId = business?._id;
  // Read at open time, from refs, so the open handler (registered once) sees the current user and business.
  const who = useRef({ userId, businessId });
  // The business the open thread belongs to: a business switch starts a fresh conversation, unless the thread was opened for the new business.
  const threadBusiness = useRef<string | undefined>(businessId);
  const threadRef = useRef<string | null>(null);
  useEffect(() => {
    who.current = { userId, businessId };
    threadRef.current = threadId;
  });

  useEffect(() => {
    const show = (e: Event) => {
      const q = (e as CustomEvent<{ question?: string }>).detail?.question;
      // The full Ask page already hosts the conversation and the panel is not drawn over it, so open that page (with the typed
      // question) instead of opening a panel nobody can see, which would then pop open on the next page.
      if (window.location.pathname === "/dashboard/ask") {
        router.push(q ? `/dashboard/ask?q=${encodeURIComponent(q)}` : "/dashboard/ask");
        return;
      }
      // A hard refresh lost the thread id: the first open takes the one this tab left open in this business (the thread is fetched and reopened with its messages;
      // a deleted or foreign one starts a new conversation, quietly, through `onThreadGone`).
      const saved = q ? null : recallOpenThread(sessionThreadStorage(), who.current.userId, who.current.businessId);
      if (saved && !threadRef.current) {
        threadBusiness.current = who.current.businessId;
        setResume(true);
        setStarted(true);
        setThreadId(saved);
      } else {
        if (!threadRef.current) threadBusiness.current = who.current.businessId;
        setThreadId((id) => id ?? newThreadId());
      }
      if (q) {
        // A typed question starts a fresh conversation with the question in the composer.
        threadBusiness.current = who.current.businessId;
        setThreadId(newThreadId());
        setResume(false);
        setStarted(false);
        setSeed(q);
      }
      setOpen(true);
    };
    window.addEventListener(OPEN_ASK_EVENT, show);
    return () => window.removeEventListener(OPEN_ASK_EVENT, show);
  }, [router]);

  // The open conversation is remembered per user and business, so a hard refresh opens it again.
  useEffect(() => {
    if (threadId && started && threadBusiness.current === businessId) rememberOpenThread(sessionThreadStorage(), userId, businessId, threadId);
  }, [threadId, started, userId, businessId]);

  // Escape closes it, like the dialogs around it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const fresh = (forget = true) => {
    if (forget) forgetOpenThread(sessionThreadStorage(), userId, businessId);
    threadBusiness.current = businessId;
    setThreadId(newThreadId());
    setResume(false);
    setStarted(false);
    setSeed(undefined);
  };

  // A conversation belongs to one business: switching leaves the other business's remembered thread alone and takes up the new business's own (or starts a new one).
  useAskBusinessChange(() => {
    if (!threadRef.current || threadBusiness.current === businessId) return;
    const saved = recallOpenThread(sessionThreadStorage(), userId, businessId);
    if (!saved) return fresh(false);
    threadBusiness.current = businessId;
    setThreadId(saved);
    setResume(true);
    setStarted(true);
    setSeed(undefined);
  });

  // The full-page /dashboard/ask surface already hosts the conversation; do not also dock one over it.
  if (pathname === "/dashboard/ask" || !threadId) return null;

  return (
    <aside
      aria-label="Ask Peakhour"
      data-slot="ask-panel"
      data-agent-hidden=""
      data-open={open ? "" : undefined}
      className={cn(
        "fixed inset-y-0 right-0 z-50 w-full flex-col border-l bg-background shadow-2xl md:top-14 md:w-104 md:z-40",
        open ? "flex" : "hidden",
      )}
    >
      <div className="flex items-center gap-2 border-b px-4 py-2.5">
        <Sparkles className="size-4 text-brand-label" aria-hidden />
        <h2 className="flex-1 font-display text-[0.9375rem] font-semibold">Ask Peakhour</h2>
        <AskButton size="sm" onClick={() => fresh()}>
          <Plus className="size-3.5" aria-hidden />
          New conversation
        </AskButton>
        <AskButton variant="ghost" size="icon-sm" aria-label="Open Ask Peakhour as a full page" title="Open full page" render={<Link href={askPageUrl(started ? threadId : null)} onClick={() => setOpen(false)} />}>
          <ExternalLink className="size-4" aria-hidden />
        </AskButton>
        <AskButton variant="ghost" size="icon-sm" onClick={() => setOpen(false)} aria-label="Close Ask Peakhour">
          <X className="size-4" aria-hidden />
        </AskButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <AskWorkspace
          // A new key per conversation gives the composer a clean state; the same key while closed keeps the thread.
          key={`${threadId}:${resume}`}
          threadId={threadId}
          resume={resume}
          initialInput={seed}
          sendInitial
          autoFocus={open}
          recentCollapsible
          onThreadDeleted={(id) => id === threadId && fresh()}
          onThreadGone={(id) => id === threadId && fresh()}
          onStarted={() => setStarted(true)}
          onOpenThread={(t) => {
            threadBusiness.current = t.businessId;
            setThreadId(t.threadId);
            setStarted(true);
            setResume(true);
            setSeed(undefined);
          }}
        />
      </div>
    </aside>
  );
}
