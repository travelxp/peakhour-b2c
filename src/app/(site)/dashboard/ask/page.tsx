"use client";

/**
 * Ask Peakhour, full page: the deep link to the same conversation the docked panel shows (the panel's "Open full page"). Supports
 * a `?q=` deep link that is sent as the first question (typed on Home or in the header box). threadId is minted client-side and reset by "New conversation".
 * On this page there is no page hint: the answer is about the whole org.
 */

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { AskButton } from "@/components/ask/ask-ui";
import { AskWorkspace, newThreadId } from "@/components/ask/ask-workspace";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { useAuth } from "@/providers/auth-provider";
import { useAskBusinessChange } from "@/hooks/use-ask-business-change";
import { askPageUrl, threadFromSearch } from "@/lib/ask-open-thread";

function AskPageInner() {
  const searchParams = useSearchParams();
  const q = searchParams.get("q");
  // A hard refresh keeps `?thread=<id>` in the address: that thread is fetched and reopened with its messages (a deleted one or one of another business starts a new
  // conversation, quietly, and a reopened thread never sends a question again).
  const [fromAddress] = useState(() => (q ? null : threadFromSearch(searchParams)));
  const [threadId, setThreadId] = useState<string>(() => fromAddress ?? newThreadId());
  const [resume, setResume] = useState(Boolean(fromAddress));
  // True once the conversation exists on the server (reopened, or its first question went out): only then does the address name it.
  const [started, setStarted] = useState(Boolean(fromAddress));
  const businessId = useAuth().business?._id;
  const threadBusiness = useRef<string | undefined>(businessId);
  // The typed question is taken from the address once (while rendering, so the conversation mounts once with it and sends it once), and the address is then cleaned,
  // so a reload or Back does not ask it again. `taken` forgets it once the address no longer has it, so the same question typed again is asked again.
  const [initialInput, setInitialInput] = useState<string | undefined>();
  const [taken, setTaken] = useState<string | null>(null);
  if (q && q !== taken) {
    setTaken(q);
    setInitialInput(q);
    setThreadId(newThreadId());
    setResume(false);
    setStarted(false);
  } else if (!q && taken !== null) {
    setTaken(null);
  }
  // The address always names the open thread (and drops a consumed `?q=`), so a reload or Back reopens this conversation instead of asking again.
  // It is rewritten whenever it differs (the panel's open event or a link to the bare page drops `?thread=` while this page stays mounted).
  const threadParam = searchParams.get("thread");
  useEffect(() => {
    const want = askPageUrl(started ? threadId : null);
    if (window.location.pathname + window.location.search !== want) window.history.replaceState(window.history.state, "", want);
  }, [threadId, started, q, threadParam]);
  const fresh = () => {
    threadBusiness.current = businessId;
    setThreadId(newThreadId());
    setResume(false);
    setStarted(false);
    setInitialInput(undefined);
  };
  // A conversation belongs to one business: switching starts a new one (unless the thread was just opened for the new business).
  useAskBusinessChange(() => {
    if (threadBusiness.current !== businessId) fresh();
  });

  return (
    // `fill`: the shell owns the chrome measurement, so the thread scrolls inside the page rather than growing it.
    <PageShell width="wide" fill className="space-y-3 sm:space-y-3">
      <PageHeader
        title="Ask Peakhour"
        description="Opened from the header or Cmd or Ctrl + K on any page. It answers about the whole org and uses the page you were on as a hint."
        actions={
          <AskButton
            onClick={fresh}
          >
            <Plus className="size-4" aria-hidden />
            New conversation
          </AskButton>
        }
      />
      <AskWorkspace
        // A new `?q=` re-seeds the composer.
        key={`${threadId}:${resume}:${initialInput ?? ""}`}
        threadId={threadId}
        resume={resume}
        initialInput={initialInput}
        sendInitial
        recentBeside
        onThreadDeleted={(id) => {
          if (id !== threadId) return;
          setThreadId(newThreadId());
          setResume(false);
          setInitialInput(undefined);
        }}
        onStarted={() => setStarted(true)}
        onThreadGone={(id) => {
          if (id === threadId) fresh();
        }}
        onOpenThread={(t) => {
          threadBusiness.current = t.businessId;
          setThreadId(t.threadId);
          setStarted(true);
          setResume(true);
          setInitialInput(undefined);
        }}
      />
    </PageShell>
  );
}

export default function AskPage() {
  // useSearchParams requires a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <AskPageInner />
    </Suspense>
  );
}
