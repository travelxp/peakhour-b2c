"use client";

import { useSyncExternalStore } from "react";
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@ui-sdk/react/alert-dialog";
import { AskButton } from "@/components/ask/ask-ui";
import { answer, pendingConfirms, subscribeConfirms } from "@/lib/page-agent-confirm";

const NONE: readonly never[] = [];

/**
 * The question Ask (or a browser agent) puts to the person before it presses something that spends, sends or starts, in the look of an Ask action card. It is
 * hidden from the agent bridge (`data-agent-hidden`), so an agent can neither read it nor press Allow: only a person's own press answers. Closing it any other way is a no.
 */
export function PageAgentConfirm() {
  const pending = useSyncExternalStore(subscribeConfirms, pendingConfirms, () => NONE);
  const current = pending[0];
  return (
    <AlertDialog
      open={current !== undefined}
      onOpenChange={(open, details) => {
        if (open || !current) return;
        answer(current.id, details.returnValue === "confirm");
      }}
    >
      <AlertDialogBackdrop data-agent-hidden className="fixed inset-0 z-[80] bg-black/40" />
      <AlertDialogContent data-agent-hidden data-slot="page-agent-confirm" className="fixed top-1/2 left-1/2 z-[90] w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-4 shadow-xl">
        <AlertDialogTitle className="font-display text-base font-semibold">Ask Peakhour wants to do this on the page</AlertDialogTitle>
        <AlertDialogDescription className="mt-1 text-sm text-muted-foreground">{current?.sentence}</AlertDialogDescription>
        <p className="mt-2 text-micro text-muted-foreground">Nothing happens unless you allow it. It goes through the same check as when you press it yourself.</p>
        <div className="mt-4 flex justify-end gap-2">
          <AlertDialogClose render={<AskButton />}>Not now</AlertDialogClose>
          <AlertDialogClose value="confirm" render={<AskButton variant="primary" />}>Allow this</AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
