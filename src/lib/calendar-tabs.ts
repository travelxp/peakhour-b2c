/**
 * The calendar page's tabs, and the `?tab=` value that opens each. Anything else opens the calendar itself. Ideas live in Content, Plan
 * (one home per job), so the old `?tab=ideas` is sent there by the page.
 */
export const CALENDAR_TABS = ["calendar", "recurring"] as const;
export type CalendarTab = (typeof CALENDAR_TABS)[number];

export const CALENDAR_TAB_LABELS: Record<CalendarTab, string> = {
  calendar: "Schedule",
  recurring: "Recurring rules",
};

/** Where the retired Planned ideas tab went. */
export const CALENDAR_IDEAS_MOVED_TO = "/dashboard/content/plan";

export function parseCalendarTab(raw: string | null | undefined): CalendarTab {
  return (CALENDAR_TABS as readonly string[]).includes(raw ?? "") ? (raw as CalendarTab) : "calendar";
}
