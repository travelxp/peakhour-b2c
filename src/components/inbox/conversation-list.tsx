"use client";

import { memo, useEffect, useState, type ReactNode } from "react";
import { Listbox, ListboxItem } from "@ui-sdk/react/listbox";
import { Button } from "@/components/inbox/sdk-button";

/**
 * Inbox lists as a keyboard-navigable ui-sdk Listbox (C1).
 *
 * Arrow keys, Home, End and typing move between rows; Enter or a press opens one (`activation="manual"`, so browsing never opens a
 * thread, and opening marks it read). Each row is named by its visible text, which is what an agent and a screen reader find it by.
 * Rows are only options: states, filters and "Show more" stay outside the list.
 *
 * ★ONLY `RENDER_CAP` ROWS ARE DRAWN AT ONCE, then "Show more loaded". The repo has no list virtualiser, and the api pages are already
 * small; this keeps a long, polled list from re-rendering hundreds of rows. A row is memoised, so a poll that changes nothing about it
 * does not redraw it (the caller keeps `renderItem` and `isUnread` stable with `useCallback`).
 */
export const RENDER_CAP = 100;

const ROW_CLASS =
  "group flex w-full cursor-pointer gap-2.5 border-t px-3 py-2.5 text-left text-sm outline-none first:border-t-0 data-highlighted:bg-muted/60 data-selected:bg-muted data-selected:shadow-[inset_3px_0_0_var(--primary)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

interface RowProps<T> {
  item: T;
  id: string;
  label: string;
  unread: boolean;
  renderItem: (item: T, selected: boolean) => ReactNode;
}

function RowInner<T>({ item, id, label, unread, renderItem }: RowProps<T>) {
  return (
    <ListboxItem value={id} label={label} data-unread={unread ? "" : undefined} className={ROW_CLASS}>
      {(state) => renderItem(item, state.selected)}
    </ListboxItem>
  );
}
const Row = memo(RowInner) as typeof RowInner;

export function ItemList<T>({
  items,
  itemKey,
  itemLabel,
  ariaLabel,
  selected,
  onSelect,
  renderItem,
  isUnread,
  className,
  cap = RENDER_CAP,
}: {
  items: readonly T[];
  itemKey: (item: T) => string;
  /** The text typing finds. Never a raw phone number: callers pass the masked title. */
  itemLabel: (item: T) => string;
  ariaLabel: string;
  selected: string | null;
  onSelect: (key: string) => void;
  renderItem: (item: T, selected: boolean) => ReactNode;
  isUnread?: (item: T) => boolean;
  className?: string;
  cap?: number;
}) {
  // ui-sdk wants a controlled value to follow the change at once, but the open item is the address's (it follows a render later)
  const [local, setLocal] = useState(selected);
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) {
    setSeen(selected);
    setLocal(selected);
  }
  const [shown, setShown] = useState(cap);
  // an open row past the cap is always drawn
  const selectedAt = selected ? items.findIndex((i) => itemKey(i) === selected) : -1;
  const limit = Math.max(shown, selectedAt + 1);
  if (items.length === 0) return null;
  const drawn = items.slice(0, limit);
  return (
    <>
      <Listbox
        aria-label={ariaLabel}
        activation="manual"
        value={local}
        onValueChange={(v) => {
          setLocal(typeof v === "string" ? v : null);
          if (typeof v === "string" && v !== selected) onSelect(v);
        }}
        className={className ?? "overflow-hidden rounded-lg border bg-card"}
      >
        {drawn.map((item) => {
          const id = itemKey(item);
          return <Row key={id} item={item} id={id} label={itemLabel(item)} unread={isUnread?.(item) ?? false} renderItem={renderItem} />;
        })}
      </Listbox>
      {items.length > limit && (
        <div className="p-2 text-center">
          <Button size="sm" variant="ghost" onClick={() => setShown(limit + cap)}>
            Show {Math.min(cap, items.length - limit)} more loaded
          </Button>
        </div>
      )}
    </>
  );
}

/** The Conversations list: `ItemList` over rows with a `threadId` and a (masked) `title`. */
export function ConversationList<T extends { threadId: string; title: string }>(props: {
  rows: readonly T[];
  selected: string | null;
  onSelect: (threadId: string) => void;
  renderRow: (row: T, selected: boolean) => ReactNode;
  isUnread?: (row: T) => boolean;
  className?: string;
}) {
  return (
    <ItemList
      items={props.rows}
      itemKey={(r) => r.threadId}
      itemLabel={(r) => r.title}
      ariaLabel="Conversations"
      selected={props.selected}
      onSelect={props.onSelect}
      renderItem={props.renderRow}
      isUnread={props.isUnread}
      className={props.className}
    />
  );
}

/** The visible hint for the list's keys. */
export function ListShortcutHint() {
  return (
    <p className="px-1 pt-1.5 text-micro text-muted-foreground" data-testid="list-shortcut-hint">
      <kbd>J</kbd> <kbd>K</kbd> move · <kbd>E</kbd> status · <kbd>A</kbd> assign
    </p>
  );
}

/**
 * J and K step through the list, E opens the status menu and A the assign menu of the open conversation (the same controls a pointer uses,
 * so Done keeps its confirmation). ★NEVER WHILE TYPING: not in an input, a textarea, a select, an editable area or a dialog, and not with a
 * modifier held.
 */
export function useListShortcuts({ keys, selected, onSelect, enabled }: { keys: readonly string[]; selected: string | null; onSelect: (key: string) => void; enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el && (el.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role=combobox], [role=textbox], [role=dialog], [role=menu]") || el.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "j" || k === "k") {
        if (keys.length === 0) return;
        const at = selected ? keys.indexOf(selected) : -1;
        const next = k === "j" ? Math.min(at + 1, keys.length - 1) : Math.max(at - 1, 0);
        const target = keys[next];
        if (target && target !== selected) {
          e.preventDefault();
          onSelect(target);
        }
      } else if (k === "e" || k === "a") {
        const trigger = document.querySelector<HTMLElement>(k === "e" ? "[aria-label='Conversation status']" : "[aria-label='Assign this conversation']");
        if (trigger && !(trigger as HTMLButtonElement).disabled) {
          e.preventDefault();
          trigger.click();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, selected, onSelect, enabled]);
}
