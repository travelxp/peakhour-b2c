"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { api, ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CalendarDays,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ActionCostShort } from "@/components/dashboard/action-cost";
import { GetIdeasBox } from "../_components/get-ideas-box";
import { PlanTabs } from "../_components/plan-tabs";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { withHolidayFields, type SeasonalEventType } from "./seasonal-event-wire";
import { planApi, planKeys } from "../_lib/plan-api";
import { holidayIdeasOf, holidayKey, holidayMakesIdeas, ideaCountWord, openIdeaHref, type HolidayIdeas } from "../_lib/holiday-ideas";

// ── Types ───────────────────────────────────────────────────────

/**
 * Per-event status (mirrors zSeasonalEventStatus on peakhour-mongodb).
 * Absent === confirmed on read; the AI's seasonal generator + chat
 * agent skip events flagged tentative / postponed / cancelled. Lets
 * an owner mark a slipped event (e.g. Arabian Travel Mart postponed)
 * without deleting it — preserves the audit trail and lets the row
 * be re-activated later if the organiser locks a new date.
 */
type SeasonalEventStatus = "confirmed" | "tentative" | "postponed" | "cancelled";

interface SeasonalEvent {
  name: string;
  /** 1..12 */
  month: number;
  relevance?: string;
  /** Year (YYYY) → ISO date (YYYY-MM-DD) — set for moving holidays. */
  dates?: Record<string, string>;
  /** Absent === confirmed on read. */
  status?: SeasonalEventStatus;
  /** PE-08. From the platform pack; this page has no control for them and
   *  carries them through a save (see ./seasonal-event-wire.ts). */
  type?: SeasonalEventType;
  region?: string;
  closureLikely?: boolean;
  source?: string;
}

const STATUS_OPTIONS: { value: SeasonalEventStatus; label: string }[] = [
  { value: "confirmed", label: "Confirmed" },
  { value: "tentative", label: "Tentative" },
  { value: "postponed", label: "Postponed" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_LABEL: Record<SeasonalEventStatus, string> = {
  confirmed: "Confirmed",
  tentative: "Tentative",
  postponed: "Postponed",
  cancelled: "Cancelled",
};

/**
 * Hidden-by-default in the b2c list — postponed or cancelled. The
 * "Show postponed or cancelled" toggle un-hides them.
 *
 * NOTE on the asymmetry with the AI: the canonical generator filter
 * (peakhour-api `isDrivingStatus`) also treats `tentative` as
 * non-driving, but the b2c keeps tentative events visible by default
 * — the operator needs to see them in order to lock the date once
 * the organiser confirms. Naming this predicate "hiddenByDefault"
 * instead of "nonDriving" so the distinction reads clearly.
 */
function isHiddenByDefault(status: SeasonalEventStatus | undefined): boolean {
  return status === "postponed" || status === "cancelled";
}

interface OrgDetails {
  _id: string;
  taxonomy?: {
    seasonalEvents?: SeasonalEvent[];
  } | null;
}

interface DateRow {
  rowId: string;
  year: string;
  date: string;
}

const MONTH_SHORT_NAMES = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function makeClientId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `e-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function nextYearForRows(rows: DateRow[]): string {
  let maxValid = 0;
  for (const r of rows) {
    if (/^\d{4}$/.test(r.year)) {
      const n = parseInt(r.year, 10);
      if (n > maxValid) maxValid = n;
    }
  }
  const candidate = maxValid > 0 ? maxValid + 1 : new Date().getUTCFullYear();
  return candidate >= 1000 && candidate <= 9999 ? String(candidate) : "";
}

interface EventDateInfo {
  /** Display string for the primary date badge — e.g. "Sun · Nov 8"
   *  for precise events or "Nov" for static-month events. `null` when
   *  the event's month is out of range (malformed wire data). */
  primary: string | null;
  /** Human countdown to the next occurrence — e.g. "in 3 weeks",
   *  "tomorrow", "today". `null` when no useful next-occurrence date
   *  can be computed. */
  countdown: string | null;
  /** True when the badge text is derived from a precise YYYY-MM-DD
   *  in `dates[]`. False for the modal-month fallback. */
  precise: boolean;
  /** True when the operator HAD a mapped date for the current year
   *  but it has already passed AND no `dates[currentYear+1]` is set.
   *  The countdown falls back to the modal month of next year (we
   *  KNOW this year fired), but the projection is necessarily
   *  approximate — Diwali 2027 is Oct 29, not Nov 1, so the UI
   *  should nudge the operator to map the next year's exact date. */
  needsNextYearDate: boolean;
  /** True when this year's occurrence has already fired (either via
   *  a precise `dates[currentYear]` past, or the modal month is fully
   *  elapsed). Drives the "hide past events" default filter — the
   *  event still recurs next year, but it's clutter for the
   *  what's-coming-next view that the page is built around. */
  passedThisYear: boolean;
}

/**
 * Build the date + countdown badge data for an event.
 *
 * Resolution order (mirrors the seasonal generator's `resolveEventOccurrence`
 * in peakhour-api):
 *   1. `dates[currentYear]` if it parses AND lies today-or-later
 *   2. `dates[currentYear + 1]` if it parses (year-wrap for events
 *      whose current-year date has already passed)
 *   3. Modal-month fallback for static-date events — synthesises a
 *      target of the 1st-of-month for the upcoming occurrence (this
 *      year if the month is today-or-later, next year otherwise).
 *      The badge shows just the month abbreviation; the countdown
 *      reads "in N weeks/months" using the synthesised target.
 *
 * Countdown buckets:
 *   - same UTC day  → "today"
 *   - 1 day         → "tomorrow"
 *   - 2..6 days     → "in N days"
 *   - 7..29 days    → "in N week[s]" (rounded)
 *   - 30+ days      → "in N month[s]" (rounded; 1y+ also rendered in months)
 */
function getEventDateInfo(event: SeasonalEvent, now: Date = new Date()): EventDateInfo {
  // Anchor "today" at UTC midnight so the bucket math is timezone-stable.
  const todayMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const currentYear = now.getUTCFullYear();

  function parseDate(iso: string | undefined): Date | null {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const d = new Date(`${iso}T00:00:00Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  function formatPrecise(d: Date): string {
    const weekday = d.toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "UTC",
    });
    const month = MONTH_SHORT_NAMES[d.getUTCMonth() + 1];
    const dayNum = d.getUTCDate();
    return `${weekday} · ${month} ${dayNum}`;
  }

  function formatCountdown(targetMs: number): string {
    const diffDays = Math.round((targetMs - todayMs) / 86_400_000);
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "tomorrow";
    if (diffDays < 0) return "passed"; // defensive; shouldn't hit on the year-wrap path
    if (diffDays < 7) return `in ${diffDays} days`;
    if (diffDays < 30) {
      const weeks = Math.max(1, Math.round(diffDays / 7));
      return `in ${weeks} week${weeks === 1 ? "" : "s"}`;
    }
    const months = Math.max(1, Math.round(diffDays / 30));
    return `in ${months} month${months === 1 ? "" : "s"}`;
  }

  // Compute "passed this year" against the modal month or the
  // precise current-year date if available. Used by the page-level
  // filter (hide past by default).
  const monthIndexProbe = event.month - 1;
  const firstOfNextMonthMs = Date.UTC(currentYear, monthIndexProbe + 1, 1);

  // Precise path — try current-year first, fall back to year-wrap.
  const currentExact = parseDate(event.dates?.[String(currentYear)]);
  if (currentExact && currentExact.getTime() >= todayMs) {
    return {
      primary: formatPrecise(currentExact),
      countdown: formatCountdown(currentExact.getTime()),
      precise: true,
      needsNextYearDate: false,
      passedThisYear: false,
    };
  }
  const nextExact = parseDate(event.dates?.[String(currentYear + 1)]);
  if (nextExact) {
    // `currentExact` is either null (never mapped) or past. The
    // event has passed-this-year exactly when `currentExact !== null`
    // (we KNOW this year's instance fired).
    return {
      primary: formatPrecise(nextExact),
      countdown: formatCountdown(nextExact.getTime()),
      precise: true,
      needsNextYearDate: false,
      passedThisYear: currentExact !== null,
    };
  }

  // Modal-month fallback — no precise date available. Synthesise a
  // first-of-month target for the countdown so operators still get an
  // "in N weeks/months" sense. Badge stays as just the month.
  //
  // CORRECTNESS: when `currentExact` was set but has already passed,
  // we KNOW this year's event fired — force next-year projection
  // regardless of the modal-month-has-this-year-elapsed heuristic.
  // Without this guard, an event with `dates[2026] = "2026-11-08"`
  // evaluated on Nov 15 2026 would project to Nov 1 2026 + a fresh
  // countdown ("today") because Nov 1 + 31d = Dec 2, which isn't
  // past today on Nov 15 — but the actual event already happened.
  const monthName = MONTH_SHORT_NAMES[event.month] ?? null;
  if (!monthName) {
    return {
      primary: null,
      countdown: null,
      precise: false,
      needsNextYearDate: false,
      passedThisYear: false,
    };
  }
  const monthIndex = event.month - 1; // 0..11
  const thisYearTargetMs = Date.UTC(currentYear, monthIndex, 1);
  const hasPastCurrentYearDate = currentExact !== null;
  // Modal month is "passed" once the first of NEXT month is today-or-
  // earlier (the whole modal month has elapsed). For events with a
  // precise current-year date set + past, that's also "passed".
  const passedThisYear =
    hasPastCurrentYearDate || firstOfNextMonthMs <= todayMs;
  const useNextYear = passedThisYear;
  const targetMs = useNextYear
    ? Date.UTC(currentYear + 1, monthIndex, 1)
    : Math.max(thisYearTargetMs, todayMs);
  return {
    primary: monthName,
    countdown: formatCountdown(targetMs),
    precise: false,
    needsNextYearDate: hasPastCurrentYearDate,
    passedThisYear,
  };
}

// ── Page ─────────────────────────────────────────────────────────

/**
 * Seasonal Events page — list-row layout matching the trusted-sources
 * pattern (icon + name/meta on the left, 3-dot action menu on the
 * right). Each row's Edit / Delete actions live behind the 3-dot
 * dropdown; the page header carries an "Add event" button that opens
 * the same Dialog as Edit (empty initial state).
 *
 * Save semantics: each Edit / Delete / Add is its own atomic
 * `PUT /v1/dashboard/org` with the full updated array. No
 * page-level edit mode — the row is the unit of work.
 */
export default function SeasonalEventsPage() {
  const { org } = useAuth();
  const qc = useQueryClient();
  const [orgDetails, setOrgDetails] = useState<OrgDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Editor state — `null` editorIndex means "new event"; a number is
  // the index of the event being edited.
  const [editorOpen, setEditorOpen] = useState(false);
  // The "Get ideas" box of ONE row, opened by that row's button only.
  const [ideasFor, setIdeasFor] = useState<string | null>(null);
  const ideasBtn = useRef<HTMLElement | null>(null);
  // A paid run is going: no row can open another box (it would unmount the running form and lose its result)
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [editorIndex, setEditorIndex] = useState<number | null>(null);

  // Delete-confirm state
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  // List filter — by default, hide events whose this-year occurrence
  // has already fired. They still recur annually so they stay in the
  // data, but they're clutter for the what's-coming-next view this
  // page is built around. Toggle re-shows them with their next-year
  // projection + "approximate · add next year" hint.
  const [showPast, setShowPast] = useState(false);
  // Sibling filter — by default, hide events the owner has flagged
  // postponed or cancelled. They stay in the data (audit + re-activate)
  // but the default view stays focused on what's actually driving
  // generation. Tentative events stay visible regardless — operators
  // need to see them to lock the date once the organiser confirms.
  const [showNonDriving, setShowNonDriving] = useState(false);

  useEffect(() => {
    if (!org?._id) return;
    setLoading(true);
    setError("");
    api
      .get<OrgDetails>("/v1/dashboard/org")
      .then(setOrgDetails)
      .catch(() => setError("Failed to load holidays & events. Please try again."))
      .finally(() => setLoading(false));
  }, [org?._id]);

  const events = orgDetails?.taxonomy?.seasonalEvents ?? [];
  // How many ideas each date has and the best one to open: one read for the whole list. A failed read is shown as a failure, never as "No idea yet".
  const ideaStats = useQuery({ queryKey: planKeys.holidays, queryFn: planApi.holidays, enabled: !!org?._id, staleTime: 30_000, retry: false });

  async function persistEvents(next: SeasonalEvent[], successMessage: string, renames: Array<{ from: string; to: string }> = []) {
    try {
      const saved = await api.put<{ ideasRelinked?: boolean } | undefined>("/v1/dashboard/org", {
        // an edited date keeps its ideas: the api re-keys them old -> new (only when the saved list agrees)
        taxonomy: { seasonalEvents: next, ...(renames.length ? { seasonalEventRenames: renames } : {}) },
      });
      // the idea counts follow the list (an added, edited or removed date changes what they are counted for)
      void qc.invalidateQueries({ queryKey: planKeys.holidays });
      const updated = await api.get<OrgDetails>("/v1/dashboard/org");
      setOrgDetails(updated);
      // the list is saved either way; if its ideas could not follow a renamed date, say so instead of a plain success
      if (saved?.ideasRelinked === false) toast.warning("Saved. Its ideas still sit under the old name. Try saving again.");
      else toast.success(successMessage);
    } catch (err) {
      if (err instanceof ApiError) toast.error(err.message);
      else toast.error("Save failed. Please try again.");
      throw err;
    }
  }

  async function handleSaveEvent(updatedEvent: SeasonalEvent) {
    // Editor delivers the wire-shape SeasonalEvent. Splice in at
    // editorIndex or append for new.
    const next =
      editorIndex === null
        ? [...events, updatedEvent]
        : events.map((e, i) => (i === editorIndex ? updatedEvent : e));
    await persistEvents(
      next,
      editorIndex === null
        ? `Added ${updatedEvent.name}`
        : `Updated ${updatedEvent.name}`,
      // the edit target is known here, so a changed name or month is a rename, not a remove and an add
      editorIndex !== null && events[editorIndex] && holidayKey(events[editorIndex]) !== holidayKey(updatedEvent) ? [{ from: holidayKey(events[editorIndex]), to: holidayKey(updatedEvent) }] : [],
    );
  }

  async function handleConfirmDelete() {
    if (deleteIndex === null) return;
    const target = events[deleteIndex];
    setDeleting(true);
    try {
      const next = events.filter((_, i) => i !== deleteIndex);
      await persistEvents(next, `Removed ${target.name}`);
      setDeleteIndex(null);
    } catch {
      // toast already fired in persistEvents; just keep the dialog
      // open so the operator can retry or cancel.
    } finally {
      setDeleting(false);
    }
  }

  function openEditor(index: number | null) {
    setEditorIndex(index);
    setEditorOpen(true);
  }

  if (loading) {
    return (
      <PageShell>
        <div className="flex justify-center py-12" role="status" aria-label="Loading holidays & events">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
        </div>
      </PageShell>
    );
  }

  // Compute `dateInfo` once per event so the filter and the row
  // render share the same answer. Track the original wire-array
  // index so per-row Edit/Delete can splice correctly after sort.
  const indexedEvents = events.map((e, i) => ({
    event: e,
    originalIndex: i,
    dateInfo: getEventDateInfo(e),
  }));
  // Sort by countdown-meaningful order — closest upcoming first.
  // Past events (if shown) sink to the bottom in calendar order.
  indexedEvents.sort((a, b) => {
    if (a.dateInfo.passedThisYear !== b.dateInfo.passedThisYear) {
      return a.dateInfo.passedThisYear ? 1 : -1;
    }
    return a.event.month - b.event.month;
  });
  const passedCount = indexedEvents.filter((x) => x.dateInfo.passedThisYear).length;
  const hiddenStatusCount = indexedEvents.filter((x) => isHiddenByDefault(x.event.status)).length;
  const visibleEvents = indexedEvents.filter((x) => {
    if (!showPast && x.dateInfo.passedThisYear) return false;
    if (!showNonDriving && isHiddenByDefault(x.event.status)) return false;
    return true;
  });

  return (
    <PageShell>
      <PageHeader
        title="Plan"
        description="The days your customers care about, and whether you have a post ready for each one."
        actions={
          <Button onClick={() => openEditor(null)} className="gap-1.5">
            Add a date <span className="font-normal opacity-75">· free</span>
          </Button>
        }
      />
      <PlanTabs />

      {error ? (
        <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {ideaStats.isError && indexedEvents.length > 0 ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          Couldn&apos;t load how many ideas each date has. Nothing was changed.
          <Button size="sm" variant="outline" onClick={() => void ideaStats.refetch()}>Try again</Button>
        </div>
      ) : null}

      {indexedEvents.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-card p-8 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-3 text-sm text-muted-foreground">
            No holidays or events yet. Click <span className="font-medium">Add event</span>{" "}
            to add a holiday, festival, or commercial moment relevant to your audience.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {passedCount > 0 || hiddenStatusCount > 0 ? (
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {passedCount > 0 ? (
                <span className="flex items-center gap-2">
                  <span>
                    {showPast
                      ? `${passedCount} past event${passedCount === 1 ? "" : "s"} shown`
                      : `${passedCount} past event${passedCount === 1 ? "" : "s"} hidden`}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowPast((v) => !v)}
                    className="h-7 px-2 text-xs"
                  >
                    {showPast ? "Hide past" : "Show past"}
                  </Button>
                </span>
              ) : null}
              {hiddenStatusCount > 0 ? (
                <span className="flex items-center gap-2">
                  <span>
                    {showNonDriving
                      ? `${hiddenStatusCount} postponed or cancelled event${hiddenStatusCount === 1 ? "" : "s"} shown`
                      : `${hiddenStatusCount} postponed or cancelled event${hiddenStatusCount === 1 ? "" : "s"} hidden`}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowNonDriving((v) => !v)}
                    className="h-7 px-2 text-xs"
                  >
                    {showNonDriving ? "Hide postponed or cancelled" : "Show postponed or cancelled"}
                  </Button>
                </span>
              ) : null}
            </div>
          ) : null}
          {visibleEvents.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-card p-6 text-center text-sm text-muted-foreground">
              No events to show in the current view. Use the{" "}
              <span className="font-medium">Show past</span>
              {hiddenStatusCount > 0 ? (
                <>
                  {" "}or{" "}
                  <span className="font-medium">Show postponed or cancelled</span>
                  {" "}toggles above to review hidden events.
                </>
              ) : (
                <> toggle above to review hidden events.</>
              )}
            </div>
          ) : (
            visibleEvents.map(({ event: e, originalIndex, dateInfo }) => (
              <EventRow
                key={eventKey(e)}
                event={e}
                dateInfo={dateInfo}
                ideas={ideaStats.isPending ? null : holidayIdeasOf(ideaStats.data, ideaStats.isError, holidayKey(e))}
                canGet={holidayMakesIdeas(ideaStats.data, holidayKey(e), canGetIdeas(e))}
                onEdit={() => openEditor(originalIndex)}
                onDelete={() => setDeleteIndex(originalIndex)}
                onGetIdeas={(btn) => { ideasBtn.current = btn; setIdeasFor(eventKey(e)); }}
                ideasOpen={ideasFor === eventKey(e)}
                ideasBusy={ideasBusy}
                onIdeasBusy={setIdeasBusy}
                onCloseIdeas={() => setIdeasFor(null)}
                ideasReturn={ideasBtn}
              />
            ))
          )}
        </div>
      )}

      <SeasonalEventEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initial={editorIndex !== null ? events[editorIndex] : null}
        onSave={handleSaveEvent}
      />

      <AlertDialog
        open={deleteIndex !== null}
        onOpenChange={(open) => !open && setDeleteIndex(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {deleteIndex !== null ? events[deleteIndex]?.name : "event"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The seasonal generator will no longer surface this event for your
              business. You can re-add it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Prevent the dialog auto-close before our async runs
                e.preventDefault();
                void handleConfirmDelete();
              }}
              disabled={deleting}
            >
              {deleting ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageShell>
  );
}

// ── Row component ────────────────────────────────────────────────

function EventRow({
  event,
  dateInfo,
  ideas,
  canGet,
  onEdit,
  onDelete,
  onGetIdeas,
  ideasOpen,
  ideasBusy,
  onIdeasBusy,
  onCloseIdeas,
  ideasReturn,
}: {
  event: SeasonalEvent;
  dateInfo: EventDateInfo;
  /** null while the idea counts load */
  ideas: HolidayIdeas | null;
  /** the api's flag (same rule as its 400): false hides Get ideas */
  canGet: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onGetIdeas: (button: HTMLElement) => void;
  ideasOpen: boolean;
  ideasBusy: boolean;
  onIdeasBusy: (busy: boolean) => void;
  onCloseIdeas: () => void;
  ideasReturn: React.RefObject<HTMLElement | null>;
}) {
  const ideasNote = useRoleNote("edit", "get ideas");
  const movingYears = event.dates ? Object.keys(event.dates).sort() : [];
  // "N ideas" whenever there are ideas; "No idea yet" only for a date that makes ideas
  const ideaWord = ideas?.state === "ideas" ? ideaCountWord(ideas.count) : ideas?.state === "none" && canGet ? "No idea yet" : null;
  // "Get more ideas" only when there is a count AND an idea to open; a count with no idea id keeps plain "Get ideas"
  const hasIdeas = ideas?.state === "ideas" && ideas.count > 0 && !!ideas.ideaId;
  const liveTitle = `${hasIdeas ? "Get more ideas" : "Get ideas"} for ${event.name}`;
  // the box keeps the title it opened with until it closes, so a refetch mid-run never renames it
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const boxTitle = ideasOpen && openTitle ? openTitle : liveTitle;
  const openLink = useRef<HTMLAnchorElement | null>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  // where focus goes when the box closes: the pressed button; if a refetch removed it, Open idea; else the row's menu.
  // Built once: it only reads refs (ideasReturn, openLink, menuTrigger), which are stable for the row's life, at the moment focus is returned.
  const [returnTo] = useState<React.RefObject<HTMLElement | null>>(() => ({
    get current() {
      const b = ideasReturn.current;
      return b?.isConnected ? b : (openLink.current ?? menuTrigger.current);
    },
  }));
  // the button leaves (the date stopped making ideas) after this row's box closed: if focus fell to the page, give it to a control still here
  const hadButton = useRef(false);
  const pressedHere = useRef(false);
  useEffect(() => {
    if (ideasOpen) pressedHere.current = true;
    if (!canGet && hadButton.current && pressedHere.current && !ideasOpen) {
      const a = document.activeElement;
      if (!a || a === document.body) (openLink.current ?? menuTrigger.current)?.focus();
      pressedHere.current = false;
    }
    hadButton.current = canGet;
  }, [canGet, ideasOpen]);

  return (
    <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-4">
      <div
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-md border text-muted-foreground"
      >
        <CalendarDays className="size-5" />
      </div>

      <div className="min-w-0 flex-1 basis-40">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-medium">{event.name}</h3>
          {/* Per-event status chip. Absent or "confirmed" stays
              silent (the common case); tentative / postponed /
              cancelled get an inline badge so the operator can see at
              a glance why the AI is skipping the event. Postponed +
              cancelled use the amber tone (operator-actionable);
              tentative uses a muted outline (informational — the AI
              still treats it as non-driving, but it's not a
              follow-up signal). */}
          {event.status && event.status !== "confirmed" ? (
            <Badge
              variant="outline"
              className={
                event.status === "tentative"
                  ? "shrink-0 text-micro text-muted-foreground"
                  : "shrink-0 text-micro border-warning/40 text-warning-on-tint"
              }
              title={
                event.status === "tentative"
                  ? "The date is provisional. The AI seasonal generator skips this event until you mark it confirmed."
                  : event.status === "postponed"
                    ? "Flagged as postponed — the AI seasonal generator will not produce content for this event."
                    : "Flagged as cancelled — the AI seasonal generator will not produce content for this event."
              }
            >
              {STATUS_LABEL[event.status]}
            </Badge>
          ) : null}
          {dateInfo.primary ? (
            <Badge variant="outline" className="shrink-0 font-mono text-micro">
              {dateInfo.primary}
            </Badge>
          ) : null}
          {dateInfo.countdown ? (
            // Secondary countdown chip — kept muted so the date stays
            // the primary affordance. "passed" renders neutral too;
            // it's defensive (shouldn't fire on the year-wrap path).
            <Badge variant="secondary" className="shrink-0 text-micro">
              {dateInfo.countdown}
            </Badge>
          ) : null}
          {dateInfo.needsNextYearDate ? (
            // Operator-actionable hint: the precise date for the
            // current year has fired and no next-year mapping exists,
            // so the countdown is a modal-month projection. Nudge
            // the operator to add the next year's date via the
            // editor.
            <Badge
              variant="outline"
              className="shrink-0 text-micro border-warning/40 text-warning-on-tint"
              title="The current-year date has passed and no next-year date is mapped. Click Edit on this row and add a per-year date for the upcoming year."
            >
              approximate · add next year
            </Badge>
          ) : null}
          {movingYears.length > 0 ? (
            <Badge variant="outline" className="shrink-0 text-micro text-muted-foreground">
              moving · {movingYears.length}y mapped
            </Badge>
          ) : null}
        </div>
        {event.relevance || ideaWord ? (
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
            {ideas?.state === "ideas" ? <span className="font-medium text-foreground">{ideaWord}</span> : ideaWord}
            {ideaWord && event.relevance ? " · " : null}
            {event.relevance}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 max-sm:shrink">
        {ideas?.state === "ideas" && ideas.ideaId ? (
          <Button asChild size="sm" variant="outline"><Link ref={openLink} href={openIdeaHref(ideas.ideaId)} aria-label={`Open idea for ${event.name}`}>Open idea</Link></Button>
        ) : null}
        {canGet ? (
          <Button size="sm" variant={hasIdeas ? "ghost" : "outline"} disabled={!!ideasNote || ideasBusy} title={ideasNote ?? undefined} aria-expanded={ideasOpen} aria-label={liveTitle} onClick={(e) => { setOpenTitle(liveTitle); onGetIdeas(e.currentTarget); }}>
            {hasIdeas ? "Get more ideas" : "Get ideas"}<ActionCostShort action="contentIdeas" prefix=" · " />
          </Button>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              ref={menuTrigger}
              variant="ghost"
              size="icon"
              aria-label={`Actions for ${event.name}`}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={ideasBusy && ideasOpen} onClick={onEdit}>
              <Pencil className="mr-2 size-4" />
              Edit
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={ideasBusy && ideasOpen}
              onClick={onDelete}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 size-4" />
              Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
    <GetIdeasBox
      open={ideasOpen}
      onClose={onCloseIdeas}
      onBusy={onIdeasBusy}
      label={boxTitle}
      fixedTopic={`${event.name}${dateInfo.primary ? `, ${dateInfo.primary}` : ""}`}
      forEventKey={holidayKey(event)}
      intro="Peakhour looks at this date, your goal, your products and customer questions, then adds up to 7 new ideas to Ideas, skipping any close to what this date already has. Nothing is written or posted."
      returnFocusTo={returnTo}
    />
    </div>
  );
}

/** A row's stable id: its name and month (the list has no id, and its index moves when a row is added or removed). */
const eventKey = holidayKey;

/** Ideas are made only for a date that is going ahead. A postponed or cancelled one makes none, and neither does a tentative one: "No ideas until you say the date is sure" (the approved design). */
function canGetIdeas(e: SeasonalEvent): boolean {
  return e.status !== "postponed" && e.status !== "cancelled" && e.status !== "tentative" && e.region === undefined;
}

// ── Editor dialog (add or edit) ──────────────────────────────────

function SeasonalEventEditor({
  open,
  onOpenChange,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: SeasonalEvent | null;
  onSave: (event: SeasonalEvent) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(1);
  const [relevance, setRelevance] = useState("");
  const [dateRows, setDateRows] = useState<DateRow[]>([]);
  // Status: undefined === "confirmed" semantics on the wire. The
  // Select displays the explicit value when set; falls back to
  // "confirmed" when undefined. Toggling back to Confirmed clears
  // to undefined so the wire payload omits the field (preserves the
  // absent-as-confirmed schema contract).
  const [status, setStatus] = useState<SeasonalEventStatus | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  // Re-seed form fields each time the dialog opens — handles both
  // edit (initial !== null) and add (initial === null) cases without
  // a separate mount/unmount cycle.
  useEffect(() => {
    if (!open) return;
    if (initial) {
      setName(initial.name);
      setMonth(initial.month);
      setRelevance(initial.relevance ?? "");
      setStatus(initial.status);
      setDateRows(
        initial.dates
          ? Object.entries(initial.dates)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([year, date]) => ({ rowId: makeClientId(), year, date }))
          : [],
      );
    } else {
      setName("");
      setMonth(1);
      setRelevance("");
      setStatus(undefined);
      setDateRows([]);
    }
  }, [open, initial]);

  function updateDateRow(rowId: string, patch: Partial<Pick<DateRow, "year" | "date">>) {
    setDateRows((rows) => rows.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }
  function removeDateRow(rowId: string) {
    setDateRows((rows) => rows.filter((r) => r.rowId !== rowId));
  }
  function addDateRow() {
    setDateRows((rows) => [
      ...rows,
      { rowId: makeClientId(), year: nextYearForRows(rows), date: "" },
    ]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setSaving(true);
    try {
      const dates: Record<string, string> = {};
      for (const row of dateRows) {
        if (!/^\d{4}$/.test(row.year)) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
        dates[row.year] = row.date;
      }
      // The four PE-08 fields have no control here; start from the event this
      // dialog was opened on so a save does not erase them.
      const wire: SeasonalEvent = withHolidayFields(
        {
          name: trimmedName,
          month,
        },
        initial,
      );
      const trimmedRelevance = relevance.trim();
      if (trimmedRelevance) wire.relevance = trimmedRelevance;
      if (Object.keys(dates).length > 0) wire.dates = dates;
      // Only emit status when the operator explicitly chose a non-
      // confirmed value — absent on the wire matches the canonical
      // schema's absent-as-confirmed contract.
      if (status && status !== "confirmed") wire.status = status;

      await onSave(wire);
      onOpenChange(false);
    } catch {
      // Parent toasted the error; keep the dialog open so the
      // operator can retry or cancel.
    } finally {
      setSaving(false);
    }
  }

  const datesAtCap = dateRows.length >= 20;
  const uniqueYears = new Set(
    dateRows.filter((r) => /^\d{4}$/.test(r.year)).map((r) => r.year),
  );
  const isDuplicateAt = (idx: number, year: string) => {
    if (!/^\d{4}$/.test(year)) return false;
    for (let j = 0; j < idx; j++) {
      if (dateRows[j].year === year) return true;
    }
    return false;
  };
  // Block submit when the form would silently drop a date row at save
  // time. Previously the duplicate-year case just highlighted the row
  // and let the form submit with last-wins semantics — the earlier
  // entry would silently disappear. Now the editor refuses to save
  // until the duplicate is resolved.
  const hasDuplicateYear = dateRows.some((r, i) => isDuplicateAt(i, r.year));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit event" : "Add holiday or event"}</DialogTitle>
          <DialogDescription>
            {initial
              ? "Refine the name, month, relevance, or per-year dates."
              : "Add a holiday, festival, or commercial moment to your calendar."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="event-name" className="text-xs font-medium text-muted-foreground">
              Name
            </label>
            <Input
              id="event-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Diwali"
              maxLength={128}
              required
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="event-month" className="text-xs font-medium text-muted-foreground">
              Month
            </label>
            <Select
              value={String(month)}
              onValueChange={(v) => setMonth(parseInt(v, 10))}
            >
              <SelectTrigger id="event-month" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_SHORT_NAMES.slice(1).map((label, idx) => (
                  <SelectItem key={label} value={String(idx + 1)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="event-status" className="text-xs font-medium text-muted-foreground">
              Status
            </label>
            <Select
              value={status ?? "confirmed"}
              onValueChange={(v) =>
                setStatus(
                  v === "confirmed" ? undefined : (v as SeasonalEventStatus),
                )
              }
            >
              <SelectTrigger id="event-status" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-micro text-muted-foreground">
              Confirmed events drive AI content. Tentative, postponed, or
              cancelled events stay in your calendar but the seasonal
              generator skips them.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="event-relevance" className="text-xs font-medium text-muted-foreground">
              Relevance (optional)
            </label>
            <Input
              id="event-relevance"
              type="text"
              value={relevance}
              onChange={(e) => setRelevance(e.target.value)}
              placeholder="What does this event mean for your audience?"
              maxLength={256}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">
                Per-year dates {uniqueYears.size > 0 ? `(${uniqueYears.size}y mapped)` : "(optional, lunar/variable)"}
              </label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={addDateRow}
                disabled={datesAtCap}
                className="h-6 gap-1 px-1.5 text-micro text-muted-foreground"
              >
                <Plus className="h-3 w-3" /> Add date
              </Button>
            </div>
            {dateRows.length === 0 ? (
              <p className="text-micro text-muted-foreground italic">
                None — the modal month is the fallback.
              </p>
            ) : (
              <div className="space-y-1.5 rounded bg-muted/30 p-2">
                {dateRows.map((row, rowIdx) => {
                  const yearOk = /^\d{4}$/.test(row.year);
                  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(row.date);
                  const isDup = isDuplicateAt(rowIdx, row.year);
                  const yearInvalid = (!yearOk && row.year !== "") || isDup;
                  return (
                    <div key={row.rowId} className="flex items-center gap-1.5 text-xs">
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={row.year}
                        placeholder="YYYY"
                        aria-label={isDup ? `Duplicate year ${row.year}` : "Year"}
                        title={
                          isDup
                            ? `Year ${row.year} is set twice — only the last entry saves.`
                            : undefined
                        }
                        onChange={(ev) => updateDateRow(row.rowId, { year: ev.target.value })}
                        className={`h-7 w-16 font-mono text-micro ${yearInvalid ? "border-destructive" : ""}`}
                      />
                      <span className="text-muted-foreground">:</span>
                      <Input
                        type="date"
                        value={row.date}
                        aria-label="Date"
                        onChange={(ev) => updateDateRow(row.rowId, { date: ev.target.value })}
                        className={`h-7 flex-1 font-mono text-micro ${!dateOk && row.date ? "border-destructive" : ""}`}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => removeDateRow(row.rowId)}
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        aria-label="Remove date row"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {hasDuplicateYear ? (
            <p className="text-xs text-destructive">
              Two per-year date rows share the same year. Resolve the duplicate
              to save.
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || !name.trim() || hasDuplicateYear}
            >
              {saving ? "Saving..." : initial ? "Save" : "Add event"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
