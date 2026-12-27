"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { zoneLabel } from "@/lib/time-zones";
import type { AreaTell, MemberArea, TeamAreaRow, TeamAreasAnswer } from "@/lib/auth";
import { AREAS_FALLBACK_LINE, dailyAtFor, peopleWords, tellingWords, timeChoicesWith } from "@/lib/team-areas";
import { ChoiceSelect } from "./choice-select";

export interface AreasCardProps {
  /** null until it has been read. A read that failed is `failed`: the card says so, it never shows an empty list. */
  areas: TeamAreasAnswer | null;
  failed: boolean;
  onRetry: () => void;
  canEdit: boolean;
  /** The areas whose telling is being saved (a Set: two quick saves on different areas do not clear each other). */
  busyAreas: ReadonlySet<MemberArea>;
  onTell: (area: MemberArea, tell: AreaTell) => void;
}

const TELL_CHOICES = [
  { value: "now", label: "Told at once" },
  { value: "daily", label: "Daily summary" },
] as const;

/** One sentence of what an area covers, with the queue names as links ("Inbox: customer messages on WhatsApp, ..."; "Comments and Needs your OK"). */
function Covers({ row }: { row: TeamAreaRow }) {
  const links = row.queues.map((q, i) => (
    <span key={`${q.href}#${i}`}>
      {i > 0 ? (i === row.queues.length - 1 ? " and " : ", ") : ""}
      <Link href={q.href} className="underline underline-offset-2">{q.label}</Link>
    </span>
  ));
  return (
    <>
      {links}
      {row.covers && row.queues.length > 0 ? ": " : ""}
      {row.covers}
    </>
  );
}

/** Settings > Team, Areas: who sees and is told about each queue, and how each area is told (at once, or one daily summary at a time in the business time zone). Owner and Admin change how. */
export function AreasCard({ areas, failed, onRetry, canEdit, busyAreas, onTell }: AreasCardProps) {
  // ★THE ZONE IN FORCE comes from the api (`timeZoneInForce`: the business's own, or the fallback the sweep really uses); the page keeps no copy of the fallback. `zoneIsFallback` says the hint to pick a zone applies.
  const inForce = areas?.timeZoneInForce ?? areas?.timeZone ?? null;
  const isFallback = areas ? (areas.zoneIsFallback ?? !areas.timeZone) : false;
  return (
    <Card>
      <CardHeader className="flex-row items-baseline justify-between gap-3 pb-3">
        <CardTitle className="text-base">Areas</CardTitle>
        <span className="text-sm text-muted-foreground">Who sees and is told about each queue</span>
      </CardHeader>
      <CardContent>
        {failed && !areas ? (
          <ErrorState what="the areas" onRetry={onRetry} />
        ) : !areas ? (
          <LoadingState shape="list" label="Loading the areas" />
        ) : (
          <>
            {failed ? <p role="status" className="mb-2 text-xs text-muted-foreground">Could not refresh the areas, so this list may be out of date. <button type="button" className="underline underline-offset-2" onClick={onRetry}>Try again</button></p> : null}
            <ul className="divide-y" aria-label="Areas">
              {areas.areas.map((row) => (
                <li key={row.area} className="flex flex-wrap items-center gap-3 py-3">
                  <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold">{row.label.charAt(0)}</span>
                  <div className="min-w-48 flex-1">
                    <div className="text-sm font-medium">{row.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {peopleWords(row, areas.owner?.name ?? null)}
                      {row.queues.length > 0 || row.covers ? " · " : ""}
                      <Covers row={row} />
                    </div>
                  </div>
                  {!row.tell ? null : canEdit ? (
                    <div className="flex items-center gap-2">
                      <ChoiceSelect
                        label={`How ${row.label} is told`}
                        items={TELL_CHOICES}
                        value={row.tell.mode}
                        disabled={busyAreas.has(row.area)}
                        onChange={(mode) => onTell(row.area, mode === "daily" ? { mode: "daily", at: dailyAtFor(row.tell ?? { mode: "now" }, areas.defaultDailyAt) } : { mode: "now" })}
                      />
                      {row.tell.mode === "daily" ? (
                        <ChoiceSelect label={`Time of the ${row.label} summary`} items={timeChoicesWith(row.tell.at)} value={row.tell.at} disabled={busyAreas.has(row.area)} onChange={(at) => onTell(row.area, { mode: "daily", at })} />
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">{tellingWords(row.tell)}</span>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              {AREAS_FALLBACK_LINE}{" "}
              {areas.timeZoneUnreadable ? (
                // ★a zone that could not be read is NEVER named as India time: say it could not be read, with a retry
                <>Times are in your business time zone, which couldn&apos;t be read just now. <button type="button" className="underline underline-offset-2" onClick={onRetry}>Try again</button></>
              ) : (
                <>
                  {inForce ? <>Times are in {zoneLabel(inForce)}.</> : "Times are in the business time zone."}
                  {!isFallback ? null : (
                    <> No business time zone is set yet, so this stands in for it. <Link href="/dashboard/settings" className="underline underline-offset-2">Pick your business time zone in Settings › General</Link>.</>
                  )}
                </>
              )}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
