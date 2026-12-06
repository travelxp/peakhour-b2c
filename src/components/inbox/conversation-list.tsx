"use client";

import { useState, type ReactNode } from "react";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";

/**
 * The conversation list as a keyboard-navigable ui-sdk Listbox (C1).
 *
 * Arrow keys, Home, End and typing move between rows; Enter or a press opens one (`activation="manual"`, so browsing never opens a
 * thread, and opening marks it read). Each row is named by its visible text (customer, preview, channel), which is what an agent and a
 * screen reader find it by. Rows are only options: states, filters and "Show more" stay outside the list.
 */
export function ConversationList<T extends { threadId: string; title: string }>({
  rows,
  selected,
  onSelect,
  renderRow,
  isUnread,
  className,
}: {
  rows: readonly T[];
  selected: string | null;
  onSelect: (threadId: string) => void;
  renderRow: (row: T, selected: boolean) => ReactNode;
  isUnread?: (row: T) => boolean;
  className?: string;
}) {
  // ui-sdk wants a controlled value to follow the change at once, but the open thread is the address's (it follows a render later)
  const [local, setLocal] = useState(selected);
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) {
    setSeen(selected);
    setLocal(selected);
  }
  if (rows.length === 0) return null;
  return (
    <Listbox
      aria-label="Conversations"
      activation="manual"
      value={local}
      onValueChange={(v) => {
        setLocal(typeof v === "string" ? v : null);
        if (typeof v === "string" && v !== selected) onSelect(v);
      }}
      className={className ?? "overflow-hidden rounded-lg border bg-card"}
    >
      {rows.map((row) => (
        <ListboxItem
          key={row.threadId}
          value={row.threadId}
          label={row.title}
          data-unread={isUnread?.(row) ? "" : undefined}
          className="flex w-full cursor-pointer gap-2.5 border-t px-3 py-2.5 text-left text-sm outline-none first:border-t-0 data-highlighted:bg-muted/60 data-selected:bg-muted data-selected:shadow-[inset_3px_0_0_var(--primary)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {(state) => renderRow(row, state.selected)}
        </ListboxItem>
      ))}
    </Listbox>
  );
}
