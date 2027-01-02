"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useMonthZone } from "@/hooks/use-peaks-record";
import { monthIn, monthName, shiftMonth } from "@/lib/peaks-record";

function Row({ title, text, href }: { title: string; text: string; href: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5">
      <span className="min-w-0 text-sm">
        <b className="block">{title}</b>
        <span className="text-muted-foreground">{text}</span>
      </span>
      <Button size="sm" variant="outline" asChild>
        <Link href={href} aria-label={`Open ${title}`}>
          Open
        </Link>
      </Button>
    </div>
  );
}

/** "See where every Peak went" on the Overview (owner approved the drawing 2027-01-01). */
export function RecordLinksCard() {
  const zone = useMonthZone().data?.timeZone;
  // last month on the account's calendar, the one its pages count in; unnamed until that zone is read
  const ready = zone ? `${monthName(shiftMonth(monthIn(new Date(), zone), -1))} is ready` : "Last month’s is ready";
  return (
    <section aria-label="See where every Peak went" className="rounded-xl border bg-card">
      <h2 className="px-4 py-3 font-display text-base font-semibold">See where every Peak went</h2>
      <Row title="Every charge" text="Each piece of work, its Peaks, the business and who started it" href="/dashboard/peaks/charges" />
      <Row title="Monthly summary" text={`${ready} · also sent by email on the 1st`} href="/dashboard/peaks/monthly" />
    </section>
  );
}
