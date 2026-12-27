"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/console/status-pill";
import { useNeedsYou } from "@/hooks/use-needs-you";

/** Leads header, right side: how many leads wait on you (shown only once the count is known and above 0) and the way to the companies radar. */
export function LeadsActions() {
  const needs = useNeedsYou();
  const n = needs.alsoWaitingHidden.includes("leads") ? null : needs.alsoWaiting.leads;
  return (
    <>
      {typeof n === "number" && n > 0 && <StatusPill tone="high">{n} waiting on you</StatusPill>}
      <Button asChild variant="outline" size="sm">
        <Link href="/dashboard/leads/companies">Companies paying attention</Link>
      </Button>
    </>
  );
}
