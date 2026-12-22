"use client";

import { WindowPicker } from "@/components/console/window-picker";
import { useWhenZone } from "@/hooks/use-when-zone";

/**
 * "Today" for the Orders page's window: the BUSINESS's own time zone (Settings > General's picker, read from the same `/team-zone` query the Inbox uses, so it is cached once). While that loads,
 * or when the business has set none: a default for its country, then the browser's. There is no personal zone. The api clamps a custom range's `to` in the business zone too.
 */
export function useOrdersZone(): string | null {
  return useWhenZone();
}

/** The Orders page's picker: Custom allowed, no future dates, no compare. */
export function OrdersWindowPicker() {
  return <WindowPicker compare={false} noFuture timeZone={useOrdersZone()} />;
}
