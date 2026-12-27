import { describe, it, expect } from "vitest";
import { COMMENT_LEAD_SOURCES, commentLeadStatus } from "./use-leads";

describe("comment leads", () => {
  it("are read per comment app, and never from WhatsApp, a website or email", () => {
    expect([...COMMENT_LEAD_SOURCES].sort()).toEqual(["facebook", "instagram", "linkedin", "x"]);
  });
  it("are ok only when every read is in, and an error when any failed", () => {
    const ok = { isError: false, data: {} };
    expect(commentLeadStatus(ok, [ok, ok, ok, ok])).toBe("ok");
    expect(commentLeadStatus(ok, [ok, { isError: false }, ok, ok])).toBe("loading");
    expect(commentLeadStatus(ok, [ok, { isError: true }, ok, ok])).toBe("error");
    expect(commentLeadStatus({ isError: true }, [ok])).toBe("error");
  });
});
