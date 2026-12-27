"use client";

import * as React from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ReportThisButton } from "@/components/support/report-this-button";
import { cn } from "@/lib/utils";

/**
 * The four page states, one component each (Blueprint section 6). Use them for every block that loads, fails, is empty or has no data source yet.
 */

export type LoadingShape = "tiles" | "list" | "table" | "split" | "chart" | "form";

/**
 * Skeleton shaped like the template that will replace it. `shape`: tiles (T1/T3 tile row), list (Needs you / work log rows),
 * table, split (T2 list + detail), chart, form (T5). Announces itself to assistive tech.
 * Example: `<LoadingState shape="tiles" />`
 */
export function LoadingState({ shape = "list", label = "Loading", className }: { shape?: LoadingShape; label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} data-slot="loading-state" data-shape={shape} className={cn("w-full", className)}>
      {shape === "tiles" && (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))]">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {shape === "list" && (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="size-7 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="h-7 w-16" />
            </div>
          ))}
        </div>
      )}
      {shape === "table" && (
        <div className="space-y-2 rounded-lg border bg-card p-4">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      )}
      {shape === "split" && (
        <div className="grid gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      )}
      {shape === "chart" && <Skeleton className="h-56 w-full" />}
      {shape === "form" && (
        <div className="space-y-4 rounded-lg border bg-card p-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      )}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * "Couldn't load X. <reason> [Try again]". Never reads as empty (rule E1). `what` is the noun ("your inbox"), `reason` optional.
 * Only pass `onRetry` when a retry really re-reads the data. Every Console error box carries "Report this" (pass `report={false}` outside the Console).
 * Example: `<ErrorState what="your orders" reason="Shopify did not answer." onRetry={refetch} />`
 */
export function ErrorState({ what, reason, onRetry, className, report = true, requestId, path }: { what: string; reason?: string; onRetry?: () => void; className?: string; report?: boolean; requestId?: string; path?: string }) {
  return (
    <div role="alert" data-slot="error-state" className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint", className)}>
      <AlertTriangle aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">Couldn&apos;t load {what}.</strong>
        {reason ? <> {reason}</> : null}
      </span>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCw aria-hidden className="size-3.5" />
          Try again
        </Button>
      )}
      {report && <ReportThisButton message={`Couldn't load ${what}.${reason ? ` ${reason}` : ""}`} requestId={requestId} path={path} />}
    </div>
  );
}

/**
 * Dashed empty block: bold title, one line of text, an optional action node.
 * Example: `<EmptyState title="Nothing waiting" text="New drafts show up here." action={<Button>New post</Button>} />`
 */
export function EmptyState({ title, text, action, className }: { title: string; text?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div data-slot="empty-state" className={cn("flex flex-col items-center gap-1.5 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground", className)}>
      <strong className="font-display text-base font-semibold text-foreground">{title}</strong>
      {text ? <p className="max-w-prose">{text}</p> : null}
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

/**
 * A block whose data no endpoint gives yet. Says what is missing, never shows a 0 (rule E2).
 * `what` completes the sentence "Not available yet: <what>". Example: `<NotAvailableYet what="the weekly sales series" />`
 */
export function NotAvailableYet({ what, title, className, action }: { what: string; title?: string; className?: string; /** A link or button that fixes it, at the end of the line. */ action?: React.ReactNode }) {
  return (
    <div role="status" data-slot="not-available-yet" className={cn("flex flex-col gap-1 rounded-lg border border-dashed p-4 text-sm", className)}>
      {title ? <strong className="font-display text-base font-semibold">{title}</strong> : null}
      <p className="text-muted-foreground">Not available yet: {what}.</p>
      {action}
    </div>
  );
}
