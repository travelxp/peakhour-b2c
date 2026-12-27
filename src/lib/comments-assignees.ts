import type { MemberArea, TeamMember } from "@/lib/auth";

/**
 * Who looks after Comments (prototype, Content > Comments: "Assigned to Meera Nair"). Comments belong to the Content area of Settings > Team, so the people
 * assigned are the members with that area; "if nobody is in an area, its queue goes to the owner". Free of React so the rule is tested on its own.
 */
export const COMMENTS_AREA: MemberArea = "content";

export const personName = (m: Pick<TeamMember, "name" | "email">): string => (m.name && m.name.trim()) || m.email;

/** The members the Comments queue is assigned to, and whether that is by default (nobody holds the Content area, so it goes to the owner). */
export function commentsAssignees(members: readonly TeamMember[]): { people: TeamMember[]; byDefault: boolean } {
  const mine = members.filter((m) => (m.areas ?? []).includes(COMMENTS_AREA));
  if (mine.length > 0) return { people: mine, byDefault: false };
  return { people: members.filter((m) => m.isOwner), byDefault: true };
}

/** "Meera Nair", "Meera Nair and Anjali Menon", "Meera Nair and 2 others"; "nobody" never reaches a person's name. */
export function assigneeLabel(people: readonly TeamMember[]): string {
  const names = people.map(personName);
  if (names.length === 0) return "no one yet";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} and ${names.length - 1} others`;
}

/** A member's areas with the Content one switched on or off (the order the api keeps is its own; it sorts them). */
export function withCommentsArea(areas: readonly MemberArea[] | undefined, on: boolean): MemberArea[] {
  const rest = (areas ?? []).filter((a) => a !== COMMENTS_AREA);
  return on ? [...rest, COMMENTS_AREA] : rest;
}
