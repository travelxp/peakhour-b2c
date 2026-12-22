import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import type {
  ConversationMessage,
  MerchantContact,
} from "@/lib/api/control-plane";
import {
  CONTROL_PLANE_CONVERSATION_KEY,
  CONVERSATION_NUMBERS_HREF,
  CONVERSATION_NO_SCOPE_TEXT,
  CONVERSATION_REFUSED_TEXT,
  conversationRefusedText,
  CONVERSATION_SCOPE_NOTE,
  conversationEmptyCopy,
  conversationEmptyReason,
  conversationKey,
  conversationView,
  fetchConversationEntry,
  olderConversationParam,
  orderedMessages,
  senderLabel,
  shouldRetryConversation,
  type ConversationEntry,
} from "./control-plane-conversation";
import {
  WHATSAPP_ACTIVITY_TAB,
  WHATSAPP_CONVERSATION_TAB,
  WHATSAPP_SETTINGS_HREF,
  WHATSAPP_SETTINGS_TAB,
  whatsappTabFromParam,
  whatsappTabHref,
  whatsappTabQuery,
} from "./control-plane";

/**
 * WA M6, the Conversation tab. Titles carry an id ([C01]) so the mutation
 * runner can select exactly one test.
 */

function msg(sender: ConversationMessage["sender"], text: string, sentAt: string): ConversationMessage {
  return { sender, text, sentAt };
}

function page(messages: ConversationMessage[], nextCursor: string | null = null): ConversationEntry {
  return { kind: "page", messages, nextCursor };
}

const RECENT = { kind: "recent", timeZone: "UTC" } as const;
const NOW = Date.parse("2026-10-21T12:00:00.000Z");

function contact(over: Partial<MerchantContact>): MerchantContact {
  return {
    id: "c1",
    waId: "919800000001",
    userId: "u_me",
    status: "verified",
    verifiedAt: "2026-10-01T00:00:00.000Z",
    revokedAt: null,
    locale: null,
    register: null,
    quietHours: null,
    codeExpiresAt: null,
    codeSentAt: null,
    ...over,
  };
}

function apiError(status: number, code = "FORBIDDEN"): ApiError {
  return new ApiError(code, `status ${status}`, status);
}

describe("the query function and pager", () => {
  it("[C01] a 403 is stored as a refused entry, not thrown", async () => {
    const entry = await fetchConversationEntry(async () => {
      throw apiError(403);
    }, RECENT, NOW);
    expect(entry).toEqual({ kind: "refused", reason: "forbidden" });
  });

  it("[C33] a 403 NO_BUSINESS or NO_ORG is a lost selection, told to choose the business again", async () => {
    for (const code of ["NO_BUSINESS", "NO_ORG"]) {
      const entry = await fetchConversationEntry(async () => {
        throw apiError(403, code);
      }, RECENT, NOW);
      expect(entry).toEqual({ kind: "refused", reason: "no_scope" });
    }
    expect(conversationRefusedText("no_scope")).toBe(CONVERSATION_NO_SCOPE_TEXT);
    expect(CONVERSATION_NO_SCOPE_TEXT).toContain("Choose your business again");
    expect(conversationRefusedText("forbidden")).toBe(CONVERSATION_REFUSED_TEXT);
  });

  it("[C34] only an ApiError is read as the api's answer; another thrown object with a status is a failure", async () => {
    const stray = Object.assign(new Error("not the api"), { status: 403 });
    await expect(
      fetchConversationEntry(async () => {
        throw stray;
      }, RECENT, NOW),
    ).rejects.toThrow("not the api");
  });

  it("[C02] a 400 or a 500 is thrown, so react-query reports a failure", async () => {
    for (const status of [400, 500]) {
      await expect(
        fetchConversationEntry(async () => {
          throw apiError(status);
        }, RECENT, NOW),
      ).rejects.toThrow(`status ${status}`);
    }
  });

  it("[C03] a page keeps its messages and its cursor, and an older step's cursor reaches the api", async () => {
    const seen: unknown[] = [];
    const m = msg("merchant", "hi", "2026-10-21T10:00:00.000Z");
    const entry = await fetchConversationEntry(
      async (param) => {
        seen.push(param);
        return { messages: [m], nextCursor: "1760000000000.abcdef0123456789" };
      },
      { kind: "older", cursor: "1760000000001.0000000000000000" },
      NOW,
    );
    expect(seen).toEqual([{ kind: "older", cursor: "1760000000001.0000000000000000" }]);
    expect(entry).toEqual(
      page([m], "1760000000000.abcdef0123456789"),
    );
  });

  it("[C04] the next (older) page is asked with the last page's nextCursor", () => {
    expect(olderConversationParam(page([], "1760000000000.abcdef0123456789"))).toEqual({
      kind: "older",
      cursor: "1760000000000.abcdef0123456789",
    });
  });

  it("[C05] there is no older page after the last page or after a refusal", () => {
    expect(olderConversationParam(page([], null))).toBeNull();
    expect(olderConversationParam({ kind: "refused", reason: "forbidden" })).toBeNull();
  });

  it("[C06] a 4xx is never retried", () => {
    expect(shouldRetryConversation(0, apiError(400))).toBe(false);
    expect(shouldRetryConversation(0, apiError(401))).toBe(false);
    expect(shouldRetryConversation(0, apiError(499))).toBe(false);
  });

  it("[C07] a server or network failure, a 408 or a 429 is retried once", () => {
    expect(shouldRetryConversation(0, apiError(408))).toBe(true);
    expect(shouldRetryConversation(0, apiError(429))).toBe(true);
    expect(shouldRetryConversation(1, apiError(429))).toBe(false);
    expect(shouldRetryConversation(0, apiError(500))).toBe(true);
    expect(shouldRetryConversation(0, new TypeError("fetch failed"))).toBe(true);
    expect(shouldRetryConversation(1, new TypeError("fetch failed"))).toBe(false);
    expect(shouldRetryConversation(1, apiError(500))).toBe(false);
  });
});

describe("what the tab shows", () => {
  const a = msg("merchant", "a", "2026-10-20T10:00:00.000Z");
  const b = msg("peakhour", "b", "2026-10-20T10:01:00.000Z");
  const c = msg("merchant", "c", "2026-10-21T09:00:00.000Z");
  const d = msg("peakhour", "d", "2026-10-21T09:01:00.000Z");

  it("[C08] pages read oldest first: the newest page, fetched first, is shown last", () => {
    // The cache holds [newest page, older page]; each is oldest first.
    expect(orderedMessages([page([c, d], "x"), page([a, b])])).toEqual([a, b, c, d]);
  });

  it("[C09] a refusal on a later page replaces the messages already shown", () => {
    const view = conversationView({
      entries: [page([c, d], "x"), { kind: "refused", reason: "forbidden" }],
      status: "success",
      fetchStatus: "idle",
    });
    expect(view).toEqual({ kind: "refused", reason: "forbidden" });
  });

  it("[C10] a failure with nothing loaded is failed, not empty", () => {
    expect(
      conversationView({ entries: undefined, status: "error", fetchStatus: "idle" }),
    ).toEqual({ kind: "failed" });
  });

  it("[C11] an offline (paused) query with nothing loaded is offline, not empty", () => {
    expect(
      conversationView({ entries: undefined, status: "pending", fetchStatus: "paused" }),
    ).toEqual({ kind: "offline" });
  });

  it("[C12] a first fetch in flight is loading", () => {
    expect(
      conversationView({ entries: undefined, status: "pending", fetchStatus: "fetching" }),
    ).toEqual({ kind: "loading" });
  });

  it("[C13] only answered pages with no messages and nothing older are empty", () => {
    expect(
      conversationView({ entries: [page([])], status: "success", fetchStatus: "idle" }),
    ).toEqual({ kind: "empty" });
  });

  it("[C14] held messages stay on screen when a refresh fails", () => {
    expect(
      conversationView({ entries: [page([c, d])], status: "error", fetchStatus: "idle" }),
    ).toEqual({ kind: "messages", messages: [c, d] });
  });

  it("[C32] the viewer's own lines are labelled You, and Peakhour's Peakhour", () => {
    expect(senderLabel("merchant")).toBe("You");
    expect(senderLabel("peakhour")).toBe("Peakhour");
  });
});

describe("the empty state names only a reason it can know", () => {
  it("[C15] a teammate's verified number does not count as mine", () => {
    expect(conversationEmptyReason([contact({ userId: "u_teammate" })], "u_me")).toBe("no-number");
    expect(conversationEmptyReason([], "u_me")).toBe("no-number");
  });

  it("[C16] a revoked number of mine is no number", () => {
    expect(
      conversationEmptyReason([contact({ status: "revoked", revokedAt: "2026-10-02T00:00:00.000Z" })], "u_me"),
    ).toBe("no-number");
  });

  it("[C17] a number of mine still waiting for its code is pending", () => {
    expect(conversationEmptyReason([contact({ status: "pending", verifiedAt: null })], "u_me")).toBe("pending");
  });

  it("[C18] a verified number of mine wins over a pending one", () => {
    expect(
      conversationEmptyReason(
        [contact({ id: "c2", status: "pending", verifiedAt: null }), contact({})],
        "u_me",
      ),
    ).toBe("verified");
  });

  it("[C19] contacts that could not be read claim no reason", () => {
    expect(conversationEmptyReason(undefined, "u_me")).toBe("unknown");
    expect(conversationEmptyReason([contact({})], null)).toBe("unknown");
    expect(conversationEmptyCopy("unknown", true).text).toBe(
      "No messages to show. Peakhour could not check your numbers just now, so it cannot say why.",
    );
  });

  it("[C20] no number links to the Numbers & routing tab, and tells a non-admin who can register it", () => {
    expect(CONVERSATION_NUMBERS_HREF).toBe(WHATSAPP_SETTINGS_HREF);
    const admin = conversationEmptyCopy("no-number", true);
    expect(admin.text).toMatch(/^You have no verified number on this business/);
    expect(admin.link).toEqual({ href: WHATSAPP_SETTINGS_HREF, label: "Go to Numbers & routing" });
    const editor = conversationEmptyCopy("no-number", false);
    expect(editor.text).toContain("Only an Owner or Admin can register your number");
    expect(editor.link?.href).toBe(WHATSAPP_SETTINGS_HREF);
  });

  it("[C21] a verified number with nothing says so, and does not rule out a shared number or a message tied to no business", () => {
    const copy = conversationEmptyCopy("verified", true);
    expect(copy.text).toMatch(/^No messages for this business since your number was verified\./);
    expect(copy.text).toContain("A number that someone else has also verified is never shown");
    // Item 19: an untied message is on no tab, so "no messages" must not claim
    // the number never spoke to Peakhour.
    expect(copy.text).toContain("a message Peakhour could not tie to one of them is not shown on any");
    expect(copy.link).toBeUndefined();
    const pending = conversationEmptyCopy("pending", false).text;
    expect(pending).toMatch(/^Your number on this business is not verified yet/);
    // The reason does not read `codeExpiresAt`, so the copy covers an expired code.
    expect(pending).toContain("or send a new code if it has expired");
  });

  it("[C31] the scope note says what the api reads, and the refusal is never an empty conversation", () => {
    expect(CONVERSATION_SCOPE_NOTE).toContain("Owners and admins can open any verified teammate's chat; everyone else sees only their own.");
    expect(CONVERSATION_SCOPE_NOTE).toContain("last time that number was verified or removed on any business");
    expect(CONVERSATION_SCOPE_NOTE).toContain("keeps each number's latest 50 messages");
    expect(CONVERSATION_SCOPE_NOTE).toContain("A number that someone else has also verified is left out");
    // Item 19: the split, the untied message, and the two starts.
    expect(CONVERSATION_SCOPE_NOTE).toContain("Only this business's messages are shown");
    expect(CONVERSATION_SCOPE_NOTE).toContain("is not shown on any of them");
    expect(CONVERSATION_SCOPE_NOTE).toContain("shows from when you verified the number here");
    // 🚫M6's sentence for the combined history the owner rejected.
    expect(CONVERSATION_SCOPE_NOTE).not.toContain("whichever business they were about");
    expect(CONVERSATION_SCOPE_NOTE).toContain("Verification codes are never shown");
    expect(CONVERSATION_REFUSED_TEXT).toMatch(/^Peakhour refused to show this conversation/);
  });
});

describe("the cache key and the tab", () => {
  it("[C28] one cache entry per org, business, user and person, and per place the tab opened on", () => {
    const L = "latest@UTC";
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)).toEqual([CONTROL_PLANE_CONVERSATION_KEY, "org_1", "biz_a", "u_me", "c_1", L]);
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)).not.toEqual(conversationKey("org_1", "biz_b", "u_me", "c_1", L));
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)).not.toEqual(conversationKey("org_1", "biz_a", "u_teammate", "c_1", L));
    // Each person's chat is its own list of pages.
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)).not.toEqual(conversationKey("org_1", "biz_a", "u_me", "c_2", L));
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)).not.toEqual(conversationKey("org_1", "biz_a", "u_me", "c_1", "latest@Europe/London"));
    expect(conversationKey(undefined, null, undefined, undefined, L)).toEqual([CONTROL_PLANE_CONVERSATION_KEY, null, null, null, null, L]);
    // ★The path stays first, so a prefix invalidation reaches every entry.
    expect(conversationKey("org_1", "biz_a", "u_me", "c_1", L)[0]).toBe(CONTROL_PLANE_CONVERSATION_KEY);
  });

  it("[C29] ?tab=conversation and ?tab=activity open their tabs, ?tab=settings the numbers; anything else is the conversation", () => {
    expect(whatsappTabFromParam("conversation")).toBe(WHATSAPP_CONVERSATION_TAB);
    expect(whatsappTabFromParam("activity")).toBe(WHATSAPP_ACTIVITY_TAB);
    expect(whatsappTabFromParam("settings")).toBe(WHATSAPP_SETTINGS_TAB);
    expect(whatsappTabFromParam(null)).toBe(WHATSAPP_CONVERSATION_TAB);
    expect(whatsappTabFromParam("conversations")).toBe(WHATSAPP_CONVERSATION_TAB);
  });

  it("[C30] selecting the conversation drops ?tab=, and every tab keeps the other parameters", () => {
    expect(whatsappTabQuery("tab=settings&x=1", WHATSAPP_CONVERSATION_TAB)).toBe("x=1");
    expect(whatsappTabQuery("x=1", WHATSAPP_SETTINGS_TAB)).toBe("x=1&tab=settings");
    expect(whatsappTabQuery("tab=conversation", WHATSAPP_ACTIVITY_TAB)).toBe("tab=activity");
  });

  it("[C36] the empty state's Numbers & routing link keeps the page's other parameters", () => {
    const path = "/dashboard/settings/whatsapp";
    expect(whatsappTabHref(path, "tab=settings", WHATSAPP_CONVERSATION_TAB)).toBe(path);
    expect(whatsappTabHref(path, "tab=settings&x=1", WHATSAPP_CONVERSATION_TAB)).toBe(`${path}?x=1`);
    expect(whatsappTabHref(path, "", WHATSAPP_SETTINGS_TAB)).toBe(WHATSAPP_SETTINGS_HREF);
  });
});
