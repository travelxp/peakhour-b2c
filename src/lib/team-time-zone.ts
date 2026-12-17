/**
 * The ONE time zone every time in the Inbox is shown in (Console redesign): the business's own (the zone of its team hours in Settings), else India time.
 * Nobody is asked to convert, and two teammates in two places read the same clock. A held value, set by the open Inbox from the business's settings
 * (`useTeamTimeZone`), so the pure formatters keep their plain signatures; a caller may still pass a zone.
 */
export const DEFAULT_TEAM_TIME_ZONE = "Asia/Kolkata";

let zone = DEFAULT_TEAM_TIME_ZONE;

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

export const teamTimeZone = (): string => zone;
