/** The move page's dates, on the business's clock: "27 December 2026 at 09:12, London time". */
import { zoneLabel } from "@/lib/team-time-zone";

const DAY_MS = 86_400_000;
/** How long a move can be undone (MOVE_BACK_MS in the api). */
export const MOVE_BACK_DAYS = 30;

/** The zone when it can be read. ★When it cannot, the date is in UTC and every date says so. */
const readable = (zone: string | undefined): string | null => {
  try {
    if (zone) new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return zone || null;
  } catch {
    return null;
  }
};

const day = (at: Date, zone: string | null): string => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: zone ?? "UTC" }).format(at);

export function dayIn(at: Date, zone: string | undefined): string {
  const z = readable(zone);
  return z ? day(at, z) : `${day(at, z)} (UTC)`;
}

export function momentIn(at: Date, zone: string | undefined): string {
  const z = readable(zone);
  return `${day(at, z)} at ${new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: z ?? "UTC" }).format(at)}${z ? "" : " UTC"}`;
}

/** "27 December 2026 at 09:12, London time". */
export function momentWithZone(at: Date, zone: string | undefined): string {
  const z = readable(zone);
  return z ? `${momentIn(at, z)}, ${zoneLabel(z)}` : momentIn(at, zone);
}

export const lastDayToMoveBack = (movedAt: Date, zone: string | undefined): string => dayIn(new Date(movedAt.getTime() + MOVE_BACK_DAYS * DAY_MS), zone);

/** An ISO time from the api, or null. */
export function timeOf(iso: unknown): Date | null {
  const d = typeof iso === "string" ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}
