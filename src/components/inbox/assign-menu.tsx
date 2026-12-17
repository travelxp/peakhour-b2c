"use client";

import { Check, UserRound } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { buttonVariants } from "@/components/ui/button";
import type { TeamMemberRef, ThreadAssignee } from "@/lib/inbox-desk";

const ITEM = "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 data-highlighted:bg-muted data-disabled:opacity-50";

/** The Assign menu (ui-sdk Menu). Its own file so the thread's first paint does not carry the menu code: desk-controls loads it on demand. */
export function AssignMenu({
  assignee,
  me,
  others,
  busy,
  onAssign,
  defaultOpen,
}: {
  assignee: ThreadAssignee | null;
  me: string | null;
  others: readonly TeamMemberRef[];
  busy: boolean;
  /** A teammate's id, "me" or null (unassign). */
  onAssign: (pick: string | null) => void;
  /** Open at once: a press that came before this loaded. */
  defaultOpen?: boolean;
}) {
  return (
    <Menu defaultOpen={defaultOpen} onAction={(value) => onAssign(value === "unassign" ? null : value)}>
      <MenuTrigger disabled={busy} aria-label="Assign this conversation" className={buttonVariants({ variant: "outline", size: "xs" })}>
        <UserRound aria-hidden="true" />
        {assignee ? <span className="max-w-28 truncate max-sm:hidden">{assignee.name}</span> : "Assign"}
      </MenuTrigger>
      <MenuContent className="z-50 min-w-48 rounded-md border bg-popover p-1 text-sm shadow-md">
        {me && assignee?.userId !== me && (
          <MenuItem value="me" data-agent-confirm="Assigns this conversation to you" className={ITEM}>
            Assign to me
          </MenuItem>
        )}
        {others.map((m) => (
          <MenuItem key={m.userId} value={m.userId} disabled={assignee?.userId === m.userId} data-agent-confirm={`Assigns this conversation to ${m.name}`} className={ITEM}>
            {m.name}
            {assignee?.userId === m.userId && <Check className="ml-auto size-3.5" />}
          </MenuItem>
        ))}
        {assignee && (
          <>
            <MenuSeparator className="my-1 h-px bg-border" />
            <MenuItem value="unassign" data-agent-confirm="Removes the person this conversation is assigned to" className={ITEM}>
              Unassign
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
