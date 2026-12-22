import { describe, expect, it } from "vitest";
import { backedStatus, hubMetaFor } from "./integrations-data";

describe("backedStatus", () => {
  it("never shows more than the capability record backs", () => {
    expect(backedStatus("live", "live")).toBe("live");
    expect(backedStatus("live", "beta")).toBe("beta");
    expect(backedStatus("live", "development")).toBe("soon");
    expect(backedStatus("beta", "planned")).toBe("soon");
    expect(backedStatus("soon", "live")).toBe("soon");
  });
  it("keeps the catalog status when there is no record", () => {
    expect(backedStatus("live", undefined)).toBe("live");
  });
  it("maps the connectors the old directory listed to a capability record", () => {
    for (const key of ["whatsapp", "x", "x_ads", "meta_ads", "instagram", "facebook_pages", "linkedin_content", "beehiiv", "google_business_profile"]) {
      expect(hubMetaFor(key)?.evidence, key).toBeTruthy();
    }
  });
});
