"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CONTENT_NEEDS_OK, CONTENT_PLAN } from "@/lib/content-nav";
import { localDay, weekGaps, weekSummary } from "@/lib/calendar-cards";
import { formatScheduleLabel } from "@/lib/scheduler/format";
import type { ScheduledItemDto } from "@/lib/scheduler/types";

/**
 * The Calendar's "This week" and "Gaps" cards (prototype content-calendar). Both are worked out from the items the page already loaded for the
 * visible week; nothing is invented. Gaps are days with no post that are not over yet, each with a way into Plan.
 */
export function WeekCards({ items, weekStartLocal, tz }: { items: readonly ScheduledItemDto[]; weekStartLocal: string; tz: string }) {
  const s = weekSummary(items);
  const gaps = weekGaps(items, weekStartLocal, tz, localDay(new Date(), tz));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <div className="grid gap-3.5 lg:grid-cols-2">
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="cal-this-week">
        <div className="flex items-baseline gap-2">
          <h2 id="cal-this-week" className="font-display text-[0.9375rem] font-semibold">This week</h2>
          <span className="ml-auto text-sm text-muted-foreground">{s.total === 0 ? "Nothing planned" : `${plural(s.total, "post", "posts")} on ${plural(s.channels, "channel", "channels")}`}</span>
        </div>
        {s.total === 0 ? (
          <p className="text-sm text-muted-foreground">No post is scheduled this week.</p>
        ) : (
          <ul className="divide-y text-sm">
            <li className="py-2">
              <b className="font-medium">{s.published} published, {s.scheduled} scheduled</b>
              {s.failed > 0 ? <span className="block text-muted-foreground">{plural(s.failed, "post", "posts")} could not be published</span> : null}
            </li>
            {s.needsAttention > 0 ? (
              <li className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <b className="font-medium">{plural(s.needsAttention, "post needs", "posts need")} your attention</b>
                  {s.firstNeedsAt ? <span className="block text-muted-foreground">the first is due {formatScheduleLabel(s.firstNeedsAt, tz)}</span> : null}
                </span>
                <Button asChild size="sm" variant="outline"><Link href={CONTENT_NEEDS_OK}>Review</Link></Button>
              </li>
            ) : null}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="cal-gaps">
        <h2 id="cal-gaps" className="font-display text-[0.9375rem] font-semibold">Gaps</h2>
        {gaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every day left this week has a post.</p>
        ) : (
          <ul className="divide-y text-sm">
            {gaps.map((g) => (
              <li key={g.day} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <b className="font-medium">Nothing on {g.weekday}</b>
                </span>
                <Button asChild size="sm" variant="outline"><Link href={CONTENT_PLAN}>Fill from Plan</Link></Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
