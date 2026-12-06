import { describe, it, expect } from "vitest";
import { readOutput, readActionCard, roleAtLeast, safeHref, toolChipLabel, toolNameOf } from "./ask";
import { ASK_AREAS, AREA_EXAMPLES, AREA_READS, askAreaOf, examplesFor } from "../ask-examples";

describe("readOutput", () => {
  it("reads an answer envelope with its source, window and date", () => {
    expect(readOutput({ label: "Read sales", data: {}, source: { label: "Results", href: "/dashboard/content/results" }, asOf: "2026-12-01", window: "1-30 Nov" })).toEqual({
      type: "answer", label: "Read sales", source: { label: "Results", href: "/dashboard/content/results" }, asOf: "2026-12-01", window: "1-30 Nov",
    });
  });
  it("names the source after the label when the source has none, and drops an unsafe href", () => {
    expect(readOutput({ label: "L", source: { href: "https://x.test/a" } })).toMatchObject({ source: { label: "L", href: "https://x.test/a" } });
    expect(readOutput({ label: "L", source: { label: "S", href: "javascript:alert(1)" } })).toMatchObject({ type: "answer", source: null });
    expect(readOutput({ label: "L", source: { label: "S", href: "//evil.test" } })).toMatchObject({ source: null });
  });
  it("reads notAvailable with the reason and a safe connect link", () => {
    expect(readOutput({ label: "GA4", notAvailable: { reason: "Not connected", connectHref: "/dashboard/integrations" } })).toEqual({ type: "notAvailable", label: "GA4", reason: "Not connected", connectHref: "/dashboard/integrations" });
    expect(readOutput({ notAvailable: {} })).toMatchObject({ type: "notAvailable", reason: "This is not available right now.", connectHref: null });
    expect(readOutput({ notAvailable: { reason: "x", connectHref: "javascript:1" } })).toMatchObject({ connectHref: null });
  });
  it("reads follow-up questions, dropping blanks and non-strings", () => {
    expect(readOutput({ questions: ["A?", " ", 3, " B? "] })).toEqual({ type: "followups", questions: ["A?", "B?"] });
  });
  it("reads an action card", () => {
    const out = readOutput({ kind: "action_card", title: "Pause X", body: "b", confirm: { route: "/v1/ads/x/pause", method: "post", body: { a: 1 }, minRole: "member" }, cost: 5 });
    expect(out).toEqual({ type: "action_card", card: { kind: "action_card", title: "Pause X", body: "b", confirm: { route: "/v1/ads/x/pause", method: "POST", body: { a: 1 }, minRole: "member" }, cost: 5 } });
  });
  it("reads anything else, and the pre-contract shapes, as other", () => {
    for (const v of [null, "x", 3, {}, { kind: "switch_business", businessId: "b" }, { error: "no" }]) expect(readOutput(v)).toEqual({ type: "other" });
  });
});

describe("readActionCard guards", () => {
  const ok = { title: "T", confirm: { route: "/v1/a", method: "POST", minRole: "admin" } };
  it("accepts a minimal card, cost as {peaks}, and treats 0 as free", () => {
    expect(readActionCard({ ...ok })).toMatchObject({ body: "", cost: null });
    expect(readActionCard({ ...ok, cost: { peaks: 8 } })?.cost).toBe(8);
    expect(readActionCard({ ...ok, cost: 0 })?.cost).toBeNull();
  });
  it.each([
    ["a route to another host", { route: "https://evil.test/v1/a", method: "POST", minRole: "admin" }],
    ["a route outside /v1", { route: "/admin/a", method: "POST", minRole: "admin" }],
    ["a path that climbs out", { route: "/v1/../x", method: "POST", minRole: "admin" }],
    ["a GET", { route: "/v1/a", method: "GET", minRole: "admin" }],
    ["an unknown role", { route: "/v1/a", method: "POST", minRole: "god" }],
    ["no role", { route: "/v1/a", method: "POST" }],
  ])("refuses %s", (_n, confirm) => {
    expect(readActionCard({ title: "T", confirm })).toBeNull();
  });
  it("refuses a card with no title or no confirm", () => {
    expect(readActionCard({ confirm: ok.confirm })).toBeNull();
    expect(readActionCard({ title: "T" })).toBeNull();
  });
});

describe("roleAtLeast", () => {
  it("ranks viewer < member < admin < owner and refuses an unknown role", () => {
    expect(roleAtLeast("owner", "admin")).toBe(true);
    expect(roleAtLeast("admin", "admin")).toBe(true);
    expect(roleAtLeast("member", "admin")).toBe(false);
    expect(roleAtLeast("admin", "owner")).toBe(false);
    expect(roleAtLeast("member", "member")).toBe(true);
    expect(roleAtLeast("viewer", "member")).toBe(false);
    expect(roleAtLeast(null, "member")).toBe(false);
    expect(roleAtLeast("superuser", "member")).toBe(false);
  });
});

describe("safeHref and chip labels", () => {
  it("keeps same-site paths and http(s) only", () => {
    expect(safeHref("/dashboard")).toBe("/dashboard");
    expect(safeHref("https://a.test")).toBe("https://a.test");
    expect(safeHref("mailto:a@b.c")).toBeNull();
    expect(safeHref("")).toBeNull();
    expect(safeHref(5)).toBeNull();
  });
  it("labels a chip from the output, then the fallback map, then the tool name", () => {
    expect(toolChipLabel("gsc_top_queries", { label: "Read top queries · 28d" })).toBe("Read top queries · 28d");
    expect(toolChipLabel("gsc_top_queries", undefined)).toBe("Reading top search queries");
    expect(toolChipLabel("new_helper_name", { data: 1 })).toBe("new helper name");
  });
  it("names a tool part", () => {
    expect(toolNameOf({ type: "tool-presence_places" })).toBe("presence_places");
    expect(toolNameOf({ type: "dynamic-tool", toolName: "x_y" })).toBe("x_y");
    expect(toolNameOf({ type: "dynamic-tool" })).toBe("tool");
  });
});

describe("examples per area", () => {
  it("has three example questions and a reads line for every Console area", () => {
    for (const a of ASK_AREAS) {
      expect(AREA_EXAMPLES[a]).toHaveLength(3);
      expect(AREA_READS[a].length).toBeGreaterThan(10);
    }
  });
  it("maps route keys to areas, and anything unknown to Home", () => {
    expect(askAreaOf("content.results")).toBe("content");
    expect(askAreaOf("presence.reviews")).toBe("presence");
    expect(askAreaOf("website.traffic")).toBe("website");
    expect(askAreaOf("ads")).toBe("growth");
    expect(askAreaOf("integrations")).toBe("settings");
    expect(askAreaOf("dashboard")).toBe("home");
    expect(askAreaOf("ask")).toBe("home");
    expect(askAreaOf(null)).toBe("home");
    expect(examplesFor("peaks")).toBe(AREA_EXAMPLES.peaks);
  });
});
