import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ConversationsActions } from "@/components/inbox/conversations-actions";
import { ConversationsBody } from "@/components/inbox/conversations-body";
import { LoadingState } from "@/components/console/page-states";
import { INBOX_SUBTITLE } from "@/lib/inbox-view";
import { legacyInboxTarget } from "@/lib/inbox-routes";
import { withQuery } from "@/lib/redirect-with-query";

/**
 * Inbox › Conversations (T2 work queue). The old tabs moved out: Insights to What customers ask about, Leads to Leads, Google reviews
 * to Presence › Reviews, so an old `?tab=` address is sent there (its other parameters go with it).
 */
export default async function InboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const moved = legacyInboxTarget(sp.tab);
  if (moved) {
    // the rest of the query (a window, an item) goes with it; the hash stays at the end
    const [path, hash] = moved.split("#");
    const rest = Object.fromEntries(Object.entries(sp).filter(([k]) => k !== "tab"));
    redirect(withQuery(path, rest) + (hash ? "#" + hash : ""));
  }
  return (
    <PageShell width="wide">
      <PageHeader title="Conversations" description={INBOX_SUBTITLE} actions={<ConversationsActions />} />
      <Suspense fallback={<LoadingState shape="split" label="Loading conversations" />}>
        <ConversationsBody />
      </Suspense>
    </PageShell>
  );
}
