import { describe, expect, it } from "vitest";
import { connectionsFrom } from "./campaign-connections";

describe("connectionsFrom", () => {
  it("reads each ad channel from its own row and never connects TikTok", () => {
    const c = connectionsFrom([
      { provider: "google_ads", connected: true },
      { provider: "linkedin_ads", connected: false, status: "needs_reauth" },
    ]);
    expect(c.google).toBe("connected");
    expect(c.linkedin).toBe("needs_reauth");
    expect(c.x).toBe("absent");
    expect(c.meta).toBe("absent");
    expect(c.tiktok).toBe("absent");
    expect(connectionsFrom([{ provider: "tiktok_ads", connected: true }]).tiktok).toBe("connected");
  });
  it("is absent for an empty list", () => {
    expect(connectionsFrom([]).google).toBe("absent");
  });
});
