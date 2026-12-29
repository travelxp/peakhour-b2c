"use client";

import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/console/page-states";
import { useAllowedLooks, useAnswerLook, useMayAnswerLook } from "@/hooks/use-support-look";
import { useLocale } from "@/hooks/use-locale";
import type { AllowedLook } from "@/lib/api/support-look";
import { ticketLabel } from "@/lib/support/words";
import { useAuth } from "@/providers/auth-provider";
import { LOOK_FAILED } from "./words";

/** The Support page's line while support may look: it stays there until it ends, with Stop access. */
export function AllowedLooks() {
  const q = useAllowedLooks();
  if (q.isError && !q.data) return <ErrorState what="who can look at your Dashboard" onRetry={() => void q.refetch()} />;
  if (!q.data?.allowed.length) return null;
  return (
    <ul className="space-y-2">
      {q.data.allowed.map((l) => (
        <Row key={l.ticketId} look={l} />
      ))}
    </ul>
  );
}

function Row({ look }: { look: AllowedLook }) {
  const stop = useAnswerLook(look.ticketId);
  const may = useMayAnswerLook();
  const { business } = useAuth();
  const { formatDateTime } = useLocale();
  const label = ticketLabel(look.ticketNumber ?? "");
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2.5 text-sm">
      <Eye aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <b>Peakhour support can look at {business?.name ?? "this business"}</b>
        <span className="block text-muted-foreground">
          Allowed by {look.allowedByName}, {formatDateTime(look.allowedAt)} · ends {formatDateTime(look.allowedUntil)}, or when {label} closes
        </span>
        {stop.isError && (
          <span role="alert" className="block text-destructive-on-tint">
            {LOOK_FAILED}
          </span>
        )}
      </span>
      {may && (
        <Button size="sm" variant="outline" disabled={stop.isPending} onClick={() => stop.mutate("stop")} aria-label={`Stop access, ${label}`}>
          Stop access
        </Button>
      )}
    </li>
  );
}
