import { describe, expect, it } from "vitest";
import { groupAccounts, groupOf } from "./integrations-groups";

const row = (provider: string, category: string, connected: boolean, status?: string) => ({ provider, category, connected, status });

describe("connected accounts groups", () => {
  it("a broken connection goes to Needs fixing first, whatever it is", () => {
    expect(groupOf(row("instagram", "social", true, "needs_reauth"))).toBe("fix");
    expect(groupOf(row("shopify", "ecommerce", false, "error"))).toBe("fix");
  });
  it("a connected row sits in its home group; a missing one is Not connected", () => {
    expect(groupOf(row("shopify", "ecommerce", true, "active"))).toBe("store");
    expect(groupOf(row("meta_ads", "advertising", true, "active"))).toBe("ads");
    expect(groupOf(row("google_analytics", "analytics", true, "active"))).toBe("web");
    expect(groupOf(row("beehiiv", "newsletter", true, "active"))).toBe("email");
    expect(groupOf(row("instagram", "social", true, "active"))).toBe("social");
    expect(groupOf(row("instagram", "social", false))).toBe("none");
  });
  it("groups come in the page order and empty groups are dropped", () => {
    const g = groupAccounts([row("instagram", "social", false), row("shopify", "ecommerce", true, "active"), row("x", "social", true, "needs_reauth")]);
    expect(g.map((x) => x.key)).toEqual(["fix", "store", "none"]);
  });
});
