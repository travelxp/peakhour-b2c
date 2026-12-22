import { describe, expect, it } from "vitest";
import type { MemberArea, TeamMember } from "@/lib/auth";
import { assigneeLabel, commentsAssignees, withCommentsArea } from "./comments-assignees";

const m = (name: string | null, areas: MemberArea[] | undefined, over: Partial<TeamMember> = {}): TeamMember => ({ userId: name ?? "x", email: `${(name ?? "x").toLowerCase().replace(/ /g, "")}@t.in`, name, role: "member", lastLoginAt: null, isOwner: false, areas, ...over });

describe("who looks after Comments", () => {
  const tara = m("Tara Sebastian", ["owner"], { isOwner: true, role: "owner" });
  const meera = m("Meera Nair", ["content"]);
  const anjali = m("Anjali Menon", ["support"]);
  it("is the members with the Content area", () => {
    expect(commentsAssignees([tara, meera, anjali])).toEqual({ people: [meera], byDefault: false });
  });
  it("goes to the owner when nobody holds the area, and says it is by default", () => {
    expect(commentsAssignees([tara, anjali])).toEqual({ people: [tara], byDefault: true });
    expect(commentsAssignees([tara, m("No areas", undefined)])).toEqual({ people: [tara], byDefault: true });
  });
  it("names one, two or several, and falls back to the email when there is no name", () => {
    expect(assigneeLabel([meera])).toBe("Meera Nair");
    expect(assigneeLabel([meera, anjali])).toBe("Meera Nair and Anjali Menon");
    expect(assigneeLabel([meera, anjali, tara])).toBe("Meera Nair and 2 others");
    expect(assigneeLabel([m(null, [])])).toBe("x@t.in");
    expect(assigneeLabel([])).toBe("no one yet");
  });
  it("switches only the Content area, leaving the person's other areas as they were", () => {
    expect(withCommentsArea(["support"], true)).toEqual(["support", "content"]);
    expect(withCommentsArea(["support", "content"], false)).toEqual(["support"]);
    expect(withCommentsArea(undefined, true)).toEqual(["content"]);
    expect(withCommentsArea(["content"], true)).toEqual(["content"]);
  });
});
