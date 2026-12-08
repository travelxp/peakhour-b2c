import { describe, it, expect } from "vitest";
import { roleAbilities, roleNote, viewersCant, onlyOwnerOrAdmin } from "./role-abilities";

describe("roleAbilities", () => {
  it("a viewer can do neither", () => expect(roleAbilities("viewer", true)).toEqual({ canEdit: false, canManage: false }));
  it("an editor edits but does not manage", () => expect(roleAbilities("editor", true)).toEqual({ canEdit: true, canManage: false }));
  it("an admin and an owner do both", () => {
    expect(roleAbilities("admin", true)).toEqual({ canEdit: true, canManage: true });
    expect(roleAbilities("owner", true)).toEqual({ canEdit: true, canManage: true });
  });
  it("an unknown role, once loaded, can do neither (a button is never dead with no reason)", () => expect(roleAbilities(undefined, true)).toEqual({ canEdit: false, canManage: false }));
  it("is undefined while the organisations load, so nobody is told 'you can't' early", () => expect(roleAbilities("viewer", false)).toEqual({ canEdit: undefined, canManage: undefined }));
});

describe("roleNote", () => {
  it("says the short line for a viewer and nothing for an editor or a loading role", () => {
    expect(roleNote(roleAbilities("viewer", true), "edit", "publish posts")).toBe("Viewers can't publish posts.");
    expect(roleNote(roleAbilities("editor", true), "edit", "publish posts")).toBeNull();
    expect(roleNote(roleAbilities("viewer", false), "edit", "publish posts")).toBeNull();
  });
  it("asks an owner or admin for billing and disconnecting, and an editor is told so too", () => {
    expect(roleNote(roleAbilities("editor", true), "manage", "cancel a plan")).toBe("Only an owner or admin can cancel a plan.");
    expect(roleNote(roleAbilities("admin", true), "manage", "cancel a plan")).toBeNull();
  });
  it("the two sentences", () => {
    expect(viewersCant("disconnect a channel")).toBe("Viewers can't disconnect a channel.");
    expect(onlyOwnerOrAdmin("change billing")).toBe("Only an owner or admin can change billing.");
  });
});
