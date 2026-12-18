/**
 * The ONE time zone every time in the Inbox is shown in (Console redesign): the business's own (the zone of its team hours in Settings), else India time.
 * Nobody is asked to convert, and two teammates in two places read the same clock. A held value, set by the open Inbox from the business's settings
 * (`useTeamTimeZone`), so the pure formatters keep their plain signatures; a caller may still pass a zone.
 */
export const DEFAULT_TEAM_TIME_ZONE = "Asia/Kolkata";

let zone = DEFAULT_TEAM_TIME_ZONE;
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

/** Set from the business's zone; an unknown or missing one is India time. */
export function setTeamTimeZone(z: string | null | undefined): string {
  zone = isKnownZone(z) ? z.trim() : DEFAULT_TEAM_TIME_ZONE;
  return zone;
}

/**
 * The zone for a business, from what the api answered, in this order: its team-hours zone, the business's own saved zone, else India time. A zone is only ever SET
 * from an answer (never from "not loaded yet"), and a different business drops the held one first, so one business's zone is never read for another.
 */
export function teamZoneFrom(hours: unknown, business: unknown): string {
  return isKnownZone(hours) ? hours.trim() : isKnownZone(business) ? business.trim() : DEFAULT_TEAM_TIME_ZONE;
}

/**
 * Tell the module which business is on screen: another REAL one than before resets the held zone to India time until its own answer arrives. "none" (a screen with no business, a
 * sibling rendering before one is picked) is not a business: it never resets the held zone, so the last real business's zone stays until a different real business is shown.
 * ★This held value is for DISPLAY formatters only. Anything that WRITES a time (Create's schedule and publish) takes the zone it got from its own `useTeamClock()` and passes it on.
 */
export function holdTeamZoneFor(businessKey: string): void {
  if (businessKey === "none") return;
  if (heldFor !== businessKey) {
    heldFor = businessKey;
    zone = DEFAULT_TEAM_TIME_ZONE;
  }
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
