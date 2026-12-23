"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ShieldAlert, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ActivityGroup, ActivityRow, NotificationDomain } from "@/lib/api/control-plane";
import { WHATSAPP_SETTINGS_HREF } from "@/lib/control-plane";
import {
  ACTIVITY_EMPTY_TEXT,
  ACTIVITY_FILTERS,
  ACTIVITY_NO_MATCH_TEXT,
  ACTIVITY_LEDE,
  activityActor,
  activityCopy,
  activityScopeNote,
  displayTimeZone,
} from "@/lib/control-plane-activity";
import { groupActivityByDay, rowTime } from "@/lib/whatsapp-people";
import { useActivityLedger, useWhatsAppPeople } from "@/hooks/use-control-plane";
import { useDayNow } from "@/hooks/use-day-now";
import { useZoneProblem, ZoneProblem } from "@/providers/business-zone-provider";
import { PersonPicker } from "@/components/control-plane/person-picker";

/**
 * §07 — *"What Peakhour said, and what it did"*. PR-2.5d.
 *
 * > If an agent can stop a campaign from a WhatsApp message, the merchant needs
 * > a ledger of **every instruction it acted on and who gave it.**
 *
 * ── ★★THE FOURTH ROW IS THE POINT, AND IT IS NOT THE ROW §07 DREW ────────
 *
 * §07's argument for the whole surface is the refusal: *"it tells them the wall
 * is real, and it tells them someone is probing."* ★That still holds. **What
 * changed is who the refusal is about.**
 *
 * §07 drew a stranger — a number with no rows anywhere. `recordActivity`
 * declines to write that row at all (`no_scope`): with no org it is unreachable
 * by `by_org_recent`, undeletable by either erase filter, and never expired, and
 * a public WhatsApp number receiving spam would grow an undeletable pile.
 * ⏸**So the stranger belongs to a platform-level surface that does not exist**,
 * and this tab does not pretend otherwise — see `control-plane-activity.ts`.
 *
 * ★WHAT DOES REACH THIS PAGE is every refusal that resolved an org: a number
 * mid-registration, a teammate whose membership lapsed, a person verified on
 * two businesses whose command had no scope. **Each of those the merchant can
 * act on, and none of them is visible anywhere else** — `platform-inbound.ts`
 * is deliberately SILENT to the sender on the first two.
 *
 * ── 🚫★★AND THE MASKED COLUMN IS NOT CAPTIONED "NOT A REGISTERED TEAMMATE" ─
 *
 * §07's mock does, and it is wrong: `unknown_sender` covers a
 * registered-but-PENDING contact too, so sometimes they are one. The caption
 * says what is true of every masked row instead — the number was **not
 * verified** when the message arrived — which is also the only sentence that
 * points at the fix, one tab to the left.
 */

/**
 * The clock this list dates its rows by — `null` until the browser has it.
 *
 * ── ⚠️★★BOTH VALUES DIFFER BETWEEN THE SERVER AND THE BROWSER ────────────
 *
 * `new Date()` is what decides *"Yesterday"*, and the zone fallback is
 * `Intl…resolvedOptions().timeZone`, which **on the server is the deploy
 * region's**. Computing either during render makes every date in this list a
 * hydration mismatch, and shows a merchant in Mumbai the server's day for a beat.
 *
 * 🚫★AND THE PAGE'S `business` GATE DOES NOT MAKE THAT SAFE. This component
 * only renders once `business._id` resolves, which today happens client-side —
 * so nothing server-renders it, **but that is a fact about the parent's data
 * rather than a property of this file**, and it is exactly the shape of
 * "protected by what happens to be around it".
 *
 * ★`useSyncExternalStore` IS THE READ THAT SAYS SO. The server snapshot is
 * `false` and the client's is `true`, so React renders the fallback into the
 * HTML and swaps after hydration — 🚫where a `useState` initialiser would run on
 * BOTH sides and reintroduce the mismatch it was reaching for.
 *
 * ★ONE `now` FOR THE WHOLE LIST, so two rows a second apart cannot land in
 * different buckets because the clock moved between them.
 *
 * ⚠️★★AND "NOW" IS WHEN THE LIST WAS FETCHED, WHICH IS WHAT MAKES IT REFRESH.
 * A clock captured once at hydration goes stale on a page somebody leaves open:
 * **after midnight yesterday's rows still render as a bare time and today's
 * render as a date**, which is precisely backwards. ★It is READ as the instant
 * rather than used as a trigger, because *"18:03"* beside a row means "as of
 * this list", and a list and its dates drawn from two different moments can
 * disagree.
 *
 * ⚠️🚫★AND WHAT MOVES IT IS OPENING THE TAB OR PAGING, NOT WINDOW FOCUS — a
 * first version of this line said *"window focus included"*, which
 * `useActivityLedger` had turned OFF one file away, for a reason it states.
 * ★Radix unmounts the inactive tab, so returning to it remounts and refetches;
 * `fetchNextPage` moves it too. **A tab left open all night through midnight
 * keeps its old dates until one of those happens** — which is the honest
 * boundary and worth naming rather than a claim that reads better.
 */
function useClientClock(
  dayNowMs: number,
  /** The business's own zone: the ONLY zone (never the viewer's old saved one, the browser's or UTC). */
  businessZone?: string | null,
) {
  const mounted = useSyncExternalStore(
    // ★NOTHING TO SUBSCRIBE TO: the value changes once, at hydration, and React
    //  re-reads it then. The unsubscribe is what the contract requires back.
    () => () => {},
    () => true,
    () => false,
  );
  return useMemo(
    () =>
      mounted && displayTimeZone(businessZone)
        ? {
            // ★`dataUpdatedAt` IS 0 UNTIL THE FIRST ANSWER, and a 1970 clock
            //  would date every row as years old. The caller renders a skeleton
            //  in that window, but the fallback is here rather than relying on it.
            now: new Date(dayNowMs),
            timeZone: displayTimeZone(businessZone) as string,
          }
        : null,
    [mounted, businessZone, dayNowMs],
  );
}

/** ★ONE ROW, AND THE REFUSAL IS VISIBLE BEFORE THE SENTENCE IS READ. */
function LedgerLine({
  row,
  domains,
  timeZone,
}: {
  row: ActivityRow;
  domains: NotificationDomain[];
  timeZone: string;
}) {
  const copy = activityCopy(row, domains);
  const actor = activityActor(row);
  const scope = activityScopeNote(row);

  return (
    <li className="flex gap-3 border-b border-border py-3 last:border-b-0">
      <div className="w-24 shrink-0 pt-0.5">
        <span className="text-xs font-medium text-muted-foreground">
          {copy.group}
        </span>
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {copy.refused && (
            <Badge variant="outline" className="gap-1 border-destructive/40 text-destructive">
              <ShieldAlert className="size-3" aria-hidden />
              Refused
            </Badge>
          )}
          <span className={copy.refused ? "font-medium" : undefined}>{copy.what}</span>
        </p>

        <p className="text-xs text-muted-foreground">
          {/* ★THE NUMBER IS RENDERED IN A MONO FACE so a merchant comparing two
              masked rows can see at a glance that it is the same number twice —
              which is the "someone is probing" signal §07 is built around. */}
          <span className={actor.masked ? "font-mono" : undefined}>{actor.label}</span>
          {actor.masked && (
            <>
              {" · "}
              <span>not a verified number</span>
            </>
          )}
          {row.confirmed && (
            <>
              {" · "}
              {/* ★§07's own words. ⚠️Absent means the command needed no
                  confirmation — NOT that nobody was asked — so nothing is
                  rendered in its place. */}
              <strong className="font-medium text-foreground">
                confirmed before acting
              </strong>
            </>
          )}
          {scope && (
            <>
              {" · "}
              <span>{scope}</span>
            </>
          )}
        </p>
      </div>

      <div className="w-20 shrink-0 pt-0.5 text-right">
        <time
          dateTime={row.occurredAt}
          className="text-xs tabular-nums text-muted-foreground"
        >
          {/* The date is in the heading above; the row says the time. */}
          {rowTime(row.occurredAt, timeZone)}
        </time>
      </div>
    </li>
  );
}

const EVERYONE = "everyone";
const UNKNOWN = "unknown";

export function ActivityLedger({
  domains,
  isAdmin,
}: {
  domains: NotificationDomain[];
  /** The merchant's own zone, when they have set one (the business's zone wins). */
  /** Not read any more (owner 2026-12-23: the business zone only); callers may still pass it. */
  timeZonePreference?: string | null | undefined;
  /** Only an owner or admin filters by person; the api refuses it for anyone else. */
  isAdmin: boolean;
}) {
  const people = useWhatsAppPeople();
  const list = people.data?.people ?? [];
  // "Everyone", a person's contact id, or "unknown" (the refused senders).
  const [pickedWho, setWho] = useState<string>(EVERYONE);
  // A person who is no longer in the list (removed, or the list did not load) reads as Everyone, and the picker says so.
  const who = pickedWho === EVERYONE || pickedWho === UNKNOWN || list.some((p) => p.contactId === pickedWho) ? pickedWho : EVERYONE;
  const person = who === EVERYONE ? null : who === UNKNOWN ? UNKNOWN : (list.find((p) => p.contactId === who)?.userId ?? null);
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const ledger = useActivityLedger(isAdmin ? person : null, group);

  // "Now" moves when the business's day does, so a tab left open past midnight says Yesterday and Today correctly.
  const dayNow = useDayNow(displayTimeZone(people.data?.timeZone));
  const clock = useClientClock(dayNow, people.data?.timeZone);
  const zoneProblem = useZoneProblem();

  const rows = ledger.data?.pages.flatMap((p) => p.rows) ?? [];

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <ScrollText className="size-4" aria-hidden />
        <h2 className="text-base font-semibold">What Peakhour did</h2>
      </CardTitle>
      <CardDescription>{ACTIVITY_LEDE}</CardDescription>
    </CardHeader>
  );

  // ⚠️★★A FAILED READ AND AN EMPTY ONE MUST NOT SHARE A BODY: "nothing has
  //  happened yet" is reassurance, and showing it after a request that failed
  //  tells a merchant the wall was never tested when in fact nobody asked.
  //
  // ⚠️🚫★★BUT ONLY WHEN THERE IS NOTHING TO SHOW — A FIRST VERSION ASKED
  //  `isError` BEFORE LOOKING AT THE DATA. On an infinite query `isError` goes
  //  true when the SECOND page fails, while the pages already fetched are still
  //  in the cache — so one failed "Show older", or one refetch on window focus,
  //  **replaced the whole ledger with an error card** and threw away rows the
  //  merchant was reading. ★A failure to extend a list is a failure of the
  //  pager, and it is reported there.
  // ★THE PICKER STAYS MOUNTED WHILE ANOTHER PERSON LOADS (its pinned chip is its own state).
  const picker =
    isAdmin && clock ? (
      <PersonPicker
        label="Person:"
        people={list}
        value={who}
        onChange={setWho}
        nowMs={clock.now.getTime()}
        timeZone={clock.timeZone}
        before={[{ value: EVERYONE, label: "Everyone" }]}
        after={[{ value: UNKNOWN, label: "Unknown numbers" }]}
      />
    ) : null;

  const filters = (
    <div role="group" aria-label="Show" className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium">Show:</span>
      {ACTIVITY_FILTERS.map((f) => (
        <Button
          key={f.label}
          type="button"
          size="sm"
          variant={group === f.id ? "default" : "outline"}
          aria-pressed={group === f.id}
          className="rounded-full"
          onClick={() => setGroup(f.id)}
        >
          {f.label}
        </Button>
      ))}
    </div>
  );
  const toolbar = (
    <div className="space-y-3">
      {filters}
      {picker}
    </div>
  );

  if (ledger.isError && rows.length === 0) {
    return (
      <Card>
        {header}
        <CardContent className="space-y-4">
          {toolbar}
          <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
            Couldn&apos;t load the activity.
          </div>
          <Button variant="outline" size="sm" onClick={() => void ledger.refetch()} disabled={ledger.isFetching}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  // ★A BUSINESS WITH NO ZONE (or one that could not be read) CANNOT DATE A ROW: say so and offer the fix / Retry, instead of a skeleton that never ends. The skeleton is only for the read in flight.
  if (!clock && zoneProblem) {
    return (
      <Card>
        {header}
        <CardContent className="space-y-4">
          {toolbar}
          <ZoneProblem />
        </CardContent>
      </Card>
    );
  }

  if (ledger.isLoading || !clock) {
    return (
      <Card>
        {header}
        <CardContent className="space-y-4">
          {toolbar}
          <div
            className="space-y-2"
            role="status"
            aria-label="Loading the activity ledger"
          >
            <div className="h-10 rounded bg-muted animate-pulse" />
            <div className="h-10 rounded bg-muted animate-pulse" />
            <div className="h-10 rounded bg-muted animate-pulse" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      {header}
      <CardContent className="space-y-4">
        {toolbar}
        {rows.length === 0 ? (
          // ★AN EMPTY LEDGER IS THE ORDINARY STATE FOR A NEW BUSINESS, and the
          //  copy says what would fill it rather than apologising for the gap.
          <p className="text-sm text-muted-foreground">{group || who !== EVERYONE ? ACTIVITY_NO_MATCH_TEXT : ACTIVITY_EMPTY_TEXT}</p>
        ) : (
          <div className="space-y-4">
            {groupActivityByDay(rows, { nowMs: clock.now.getTime(), timeZone: clock.timeZone }).map((day) => (
              <section key={day.key} aria-label={day.label}>
                <h3 className="text-xs font-medium text-muted-foreground">{day.label}</h3>
                <ul>
                  {day.items.map((row) => (
                    <LedgerLine key={row.id} row={row} domains={domains} timeZone={clock.timeZone} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        {/* ★★THE PAGER REPORTS ITS OWN FAILURE AND ONLY ITS OWN, beside the
            button that caused it, and the rows above stay on the screen.
            ⚠️🚫A first version keyed this on plain `isError`, which is also true
            when a BACKGROUND refetch fails — so a merchant who had pressed
            nothing was told "could not load more". `isFetchNextPageError` is
            the one that means what this sentence says. */}
        {ledger.isFetchNextPageError && (
          <p role="alert" className="text-sm text-destructive">
            Could not load more of the ledger. Try again in a moment.
          </p>
        )}

        {/* ★A FAILED REFRESH IS A DIFFERENT SENTENCE, because what the merchant
            is looking at is still true — it is just not the newest. 🚫Saying
            nothing would let a ledger silently stop updating, on the one
            surface whose value is that it is complete. */}
        {ledger.isError && !ledger.isFetchNextPageError && rows.length > 0 && (
          <p role="status" className="text-xs text-muted-foreground">
            Could not check for newer activity — showing the ledger as it was
            last loaded.
          </p>
        )}

        {ledger.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void ledger.fetchNextPage()}
            disabled={ledger.isFetchingNextPage}
          >
            {ledger.isFetchingNextPage ? "Loading…" : "Show older days"}
          </Button>
        )}

        {/* ⚠️★★THE FOOTNOTE IS NOT DECORATION. A merchant reading "not a
            verified number" beside a mask will assume a stranger, and on this
            page it is at least as likely to be their own colleague part-way
            through registering. **The row cannot say which**, so the page says
            so once rather than guessing per row. */}
        {rows.some((r) => r.actorMasked) && (
          <p className="text-xs text-muted-foreground">
            A hidden number is one Peakhour could not match to a verified
            teammate — which includes a teammate whose number is still being
            confirmed.{" "}
            <Link href={WHATSAPP_SETTINGS_HREF} className="underline">
              Check your numbers
            </Link>
            .
          </p>
        )}
      </CardContent>
    </Card>
  );
}
