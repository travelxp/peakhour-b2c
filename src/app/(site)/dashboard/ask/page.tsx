"use client";

/**
 * Ask Peakhour, full page: the deep link to the same conversation the docked panel shows (the panel's "Open full page"). Supports
 * a `?q=` deep link that is sent as the first question (typed on Home or in the header box). threadId is minted client-side and reset by "New conversation".
 * On this page there is no page hint: the answer is about the whole org.
 */

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { AskButton } from "@/components/ask/ask-ui";
import { AskWorkspace, newThreadId } from "@/components/ask/ask-workspace";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";

function AskPageInner() {
  const searchParams = useSearchParams();
  const initialInput = searchParams.get("q") ?? undefined;
  const [threadId, setThreadId] = useState<string>(() => newThreadId());
  const [resume, setResume] = useState(false);

  return (
    // `fill`: the shell owns the chrome measurement, so the thread scrolls inside the page rather than growing it.
    <PageShell width="wide" fill className="space-y-3 sm:space-y-3">
      <PageHeader
        title="Ask Peakhour"
        description="Opened from the header or Cmd or Ctrl + K on any page. It answers about the whole org and uses the page you were on as a hint."
        actions={
          <AskButton
            onClick={() => {
              setThreadId(newThreadId());
              setResume(false);
            }}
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
        }}
        onOpenThread={(t) => {
          setThreadId(t.threadId);
          setResume(true);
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
