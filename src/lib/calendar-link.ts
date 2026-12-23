/**
 * A link to one scheduled post: `/dashboard/calendar?post=<item id>&at=<ISO instant>` (the api and the approval toast write it that way). `at` is the post's exact instant, so the window the Calendar opens on
 * holds the post WHATEVER ZONE the page draws in (a day named in one zone can be the neighbouring day in another). The Calendar reads it once on arrival and opens the post's drawer.
 */

/** The instant a link's `at` names, or null when it is not a real ISO instant WITH an offset (Z or +HH:MM): one without would be read in the browser's zone, which is the wrong instant. */
export function anchorFromAtParam(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t) : null;
}
