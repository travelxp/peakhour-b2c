import { describe, it, expect } from "vitest";
import { readOutput, readActionCard, roleAtLeast, safeHref, toolNameOf } from "./ask";
import { AREA_EXAMPLES, AREA_READS, askAreaOf } from "../ask-examples";

describe("readOutput", () => {
  it("reads an answer envelope with its source, window and date", () => {
    expect(readOutput({ label: "Read sales", data: {}, source: { label: "Results", href: "/dashboard/content/results" }, asOf: "2026-12-01", window: "1-30 Nov" })).toEqual({
      type: "answer", label: "Read sales", source: { label: "Results", href: "/dashboard/content/results" }, asOf: "2026-12-01", window: "1-30 Nov", cards: [], actions: [],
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
  it("reads an action card of a listed kind with its verb", () => {
    const out = readOutput({ kind: "approve_decision", title: "Approve X", body: "b", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "post", body: { a: 1 }, minRole: "editor" }, cost: 5 });
    expect(out).toEqual({ type: "action_card", card: { kind: "approve_decision", verb: "Approve decision", title: "Approve X", body: "b", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", body: { a: 1 }, minRole: "editor" }, cost: 5, canConfirm: true, roleNotice: null, openHref: null } });
  });
  it("reads the api's wire shapes: followups key, window object, cards[], canConfirm, roleNotice, openHref, editor role", () => {
    expect(readOutput({ label: "Suggesting what to ask next", followups: ["A?", " "] })).toEqual({ type: "followups", questions: ["A?"] });
    const card = { type: "action_card", kind: "approve_decision", title: "T", body: "b", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", minRole: "admin" }, cost: { peaks: 12 }, canConfirm: false, roleNotice: "Only an owner or admin can do this.", openHref: "/dashboard/growth" };
    const out = readOutput({ label: "L", data: {}, window: { label: "Last 28 days", days: 28 }, cards: [card, "junk", { kind: "x" }] });
    expect(out).toMatchObject({ type: "answer", window: "Last 28 days" });
    expect(out.type === "answer" && out.cards).toEqual([expect.objectContaining({ verb: "Approve decision", cost: 12, canConfirm: false, roleNotice: "Only an owner or admin can do this.", openHref: "/dashboard/growth" })]);
    expect(readOutput(card)).toMatchObject({ type: "action_card", card: { canConfirm: false } });
    expect(readOutput({ ...card, openHref: "//evil.test" })).toMatchObject({ card: { openHref: null } });
    expect(readOutput({ ...card, confirm: { ...card.confirm, minRole: "editor" } })).toMatchObject({ type: "action_card" });
    expect(roleAtLeast("editor", "editor")).toBe(true);
    expect(roleAtLeast("viewer", "editor")).toBe(false);
  });
  it("reads a card of an unlisted kind with no verb, so it draws read-only", () => {
    expect(readOutput({ kind: "action_card", title: "T", confirm: { route: "/v1/x", method: "POST", minRole: "admin" } })).toMatchObject({ type: "action_card", card: { verb: null } });
  });
  it("reads anything else, and the pre-contract shapes, as other", () => {
    for (const v of [null, "x", 3, {}, { kind: "switch_business", businessId: "b" }, { error: "no" }]) expect(readOutput(v)).toEqual({ type: "other" });
  });
});

describe("readActionCard guards", () => {
  const route = "/v1/growth/v2/decisions/d1/approve";
  const ok = { kind: "approve_decision", title: "T", confirm: { route, method: "POST", minRole: "admin" } };
  it("accepts a minimal card, cost as {peaks}, and treats 0 as free", () => {
    expect(readActionCard({ ...ok })).toMatchObject({ body: "", cost: null, verb: "Approve decision" });
    expect(readActionCard({ ...ok, cost: { peaks: 8 } })?.cost).toBe(8);
    expect(readActionCard({ ...ok, cost: 0 })?.cost).toBeNull();
  });
  it.each([
    ["a route to another host", "https://evil.test/v1/growth/v2/decisions/d1/approve", "POST"],
    ["a route outside the kind's pattern", "/v1/growth/v2/decisions/d1/reject", "POST"],
    ["a path that climbs out", "/v1/growth/v2/decisions/../x/approve", "POST"],
    ["encoded dots", "/v1/growth/v2/decisions/%2e%2e/approve", "POST"],
    ["a query", "/v1/growth/v2/decisions/d1/approve?x=1", "POST"],
    ["a fragment", "/v1/growth/v2/decisions/d1/approve#x", "POST"],
    ["a backslash", "/v1/growth/v2/decisions/d1\approve", "POST"],
    ["a wrong method", route, "DELETE"],
  ])("draws read-only for %s", (_n, r, method) => {
    expect(readActionCard({ ...ok, confirm: { route: r, method, minRole: "admin" } })?.verb ?? null).toBeNull();
  });
  it("draws read-only for an unknown kind, and for a kind named like an Object property", () => {
    expect(readActionCard({ ...ok, kind: "nope" })?.verb).toBeNull();
    expect(readActionCard({ ...ok, kind: "constructor" })?.verb).toBeNull();
    expect(readActionCard({ ...ok, kind: "__proto__" })?.verb).toBeNull();
  });
  it("refuses a card with a bad method value, an unknown role, no title or no confirm", () => {
    expect(readActionCard({ ...ok, confirm: { route, method: "GET", minRole: "admin" } })).toBeNull();
    expect(readActionCard({ ...ok, confirm: { route, method: "POST", minRole: "god" } })).toBeNull();
    expect(readActionCard({ kind: "approve_decision", confirm: ok.confirm })).toBeNull();
    expect(readActionCard({ kind: "approve_decision", title: "T" })).toBeNull();
  });
  it("the runner refuses a card the allowlist would not draw", async () => {
    const { runConfirm } = await import("./ask");
    await expect(runConfirm({ kind: "nope", verb: "x", title: "t", body: "", cost: null, confirm: { route, method: "POST", minRole: "admin" } })).rejects.toThrow();
  });
});

describe("roleAtLeast", () => {
  it("ranks viewer < editor < admin < owner and refuses an unknown role", () => {
    expect(roleAtLeast("owner", "admin")).toBe(true);
    expect(roleAtLeast("admin", "admin")).toBe(true);
    expect(roleAtLeast("editor", "admin")).toBe(false);
    expect(roleAtLeast("admin", "owner")).toBe(false);
    expect(roleAtLeast("editor", "editor")).toBe(true);
    expect(roleAtLeast("viewer", "editor")).toBe(false);
    expect(roleAtLeast(null, "editor")).toBe(false);
    expect(roleAtLeast("superuser", "editor")).toBe(false);
    expect(roleAtLeast("member", "editor")).toBe(false); // not a role the api has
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
  it("refuses every way off the site in a source link and a card's open link", () => {
    for (const bad of ["/\\evil.example", "/%5cevil.example", "/%2f%2fevil.example", "//evil.example"]) {
      expect(safeHref(bad), bad).toBeNull();
      expect(readOutput({ label: "L", source: { label: "S", href: bad } })).toMatchObject({ source: null });
      expect(readOutput({ kind: "approve_decision", title: "T", confirm: { route: "/v1/growth/v2/decisions/d1/approve", method: "POST", minRole: "admin" }, openHref: bad })).toMatchObject({ card: { openHref: null } });
    }
    expect(safeHref("/ok/path?x=1#y")).toBe("/ok/path?x=1#y");
  });
  it("names a tool part", () => {
    expect(toolNameOf({ type: "tool-presence_places" })).toBe("presence_places");
    expect(toolNameOf({ type: "dynamic-tool", toolName: "x_y" })).toBe("x_y");
    expect(toolNameOf({ type: "dynamic-tool" })).toBe("tool");
  });
});

describe("examples per area", () => {
  it("has three example questions and a reads line for every Console area", () => {
    expect(Object.keys(AREA_EXAMPLES)).toHaveLength(11);
    for (const a of Object.keys(AREA_EXAMPLES) as Array<keyof typeof AREA_EXAMPLES>) {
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
    expect(askAreaOf("peaks")).toBe("peaks");
  });
});
