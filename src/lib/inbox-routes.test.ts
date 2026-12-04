import { describe, expect, it } from "vitest";
import { legacyInboxTarget, selectedThreadParam } from "./inbox-routes";

describe("legacyInboxTarget", () => {
  it("sends each old tab to its new home", () => {
    expect(legacyInboxTarget("insights")).toBe("/dashboard/inbox/asks");
    expect(legacyInboxTarget("questions")).toBe("/dashboard/inbox/asks");
    expect(legacyInboxTarget("ask")).toBe("/dashboard/inbox/asks#ask-your-inbox");
    expect(legacyInboxTarget("leads")).toBe("/dashboard/leads");
    expect(legacyInboxTarget("reviews")).toBe("/dashboard/presence/reviews");
  });
  it("keeps Conversations (or nothing, or a stale value) where it is", () => {
    for (const v of ["conversations", "", "nonsense", null, undefined]) expect(legacyInboxTarget(v)).toBeNull();
  });
  it("reads the first of a repeated parameter", () => {
    expect(legacyInboxTarget(["leads", "reviews"])).toBe("/dashboard/leads");
  });
});

describe("selectedThreadParam", () => {
  it("prefers ?item= over an older ?thread=", () => {
    const p = new URLSearchParams("item=whatsapp:a&thread=whatsapp:b");
    expect(selectedThreadParam((k) => p.get(k))).toBe("whatsapp:a");
    expect(selectedThreadParam((k) => new URLSearchParams("thread=whatsapp:b").get(k))).toBe("whatsapp:b");
    expect(selectedThreadParam((k) => new URLSearchParams("").get(k))).toBeNull();
  });
});
