import { describe, it, expect } from "vitest";
import { answersCountLine, excerptOf, onForShoppers, pickPolicyRow, tabFromParam } from "./assistant-tabs";
import type { AssistantStatusWire, AssistantWhere } from "./assistant-where";

const status = (over: Partial<AssistantStatusWire> = {}): AssistantStatusWire => ({
  status: "on_store",
  embed: "on",
  live: true,
  liveAt: null,
  tested: true,
  paused: null,
  whatsappConnected: false,
  whatsappOrderOnly: false,
  blocked: { store: null, whatsapp: null },
  blockUnread: { store: false, whatsapp: false },
  ...over,
});
const where = (s: AssistantStatusWire | null, over: Partial<AssistantWhere> = {}): AssistantWhere => ({ platform: "shopify", storeChat: true, assistantStatus: s, ...over });

describe("tabFromParam", () => {
  it("knows the five tabs and the old address", () => {
    for (const k of ["try", "answers", "confirm", "knowledge", "where"]) expect(tabFromParam(k)).toBe(k);
    expect(tabFromParam("questions")).toBe("confirm");
  });
  it("names no tab for nothing or something else", () => {
    expect(tabFromParam(null)).toBeNull();
    expect(tabFromParam("nope")).toBeNull();
  });
});

describe("onForShoppers", () => {
  it("is On for shoppers when the store chat is on the store", () => {
    expect(onForShoppers(where(status()))).toEqual({ tone: "ok", text: "On for shoppers" });
  });
  it("is On for shoppers when only WhatsApp is replying", () => {
    expect(onForShoppers(where(status({ status: "off", embed: "off", live: false, whatsappConnected: true })))).toEqual({ tone: "ok", text: "On for shoppers" });
  });
  it("says Paused when paused, whatever else is on", () => {
    expect(onForShoppers(where(status({ status: "paused", whatsappConnected: true })))).toEqual({ tone: "high", text: "Paused" });
  });
  it("says it is not answering when no channel answers", () => {
    expect(onForShoppers(where(status({ status: "in_theme", live: false })))).toEqual({ tone: "high", text: "Not answering shoppers" });
    expect(onForShoppers(where(status({ blocked: { store: "out_of_credits", whatsapp: "out_of_credits" }, whatsappConnected: true })))).toEqual({ tone: "high", text: "Not answering shoppers" });
  });
  it("claims nothing before the status is read, or when it could not be", () => {
    expect(onForShoppers(undefined)).toBeNull();
    expect(onForShoppers(where(null))).toBeNull();
    expect(onForShoppers(where(status({ status: null })))).toBeNull();
    expect(onForShoppers(where(status({ status: "in_theme", live: false, blockUnread: { store: true, whatsapp: false } })))).toBeNull();
  });
  it("claims nothing when WhatsApp's own state was not read, even if the store chat is off", () => {
    expect(onForShoppers(where(status({ status: "in_theme", live: false, whatsappConnected: null })))).toBeNull();
    expect(onForShoppers(where(status({ whatsappConnected: null, status: "off", embed: "off", live: false })))).toBeNull();
  });
  it("claims nothing while any channel is Not checked and none is answering; an answering one still wins", () => {
    // the store chat's own status unread, WhatsApp connected but not replying (a block): store is "Not checked", nothing answers
    expect(onForShoppers(where(status({ status: null, whatsappConnected: true, blocked: { store: null, whatsapp: "out_of_credits" } })))).toBeNull();
    expect(onForShoppers(where(status({ status: "on_store", whatsappConnected: null })))).toEqual({ tone: "ok", text: "On for shoppers" });
  });
  it("a store with no theme is judged on WhatsApp alone", () => {
    expect(onForShoppers(where(status({ whatsappConnected: false }), { storeChat: false }))).toEqual({ tone: "high", text: "Not answering shoppers" });
  });
});

describe("the knowledge base count and an answer's start", () => {
  it("counts in words", () => {
    expect(answersCountLine(46)).toBe("46 saved answers");
    expect(answersCountLine(1)).toBe("1 saved answer");
    expect(answersCountLine(0)).toBe("0 saved answers");
  });
  it("keeps a short answer whole, folds whitespace and cuts a long one at a word", () => {
    expect(excerptOf("Free over\n  999.")).toBe("Free over 999.");
    const long = "Kerala 2-3 days, rest of India 4-7 days, free over 999 for orders paid online and a small fee for cash on delivery orders";
    const out = excerptOf(long, 60);
    expect(out.endsWith("\u2026")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(61);
    expect(long.startsWith(out.slice(0, -1))).toBe(true);
  });
});

describe("pickPolicyRow", () => {
  const row = (id: string, over: Record<string, unknown> = {}) => ({ status: "active", markets: [] as string[], activeEntryId: id, ...over });
  it("prefers the every-market row over one for a few markets, even when it comes later", () => {
    expect(pickPolicyRow([row("in", { markets: ["IN"] }), row("all")])?.activeEntryId).toBe("all");
  });
  it("takes the first active row with an entry when none is for every market", () => {
    expect(pickPolicyRow([row("a", { markets: ["IN"], activeEntryId: null }), row("b", { markets: ["UK"] }), row("c", { markets: ["US"] })])?.activeEntryId).toBe("b");
  });
  it("skips a draft, an archived row, a row with no active entry and an empty id", () => {
    expect(pickPolicyRow([row("d", { status: "draft" }), row("x", { status: "archived" }), row("n", { activeEntryId: null }), row("e", { activeEntryId: "" })])).toBeNull();
    expect(pickPolicyRow(undefined)).toBeNull();
  });
});
