"use client";

import { ChevronDown } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import { buttonVariants } from "@/components/ui/button";
import type { NeedsOkRow } from "@/hooks/use-needs-ok";

const ITEM = "flex cursor-pointer flex-col gap-px rounded-md px-2.5 py-2 text-sm font-semibold data-highlighted:bg-muted";

/** The Not now menu (ui-sdk Menu). Its own file so the page's first paint does not carry the menu code: the detail loads it on demand. */
export default function NotNowMenu({ row, busy, onAction }: { row: NeedsOkRow; busy: boolean; onAction: (value: string) => void }) {
  const can = (a: NeedsOkRow["actions"][number]) => row.actions.includes(a);
  return (
  <Menu onAction={(v) => onAction(String(v))}>
    <MenuTrigger data-nok="menu" disabled={busy} aria-label="Not now: choose what happens" className={buttonVariants({ variant: "ghost" })}>
      Not now <ChevronDown aria-hidden />
    </MenuTrigger>
    <MenuContent aria-label="Not now" className="z-50 flex max-w-[440px] flex-col rounded-xl border bg-popover p-1 shadow-lg">
      {can("snooze") ? <MenuItem value="snooze" className={ITEM}>Ask me tomorrow<span className="text-micro font-normal text-muted-foreground">Stays on this list, out of the way until 9:00 am tomorrow, or 2 hours before it goes out if that is sooner. Its time does not change.</span></MenuItem> : null}
      {can("to_drafts") ? <MenuItem value="to_drafts" className={ITEM}>Move to my drafts<span className="text-micro font-normal text-muted-foreground">Leaves this list and becomes your own draft in Create. Nothing is scheduled and it no longer needs an OK.</span></MenuItem> : null}
      {can("send_back") ? <MenuItem value="send_back" className={ITEM}>Send back<span className="text-micro font-normal text-muted-foreground">Returns it to {row.madeBy.sentByName ?? "the person who sent it"} with a note saying what to change.</span></MenuItem> : null}
      {can("remove") ? <MenuItem value="remove" className={ITEM}>Don’t post this<span className="text-micro font-normal text-muted-foreground">Removed from this list. For 30 days you can bring it back from Removed, at the bottom of this page.</span></MenuItem> : null}
    </MenuContent>
  </Menu>
  );
}
