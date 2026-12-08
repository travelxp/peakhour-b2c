"use client";

import { useEffect, useRef } from "react";
import { MoreHorizontal } from "lucide-react";
import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@ui-sdk/react/alert-dialog";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { AskButton } from "@/components/ask/ask-ui";
import { takeHandoff } from "@/components/ask/ask-menu-handoff";
import type { AskThreadSummary } from "@/hooks/use-ask-threads";

/**
 * The parts of Recent conversations that only matter once a person acts: the row's actions menu, the rename dialog and the delete confirm. Their own file, loaded
 * on demand by ask-recent (bundle budget), so the first load of Ask does not carry ui-sdk's Menu, Dialog, AlertDialog and Field.
 */

const MENU_TRIGGER_CLASS = "mt-1.5 inline-flex size-7 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-open:bg-muted";

export function ThreadMenu({ label, threadId, onAction }: { label: string; threadId: string; onAction: (value: "rename" | "delete") => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  // What the stand-in was doing as it was swapped for this menu. Decided and acted on once: React Strict Mode runs the effect twice, and a second press
  // of the trigger would close the menu again.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const todo = takeHandoff(threadId);
    // "open" is the press the person made, carried on: the same open as a click, so focus moves into the menu as it would.
    if (todo === "open") trigger.current?.click();
    else if (todo === "focus") trigger.current?.focus();
  }, [threadId]);
  return (
    <Menu onAction={(value) => onAction(value as "rename" | "delete")}>
      <MenuTrigger ref={trigger} aria-label={label} className={MENU_TRIGGER_CLASS}>
        <MoreHorizontal className="size-4" aria-hidden />
      </MenuTrigger>
      <MenuContent className="z-[70] min-w-36 rounded-md border bg-popover p-1 text-sm shadow-md">
        <MenuItem value="rename" className="cursor-default rounded px-2 py-1.5 outline-none data-highlighted:bg-muted">Rename</MenuItem>
        <MenuItem value="delete" className="cursor-default rounded px-2 py-1.5 text-destructive outline-none data-highlighted:bg-destructive/10">Delete…</MenuItem>
      </MenuContent>
    </Menu>
  );
}

export function RecentDialogs({
  editing,
  onEditing,
  onSave,
  deleting,
  onDeleteClose,
}: {
  editing: { id: string; title: string } | null;
  onEditing: (next: { id: string; title: string } | null) => void;
  onSave: () => void;
  deleting: AskThreadSummary | null;
  /** Called when the delete confirm closes; `confirmed` is true only for "Delete forever". */
  onDeleteClose: (confirmed: boolean) => void;
}) {
  return (
    <>
      <Dialog open={editing !== null} onOpenChange={(next) => !next && onEditing(null)}>
        <DialogBackdrop className="fixed inset-0 z-[80] bg-black/40" />
        <DialogContent className="fixed top-1/2 left-1/2 z-[90] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-4 shadow-xl">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              onSave();
            }}
          >
            <DialogTitle className="font-display text-base font-semibold">Rename conversation</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">Give it a name you will recognise in Recent.</DialogDescription>
            <Field name="title">
              <FieldLabel className="text-sm font-medium">Conversation name</FieldLabel>
              <Input value={editing?.title ?? ""} onValueChange={(title) => onEditing(editing ? { ...editing, title } : editing)} maxLength={120} required className="h-9 w-full rounded-md border bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" />
            </Field>
            <div className="flex justify-end gap-2">
              <DialogClose render={<AskButton />}>Cancel rename</DialogClose>
              <AskButton type="submit" variant="primary" disabled={!editing?.title.trim()}>
                Save name
              </AskButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(next, details) => {
          if (next) return;
          onDeleteClose(details.returnValue === "confirm");
        }}
      >
        <AlertDialogBackdrop className="fixed inset-0 z-[80] bg-black/40" />
        <AlertDialogContent className="fixed top-1/2 left-1/2 z-[90] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-4 shadow-xl">
          <AlertDialogTitle className="font-display text-base font-semibold">Delete this conversation?</AlertDialogTitle>
          <AlertDialogDescription className="mt-1 text-sm text-muted-foreground">
            &ldquo;{deleting?.title ?? "Untitled conversation"}&rdquo; will no longer appear in Recent.
          </AlertDialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <AlertDialogClose render={<AskButton />}>Keep conversation</AlertDialogClose>
            <AlertDialogClose value="confirm" data-agent-confirm={`Deletes the conversation "${deleting?.title ?? "Untitled conversation"}"`} render={<AskButton variant="danger" />}>
              Delete forever
            </AlertDialogClose>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
