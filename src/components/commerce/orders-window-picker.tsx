"use client";

import { WindowPicker } from "@/components/console/window-picker";
import { useAuth } from "@/providers/auth-provider";

/**
 * "Today" for the Orders page's window: the signed-in person's saved time zone, else the browser's. ★A BEST GUESS AT THE BUSINESS'S DAY (the session carries no business zone): the api clamps a custom range's `to`
 * in the business's own zone, and is the source of truth.
 */
export function useOrdersZone(): string | null {
  const { user } = useAuth();
  return user?.preferences?.timezone || (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null) || null;
}

/** The Orders page's picker: Custom allowed, no future dates, no compare. */
export function OrdersWindowPicker() {
  return <WindowPicker compare={false} noFuture timeZone={useOrdersZone()} />;
}
