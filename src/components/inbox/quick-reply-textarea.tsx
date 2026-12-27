"use client";

import { useEffect, useRef, useState, type KeyboardEventHandler, type RefObject } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuInput, TriggerMenuItem, TriggerMenuList, TriggerMenuStatus } from "@ui-sdk/react/trigger-menu";
import { toast } from "sonner";
import { savedRepliesApi, type SavedReplyChannel } from "@/lib/api/saved-replies";

/**
 * The reply box with "/" quick replies (C1).
 *
 * ★IT INSERTS, IT NEVER SENDS. Typing "/" lists the saved replies; choosing one replaces the "/word" with the reply's text and leaves the
 * rest of the draft alone. Sending stays the Send button's job. The list is read the first time the box is focused (not on mount), through
 * the same query the "Saved replies" picker uses, so the two share one cache.
 */
export function QuickReplyTextarea({
  value,
  onValueChange,
  onKeyDown,
  channel,
  disabled,
  placeholder,
  label,
  className,
  maxChars,
  handoff,
}: {
  value: string;
  onValueChange: (next: string) => void;
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  channel: SavedReplyChannel;
  disabled?: boolean;
  placeholder?: string;
  label: string;
  className?: string;
  /** The longest reply the channel takes: a saved reply that would pass it is refused, and the typed "/word" stays. */
  maxChars?: number;
  /** Where the plain textarea that stood in while this loaded left the focus and caret: put them back. */
  handoff?: RefObject<{ focused: boolean; start: number; end: number }>;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const h = handoff?.current;
    if (!h?.focused || !box.current) return;
    box.current.focus();
    box.current.setSelectionRange(h.start, h.end);
  }, [handoff]);
  const [wanted, setWanted] = useState(false);
  const query = useQuery({
    queryKey: ["saved-replies", channel],
    queryFn: () => savedRepliesApi.list({ channel }),
    enabled: wanted,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  // ★silent on failure, as the picker: the text is already in the box
  const markUsed = useMutation({ mutationFn: (id: string) => savedRepliesApi.markUsed(id), onError: () => {} });
  const replies = query.data?.replies ?? [];
  const bodies = new Map(replies.map((r) => [r.id, r.body]));

  return (
    <TriggerMenu
      triggers={[
        {
          char: "/",
          boundary: "word",
          spaces: true,
          insert: (item, { match }) => {
            const body = bodies.get(String(item.value)) ?? "";
            const typed = value.slice(match.start, match.end);
            if (maxChars !== undefined && value.length - typed.length + body.length > maxChars) {
              toast.warning("That reply is too long to add to what you've already written.", { description: "Shorten your draft, or clear it and insert the reply first." });
              return typed;
            }
            return body;
          },
        },
      ]}
      autoHighlight
      onSelect={(id) => markUsed.mutate(String(id))}
    >
      <TriggerMenuInput
        ref={box}
        aria-label={label}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setWanted(true)}
        placeholder={placeholder}
        disabled={disabled}
        rows={3}
        className={className}
      />
      <TriggerMenuStatus className="sr-only" />
      <TriggerMenuContent className="z-50 max-h-64 w-80 overflow-y-auto rounded-lg border bg-popover p-1 text-sm shadow-md">
        <TriggerMenuList>
          {replies.map((r) => (
            <TriggerMenuItem
              key={r.id}
              value={r.id}
              label={r.title}
              keywords={[r.body, ...(r.tags ?? [])]}
              className="flex cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 data-highlighted:bg-muted"
            >
              <span className="text-xs font-medium">{r.title}</span>
              <span className="line-clamp-2 text-micro text-muted-foreground">{r.body}</span>
            </TriggerMenuItem>
          ))}
        </TriggerMenuList>
        <TriggerMenuEmpty className="px-2 py-1.5 text-xs text-muted-foreground">
          {query.isError ? "Couldn't load your saved replies. You can still write one by hand." : query.isLoading ? "Loading…" : "No saved reply matches."}
        </TriggerMenuEmpty>
      </TriggerMenuContent>
    </TriggerMenu>
  );
}
