import { describe, it, expect } from "vitest";
import { addBlockedWhy, canChangeWhere, pressError, storeChatBadge, storeChatLine, whatsappBadge, whatsappNumberLine, WAITS_FOR_THEME, type AssistantStatusWire } from "./assistant-where";
import { channelFromParam, statusFromParam } from "./inbox-view";
import { ASSISTANT_CHATS_HREF, OUTCOME_LABELS } from "./assistant-outcomes";

const status = (over: Partial<AssistantStatusWire> = {}): AssistantStatusWire => ({
  status: "on_store",
  embed: "on",
  live: true,
  liveAt: "2026-12-01T10:00:00Z",
  tested: true,
  paused: null,
  whatsappConnected: true,
  whatsappOrderOnly: false,
  blocked: { store: null, whatsapp: null },
  blockUnread: { store: false, whatsapp: false },
  ...over,
});

describe("storeChatBadge", () => {
  it("says On store in success only when nothing stops shoppers and nothing is unread", () => {
    expect(storeChatBadge(status())).toEqual({ text: "On store", tone: "success" });
    expect(storeChatBadge(status({ blockUnread: { store: true, whatsapp: false } }))).toEqual({ text: "On store", tone: "neutral" });
  });
  it("names the reason instead of On store while shoppers cannot be answered", () => {
    expect(storeChatBadge(status({ blocked: { store: "out_of_credits", whatsapp: null } })).text).toBe("Out of Peaks");
    expect(storeChatBadge(status({ blocked: { store: "something_new", whatsapp: null } })).text).toBe("Not answering");
  });
  it("a pause beats a block, as the line does", () => {
    expect(storeChatBadge(status({ status: "paused", blocked: { store: "out_of_credits", whatsapp: null } })).text).toBe("Paused");
  });
  it("covers the other states and never claims one it does not know", () => {
    expect(storeChatBadge(status({ status: "testing", live: false })).text).toBe("Testing");
    expect(storeChatBadge(status({ status: "in_theme", live: false, tested: false })).text).toBe("In your theme");
    expect(storeChatBadge(status({ status: "off", embed: "off" })).text).toBe("Off in your theme");
    expect(storeChatBadge(status({ status: "paused" })).text).toBe("Paused");
    expect(storeChatBadge(status({ status: null }))).toEqual({ text: "Not checked", tone: "neutral" });
    expect(storeChatBadge(null).text).toBe("Not checked");
  });
});

describe("whatsappBadge", () => {
  it("is Replying only when connected, not paused, not blocked and read", () => {
    expect(whatsappBadge(status())).toEqual({ text: "Replying", tone: "success" });
    expect(whatsappBadge(status({ whatsappConnected: false })).text).toBe("Not connected");
    expect(whatsappBadge(status({ whatsappConnected: null })).text).toBe("Not checked");
    expect(whatsappBadge(status({ status: "paused" })).text).toBe("Paused");
    expect(whatsappBadge(status({ blocked: { store: null, whatsapp: "order_only" } })).text).toBe("Order messages only");
    expect(whatsappBadge(status({ blockUnread: { store: false, whatsapp: true } })).text).toBe("Not checked");
    expect(whatsappBadge(status({ status: null })).text).toBe("Not checked");
  });
});

describe("storeChatLine", () => {
  const day = (iso: string | null) => (iso ? "1 Dec" : "");
  it("tells the next step for each state", () => {
    expect(storeChatLine(null, day)).toMatch(/couldn't read your theme/);
    expect(storeChatLine(status({ status: "off", embed: "off", live: false }), day)).toMatch(/Switch the chat on in your theme/);
    expect(storeChatLine(status({ status: "in_theme", live: false, tested: false }), day)).toMatch(/Ask it a question/);
    expect(storeChatLine(status({ status: "testing", live: false }), day)).toMatch(/can't see it until/);
    expect(storeChatLine(status(), day)).toBe("Since 1 Dec. Shoppers can ask it on every page.");
    expect(storeChatLine(status({ blocked: { store: "password", whatsapp: null } }), day)).toMatch(/password/);
  });
});

describe("the switches", () => {
  it("waits for the theme step and says why, and only then", () => {
    expect(addBlockedWhy(status({ embed: "off" }))).toBe(WAITS_FOR_THEME);
    expect(addBlockedWhy(status())).toBeNull();
    expect(addBlockedWhy(status({ embed: "unknown" }))).toBeNull();
  });
  it("is for an owner or admin", () => {
    expect(canChangeWhere("owner")).toBe(true);
    expect(canChangeWhere("admin")).toBe(true);
    expect(canChangeWhere("member")).toBe(false);
    expect(canChangeWhere(null)).toBe(false);
  });
  it("shows the api's sentence, or a plain one", () => {
    expect(pressError(new Error("Add the assistant to your theme first."))).toBe("Add the assistant to your theme first.");
    expect(pressError("x")).toMatch(/Nothing was changed/);
  });
});

describe("the outcome tiles", () => {
  it("use the app's three names and link to the website chats in the Inbox", () => {
    expect(Object.values(OUTCOME_LABELS)).toEqual(["Answered", "Handed to your team", "Left to confirm"]);
    expect(ASSISTANT_CHATS_HREF).toBe("/dashboard/inbox?tab=conversations&channel=storefront&status=open");
    expect(channelFromParam("storefront")).toBe("storefront");
    expect(statusFromParam("needs_you")).toBe("needs_you")
    expect(statusFromParam("zzz")).toBe("needs_you")
    expect(channelFromParam("nonsense")).toBe("all");
    expect(channelFromParam(null)).toBe("all");
  });
});

describe("whatsappNumberLine", () => {
  it("names the masked number and the time of the last check, only what was sent", () => {
    const line = whatsappNumberLine({ maskedNumber: "••••3210", checkedAt: "2026-12-21T10:50:00Z" }, "en-GB");
    expect(line).toMatch(/^Answers from ••••3210 · health checked 21 Dec/);
    expect(whatsappNumberLine({ maskedNumber: "••••3210", checkedAt: null })).toBe("Answers from ••••3210");
    expect(whatsappNumberLine({ maskedNumber: null, checkedAt: "2026-12-21T10:50:00Z" }, "en-GB")).toMatch(/^health checked 21 Dec/);
  });
  it("says nothing when there is nothing to say", () => {
    expect(whatsappNumberLine(null)).toBeNull();
    expect(whatsappNumberLine(undefined)).toBeNull();
    expect(whatsappNumberLine({ maskedNumber: null, checkedAt: null })).toBeNull();
    expect(whatsappNumberLine({ maskedNumber: null, checkedAt: "not a date" })).toBeNull();
  });
});
