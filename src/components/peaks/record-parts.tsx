"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { TabsStrip } from "@/components/console/tabs-strip";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { PeaksAmount } from "@/components/peaks/peaks-text";
import { isOwnerAdminOnly, useMonthZone } from "@/hooks/use-peaks-record";
import { fmtNum } from "@/lib/number-format";
import { monthName, shiftMonth } from "@/lib/peaks-record";

/** What the three Peaks pages share: the tabs, the month picker, the chips and the zone months are counted in. */

export const PEAKS_TABS = [
  { key: "overview", label: "Overview", href: "/dashboard/peaks" },
  { key: "charges", label: "Every charge", href: "/dashboard/peaks/charges" },
  { key: "monthly", label: "Monthly summary", href: "/dashboard/peaks/monthly" },
];

export function PeaksTabs() {
  return (
    <React.Suspense fallback={null}>
      <TabsStrip pinnedTitle="Peaks" label="Peaks sections" tabs={PEAKS_TABS} />
    </React.Suspense>
  );
}

/** "-25", "+500": the icon on every Peaks amount (owner 2026-12-28), and no currency beside it. */
export function Amount({ value, sign }: { value: number; sign?: "+" | "-" }) {
  return (
    <PeaksAmount>
      {value !== 0 ? sign : ""}
      {fmtNum(Math.abs(value))}
    </PeaksAmount>
  );
}

export function MonthPicker({ month, current, onChange }: { month: string; current: string; onChange: (m: string) => void }) {
  return (
    <div role="group" aria-label="Month" className="inline-flex items-center gap-1 rounded-lg border bg-card p-0.5">
      <Button size="icon" variant="ghost" className="size-7" aria-label="Month before" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft className="size-4" aria-hidden />
      </Button>
      <span className="min-w-28 text-center text-sm font-medium">{monthName(month)}</span>
      <Button size="icon" variant="ghost" className="size-7" aria-label="Month after" disabled={month >= current} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

export function Chips({ label, value, options, onChange }: { label: string; value: string; options: Array<{ key: string; label: string }>; onChange: (key: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="text-micro font-semibold uppercase text-muted-foreground">{label}</span>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm focus-visible:outline-2 focus-visible:outline-ring ${value === o.key ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Members see why there are no figures: not an error, and never a zero (owner 2026-12-28). */
export function OwnerAdminOnly() {
  return <EmptyState title="Only owners and admins can see Peaks" text="Ask an owner or admin." />;
}

export function PartialNotice({ completeFrom, timeZone }: { completeFrom: string; timeZone: string }) {
  const day = new Date(completeFrom).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone });
  return (
    <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
      Before {day} this record is partial: only charges we can prove are shown.
    </p>
  );
}

/**
 * The page frame of a record page. ★A MONTH IS COUNTED IN THE ACCOUNT'S ZONE, the one the api answers with, so the page and the monthly email say the same
 * figure. Until it is read nothing dated is drawn (never a guess, never the browser's), and the page names the zone.
 */
export function PeaksPageFrame({ title, description, actions, children }: { title: string; description: string | ((zone: string | null) => string); actions?: (zone: string) => React.ReactNode; children: (zone: string) => React.ReactNode }) {
  const read = useMonthZone();
  const zone = read.data?.timeZone ?? null;
  return (
    <PageShell width="standard">
      <PageHeader icon={<Zap className="mt-0.5 size-6" />} title={title} description={typeof description === "function" ? description(zone) : description} actions={zone && actions ? actions(zone) : null} />
      <PeaksTabs />
      {zone ? (
        <>
          {children(zone)}
          <p className="text-micro text-muted-foreground">
            Months are counted in {zone} time{read.data?.businessName ? `, the time zone of ${read.data.businessName}` : ""}.
            {read.data?.own === false ? <> No time zone is set for it: <Link href="/dashboard/settings/general" className="underline underline-offset-2">set one</Link>.</> : null}
          </p>
        </>
      ) : isOwnerAdminOnly(read.error) ? (
        <OwnerAdminOnly />
      ) : read.isError ? (
        <ErrorState what="the time zone your months are counted in" reason="The dates are not shown until it is read." onRetry={() => void read.refetch()} />
      ) : (
        <LoadingState shape="tiles" label="Loading Peaks" />
      )}
    </PageShell>
  );
}
