import type { AreaTell, MemberArea, TeamMember } from "@/lib/auth";

/**
 * Settings > Team words and rules, free of React so they are tested on their own. The api (services/team/areas.ts) owns who is told about a queue; this file only says it.
 * A stored role "editor" is shown as "Member" (the prototype's three roles are Owner, Admin and Member); a read-only "viewer" keeps its own name.
 */

export const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", editor: "Member", viewer: "Viewer" };
export const roleLabel = (role: string): string => ROLE_LABEL[role] ?? role;

/** What an owner or admin may give someone, in the order the page lists them. */
export const ROLE_CHOICES: ReadonlyArray<{ value: "admin" | "editor" | "viewer"; label: string; note: string }> = [
  { value: "admin", label: "Admin", note: "Changes settings, connects accounts and spends" },
  { value: "editor", label: "Member", note: "Works their queues and approves drafts" },
  { value: "viewer", label: "Viewer", note: "Looks, changes nothing" },
];

export const ROLE_LINE = "Owner and Admin can change settings, connect accounts and spend. Members work their queues and approve drafts.";
export const AREAS_FALLBACK_LINE = "If nobody is in an area, its queue goes to the owner.";

export const AREA_CHOICES: ReadonlyArray<{ value: MemberArea; label: string; note: string }> = [
  { value: "support", label: "Support", note: "The Inbox: customer messages" },
  { value: "sales", label: "Sales", note: "Leads" },
  { value: "content", label: "Content", note: "Comments and Needs your OK" },
  { value: "owner", label: "Owner", note: "Every queue, plus spending and Emergency stop" },
];
export const areaLabel = (a: MemberArea): string => AREA_CHOICES.find((c) => c.value === a)?.label ?? a;

/** "09:00" as "9:00", "18:30" as "18:30" (the prototype writes the hour without a leading zero). */
export function clockWords(at: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(at);
  return m ? `${Number(m[1])}:${m[2]}` : at;
}

/** "Told at once" or "Daily summary at 9:00". */
export function tellingWords(tell: AreaTell): string {
  return tell.mode === "daily" ? `Daily summary at ${clockWords(tell.at)}` : "Told at once";
}

/** Every half hour of a day, as the api's sweep allows ("00:00" .. "23:30"). */
export const TIME_CHOICES: ReadonlyArray<{ value: string; label: string }> = Array.from({ length: 48 }, (_, i) => {
  const value = `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 === 0 ? "00" : "30"}`;
  return { value, label: clockWords(value) };
});

/** The half-hour choices, plus the stored time when it is not one of them (an odd time must show as itself, never as a blank select). */
export function timeChoicesWith(at: string): ReadonlyArray<{ value: string; label: string }> {
  return TIME_CHOICES.some((t) => t.value === at) ? TIME_CHOICES : [...TIME_CHOICES, { value: at, label: clockWords(at) }];
}

/** The names of an area's people, "Anjali Menon, Joseph Kurian"; a person with no name is shown by email and one with neither is left out; an empty area names who covers it. */
export function peopleWords(row: { people: Array<{ userId: string; name?: string | null; email?: string | null }>; coveredByOwner: boolean }, ownerName: string | null): string {
  const names = row.people.map((p) => p.name?.trim() || p.email?.trim() || "").filter(Boolean);
  if (names.length > 0) return names.join(", ");
  return row.coveredByOwner ? `Nobody yet. Goes to ${ownerName?.trim() || "the owner"}` : "Nobody yet";
}

/** A member's areas, in the order the page lists areas, with anything unknown dropped. */
export function areasOf(m: Pick<TeamMember, "areas">): MemberArea[] {
  const have = new Set(m.areas ?? []);
  return AREA_CHOICES.map((c) => c.value).filter((v) => have.has(v));
}

/** The toast of a role change: choosing Viewer clears what the person held (the api does it in the same write), and the line says so. */
export function roleChangedWords(role: string, m: Pick<TeamMember, "areas" | "name" | "email"> | undefined): string {
  if (role === "viewer" && m && areasOf(m).length > 0) return `Role updated. A Viewer holds no area, so ${personName(m)}'s areas were cleared.`;
  return "Role updated";
}

export const personName = (m: Pick<TeamMember, "name" | "email">): string => (m.name && m.name.trim()) || m.email;

/** The tone of an area's pill. */
export const AREA_TONE: Record<MemberArea, string> = {
  support: "bg-state-info/15 text-state-info-on-tint",
  sales: "bg-success/15 text-success-on-tint",
  content: "bg-warning/15 text-warning-on-tint",
  owner: "bg-warning/15 text-warning-on-tint",
};

/** "a link that works for 7 days", from when the api says the link stops working; without a usable time no number is promised. */
export function linkWords(expiresAt: string | undefined, now: number = Date.now()): string {
  const ms = expiresAt ? new Date(expiresAt).getTime() - now : Number.NaN;
  if (!Number.isFinite(ms) || ms <= 0) return "a link to join";
  // whole days that are really left (6.9 days is "6 days", never a promise of 7), and never fewer than one
  const days = Math.max(1, Math.floor(ms / 86_400_000));
  return `a link that works for ${days} ${days === 1 ? "day" : "days"}`;
}

/** The time a switch to "Daily summary" starts at: the area's own time when it already has one, else the api's default, else 09:00 (an answer with no default must still save a valid time). */
export function dailyAtFor(tell: { mode: "now" } | { mode: "daily"; at: string }, defaultDailyAt: string | undefined): string {
  return tell.mode === "daily" ? tell.at : defaultDailyAt || "09:00";
}
