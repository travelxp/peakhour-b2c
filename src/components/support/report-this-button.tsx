"use client";

import { MessageSquareWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openFeedback } from "@/lib/dashboard-events";

/**
 * "Report this" on an error box: opens Raise a ticket as a problem with the error's words and request number already attached.
 * It only dispatches a window event (the dialog loads on press), so it costs nothing on the pages that carry it.
 */
export function ReportThisButton({ message, requestId, path, digest, size = "sm", variant = "ghost", className }: { message: string; requestId?: string; path?: string; digest?: string; size?: "sm" | "default"; variant?: "ghost" | "outline"; className?: string }) {
  return (
    <Button type="button" size={size} variant={variant} className={className} onClick={() => openFeedback({ kind: "bug", error: { message, requestId, path, digest } })}>
      <MessageSquareWarning aria-hidden className="size-3.5" />
      Report this
    </Button>
  );
}
