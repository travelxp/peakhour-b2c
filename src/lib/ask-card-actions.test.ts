import { describe, expect, it } from "vitest";
import { GOOGLE_ADS_PREFIX } from "./google-ads-surface";
import { ASK_CARD_ACTIONS, cardActionFor, isPlainRoute } from "./ask-card-actions";

const R = "/v1/growth/v2/decisions/d1/approve";
describe("the Ask card allowlist", () => {
  it("runs a listed kind on its method and route", () => {
    expect(cardActionFor("approve_decision", "POST", R)?.verb).toBe("Approve decision");
    expect(cardActionFor("approve_decision", "post", R)?.verb).toBe("Approve decision");
    expect(cardActionFor("approve_listing_change", "POST", "/v1/presence/changes/abc123/approve")?.verb).toBe("Approve change");
  });
  it("refuses an unknown kind, including object property names", () => {
    for (const k of ["nope", "constructor", "toString", "__proto__", "hasOwnProperty", ""]) expect(cardActionFor(k, "POST", R)).toBeNull();
  });
  it("refuses a wrong method", () => {
    for (const m of ["GET", "DELETE", "PUT", "PATCH"]) expect(cardActionFor("approve_decision", m, R)).toBeNull();
  });
  it("refuses a route that does not match the kind's pattern", () => {
    for (const r of ["/v1/growth/v2/decisions/d1/reject", "/v1/growth/v2/decisions//approve", "/v1/growth/v2/decisions/d1/approve/x", "https://evil.test" + R, "//evil.test" + R, "/v1/presence/changes/d1/approve"]) expect(cardActionFor("approve_decision", "POST", r), r).toBeNull();
  });
  it("refuses encoded dots, query, fragment, backslash, dot segments and whitespace", () => {
    for (const r of ["/v1/growth/v2/decisions/%2e%2e/approve", "/v1/growth/v2/decisions/d1/approve?a=1", "/v1/growth/v2/decisions/d1/approve#x", `/v1/growth/v2/decisions/d1${String.fromCharCode(92)}approve`, "/v1/growth/v2/decisions/../x/approve", "/v1/growth/v2/decisions/d 1/approve", "/v1/growth/v2/decisions/d1/approve\n"]) {
      expect(isPlainRoute(r), r).toBe(false);
      expect(cardActionFor("approve_decision", "POST", r), r).toBeNull();
    }
    expect(isPlainRoute(R)).toBe(true);
  });
  it("runs a pause card only with a pause body, on the channel's own route and word", () => {
    const meta = "/v1/meta/ads/campaigns/120000001/status";
    expect(cardActionFor("pause_campaign", "PATCH", meta, { status: "PAUSED" })?.verb).toBe("Pause campaign");
    expect(cardActionFor("pause_campaign", "PATCH", `${GOOGLE_ADS_PREFIX}/campaigns/abc/status`, { status: "PAUSED" })?.verb).toBe("Pause campaign");
    expect(cardActionFor("pause_campaign", "PATCH", "/v1/linkedin/ads/managed-campaigns/abc/status", { status: "paused" })?.verb).toBe("Pause campaign");
    for (const b of [{ status: "ACTIVE" }, { status: "DELETED" }, { status: "PAUSED", x: 1 }, { status: "paused" }, [], null, undefined, "PAUSED"]) expect(cardActionFor("pause_campaign", "PATCH", meta, b), JSON.stringify(b)).toBeNull();
    expect(cardActionFor("pause_campaign", "PATCH", "/v1/linkedin/ads/managed-campaigns/abc/status", { status: "PAUSED" })).toBeNull();
    expect(cardActionFor("pause_campaign", "PATCH", "/v1/x-ads/campaigns/1/status", { status: "PAUSED" })).toBeNull();
    for (const old of ["/v1/meta-ads/campaigns/1/status", "/v1/google-ads/campaigns/1/status", "/v1/linkedin-ads/managed-campaigns/1/status"]) expect(cardActionFor("pause_campaign", "PATCH", old, { status: old.includes("linkedin") ? "paused" : "PAUSED" }), old).toBeNull();
    expect(cardActionFor("pause_campaign", "POST", meta, { status: "PAUSED" })).toBeNull();
    expect(cardActionFor("pause_campaign", "PATCH", meta + "?a=1", { status: "PAUSED" })).toBeNull();
  });
  it("every entry has a verb and an anchored pattern", () => {
    for (const [k, e] of Object.entries(ASK_CARD_ACTIONS)) {
      expect(e.verb.length, k).toBeGreaterThan(3);
      expect(e.pattern.source.startsWith("^") && e.pattern.source.endsWith("$"), k).toBe(true);
    }
  });
});
