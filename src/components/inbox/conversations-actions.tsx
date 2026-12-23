"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console/status-pill";
import { useNeedsYou } from "@/hooks/use-needs-you";

/** The header's right side: how many conversations are open right now (every open one, not the assistant's own "left to confirm" list; a count only once it is known) and the way to Support results. */
export function ConversationsActions() {
  const needs = useNeedsYou();
  const n = needs.alsoWaitingHidden.includes("inbox") ? null : needs.alsoWaiting.inbox;
  return (
    <>
      {typeof n === "number" && n > 0 && <StatusPill tone="high">{n} open {n === 1 ? "conversation" : "conversations"}</StatusPill>}
      <Button asChild variant="outline" size="sm">
        <Link href="/dashboard/inbox/results">Support results</Link>
      </Button>
    </>
  );
}
