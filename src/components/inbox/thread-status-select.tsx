"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { buttonVariants } from "@/components/ui/button";

/**
 * The conversation's status as a ui-sdk Select (C1): Open or Done.
 * ★A PERSON SETS ONLY THESE TWO. "Needs you" is the assistant's hand-over and is not offered. The write is the page's own Mark done /
 * Reopen (`onChange`), with its guards (in-flight, unsent draft). Done carries `data-agent-confirm`: it can hand the chat back to the
 * assistant, and an agent may not do that alone.
 *
 * The chosen value shows at once and STAYS until the server's value changes (the write's re-reads are awaited, so there is no flicker
 * through the old value) or the write ends without changing it (a refusal or a failure puts the old one back).
 */
export function ThreadStatusSelect({
  isDone,
  pending,
  disabled,
  onChange,
  confirm = "Marks this chat done",
  defaultOpen,
}: {
  isDone: boolean;
  pending: boolean;
  disabled: boolean;
  onChange: (next: "open" | "done") => void;
  confirm?: string;
  /** Open at once: a press that came before this loaded. */
  defaultOpen?: boolean;
}) {
  const actual = isDone ? "done" : "open";
  const [shown, setShown] = useState<string>(actual);
  const [seen, setSeen] = useState({ actual, pending });
  if (seen.actual !== actual || (seen.pending && !pending)) {
    setShown(actual);
  }
  if (seen.actual !== actual || seen.pending !== pending) setSeen({ actual, pending });
  return (
    <Select
      value={shown}
      onValueChange={(next) => {
        if (!next) return;
        setShown(next);
        onChange(next as "open" | "done");
      }}
      disabled={disabled}
      defaultOpen={defaultOpen}
    >
      <SelectTrigger aria-label="Conversation status" className={buttonVariants({ variant: "outline", size: "sm" })} aria-busy={pending || undefined}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-50 min-w-36 rounded-md border bg-popover p-1 text-sm shadow-md">
        <SelectItem value="open" className="cursor-pointer rounded-sm px-2 py-1.5 data-highlighted:bg-muted">
          Open
        </SelectItem>
        <SelectItem value="done" data-agent-confirm={confirm} className="cursor-pointer rounded-sm px-2 py-1.5 data-highlighted:bg-muted">
          Done
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
