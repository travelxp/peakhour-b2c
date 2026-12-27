"use client";

import { WindowPicker } from "@/components/console/window-picker";
import { useWhenZoneState } from "@/hooks/use-when-zone";
import { ORDERS_RANGE_MAX_DAYS } from "@/lib/orders-window";

/**
 * "Today" for the Orders page's window: the BUSINESS's own time zone (Settings > General's picker, read from the same `/team-zone` query the Inbox uses, so it is cached once). While that loads,
 * or when the business has set none: a default for its country, else none (the page asks for one). Never the browser's, and there is no personal zone. The api clamps a custom range's `to` in the business zone too.
 */
export function useOrdersZone(): string | null {
  return useWhenZoneState().zone;
}

/** The zone and how far it got (the page waits on `pending` and says so on `error`: it never builds a window from a guess). */
export function useOrdersZoneState() {
  return useWhenZoneState();
}

/** The Orders page's picker: Custom allowed, no future dates, no compare. */
export function OrdersWindowPicker() {
  const { zone, status } = useOrdersZoneState();
  // ★NO PICKER UNTIL THE BUSINESS ZONE IS KNOWN: "today" and the future cap would be built from a guess (the browser's), exactly what the page's Body refuses to do
  if (status !== "ready" || !zone) return null;
  return <WindowPicker compare={false} noFuture maxDays={ORDERS_RANGE_MAX_DAYS} timeZone={zone} />;
}
