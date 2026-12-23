"use client";

import { useHolidayWhy } from "@/hooks/use-presence-edit";
import { holidayWhyLine } from "@/lib/presence-edit";

/**
 * "Why: last year 31 customers asked Acme for directions on 25 Dec." under a holiday-hours change (Requests). Said only when the api read last year's stored figure
 * for that day. While it loads, when it finds nothing and when the read fails, no line is drawn: this line is a reason, not a figure the page owes, and a missing
 * reason is never drawn as a zero.
 */
export function HolidayWhy({ changeId, label }: { changeId: string; label: string }) {
  const q = useHolidayWhy(changeId, true);
  const line = holidayWhyLine(label, q.data);
  if (!line) return null;
  return (
    <p className="text-sm" data-testid="holiday-why">
      <span className="font-medium">Why: </span>
      {line}
    </p>
  );
}
