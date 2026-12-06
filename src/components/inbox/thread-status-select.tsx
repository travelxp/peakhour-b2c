"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { buttonVariants } from "@/components/ui/button";

/**
 * The conversation's status as a ui-sdk Select (C1): Open or Done.
 * ★A PERSON SETS ONLY THESE TWO. "Needs you" is the assistant's hand-over and is not offered; choosing the state the conversation is
 * already in does nothing. The write is the page's own Mark done / Reopen (`onChange`), with its guards (in-flight, unsent draft).
 */
export function ThreadStatusSelect({ isDone, pending, disabled, onChange }: { isDone: boolean; pending: boolean; disabled: boolean; onChange: (next: "open" | "done") => void }) {
  const actual = isDone ? "done" : "open";
  // shown at once (ui-sdk wants the value to follow the change), and put back to the server's when the write ends or fails
  const [shown, setShown] = useState<string>(actual);
  const [seen, setSeen] = useState({ actual, pending });
  if (seen.actual !== actual || seen.pending !== pending) {
    setSeen({ actual, pending });
    setShown(actual);
  }
  const value = shown;
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (!next) return;
        setShown(next);
        if (next !== actual) onChange(next as "open" | "done");
      }}
      disabled={disabled}
    >
      <SelectTrigger aria-label="Conversation status" className={buttonVariants({ variant: "outline", size: "sm" })} aria-busy={pending || undefined}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-50 min-w-36 rounded-md border bg-popover p-1 text-sm shadow-md">
        <SelectItem value="open" className="cursor-pointer rounded-sm px-2 py-1.5 data-highlighted:bg-muted">
          Open
        </SelectItem>
        <SelectItem value="done" className="cursor-pointer rounded-sm px-2 py-1.5 data-highlighted:bg-muted">
          Done
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
