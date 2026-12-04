import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ConversationsActions } from "@/components/inbox/conversations-actions";
import { ConversationsBody } from "@/components/inbox/conversations-body";
import { LoadingState } from "@/components/console";
import { INBOX_SUBTITLE } from "@/lib/inbox-view";
import { legacyInboxTarget } from "@/lib/inbox-routes";

/**
 * Inbox › Conversations (T2 work queue). The old tabs moved out: Insights to What customers ask about, Leads to Leads, Google reviews
 * to Presence › Reviews, so an old `?tab=` address is sent there (the other parameters of a Conversations link are kept as they are).
 */
export default async function InboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const moved = legacyInboxTarget(sp.tab);
  if (moved) redirect(moved);
  return (
    <PageShell width="wide">
      <PageHeader title="Conversations" description={INBOX_SUBTITLE} actions={<ConversationsActions />} />
      <Suspense fallback={<LoadingState shape="split" label="Loading conversations" />}>
        <ConversationsBody />
      </Suspense>
    </PageShell>
  );
}
