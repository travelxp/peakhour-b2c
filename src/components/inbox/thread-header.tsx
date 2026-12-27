"use client";

import type { ReactNode } from "react";
import { ChevronLeft, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/inbox/sdk-button";
import { Button as PlainButton } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChannelAvatar } from "@/components/inbox/channel-avatar";
import type { Channel } from "@/lib/inbox-view";

/**
 * The open conversation's header (Console redesign): who it is with, one line under the name (the app, how long they have waited, who else is
 * here), Assign, ONE Done button (the status menu is gone: "Needs you" and "Waiting" come from the conversation itself), and a ⋯ menu.
 *
 * ★MADE TO FIT 375px. The title is the one thing that shrinks (`min-w-0 flex-1 truncate`); the actions are `shrink-0`. Everything else lives in ⋯:
 * the customer's details and the notes below `xl` (beside the conversation from there), priority, tags, the legal hold, export and delete.
 * A back button shows only below `lg`, where the list and the conversation are separate views.
 *
 * The dialogs these open are rendered by the caller, OUTSIDE the menu: a menu unmounts its content when an item is chosen and would take the
 * open dialog with it.
 */
export function ThreadHeader({
  title,
  channel,
  sub,
  assign,
  onBack,
  done,
  menu,
}: {
  title: string;
  channel: Channel;
  /** The line under the name: "WhatsApp · waiting 42m · Joseph is here too". */
  sub: ReactNode;
  /** The assign control (or, for a viewer, who has it). */
  assign?: ReactNode;
  onBack: () => void;
  /** "Done" / "Reopen"; absent for a viewer. */
  done?: { kind: "done" | "reopen"; pending: boolean; disabled: boolean; onClick: () => void; /** What Done does when it is more than marking done (it hands the chat back), for the page agent. */ confirm?: string } | null;
  menu: {
    /** Shows the customer details and notes below `xl`, where they are not beside the conversation. */
    customer?: { shown: boolean; onToggle: () => void; onNote: () => void } | null;
    priority?: { high: boolean; disabled: boolean; onToggle: () => void } | null;
    onTags?: (() => void) | null;
    hold: { available: boolean; label: string; start: () => void };
    canExport: boolean;
    exporting: boolean;
    onExport: () => void;
    /** "Delete this customer's data" (owner and admin, WhatsApp); the caller renders the confirmation. */
    onDeleteContact?: (() => void) | null;
    /** Take over / Hand back: ALWAYS reachable here, whatever line holds the slot above the reply box. */
    who?: { label: string; disabled: boolean; onSelect: () => void } | null;
  };
}) {
  const m = menu;
  const hasMore = Boolean(m.who) || Boolean(m.customer) || Boolean(m.priority) || Boolean(m.onTags) || m.hold.available || m.canExport || Boolean(m.onDeleteContact);
  return (
    <div className="flex items-center gap-2 border-b p-3" data-testid="thread-header">
      <PlainButton variant="ghost" size="icon-sm" className="-ml-1 shrink-0 lg:hidden" aria-label="Back to conversations" onClick={onBack}>
        <ChevronLeft className="size-5" />
      </PlainButton>
      <ChannelAvatar name={title} channel={channel} className="max-sm:hidden" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 truncate text-xs text-muted-foreground" data-testid="thread-sub">
          {sub}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {assign}
        {done && (
          <Button size="sm" variant={done.kind === "done" ? "default" : "outline"} data-shortcut="done" data-agent-confirm={done.confirm} disabled={done.disabled || done.pending} onClick={done.onClick}>
            {done.pending ? "…" : done.kind === "done" ? "Done" : "Reopen"}
          </Button>
        )}
        {hasMore && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <PlainButton variant="outline" size="icon-sm" aria-label="More actions" data-testid="header-more">
                <MoreHorizontal className="size-4" />
              </PlainButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {m.who && <DropdownMenuItem disabled={m.who.disabled} onSelect={m.who.onSelect}>{m.who.label}</DropdownMenuItem>}
              {m.customer && (
                <>
                  <DropdownMenuItem className="xl:hidden" onSelect={m.customer.onToggle}>
                    {m.customer.shown ? "Back to the conversation" : "Customer details"}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="xl:hidden" onSelect={m.customer.onNote}>
                    Add a private note
                  </DropdownMenuItem>
                </>
              )}
              {m.priority && <DropdownMenuItem disabled={m.priority.disabled} onSelect={m.priority.onToggle}>{m.priority.high ? "Remove high priority" : "Mark high priority"}</DropdownMenuItem>}
              {m.onTags && <DropdownMenuItem onSelect={m.onTags}>Tags…</DropdownMenuItem>}
              {(m.hold.available || m.canExport || m.onDeleteContact) && <DropdownMenuSeparator />}
              {m.hold.available && <DropdownMenuItem onSelect={() => m.hold.start()}>{m.hold.label}</DropdownMenuItem>}
              {m.canExport && (
                <DropdownMenuItem disabled={m.exporting} onSelect={m.onExport}>
                  Export chat
                </DropdownMenuItem>
              )}
              {m.onDeleteContact && (
                <DropdownMenuItem className="text-destructive" onSelect={m.onDeleteContact}>
                  Delete customer data
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
