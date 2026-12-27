/** The move page's dates, on the business's clock: "27 December 2026 at 09:12, London time". */

const DAY_MS = 86_400_000;
/** How long a move can be undone (MOVE_BACK_MS in the api). */
export const MOVE_BACK_DAYS = 30;

const readable = (zone: string | undefined): string => {
  try {
    if (zone) new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return zone || "UTC";
  } catch {
    return "UTC";
  }
};

export function dayIn(at: Date, zone: string | undefined): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: readable(zone) }).format(at);
}

export function momentIn(at: Date, zone: string | undefined): string {
  return `${dayIn(at, zone)} at ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: readable(zone) }).format(at)}`;
}

/** "London time", from the zone's own name. */
export function zoneWords(zone: string | undefined): string {
  const z = readable(zone);
  return z === "UTC" ? "UTC" : `${z.split("/").pop()!.replace(/_/g, " ")} time`;
}

export const lastDayToMoveBack = (movedAt: Date, zone: string | undefined): string => dayIn(new Date(movedAt.getTime() + MOVE_BACK_DAYS * DAY_MS), zone);

/** An ISO time from the api, or null. */
export function timeOf(iso: unknown): Date | null {
  const d = typeof iso === "string" ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}
