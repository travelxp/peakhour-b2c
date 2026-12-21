import { describe, it, expect } from "vitest";
import { answersCountLine, excerptOf, onForShoppers, tabFromParam } from "./assistant-tabs";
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
  it("a store with no theme is judged on WhatsApp alone", () => {
    expect(onForShoppers(where(status({ whatsappConnected: false }), { storeChat: false }))).toEqual({ tone: "high", text: "Not answering shoppers" });
  });
});

describe("the knowledge base count and an answer's start", () => {
  it("counts in words", () => {
    expect(answersCountLine(46)).toBe("46 answers in the knowledge base");
    expect(answersCountLine(1)).toBe("1 answer in the knowledge base");
    expect(answersCountLine(0)).toBe("0 answers in the knowledge base");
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
