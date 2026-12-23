/**
 * The ONE time zone every time in the Inbox, Create and Needs your OK is shown in: the business's own zone (Settings > General; else its store's, else its owner's: the api answers with the one in force).
 * ★NEVER INDIA BY DEFAULT (TZONE, A1-10), AND NEVER UTC (owner 2026-12-23): with no zone known, `knownTeamTimeZone()` is null and the plain formatters answer "" (no time is drawn); the screen says why (reading, "Pick your business time zone", or a Retry).
 * `DEFAULT_TEAM_TIME_ZONE` ("UTC") is only the held placeholder behind `teamTimeZone()`, for code that has already checked `knownTeamTimeZone()`; it is never a time anybody is shown.
 * Nobody is asked to convert, and two teammates in two places read the same clock. A held value, set by the open Inbox from the business's settings
 * (`useTeamTimeZone`), so the pure formatters keep their plain signatures; a caller may still pass a zone.
 */
export const DEFAULT_TEAM_TIME_ZONE = "UTC";

let zone = DEFAULT_TEAM_TIME_ZONE;
/** ★Whether `zone` came from an ANSWER (the business's real zone), not from "not known yet" / "none": the placeholder is never a time anybody may be shown. */
let known = false;
/** Whose zone is held: a business switch drops it (the other business's zone is never carried over). */
let heldFor: string | null = null;

/** Whether the host knows this zone name. */
export function isKnownZone(z: unknown): z is string {
  if (typeof z !== "string" || !z.trim()) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: z.trim() });
    return true;
  } catch {
    return false;
  }
}

/** Set from the business's zone; an unknown or missing one holds the UTC placeholder and is NOT known (`knownTeamTimeZone()` is null: no time is drawn). */
export function setTeamTimeZone(z: string | null | undefined): string {
  known = isKnownZone(z);
  zone = known ? (z as string).trim() : DEFAULT_TEAM_TIME_ZONE;
  return zone;
}

/**
 * The zone for a business, from what the api answered: its own zone (TZONE: the team hours are hours ON it, so `hours` never overrides it; it is read only for an api that has no business zone to give), else UTC.
 * A zone is only ever SET from an answer (never from "not loaded yet"), and a different business drops the held one first, so one business's zone is never read for another.
 * With no zone in either answer it returns the UTC PLACEHOLDER (the caller must not draw it as a time: it is not "known").
 */
export function teamZoneFrom(hours: unknown, business: unknown): string {
  return isKnownZone(business) ? business.trim() : isKnownZone(hours) ? hours.trim() : DEFAULT_TEAM_TIME_ZONE;
}

/**
 * Tell the module which business is on screen: another REAL one than before resets the held zone (to the unknown UTC placeholder) until its own answer arrives. "none" (a screen with no business, a
 * sibling rendering before one is picked) is not a business: it never resets the held zone, so the last real business's zone stays until a different real business is shown.
 * ★This held value is for DISPLAY formatters only. Anything that WRITES a time (Create's schedule and publish) takes the zone it got from its own `useTeamClock()` and passes it on.
 */
export function holdTeamZoneFor(businessKey: string): void {
  if (businessKey === "none") return;
  if (heldFor !== businessKey) {
    heldFor = businessKey;
    zone = DEFAULT_TEAM_TIME_ZONE;
    known = false;
  }
}

/** The business has no readable zone (unset, or the read failed): nothing is held, so no plain formatter draws a time. */
export function forgetTeamTimeZone(): void {
  known = false;
  zone = DEFAULT_TEAM_TIME_ZONE;
}

/** "India time", "London time", "New York time": a zone said in a few words, so nobody has to convert. */
export function zoneLabel(z: string): string {
  if (z === "Asia/Kolkata" || z === "Asia/Calcutta") return "India time";
  if (z === "UTC" || z === "Etc/UTC") return "UTC";
  // a fixed-offset zone ("Etc/GMT+5", whose sign is the reverse of what it reads) is said by its real offset, "GMT-5 time"
  if (/^Etc\//.test(z) || /^[+-]\d/.test(z)) {
    try {
      const part = new Intl.DateTimeFormat("en-US", { timeZone: z, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName");
      if (part?.value) return `${part.value} time`;
    } catch {
      /* an unreadable zone falls through to its name */
    }
  }
  const city = z.split("/").pop() ?? z;
  return `${city.replace(/_/g, " ")} time`;
}

export const teamTimeZone = (): string => zone;

/**
 * ★THE ONLY ZONE A TIME MAY BE DRAWN IN: the business's real zone, or null while it is loading, unset or unreadable. The Inbox formatters default to this and draw NO time on null (never UTC, never India time, never the browser's: owner 2026-12-23);
 * the screen says why (reading / pick-a-zone / Retry). `teamTimeZone()` above is the held placeholder, for code that must have a string and has already checked.
 */
export const knownTeamTimeZone = (): string | null => (known ? zone : null);
