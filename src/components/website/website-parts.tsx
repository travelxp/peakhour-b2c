"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/console/page-states";
import { CONNECTION_WORDS } from "@/lib/channel-connection";

/** "Sync now" with its "synced ..." words: in the header of every Website page. */
export function SyncNow({ onSync, pending, syncedText }: { onSync: () => void; pending: boolean; syncedText?: string }) {
  return (
    <>
      <Button variant="outline" disabled={pending} onClick={onSync}>
        <RefreshCw aria-hidden className={`size-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Syncing…" : "Sync now"}
      </Button>
      {syncedText ? <span className="text-sm text-muted-foreground">{syncedText}</span> : null}
    </>
  );
}

/** The Google account is not connected, or its connection expired. */
export function NotConnected({ what, expired }: { what: string; expired: boolean }) {
  return (
    <EmptyState
      title={expired ? CONNECTION_WORDS.needs_reconnect : CONNECTION_WORDS.not_connected}
      text={expired ? `Your ${what} login stopped working. Reconnect to resume syncing.` : `Connect ${what} to see these numbers.`}
      action={
        <Button asChild size="sm">
          <Link href="/dashboard/integrations">{expired ? "Reconnect" : "Go to Connected accounts"}</Link>
        </Button>
      }
    />
  );
}

/** A plain list card with a heading, for Top pages, Site health and What changed. */
export function ListCard({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside ? <span className="text-micro text-muted-foreground">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}
