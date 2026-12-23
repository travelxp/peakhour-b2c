"use client";

/**
 * /dashboard/calendar — global scheduling calendar.
 *
 * Single page that surfaces every scheduled publish across every
 * channel for the current business. Per locked decision #9 in
 * content-pipeline-hardening.md: ONE global view with channel filter
 * chips, not per-channel calendars.
 *
 * Layout:
 *   [PageHeader] — title + week/month toggle + "today" + week nav
 *   [Filter bar] — channel chip strip + status filter
 *   [CalendarView] — grid of items with drag-to-reschedule
 *   [PerItemDrawer] — opens when user clicks a chip; smart-time audit +
 *                     attempts log, and for a live item the shared
 *                     <ScheduledPostEditor/> (edit / reschedule / publish now /
 *                     cancel). A terminal item shows its frozen snapshot.
 *
 * Data flow:
 *   - listItems({ from, to, channel?, status? }) on each window change
 *   - drag-to-reschedule lives here; every other mutation belongs to the
 *     editor, and this page only invalidates afterwards
 *
 * Power-user shortcuts:
 *   - Arrow Left / Right: previous / next window
 *   - T: jump to today
 *   - W / M: toggle week / month
 *   - Esc: close drawer
 */

import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { teamTimeZone } from "@/lib/team-time-zone";
import { ZoneGateNote } from "@/components/shared/zone-gate-note";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarRange,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CalendarView } from "@/components/scheduler";
import type { ScheduledItemDto } from "@/lib/scheduler/types";
import { ChannelIconCompact } from "@/components/brand/channel-icon";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { scheduler } from "@/lib/scheduler/client";
import {
  channelDisplayName,
  formatScheduleLabel,
} from "@/lib/scheduler/format";
import type {
  ListItemsResponse,
  ScheduledItemStatus,
} from "@/lib/scheduler/types";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { TabsStrip } from "@/components/console/tabs-strip";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { parseComposeParam } from "@/lib/compose-channel";
import { ComposeSheetProvider, useComposeSheet } from "@/components/compose/compose-sheet-provider";
import { NewPostButton } from "@/components/compose/new-post-button";
import { WeekCards } from "./_components/week-cards";
import { localDay } from "@/lib/calendar-cards";
import { anchorFromAtParam } from "@/lib/calendar-link";
import { ItemGone } from "@/components/console/item-gone";
import { ErrorState } from "@/components/console/page-states";
import { CALENDAR_IDEAS_MOVED_TO, CALENDAR_TAB_LABELS, CALENDAR_TABS, parseCalendarTab } from "@/lib/calendar-tabs";

// Opened on demand (item click / compose button), so neither ships in the first load.
const CalendarItemDrawer = dynamic(() => import("./_components/calendar-item-drawer").then((mod) => mod.CalendarItemDrawer));
// The two tabs that are not shown first load on demand too.
const RecurringPanel = dynamic(() => import("./_components/recurring-panel").then((mod) => mod.RecurringPanel));

type Mode = "week" | "month";

/** Render a Date's local (in `tz`) year-month-day parts. */
function localParts(date: Date, tz: string): { y: number; mo: number; d: number; wd: string } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = fmt.formatToParts(date);
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? "";
  return {
    y: Number(get("year")),
    mo: Number(get("month")),
    d: Number(get("day")),
    wd: get("weekday") || "Mon",
  };
}

/** Compose a UTC instant from local (in tz) year-month-day at the
 *  given hour:minute. Uses the guess-and-diff trick to honour DST
 *  without drifting across boundaries. */
function localTimeUtc(
  y: number,
  mo: number,
  d: number,
  hh: number,
  mm: number,
  tz: string,
): Date {
  const guess = new Date(Date.UTC(y, mo - 1, d, hh, mm, 0, 0));
  const rendered = localParts(guess, tz);
  const renderedHm = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour12: false, hour: "2-digit", minute: "2-digit",
  }).formatToParts(guess);
  const rHh = Number(renderedHm.find((p) => p.type === "hour")?.value ?? "0");
  const rMm = Number(renderedHm.find((p) => p.type === "minute")?.value ?? "0");
  const renderedMs = Date.UTC(
    rendered.y, rendered.mo - 1, rendered.d,
    rHh === 24 ? 0 : rHh, rMm, 0, 0,
  );
  const desiredMs = Date.UTC(y, mo - 1, d, hh, mm, 0, 0);
  return new Date(guess.getTime() + (desiredMs - renderedMs));
}

function localMidnightUtc(y: number, mo: number, d: number, tz: string): Date {
  return localTimeUtc(y, mo, d, 0, 0, tz);
}

const WEEKDAY_OFFSET: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

/** Week starts on Monday in our UI — aligns with the platform's
 *  primary B2B audience scheduling pattern. Computed in `tz` so the
 *  week boundary matches the user's local calendar, not UTC. */
function startOfWeek(date: Date, tz: string): Date {
  const p = localParts(date, tz);
  const offset = WEEKDAY_OFFSET[p.wd] ?? 0;
  // Back up `offset` local days to land on Monday-midnight-local.
  let monday = localMidnightUtc(p.y, p.mo, p.d, tz);
  monday = new Date(monday.getTime() - offset * 24 * 60 * 60 * 1000);
  // Re-snap to local midnight after the day arithmetic (DST safety).
  const mondayParts = localParts(monday, tz);
  return localMidnightUtc(mondayParts.y, mondayParts.mo, mondayParts.d, tz);
}

function startOfMonth(date: Date, tz: string): Date {
  const p = localParts(date, tz);
  return localMidnightUtc(p.y, p.mo, 1, tz);
}

/**
 * useSearchParams() needs a Suspense boundary, and the one sheet every New post button on the page opens lives in the provider.
 */
export default function CalendarPage() {
  return (
    <Suspense fallback={null}>
      <ComposeSheetProvider>
        <CalendarPageBody />
      </ComposeSheetProvider>
    </Suspense>
  );
}

/** The items read's page size: a full page that lacks a linked post proves nothing about it. */
const ITEMS_LIMIT = 500;

function CalendarPageBody() {
  const composeSheet = useComposeSheet();
  // The tab lives in the URL (?tab=): read synchronously, so a deep link never flashes the calendar first, and a link to this same
  // route with another ?tab= changes the tab. Pressing a tab writes it back with router.replace, so it costs no history entry.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = parseCalendarTab(searchParams.get("tab"));
  // the Planned ideas tab moved to Content, Plan: an old link follows it
  const ideasMoved = searchParams.get("tab") === "ideas";
  useEffect(() => {
    if (ideasMoved) router.replace(CALENDAR_IDEAS_MOVED_TO);
  }, [ideasMoved, router]);
  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    const value = parseCalendarTab(next);
    if (value === "calendar") params.delete("tab");
    else params.set("tab", value);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const queryClient = useQueryClient();
  // SSR-safe init: `anchor` is set on mount (the calendar's zone is the business's, below, never the browser's).
  // Initialising `new Date()` directly in useState runs on the
  // server too, causing hydration mismatch when the server's "now"
  // differs from the client's "now" by even a second — and the
  // resulting queryKey would differ across the boundary, firing
  // two queries.
  // TZONE (A1-6): the calendar days, drags and labels are on the BUSINESS zone, the same clock Create schedules on, never the browser's
  // ★THE GRID IS DRAWN ONLY ON THE BUSINESS ZONE (owner 2026-12-23): until it is known (reading, unreadable, or the business holds none) the page draws ZoneGateNote (reading / Retry / pick a zone) in its place, never a UTC grid. `tz` below is then only a placeholder no day is drawn from (ZoneGateNote says why) and never reschedules under a guess.
  const zoneState = useBusinessZoneState();
  const tz = zoneState.zone ?? teamTimeZone();
  const [anchor, setAnchor] = useState<Date | null>(null);
  useEffect(() => {
    // (a link's `?at=` re-anchors in the link effect below, which runs after this one)
    setAnchor(new Date());
    /**
     * ?compose=1 opens the composer on arrival; ?compose=<channel> opens it on that channel (parseComposeParam).
     *
     * ★THE COMPOSER HAD NO ADDRESS, WHICH IS WHY THIS EXISTS. It was local
     * state only, so "Create a post" from anywhere else in the product could do
     * no better than drop the owner on the calendar and leave them to find the
     * button — the quick action would take them NEAR the thing rather than TO
     * it. This is the smallest change that gives it one.
     *
     * Read straight off `location.search` inside the existing mount effect
     * rather than through `useSearchParams()`: that hook opts the whole route
     * into client-side bailout unless it is wrapped in its own <Suspense>, and
     * this page is a single large client component with no such boundary.
     *
     * The param is then stripped with `replaceState`, so a refresh or a
     * back-navigation does not re-open a sheet the user has already dismissed.
     * `replace`, not `push` — reopening the composer must not cost a history
     * entry the back button has to be pressed through.
     */
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const request = parseComposeParam(url.searchParams.get("compose"));
      if (request.open) {
        composeSheet.open(request.channel);
      }
      if (url.searchParams.has("compose")) {
        url.searchParams.delete("compose");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival; the provider's open() is stable
  }, []);

  const [mode, setMode] = useState<Mode>("week");
  const [channelFilter, setChannelFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ScheduledItemStatus | null>(
    null,
  );
  /**
   * ★The drawer holds an ID, not the row.
   *
   * It used to store the whole `ScheduledItemDto` captured on click, which was
   * fine while the drawer could only preview and cancel. With an EDITOR inside
   * it, a captured object is a bug: after a save the refetched row has new text
   * and a bumped `payload.version`, but the drawer would keep rendering the
   * snapshot from click time — so the form permanently showed "Unsaved edits"
   * against changes that had already landed. Worse after a reschedule, which
   * cancels the row and inserts a SUCCESSOR with a new `_id`: the drawer would
   * be editing a cancelled row.
   *
   * Deriving from the live query fixes both, and makes a vanished id (successor,
   * cancellation, or a filter that no longer matches) close the drawer instead
   * of showing a ghost.
   */
  const [drawerItemId, setDrawerItemId] = useState<string | null>(null);
  /**
   * Which query window the drawer was opened against.
   *
   * ★Without it, the drawer POPPED BACK OPEN. Arrow-keying to another week
   * changes the queryKey, `data` goes undefined (no placeholderData), the
   * derived item vanishes and the Sheet closes — but a controlled `open` going
   * false does not fire `onOpenChange`, so the id stayed set and arrow-keying
   * back re-opened the drawer on its own, mid-edit. Pinning the window makes the
   * close permanent without an effect (setState-in-effect is a lint error here)
   * and without touching all eleven window/filter mutators.
   */
  const [drawerWindow, setDrawerWindow] = useState<string | null>(null);
  /**
   * ★A LINK TO ONE POST (`?post=<item id>&at=<ISO instant>`), armed ONLY with a valid `at` (a post named with no instant cannot be anchored, so it is not looked for). It is read from the router's params, so a link
   * clicked while the page is mounted (a second link on the same route) arms again: the page re-anchors on the instant and the address is cleaned. `window` is the window it was armed for, set once the zone is
   * settled (the window moves when the zone arrives); the decision is taken ONLY in that window, so a window the person moved to never decides it, and a zone-only change never clears it.
   */
  const [armed, setArmed] = useState<{ post: string; at: Date; window: string | null } | null>(null);
  /** The notice's window and why: "gone" (the window was read and does not hold it) or "unchecked" (a full page lacking it proves nothing). It shows only there, and clears on any window change, Today, a shift, Escape or Dismiss. */
  const [linkedGone, setLinkedGone] = useState<{ window: string; kind: "gone" | "unchecked" } | null>(null);
  /** The window a LINK opened the drawer in: leaving that window closes the drawer for good (it is not pinned to come back with the window). */
  const [linkOpened, setLinkOpened] = useState<string | null>(null);
  const postParam = (searchParams.get("post") ?? "").trim() || null;
  const atParam = searchParams.get("at");
  useEffect(() => {
    if (!postParam && !atParam) return;
    const at = anchorFromAtParam(atParam);
    if (postParam && at) {
      setArmed({ post: postParam, at, window: null });
      setAnchor(at);
    }
    const url = new URL(window.location.href);
    if (url.searchParams.has("post") || url.searchParams.has("at")) {
      url.searchParams.delete("post");
      url.searchParams.delete("at");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }, [postParam, atParam]);
  const zoneSettled = zoneState.ready || zoneState.failed || zoneState.unset;

  const { rangeStart, rangeEnd } = useMemo(() => {
    if (!anchor) {
      // Pre-mount stub — no query fires until anchor hydrates.
      const stub = new Date(0);
      return { rangeStart: stub, rangeEnd: stub };
    }
    if (mode === "week") {
      const start = startOfWeek(anchor, tz);
      const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
      return { rangeStart: start, rangeEnd: end };
    }
    const start = startOfMonth(anchor, tz);
    // End-of-month = start of next month in the user's tz, computed
    // the same way to avoid UTC-month edge cases.
    const p = localParts(start, tz);
    const end = (() => {
      const nextMo = p.mo === 12 ? 1 : p.mo + 1;
      const nextY = p.mo === 12 ? p.y + 1 : p.y;
      // Inline composer to avoid a circular helper.
      const guess = new Date(Date.UTC(nextY, nextMo - 1, 1, 0, 0, 0, 0));
      const rendered = localParts(guess, tz);
      const renderedMs = Date.UTC(rendered.y, rendered.mo - 1, rendered.d, 0, 0, 0, 0);
      const desiredMs = Date.UTC(nextY, nextMo - 1, 1, 0, 0, 0, 0);
      return new Date(guess.getTime() + (desiredMs - renderedMs));
    })();
    return { rangeStart: start, rangeEnd: end };
  }, [anchor, mode, tz]);

  const queryKey = useMemo(
    () => [
      "scheduler:items",
      rangeStart.toISOString(),
      rangeEnd.toISOString(),
      channelFilter ?? "all",
      statusFilter ?? "all",
    ],
    [rangeStart, rangeEnd, channelFilter, statusFilter],
  );

  const { data, isLoading, isError, refetch, isFetching } = useQuery<ListItemsResponse>({
    queryKey,
    // The other tabs have no use for the week: nothing is fetched while they are shown.
    enabled: anchor !== null && tab === "calendar",
    queryFn: () =>
      scheduler.listItems({
        from: rangeStart,
        to: rangeEnd,
        ...(channelFilter ? { channel: channelFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        limit: ITEMS_LIMIT,
      }),
  });

  /**
   * The drawer's row, resolved from the LIVE query on every render — so an edit
   * lands in the open form, and a reschedule (which replaces the row with a
   * successor under a new id) or a cancel closes the drawer rather than leaving
   * it editing something that no longer exists.
   */
  const windowKey = queryKey.join("|");
  const drawerItem = useMemo(
    () => (drawerWindow === windowKey ? ((data?.items ?? []).find((i) => i._id === drawerItemId) ?? null) : null),
    [data, drawerItemId, drawerWindow, windowKey],
  );
  // ★A LINKED POST IS DECIDED ONCE, in the window it was armed for, on its first SETTLED load there (zone settled; not loading, not fetching, not an error: a failed read shows neither the drawer nor "gone").
  // Found: the ordinary drawer opens on it (pinned to this window, as a click does). Not found: the notice, and NO other post is opened in its place. A full page (the read's limit) that lacks the id proves nothing.
  useEffect(() => {
    if (!armed || armed.window !== null || !zoneSettled) return;
    setArmed({ ...armed, window: windowKey });
  }, [armed, zoneSettled, windowKey]);
  useEffect(() => {
    if (!armed || armed.window !== windowKey || !zoneSettled || !data || isFetching || isError) return;
    if (data.items.some((i) => i._id === armed.post)) {
      setDrawerItemId(armed.post);
      setDrawerWindow(windowKey);
      setLinkOpened(windowKey);
    } else {
      setLinkedGone({ window: windowKey, kind: data.items.length >= ITEMS_LIMIT ? "unchecked" : "gone" });
    }
    setArmed(null);
  }, [armed, zoneSettled, data, isFetching, isError, windowKey]);
  // the notice leaves with the window, and with Today or a shift (each sets a new anchor); a link not yet decided is dropped when the person moves to another window
  useEffect(() => {
    setLinkedGone((g) => (g !== null && g.window !== windowKey ? null : g));
    setArmed((a) => (a !== null && a.window !== null && a.window !== windowKey ? null : a));
    if (linkOpened !== null && linkOpened !== windowKey) {
      setDrawerItemId(null);
      setDrawerWindow(null);
      setLinkOpened(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a window change only
  }, [windowKey]);
  useEffect(() => {
    setLinkedGone(null);
  }, [anchor]);
  // a failed read with the last answer still on screen: keep the grid, say so inline, offer the retry (a retry for a link re-anchors on its instant first)
  const retry = () => {
    if (armed) setAnchor(armed.at);
    void refetch();
  };
  const staleNote = isError && data ? <ErrorState what="the latest posts" reason="The calendar shows what was last read." onRetry={retry} /> : null;
  const goneNote =
    linkedGone && linkedGone.window === windowKey ? (
      linkedGone.kind === "gone" ? (
        <ItemGone
          title="This post is gone or not yours"
          text="It may have been cancelled, moved to another time, or it belongs to another business. Nothing else was opened in its place."
          back={{ label: "Dismiss", onClick: () => setLinkedGone(null) }}
        />
      ) : (
        <ItemGone
          title="Couldn't check for that post"
          text={`This ${mode} holds more than ${ITEMS_LIMIT} posts, so the one you followed may be further down. Nothing was opened in its place. Narrow it with a channel or status filter.`}
          back={{ label: "Dismiss", onClick: () => setLinkedGone(null) }}
        />
      )
    ) : null;

  // Channel chip palette — derived from items so we don't show chips
  // for channels the business has never scheduled to. Stable order:
  // newsletter / linkedin / x / facebook / instagram / threads / others.
  const channelChips = useMemo(() => {
    const set = new Set<string>();
    for (const item of data?.items ?? []) set.add(item.channel);
    const ORDER = [
      "newsletter",
      "linkedin",
      "x",
      "facebook",
      "instagram",
      "threads",
    ];
    return [...set].sort(
      (a, b) =>
        (ORDER.indexOf(a) === -1 ? 99 : ORDER.indexOf(a)) -
        (ORDER.indexOf(b) === -1 ? 99 : ORDER.indexOf(b)),
    );
  }, [data]);

  // Status chips — derive from items so we don't show "failed" chip
  // when nothing has failed.
  const statusChips = useMemo(() => {
    const set = new Set<ScheduledItemStatus>();
    for (const item of data?.items ?? []) set.add(item.status);
    return [...set];
  }, [data]);

  // Keyboard shortcuts (the calendar tab only: the other tabs have no week to move).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (tab !== "calendar") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        shiftAnchor(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        shiftAnchor(1);
      } else if (e.key === "t" || e.key === "T") {
        setAnchor(new Date());
      } else if (e.key === "w" || e.key === "W") {
        setMode("week");
      } else if (e.key === "m" || e.key === "M") {
        setMode("month");
      } else if (e.key === "Escape") {
        setDrawerItemId(null);
        setDrawerWindow(null);
        setLinkedGone(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, tab]);

  const shiftAnchor = (dir: -1 | 1) => {
    setAnchor((prev) => {
      const base = prev ?? new Date();
      const p = localParts(base, tz);
      if (mode === "week") {
        // 7 LOCAL days. Adding 7×86400000ms to the UTC instant works
        // unless the shift crosses a DST transition (gains/loses 1h);
        // localMidnightUtc re-snaps on the new day anyway via
        // startOfWeek, so the offset wash is harmless.
        return localMidnightUtc(p.y, p.mo, p.d + dir * 7, tz);
      }
      // Local month arithmetic — JS Date's setUTCMonth clamps Jan-31
      // + 1mo to Mar-3 (UTC), losing February entirely. Computing in
      // local parts and re-anchoring to day=1 of the next month gives
      // the calendar what it expects.
      const nextMo = p.mo + dir;
      const nextY = p.y + Math.floor((nextMo - 1) / 12);
      const moClamped = ((nextMo - 1) % 12 + 12) % 12 + 1;
      return localMidnightUtc(nextY, moClamped, 1, tz);
    });
  };

  /**
   * Any drawer mutation landed (edit / reschedule / publish-now / cancel).
   *
   * The editor owns the calls and their toasts — this only refreshes what the
   * page renders. `linkedin-scheduled-items` goes too: the LinkedIn hub's
   * Scheduled tab is the same rows under a different key, and a post cancelled
   * here would otherwise still be listed there.
   */
  const onItemChanged = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["scheduler:items"] });
    void queryClient.invalidateQueries({ queryKey: ["linkedin-scheduled-items"] });
  }, [queryClient]);

  /**
   * Drag-to-reschedule. The CalendarView callback gives us a day
   * boundary (`toDayLocal` at midnight in the user's tz) and a mode —
   * plain drag = "bundle", alt-drag = "item". We preserve the original
   * time-of-day by computing a UTC delta from the item's original
   * scheduledAtUtc to the same H:M on the target day. The API does the
   * cancel-then-reinsert + sibling shift; we just invalidate the
   * calendar query on success.
   */
  const onItemMove = useCallback(
    async (args: {
      item: ScheduledItemDto;
      toDayLocal: Date;
      mode: "bundle" | "item";
    }) => {
      if (!zoneState.ready) {
        toast.error("Your business time zone is not known yet, so nothing can be rescheduled.");
        return;
      }
      // Preserve the item's original local time-of-day on the new day —
      // dragging Mon 09:00 → Wed should land on Wed 09:00, not Wed
      // midnight.
      const original = new Date(args.item.scheduledAtUtc);
      const originalHm = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hour12: false, hour: "2-digit", minute: "2-digit",
      }).formatToParts(original);
      const hh = Number(originalHm.find((p) => p.type === "hour")?.value ?? "0");
      const mm = Number(originalHm.find((p) => p.type === "minute")?.value ?? "0");
      const dayParts = localParts(args.toDayLocal, tz);
      const newScheduledAtUtc = localTimeUtc(
        dayParts.y, dayParts.mo, dayParts.d, hh, mm, tz,
      );

      // Pre-empt the server's BACKDATED_NOT_ALLOWED check (5min skew
      // tolerance) so dragging onto today before the original time-of-
      // day doesn't round-trip just to get a 400.
      if (newScheduledAtUtc.getTime() < Date.now() - 5 * 60_000) {
        toast.error("Cannot reschedule into the past. Pick a future day.");
        return;
      }

      try {
        const result = await scheduler.rescheduleItem(args.item._id, {
          scheduledAtUtc: newScheduledAtUtc,
          mode: args.mode,
        });
        const moved = result.movedItemIds.length;
        toast.success(
          args.mode === "bundle"
            ? `Bundle rescheduled — ${moved} item${moved === 1 ? "" : "s"} moved.`
            : "Item rescheduled.",
        );
        void queryClient.invalidateQueries({ queryKey: ["scheduler:items"] });
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Reschedule failed",
        );
      }
    },
    [queryClient, tz, zoneState.ready],
  );

  const headlineLabel = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      month: "long",
      year: "numeric",
    });
    if (mode === "week") {
      const endDate = new Date(rangeEnd.getTime() - 1);
      const start = new Intl.DateTimeFormat(undefined, {
        timeZone: tz,
        month: "short",
        day: "numeric",
      }).format(rangeStart);
      const end = new Intl.DateTimeFormat(undefined, {
        timeZone: tz,
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(endDate);
      return `${start} – ${end}`;
    }
    return anchor ? fmt.format(anchor) : "";
  }, [mode, rangeStart, rangeEnd, anchor, tz]);

  /** Distinct count of items needing attention. An item can be BOTH
   *  payloadStale AND in status="needs_action"; counting them
   *  separately would double-report the same row. */
  const attentionCount = useMemo(() => {
    if (!data) return 0;
    return data.items.filter(
      (i) => i.payloadStale || i.status === "needs_action",
    ).length;
  }, [data]);

  return (
    <PageShell width="full">
      <PageHeader
        title="Calendar"
        description="Every scheduled post across all your channels."
        actions={
        <>
          {tab === "calendar" ? (<>
          <div className="inline-flex items-center rounded-full border bg-background p-0.5">
            <Button
              size="sm"
              variant={mode === "week" ? "default" : "ghost"}
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => setMode("week")}
              aria-pressed={mode === "week"}
            >
              <CalendarDays className="mr-1 h-3.5 w-3.5" /> Week
            </Button>
            <Button
              size="sm"
              variant={mode === "month" ? "default" : "ghost"}
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => setMode("month")}
              aria-pressed={mode === "month"}
            >
              <CalendarRange className="mr-1 h-3.5 w-3.5" /> Month
            </Button>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => void refetch()}
            aria-label="Refresh calendar"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
            />
          </Button>
          </>) : null}
          <NewPostButton className="h-8 gap-1.5" />
        </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsStrip pinnedTitle="Calendar" tabs={CALENDAR_TABS.map((t) => ({ key: t, label: CALENDAR_TAB_LABELS[t] }))} />
        <TabsContent value="recurring" className="mt-4">
          <RecurringPanel />
        </TabsContent>

        <TabsContent value="calendar" className="mt-4 space-y-4">

      {/* Date navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0"
            onClick={() => shiftAnchor(-1)}
            aria-label="Previous"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="px-2 text-sm font-medium tabular-nums">
            {headlineLabel}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 p-0"
            onClick={() => shiftAnchor(1)}
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="ml-1 h-8 px-3 text-xs"
            onClick={() => setAnchor(new Date())}
          >
            Today
          </Button>
        </div>
        {attentionCount > 0 && (
          <div className="text-xs">
            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-warning-on-tint">
              {attentionCount}{" "}
              {attentionCount === 1 ? "item needs" : "items need"} your
              attention
            </span>
          </div>
        )}
      </div>


      {/* Filter chips */}
      {(channelChips.length > 1 || statusChips.length > 1) && (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-2 sm:flex-row sm:items-center sm:gap-3">
          {channelChips.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Channel:
              </span>
              <button
                type="button"
                onClick={() => setChannelFilter(null)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition",
                  channelFilter === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background text-muted-foreground hover:bg-accent",
                )}
              >
                All
              </button>
              {channelChips.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() =>
                    setChannelFilter(channelFilter === ch ? null : ch)
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition",
                    channelFilter === ch
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background text-muted-foreground hover:bg-accent",
                  )}
                >
                  <ChannelIconCompact channel={ch} size={12} />
                  {channelDisplayName(ch)}
                </button>
              ))}
            </div>
          )}
          {statusChips.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
              <span className="text-xs font-medium text-muted-foreground">
                Status:
              </span>
              <button
                type="button"
                onClick={() => setStatusFilter(null)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs capitalize transition",
                  statusFilter === null
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-background text-muted-foreground hover:bg-accent",
                )}
              >
                All
              </button>
              {statusChips.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() =>
                    setStatusFilter(statusFilter === s ? null : s)
                  }
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs capitalize transition",
                    statusFilter === s
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background text-muted-foreground hover:bg-accent",
                  )}
                >
                  {s.replaceAll("_", " ")}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* The grid itself */}
      {isLoading ? (
        <div className="grid h-100 place-items-center rounded-lg border bg-background text-sm text-muted-foreground">
          Loading your calendar…
        </div>
      ) : isError && !data ? (
        <ErrorState what="your calendar" reason="It could not be read just now. Nothing was changed." onRetry={retry} />
      ) : data && data.items.length === 0 ? (
        <div className="flex flex-col gap-3">
        {staleNote}
        {goneNote}
        <div className="grid h-75 place-items-center rounded-lg border border-dashed bg-background p-6 text-center">
          <div>
            <div className="text-sm font-medium">Nothing scheduled yet</div>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Write a post and schedule it. It will appear here on the day it publishes.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <NewPostButton />
              <Button asChild size="sm" variant="outline">
                <Link href="/dashboard/integrations">Connect a channel</Link>
              </Button>
            </div>
          </div>
        </div>
        </div>
      ) : (
        <>
        <ZoneGateNote zone={zoneState} />
        {staleNote}
        {goneNote}
        {zoneState.ready ? <CalendarView
          items={data?.items ?? []}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          timezone={tz}
          mode={mode}
          onItemClick={(item) => {
            setDrawerItemId(item._id);
            setDrawerWindow(windowKey);
          }}
          onItemMove={onItemMove}
        /> : null}
        </>
      )}

      {/* This week and Gaps: read from the week on screen, so they are shown only for an unfiltered week */}
      {zoneState.ready && mode === "week" && data && !channelFilter && !statusFilter ? <WeekCards items={data.items} weekStartLocal={localDay(rangeStart, tz)} tz={tz} /> : null}

      {/* Keyboard hint */}
      <div className="text-micro text-muted-foreground">
        Shortcuts: <kbd className="rounded border bg-muted px-1">←</kbd> /{" "}
        <kbd className="rounded border bg-muted px-1">→</kbd> nav ·{" "}
        <kbd className="rounded border bg-muted px-1">T</kbd> today ·{" "}
        <kbd className="rounded border bg-muted px-1">W</kbd> /{" "}
        <kbd className="rounded border bg-muted px-1">M</kbd> week/month
      </div>

        </TabsContent>
      </Tabs>

      {/* Per-item drawer */}
      <Sheet
        open={drawerItem !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDrawerItemId(null);
            setDrawerWindow(null);
          }
        }}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:max-w-md"
        >
          <SheetTitle className="sr-only">
            {drawerItem
              ? `${channelDisplayName(drawerItem.channel)} — ${formatScheduleLabel(
                  drawerItem.scheduledAtUtc,
                  drawerItem.audienceTimezone,
                )}`
              : "Scheduled item"}
          </SheetTitle>
          {drawerItem && (
            <CalendarItemDrawer
              item={drawerItem}
              onChanged={onItemChanged}
              onCancelled={() => {
                setDrawerItemId(null);
                setDrawerWindow(null);
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
