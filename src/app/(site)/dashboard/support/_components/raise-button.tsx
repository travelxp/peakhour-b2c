"use client";

import { Button } from "@/components/ui/button";
import { openFeedback } from "@/lib/dashboard-events";

/** "Raise a ticket · free": opens the dialog from anywhere on the page. */
export function RaiseButton() {
  return (
    <Button onClick={() => openFeedback()}>
      Raise a ticket<span className="font-normal opacity-75"> · free</span>
    </Button>
  );
}
