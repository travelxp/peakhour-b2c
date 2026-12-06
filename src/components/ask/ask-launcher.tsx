"use client";

/**
 * Ask Peakhour: the docked panel. There is no floating button any more: the header's "Ask or go to..." box (Cmd or Ctrl + K) is the way in,
 * and it asks this panel to open through `openAsk()` (lib/dashboard-events). Mounted once in the dashboard layout.
 *
 * It sits on the right edge beside the page the member was on (full screen on a phone) and keeps its conversation across close and
 * reopen. "Open full page" goes to /dashboard/ask, which shows the same conversation.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OPEN_ASK_EVENT } from "@/lib/dashboard-events";
import { AskWorkspace, newThreadId } from "./ask-workspace";

export function AskLauncher() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Minted on first open (client only, so no hydration mismatch). Kept while closed so the conversation survives.
  const [threadId, setThreadId] = useState<string | null>(null);
  const [resume, setResume] = useState(false);
  const [seed, setSeed] = useState<string | undefined>();

  useEffect(() => {
    const show = (e: Event) => {
      const q = (e as CustomEvent<{ question?: string }>).detail?.question;
      // The full Ask page already hosts the conversation and the panel is not drawn over it, so open that page (with the typed
      // question) instead of opening a panel nobody can see, which would then pop open on the next page.
      if (window.location.pathname === "/dashboard/ask") {
        router.push(q ? `/dashboard/ask?q=${encodeURIComponent(q)}` : "/dashboard/ask");
        return;
      }
      setThreadId((id) => id ?? newThreadId());
      if (q) {
        // A typed question starts a fresh conversation with the question in the composer.
        setThreadId(newThreadId());
        setResume(false);
        setSeed(q);
      }
      setOpen(true);
    };
    window.addEventListener(OPEN_ASK_EVENT, show);
    return () => window.removeEventListener(OPEN_ASK_EVENT, show);
  }, [router]);

  // Escape closes it, like the dialogs around it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // The full-page /dashboard/ask surface already hosts the conversation; do not also dock one over it.
  if (pathname === "/dashboard/ask" || !threadId) return null;

  const fresh = () => {
    setThreadId(newThreadId());
    setResume(false);
    setSeed(undefined);
  };

  return (
    <aside
      role="complementary"
      aria-label="Ask Peakhour"
      data-slot="ask-panel"
      data-open={open ? "" : undefined}
      className={cn(
        "fixed inset-y-0 right-0 z-50 w-full flex-col border-l bg-background shadow-2xl md:top-14 md:w-104 md:z-40",
        open ? "flex" : "hidden",
      )}
    >
      <div className="flex items-center gap-2 border-b px-4 py-2.5">
        <Sparkles className="size-4 text-brand-label" aria-hidden />
        <h2 className="flex-1 font-display text-[0.9375rem] font-semibold">Ask Peakhour</h2>
        <Button variant="outline" size="sm" onClick={fresh}>
          <Plus className="size-3.5" aria-hidden />
          New conversation
        </Button>
        <Button variant="ghost" size="icon" className="size-8" asChild>
          <Link href="/dashboard/ask" aria-label="Open Ask Peakhour as a full page" title="Open full page" onClick={() => setOpen(false)}>
            <ExternalLink className="size-4" aria-hidden />
          </Link>
        </Button>
        <Button variant="ghost" size="icon" className="size-8" onClick={() => setOpen(false)} aria-label="Close Ask Peakhour">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-3">
        <AskWorkspace
          // A new key per conversation gives the composer a clean state; the same key while closed keeps the thread.
          key={`${threadId}:${resume}`}
          threadId={threadId}
          resume={resume}
          initialInput={seed}
          autoFocus={open}
          recentCollapsible
          onThreadDeleted={(id) => id === threadId && fresh()}
          onOpenThread={(t) => {
            setThreadId(t.threadId);
            setResume(true);
            setSeed(undefined);
          }}
        />
      </div>
    </aside>
  );
}
