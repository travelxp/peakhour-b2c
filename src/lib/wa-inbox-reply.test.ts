import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import {
  attemptFor,
  canReply,
  composerMode,
  REPLY_TEXT_MAX,
  insertSavedReply,
  TAKES_OVER_NOTE,
  inboxTemplatePlan,
  memberNameLookup,
  mintIdempotencyKey,
  needsResendConfirm,
  pickableTemplates,
  replyErrorCopy,
  draftAtRisk,
  sentToast,
  replySignature,
  replySuccessNote,
  replyWindow,
  replyingAsLine,
  replyRequest,
  resumeBody,
  statusErrorMessage,
  sendFailedOutcome,
  attemptAfterError,
  type Attempt,
  senderLabel,
  templatePreview,
  templateValueProblem,
  textProblem,
  threadPhoneNumberId,
  threadPollInterval,
  type ReplyWindow,
  type StudioTemplate,
  clearAfterSend,
  createComposerStore,
  maySend,
  templateContentProblem,
  errorAfterEdit,
  templateListTruncated,
  templatePayload,
  EMPTY_MEMORY,
  threadNumberState,
  OLD_NUMBER_REASON,
  threadGate,
  takeOverOffered,
  handOverNoteText,
  withPersonBanner,
  sinceLabel,
  teachOfferFor,
  handedOverAwaitingReply,
  lastCustomerQuestion,
  teachPayload,
  KB_TITLE_MAX,
  KB_CONTENT_MAX,
} from "./wa-inbox-reply";

const H = 60 * 60 * 1000;
const M = 60 * 1000;
const END = Date.parse("2026-10-20T12:00:00.000Z");
const ends = new Date(END).toISOString();

const OPEN: ReplyWindow = { open: true, label: "5h left to reply", tone: "ok" };
const CLOSED: ReplyWindow = { open: false, label: "24h window closed", tone: "closed" };

describe("replyWindow", () => {
  it("a null end is closed", () => {
    expect(replyWindow(null, END - H)).toEqual(CLOSED);
  });
  it("an unparseable end is closed, never open", () => {
    expect(replyWindow("not a date", END - H).open).toBe(false);
  });
  it("the end instant itself is closed, as the api's strict less-than rule", () => {
    expect(replyWindow(ends, END).open).toBe(false);
  });
  it("one millisecond before the end is open", () => {
    const w = replyWindow(ends, END - 1);
    expect(w.open).toBe(true);
    expect(w.label).toBe("Under a minute left to reply");
  });
  it("rounds hours down so it never promises more time than is left", () => {
    expect(replyWindow(ends, END - (23 * H + 59 * M)).label).toBe("23h left to reply");
  });
  it("is ok with two hours or more left", () => {
    expect(replyWindow(ends, END - 2 * H).tone).toBe("ok");
  });
  it("warns with under two hours left", () => {
    const w = replyWindow(ends, END - (2 * H - 1));
    expect(w.tone).toBe("warning");
    expect(w.label).toBe("1h left to reply");
  });
  it("counts minutes under an hour", () => {
    expect(replyWindow(ends, END - (H - 1)).label).toBe("59m left to reply");
  });
  it("an api refusal closes the window this browser still thinks is open", () => {
    expect(replyWindow(ends, END - 3 * H, ends).open).toBe(false);
  });
  it("a newer shopper message releases the api's close", () => {
    const later = new Date(END + H).toISOString();
    expect(replyWindow(later, END - 3 * H, ends).open).toBe(true);
  });
  it("a later clock on the same thread data moves the label, which only a ticking now can show", () => {
    const a = replyWindow(ends, END - 3 * H);
    const b = replyWindow(ends, END + 1);
    expect(a.open).toBe(true);
    expect(b.open).toBe(false);
  });
});

describe("senderLabel", () => {
  const ctx = {
    contactName: "Asha",
    currentUserId: "u-me",
    memberName: memberNameLookup([
      { userId: "u-me", name: "Me Myself", email: "me@x.test" },
      { userId: "u-priya", name: "Priya", email: "priya@x.test" },
    ]),
  };
  it("names the shopper by contact name", () => {
    expect(senderLabel({ role: "user" }, ctx)).toBe("Asha");
  });
  it("calls an unnamed shopper the shopper", () => {
    expect(senderLabel({ role: "user" }, { ...ctx, contactName: "  " })).toBe("Shopper");
  });
  it("labels the assistant as the AI", () => {
    expect(senderLabel({ role: "assistant" }, ctx)).toBe("Peakhour AI");
  });
  it("a phone line is the business phone, not you", () => {
    expect(senderLabel({ role: "merchant", source: "phone", authorUserId: null }, ctx)).toBe("Business phone");
  });
  it("an absent source is the business phone", () => {
    expect(senderLabel({ role: "merchant" }, ctx)).toBe("Business phone");
  });
  it("your own inbox line is you", () => {
    expect(senderLabel({ role: "merchant", source: "inbox", authorUserId: "u-me" }, ctx)).toBe("You · Inbox");
  });
  it("a colleague's inbox line carries their name", () => {
    expect(senderLabel({ role: "merchant", source: "inbox", authorUserId: "u-priya" }, ctx)).toBe("Priya · Inbox");
  });
  it("an inbox line with no author is a team member, not you", () => {
    expect(senderLabel({ role: "merchant", source: "inbox", authorUserId: null }, { ...ctx, currentUserId: null })).toBe(
      "A team member · Inbox",
    );
  });
  it("an author we cannot look up is a team member", () => {
    expect(senderLabel({ role: "merchant", source: "inbox", authorUserId: "u-gone" }, ctx)).toBe("A team member · Inbox");
  });
});

describe("memberNameLookup", () => {
  const look = memberNameLookup([
    { userId: "a", name: "Ana", email: "ana@x.test" },
    { userId: "b", name: "  ", email: "bo@x.test" },
  ]);
  it("prefers the name", () => expect(look("a")).toBe("Ana"));
  it("falls back to the email for a blank name", () => expect(look("b")).toBe("bo@x.test"));
  it("answers null for a stranger", () => expect(look("c")).toBeNull());
  it("answers null before the members load", () => expect(memberNameLookup(undefined)("a")).toBeNull());
});

describe("replying as", () => {
  const T = "whatsapp:111:919800000000";
  it("reads the phone number id from the thread id", () => {
    expect(threadPhoneNumberId(T)).toBe("111");
  });
  it("refuses a thread id that is not a WhatsApp one", () => {
    expect(threadPhoneNumberId("sms:111:9198")).toBeNull();
  });
  it("names the business, the channel and the masked number when the connection is the thread's number", () => {
    expect(replyingAsLine(T, { phoneNumberId: "111", phoneNumber: "+91 98000 03210" }, null, "Table Story")).toBe("Replying as Table Story on WhatsApp · •••• 3210");
  });
  it("INBOX: never shows the whole number", () => {
    expect(replyingAsLine(T, { phoneNumberId: "111", phoneNumber: "+91 98000 03210" }, null, "Table Story")).not.toContain("98000");
  });
  it("INBOX: names no number for a thread on another number (it has no box at all)", () => {
    expect(replyingAsLine(T, { phoneNumberId: "222", phoneNumber: "+91 98000 00000" }, null, "Table Story")).toBe("Replying as Table Story on WhatsApp");
  });
  it("INBOX: names the business before the connection loads, with no generic fallback", () => {
    expect(replyingAsLine(T, undefined, null, "Table Story")).toBe("Replying as Table Story on WhatsApp");
    expect(replyingAsLine(T, undefined)).toBe("Replying on WhatsApp");
  });
  it("names no number when the display number is blank", () => {
    expect(replyingAsLine(T, { phoneNumberId: "111", phoneNumber: " " }, null, "Table Story")).toBe("Replying as Table Story on WhatsApp");
  });
});

describe("INBOX: the thread's number against the connected one", () => {
  const T = "whatsapp:111:919800000000";
  it("is current when the connection is the thread's number", () => {
    expect(threadNumberState(T, { connected: true, phoneNumberId: "111" })).toBe("current");
  });
  it("is old when another number is connected, or none is", () => {
    expect(threadNumberState(T, { connected: true, phoneNumberId: "222" })).toBe("old");
    expect(threadNumberState(T, { connected: false })).toBe("old");
  });
  it("is unknown until the connection has answered, and for a thread with no number", () => {
    expect(threadNumberState(T, undefined)).toBe("unknown");
    expect(threadNumberState(T, {})).toBe("unknown");
    expect(threadNumberState("storefront:abc", { phoneNumberId: "111" })).toBe("unknown");
  });
  it("an old-number thread has no box, only the reason", () => {
    const m = composerMode({ status: "active", role: "editor", window: OPEN, numberState: "old" });
    expect(m).toEqual({ kind: "readonly", reason: OLD_NUMBER_REASON });
    expect(OLD_NUMBER_REASON).toBe("This chat came in on an old number; replies can't be sent from it.");
  });
  it("a viewer is told their role first, and a current or unknown number changes nothing", () => {
    expect(composerMode({ status: "active", role: "viewer", window: OPEN, numberState: "old" })).toMatchObject({ kind: "readonly", reason: expect.stringContaining("Editor access") });
    expect(composerMode({ status: "active", role: "editor", window: OPEN, numberState: "current" }).kind).toBe("text");
    expect(composerMode({ status: "active", role: "editor", window: OPEN, numberState: "unknown" }).kind).toBe("text");
  });
});

describe("INBOX: a reason whenever the reply box cannot show", () => {
  const sel = "whatsapp:111:9";
  it("is ready only for a loaded thread with the selected id", () => {
    expect(threadGate({ selected: sel, thread: { threadId: sel }, isError: false, paused: false })).toEqual({ kind: "ready" });
  });
  it("is a skeleton while loading", () => {
    expect(threadGate({ selected: sel, thread: undefined, isError: false, paused: false })).toEqual({ kind: "loading" });
  });
  it("says why on an error, and for an answer about another thread", () => {
    expect(threadGate({ selected: sel, thread: undefined, isError: true, paused: false })).toEqual({ kind: "error", reason: "Couldn't load this chat, so you can't reply yet" });
    expect(threadGate({ selected: sel, thread: { threadId: "whatsapp:111:8" }, isError: false, paused: false }).kind).toBe("error");
  });
  it("says why while offline", () => {
    expect(threadGate({ selected: sel, thread: undefined, isError: false, paused: true })).toMatchObject({ kind: "paused" });
  });
  it("is still loading, not failed, while a read is on its way for another thread's data", () => {
    expect(threadGate({ selected: sel, thread: { threadId: "whatsapp:111:8" }, isError: false, paused: false, fetching: true })).toEqual({ kind: "loading" });
  });
  it("keeps a loaded thread's box when only a later refresh failed", () => {
    expect(threadGate({ selected: sel, thread: { threadId: sel }, isError: true, paused: false }).kind).toBe("ready");
  });
});

describe("INBOX: Take over is visible on assistant-held chats only", () => {
  const base = { status: "active", channel: "whatsapp", role: "editor", numberState: "current" as const, assistantReplies: true };
  it("is offered on an active WhatsApp chat to an editor", () => {
    expect(takeOverOffered(base)).toBe(true);
    expect(takeOverOffered({ ...base, numberState: "unknown" })).toBe(true);
  });
  it("is not offered once a person holds it, or on a chat that is done", () => {
    expect(takeOverOffered({ ...base, status: "escalated" })).toBe(false);
    expect(takeOverOffered({ ...base, status: "resolved" })).toBe(false);
  });
  it("is not offered to a viewer, on an old number, off WhatsApp, or when the assistant does not reply there", () => {
    expect(takeOverOffered({ ...base, role: "viewer" })).toBe(false);
    expect(takeOverOffered({ ...base, numberState: "old" })).toBe(false);
    expect(takeOverOffered({ ...base, channel: "messenger" })).toBe(false);
    expect(takeOverOffered({ ...base, assistantReplies: false })).toBe(false);
  });
});

describe("INBOX: the with-a-person banner", () => {
  const now = Date.parse("2026-12-14T15:00:00");
  const ctx = { currentUserId: "u1", memberName: (id: string) => (id === "u2" ? "Joseph" : null), now };
  const at = new Date("2026-12-14T10:32:00").toISOString();
  it("shows nothing unless the thread is with a person", () => {
    expect(withPersonBanner({ status: "active", escalatedAt: at, escalatedBy: "u2" }, ctx)).toBeNull();
    expect(withPersonBanner({ status: "resolved" }, ctx)).toBeNull();
  });
  it("says since when and who took over", () => {
    expect(withPersonBanner({ status: "escalated", escalatedAt: at, escalatedBy: "u2" }, ctx)).toBe(
      "With a person since 10:32. Joseph took over, so the assistant stays silent until someone hands it back.",
    );
  });
  it("says You for the signed-in person, and A team member for one it cannot name", () => {
    expect(withPersonBanner({ status: "escalated", escalatedAt: at, escalatedBy: "u1" }, ctx)).toContain("You took over");
    expect(withPersonBanner({ status: "escalated", escalatedAt: at, escalatedBy: "u9" }, ctx)).toContain("A team member took over");
  });
  it("names nobody when the assistant handed it over, and drops the time when there is none", () => {
    expect(withPersonBanner({ status: "escalated", escalatedAt: at, escalatedBy: null }, ctx)).toBe(
      "With a person since 10:32. The assistant handed this chat to your team, so the assistant stays silent until someone hands it back.",
    );
    expect(withPersonBanner({ status: "escalated", escalatedBy: null }, ctx)).toMatch(/^With a person\. /);
  });
  it("blames nobody when the api did not say who (an older deploy): a field that is absent is not the assistant", () => {
    expect(withPersonBanner({ status: "escalated", escalatedAt: at }, ctx)).toBe("With a person since 10:32. The assistant stays silent until someone hands it back.");
  });
  it("puts the day on a stamp from another day", () => {
    expect(sinceLabel(new Date("2026-12-12T09:05:00").toISOString(), now)).toBe("12 Dec, 09:05");
  });
});

describe("INBOX: teach the assistant this answer", () => {
  const msgs = [
    { role: "user", content: "Do you ship to Pune?", timestamp: "2026-12-14T10:00:00Z" },
    { role: "assistant", content: "Let me ask the team.", timestamp: "2026-12-14T10:00:05Z" },
  ];
  const handed = { status: "escalated", needsYou: true, messages: msgs };
  it("offers after the first reply to a hand-over, with the customer's last question and the reply", () => {
    const o = teachOfferFor({ thread: handed, sentText: "  Yes, in 2 days.  ", duplicate: false, key: "k1" });
    expect(o).toEqual({ key: "k1", question: "Do you ship to Pune?", answer: "Yes, in 2 days." });
  });
  it("offers when a person pressed Take over first, until a team line follows the hand-over", () => {
    const t = { status: "escalated", needsYou: false, handOverNote: { text: "x", at: "2026-12-14T10:00:10Z" }, messages: msgs };
    expect(handedOverAwaitingReply(t)).toBe(true);
    expect(handedOverAwaitingReply({ ...t, messages: [...msgs, { role: "merchant", content: "Hi", timestamp: "2026-12-14T10:05:00Z" }] })).toBe(false);
  });
  it("does not offer for an assistant-held thread, a repeat of an earlier send, or an empty reply", () => {
    expect(teachOfferFor({ thread: { status: "active", messages: msgs }, sentText: "Yes", duplicate: false, key: "k" })).toBeNull();
    expect(teachOfferFor({ thread: handed, sentText: "Yes", duplicate: true, key: "k" })).toBeNull();
    expect(teachOfferFor({ thread: handed, sentText: "   ", duplicate: false, key: "k" })).toBeNull();
  });
  it("takes the customer's last written line, trims it to the title bound, and is empty for media only", () => {
    expect(lastCustomerQuestion([{ role: "user", content: "a" }, { role: "user", content: "  b\n c " }, { role: "assistant", content: "d" }])).toBe("b c");
    expect(lastCustomerQuestion([{ role: "user", content: "x".repeat(400) }]).length).toBe(KB_TITLE_MAX);
    expect(lastCustomerQuestion([{ role: "user", content: "" }])).toBe("");
  });
  it("sends the question as the title and the answer as the content, to every channel", () => {
    expect(teachPayload(" Do you ship to Pune? ", " Yes. ")).toEqual({ ok: true, payload: { title: "Do you ship to Pune?", content: "Yes.", tags: [], channels: [] } });
  });
  it("refuses an empty or too long question or answer, naming the problem", () => {
    expect(teachPayload("", "Yes")).toMatchObject({ ok: false });
    expect(teachPayload("Q", " ")).toMatchObject({ ok: false });
    expect(teachPayload("q".repeat(KB_TITLE_MAX + 1), "a")).toMatchObject({ ok: false, problem: expect.stringContaining("at most 256") });
    expect(teachPayload("q", "a".repeat(KB_CONTENT_MAX + 1))).toMatchObject({ ok: false });
  });
});

describe("composerMode", () => {
  it("an editor can reply", () => expect(canReply("editor")).toBe(true));
  it("an owner can reply", () => expect(canReply("owner")).toBe(true));
  it("an admin can reply", () => expect(canReply("admin")).toBe(true));
  it("a viewer cannot reply", () => expect(canReply("viewer")).toBe(false));
  it("an unknown role cannot reply", () => expect(canReply(null)).toBe(false));
  it("a viewer gets the reason and no composer, even on an escalated thread", () => {
    const m = composerMode({ status: "escalated", role: "viewer", window: OPEN });
    expect(m.kind).toBe("readonly");
    expect(m.kind === "readonly" && m.reason).toMatch(/Editor access/);
  });
  it("★an active thread offers the box too (typing and sending IS the takeover), with the note that sending pauses the assistant", () => {
    expect(composerMode({ status: "active", role: "editor", window: OPEN })).toEqual({ kind: "text", takesOver: true });
    expect(TAKES_OVER_NOTE).toBe("Sending a reply pauses the assistant on this conversation until you press Hand back to assistant.");
  });
  it("a resolved thread offers the box too, as a takeover", () => {
    expect(composerMode({ status: "resolved", role: "owner", window: OPEN })).toEqual({ kind: "text", takesOver: true });
  });
  it("an escalated thread inside the window offers free text with no takeover note", () => {
    expect(composerMode({ status: "escalated", role: "editor", window: OPEN })).toEqual({ kind: "text", takesOver: false });
  });
  it("an escalated thread outside the window offers templates", () => {
    expect(composerMode({ status: "escalated", role: "editor", window: CLOSED }).kind).toBe("template");
  });
  it("★outside the 24-hour window an active thread offers templates only, never free text (saved replies are free text)", () => {
    const m = composerMode({ status: "active", role: "editor", window: CLOSED });
    expect(m.kind).toBe("template");
    expect(m.kind === "template" && m.takesOver).toBe(true);
  });
  it("★a viewer never gets the box, on any thread", () => {
    for (const status of ["active", "escalated", "resolved"]) expect(composerMode({ status, role: "viewer", window: OPEN }).kind, status).toBe("readonly");
  });
});

describe("insertSavedReply", () => {
  it("puts the reply in an empty box as it is", () => {
    expect(insertSavedReply("", "  Thanks for writing!  ")).toEqual({ ok: true, text: "Thanks for writing!" });
  });
  it("adds to what is already typed, on a new paragraph", () => {
    expect(insertSavedReply("Hi Asha,", "Your order shipped today.")).toEqual({ ok: true, text: "Hi Asha,\n\nYour order shipped today." });
  });
  it("★refuses rather than cutting a reply short when the result would pass the WhatsApp limit", () => {
    expect(insertSavedReply("x".repeat(REPLY_TEXT_MAX - 5), "0123456789")).toEqual({ ok: false });
    expect(insertSavedReply("", "y".repeat(REPLY_TEXT_MAX))).toMatchObject({ ok: true });
    expect(insertSavedReply("", "y".repeat(REPLY_TEXT_MAX + 1))).toEqual({ ok: false });
  });
  it("an empty reply is not inserted", () => {
    expect(insertSavedReply("Hi", "   ")).toEqual({ ok: false });
  });
});

describe("one idempotency key per compose attempt", () => {
  let n = 0;
  const mint = () => `key-${++n}-abcdef`;
  const sig = replySignature({ kind: "text", text: "Your order ships today" });
  it("the first send mints a key", () => {
    const a = attemptFor(null, sig, mint);
    expect(a.sig).toBe(sig);
    expect(a.unknown).toBe(false);
    expect(a.key).toMatch(/^key-/);
  });
  it("a retry of the same words keeps the key", () => {
    const a = attemptFor(null, sig, mint);
    expect(attemptFor(a, sig, mint)).toBe(a);
  });
  it("new words get a new key", () => {
    const a = attemptFor(null, sig, mint);
    const b = attemptFor(a, replySignature({ kind: "text", text: "Ships tomorrow" }), mint);
    expect(b.key).not.toBe(a.key);
  });
  it("a key the api called unknown is never reused", () => {
    const a = { ...attemptFor(null, sig, mint), unknown: true };
    expect(attemptFor(a, sig, mint).key).not.toBe(a.key);
  });
  it("a send after an unknown outcome needs a confirm, whatever the words", () => {
    expect(needsResendConfirm({ sig, key: "k-12345678", unknown: true })).toBe(true);
  });
  it("a known attempt needs no confirm", () => {
    expect(needsResendConfirm({ sig, key: "k-12345678", unknown: false })).toBe(false);
  });
  it("a first send needs no confirm", () => {
    expect(needsResendConfirm(null)).toBe(false);
  });
  it("an edit keeps an unknown outcome's warning", () => {
    const err = replyErrorCopy(apiErr("REPLY_OUTCOME_UNKNOWN", 409));
    expect(errorAfterEdit(err, { sig, key: "k-12345678", unknown: true })).toBe(err);
  });
  it("an edit clears any other warning", () => {
    const err = replyErrorCopy(apiErr("TEMPLATE_PARAMS", 400));
    expect(errorAfterEdit(err, { sig, key: "k-12345678", unknown: false })).toBeNull();
  });
  it("a key is minted without a secure-context randomUUID", () => {
    const k = mintIdempotencyKey({});
    expect(k).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(mintIdempotencyKey({})).not.toBe(k);
  });
  it("a key uses randomUUID where there is one", () => {
    expect(mintIdempotencyKey({ randomUUID: () => "11111111-2222-3333-4444-555555555555" })).toBe(
      "inbox-11111111-2222-3333-4444-555555555555",
    );
  });
  it("edge whitespace does not make new words", () => {
    expect(replySignature({ kind: "text", text: " hi \n" })).toBe(replySignature({ kind: "text", text: "hi" }));
  });
  it("a template id is the same in either case", () => {
    expect(replySignature({ kind: "template", templateId: "ABCDEF0123456789abcdef01" })).toBe(
      replySignature({ kind: "template", templateId: "abcdef0123456789abcdef01" }),
    );
  });
  it("different template values are different words", () => {
    const t = "abcdef0123456789abcdef01";
    expect(replySignature({ kind: "template", templateId: t, params: { body: ["a"] } })).not.toBe(
      replySignature({ kind: "template", templateId: t, params: { body: ["b"] } }),
    );
  });
  it("a text send goes out trimmed with its key", () => {
    expect(replyRequest("whatsapp:1:91 98", { kind: "text", text: "  hi there \n" }, "key-12345678")).toEqual({
      path: "/v1/meta/whatsapp/conversations/whatsapp%3A1%3A91%2098/reply",
      body: { text: "hi there", idempotencyKey: "key-12345678" },
    });
  });
  it("a template send carries its values and key", () => {
    expect(
      replyRequest("t", { kind: "template", templateId: "a".repeat(24), params: { body: ["Asha"] } }, "key-12345678"),
    ).toEqual({
      path: "/v1/meta/whatsapp/conversations/t/reply-template",
      body: { templateId: "a".repeat(24), params: { body: ["Asha"] }, idempotencyKey: "key-12345678" },
    });
  });
  it("a template with no values sends no params", () => {
    expect(replyRequest("t", { kind: "template", templateId: "a".repeat(24) }, "key-12345678").body).toEqual({
      templateId: "a".repeat(24),
      idempotencyKey: "key-12345678",
    });
  });
  it("the button sends after an unknown outcome", () => {
    expect(maySend({ problem: null, pending: false, confirm: true, via: "button" })).toBe(true);
  });
  it("the keyboard does not confirm a resend after an unknown outcome", () => {
    expect(maySend({ problem: null, pending: false, confirm: true, via: "keyboard" })).toBe(false);
  });
  it("the keyboard sends an ordinary reply", () => {
    expect(maySend({ problem: null, pending: false, confirm: false, via: "keyboard" })).toBe(true);
  });
  it("nothing sends while a send is in flight", () => {
    expect(maySend({ problem: null, pending: true, confirm: false, via: "button" })).toBe(false);
  });
  it("nothing sends with a problem", () => {
    expect(maySend({ problem: "Write a reply first.", pending: false, confirm: false, via: "button" })).toBe(false);
  });
  it("a minted key passes the api's key rule and is fresh each time", () => {
    const k = mintIdempotencyKey();
    expect(k).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(mintIdempotencyKey()).not.toBe(k);
  });
});

const apiErr = (code: string, status: number, message = "Request failed", details?: unknown) =>
  new ApiError(code, message, status, undefined, details);

describe("a 5xx that carries the api's own answer (SA-12)", () => {
  it("REPLY_OUTCOME_UNKNOWN on a 502 still says it cannot tell, and still marks the attempt", () => {
    for (const status of [500, 502, 503]) {
      const c = replyErrorCopy(apiErr("REPLY_OUTCOME_UNKNOWN", status));
      expect(c.attempt).toBe("unknown");
      expect(`${c.title} ${c.detail}`).not.toMatch(/is safe|fail|try again/i);
      expect(c.detail).toMatch(/twice/);
    }
  });
  it("REPLY_IN_PROGRESS on a 503 says it is still being handled, not that the connection was lost", () => {
    const c = replyErrorCopy(apiErr("REPLY_IN_PROGRESS", 503));
    expect(c.title).toMatch(/still being handled/);
  });
  it("a bare 5xx is still the cannot-tell-yet answer, and a lost connection too", () => {
    expect(replyErrorCopy(apiErr("INTERNAL", 500)).title).toMatch(/lost touch/);
    expect(replyErrorCopy(new Error("offline")).title).toMatch(/lost touch/);
  });
});

describe("handing back with words in the box", () => {
  it("only a draft with something in it, or one being sent, is at risk", () => {
    expect(draftAtRisk({ text: "Hello" })).toBe(true);
    expect(draftAtRisk({ text: "   " })).toBe(false);
    expect(draftAtRisk({ text: "\t\n" })).toBe(false);
    expect(draftAtRisk({ text: "", pending: true })).toBe(true);
    expect(draftAtRisk(null)).toBe(false);
    expect(draftAtRisk(undefined)).toBe(false);
  });
});

describe("the toast names the channel the reply went out on", () => {
  it("never says WhatsApp for Messenger, Instagram, X or a website chat", () => {
    expect(sentToast("whatsapp")).toBe("Sent to the shopper on WhatsApp.");
    expect(sentToast("messenger")).toBe("Sent to the shopper on Messenger.");
    expect(sentToast("instagram")).toBe("Sent to the shopper on Instagram.");
    expect(sentToast("x")).toBe("Sent to the shopper on X.");
    expect(sentToast("storefront")).toBe("Reply saved to the chat.");
  });
});

describe("replyErrorCopy", () => {
  it("an unknown outcome never says failed or try again, and warns of a second copy", () => {
    const c = replyErrorCopy(apiErr("REPLY_OUTCOME_UNKNOWN", 409));
    expect(`${c.title} ${c.detail}`).not.toMatch(/fail|try again/i);
    expect(c.title).toMatch(/can't tell whether/);
    expect(c.detail).toMatch(/shopper's chat/);
    expect(c.detail).toMatch(/twice/);
  });
  it("an unknown outcome marks the attempt unknown", () => {
    expect(replyErrorCopy(apiErr("REPLY_OUTCOME_UNKNOWN", 409)).attempt).toBe("unknown");
  });
  it("only an unknown outcome marks the attempt", () => {
    for (const code of [
      "OUTSIDE_24H", "REPLY_IN_PROGRESS", "STATUS_CHANGED", "WHATSAPP_UNAVAILABLE", "TEMPLATE_NOT_APPROVED",
      "MARKETING_NOT_ALLOWED", "NOT_FOUND", "TEMPLATE_NOT_FOUND", "TEMPLATE_UNSUPPORTED", "TEMPLATE_PARAMS",
      "VALIDATION_ERROR", "FORBIDDEN",
    ]) {
      expect(replyErrorCopy(apiErr(code, 409)).attempt, code).toBe("keep");
    }
  });
  it("a send failure shows the api's sentence and asks for a check before a resend", () => {
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "The connection to WhatsApp failed while sending, so this reply may or may not have arrived."));
    expect(c.title).toBe("This reply may not have been sent");
    expect(c.detail).toMatch(/may or may not have arrived/);
    expect(c.detail).toMatch(/Check this conversation before sending it again/);
    expect(c.detail).not.toMatch(/safe|Nothing was sent/);
  });
  it("a send failure marks the attempt unknown", () => {
    expect(replyErrorCopy(apiErr("SEND_FAILED", 502)).attempt).toBe("unknown");
  });
  it("[SF01] a refused send says nothing was sent, in the api's reason", () => {
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "(#131008) Required parameter is missing", { outcome: "not_sent" }));
    expect(c.title).toBe("WhatsApp didn't accept this reply");
    expect(c.detail).toBe("(#131008) Required parameter is missing. Nothing was sent.");
  });
  it("[SF02] a refused send drops the key and skips the confirm", () => {
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "Bad value", { outcome: "not_sent" }));
    expect(c.attempt).toBe("fresh");
    const sent: Attempt = { sig: "s", key: "inbox-k1", unknown: false };
    const after = attemptAfterError(sent, c);
    expect(after).toBeNull();
    expect(needsResendConfirm(after)).toBe(false);
    expect(attemptFor(after, "s", () => "inbox-k2").key).toBe("inbox-k2");
  });
  it("[SF19] a refused template re-reads the template list, a refused text does not", () => {
    const e = apiErr("SEND_FAILED", 502, "Template paused", { outcome: "not_sent" });
    expect(replyErrorCopy(e, "template").refetchTemplates).toBe(true);
    expect(replyErrorCopy(e, "text").refetchTemplates).toBe(false);
  });
  it("[SF21] other refusals still keep the key, and an unknown one marks it", () => {
    const sent: Attempt = { sig: "s", key: "inbox-k1", unknown: false };
    expect(attemptAfterError(sent, { attempt: "keep" })).toEqual(sent);
    expect(attemptAfterError(sent, { attempt: "unknown" })).toEqual({ ...sent, unknown: true });
  });
  it("[SF23] a confirmed resend that WhatsApp refused still asks before the next send", () => {
    const earlier: Attempt = { sig: "s", key: "inbox-k0", unknown: true };
    const resent: Attempt = { sig: "s", key: "inbox-k1", unknown: false };
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "Bad value", { outcome: "not_sent" }));
    const after = attemptAfterError(resent, c, earlier);
    expect(needsResendConfirm(after)).toBe(true);
    expect(attemptFor(after, "s", () => "inbox-k2").key).toBe("inbox-k2");
  });
  it("[SF24] a refused send after a settled one drops the key with no confirm", () => {
    const earlier: Attempt = { sig: "s", key: "inbox-k0", unknown: false };
    const resent: Attempt = { sig: "s", key: "inbox-k0", unknown: false };
    expect(attemptAfterError(resent, { attempt: "fresh" }, earlier)).toBeNull();
  });
  it("[SF25] a reason ending in a colon, semicolon or dash ends in one full stop", () => {
    for (const [said, want] of [
      ["(#100) Invalid parameter:", "(#100) Invalid parameter."],
      ["Value refused;", "Value refused."],
      ["Value refused —", "Value refused."],
    ]) {
      expect(replyErrorCopy(apiErr("SEND_FAILED", 502, said, { outcome: "not_sent" })).detail, said).toBe(`${want} Nothing was sent.`);
    }
  });
  it("[SF26] a reason that only mentions sending again still gets the check advice", () => {
    expect(replyErrorCopy(apiErr("SEND_FAILED", 502, "Rate limited: wait a minute before sending it again.")).detail).toBe(
      "Rate limited: wait a minute before sending it again. Check this conversation before sending it again.",
    );
  });
  it("[SF03] a refused send with no reason says WhatsApp did not accept it", () => {
    expect(replyErrorCopy(apiErr("SEND_FAILED", 502, "Request failed", { outcome: "not_sent" })).detail).toBe(
      "WhatsApp did not accept the message. Nothing was sent.",
    );
  });
  it("[SF04] a reason that already ends its sentence gets no second full stop", () => {
    expect(replyErrorCopy(apiErr("SEND_FAILED", 502, "Bad value!", { outcome: "not_sent" })).detail).toBe(
      "Bad value! Nothing was sent.",
    );
  });
  it("[SF18] a stop inside a closing quote or bracket, or an ellipsis, gets no second full stop", () => {
    for (const said of ['Invalid value ("Hello.")', "Invalid value “Hello.”", "It was refused…", "Bad value (twice.)"]) {
      expect(replyErrorCopy(apiErr("SEND_FAILED", 502, said, { outcome: "not_sent" })).detail, said).toBe(`${said} Nothing was sent.`);
    }
  });
  it("[SF05] a send failure the api calls unknown stays unknown, in the api's words once", () => {
    // The api's own sentence, verbatim (api#1530 whatsapp-conversations.ts).
    const said =
      "The connection to WhatsApp failed while sending, so this reply may or may not have arrived. Check the conversation before sending it again.";
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, said, { outcome: "unknown" }));
    expect(c.attempt).toBe("unknown");
    expect(c.title).toBe("This reply may not have been sent");
    expect(c.detail).toBe(said);
  });
  it("[SF06] a send failure with no details stays unknown", () => {
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "WhatsApp did not accept the message"));
    expect(c.attempt).toBe("unknown");
    expect(c.detail).not.toMatch(/Nothing was sent/);
  });
  it("[SF07] only the exact not_sent outcome is certain", () => {
    for (const details of [null, "not_sent", { outcome: "NOT_SENT" }, { outcome: ["not_sent"] }, { result: "not_sent" }, []]) {
      expect(sendFailedOutcome(details), JSON.stringify(details)).toBe("unknown");
      expect(replyErrorCopy(apiErr("SEND_FAILED", 502, "x", details)).attempt, JSON.stringify(details)).toBe("unknown");
    }
    expect(sendFailedOutcome({ outcome: "not_sent", extra: 1 })).toBe("not_sent");
  });
  it("[SF08] an unknown send failure's open reason is closed with a full stop", () => {
    expect(replyErrorCopy(apiErr("SEND_FAILED", 502, "Graph timed out")).detail).toBe(
      "Graph timed out. Check this conversation before sending it again.",
    );
  });
  it("[SF09] an unknown send failure with no reason does not say WhatsApp refused it", () => {
    const c = replyErrorCopy(apiErr("SEND_FAILED", 502, "Request failed", { outcome: "unknown" }));
    expect(c.detail).toBe("WhatsApp didn't confirm the message. Check this conversation before sending it again.");
  });
  it("a lost connection is an unknown that is safe to resend under the same key", () => {
    const c = replyErrorCopy(new TypeError("Failed to fetch"));
    expect(c.title).toBe("We lost touch before WhatsApp answered");
    expect(c.detail).toMatch(/will not go out twice/);
    expect(c.attempt).toBe("keep");
  });
  it("a non-JSON answer below 500 is a lost connection", () => {
    expect(replyErrorCopy(apiErr("PARSE_ERROR", 200)).title).toBe("We lost touch before WhatsApp answered");
  });
  it("a server error is a lost connection", () => {
    expect(replyErrorCopy(apiErr("INTERNAL_ERROR", 500)).title).toBe("We lost touch before WhatsApp answered");
  });
  it("a reply in progress says it will not go out twice and does not say nothing was sent", () => {
    const c = replyErrorCopy(apiErr("REPLY_IN_PROGRESS", 409));
    expect(c.title).toBe("This reply is still being handled");
    expect(c.detail).toMatch(/will not go out twice/);
    expect(c.detail).not.toMatch(/Nothing was sent/);
  });
  it("a closed window says templates only and nothing was sent", () => {
    const c = replyErrorCopy(apiErr("OUTSIDE_24H", 409));
    expect(c.title).toBe("The 24-hour window has closed");
    expect(c.detail).toMatch(/approved template/);
    expect(c.detail).toMatch(/Nothing was sent/);
  });
  it("a lost takeover race keeps the api's sentence", () => {
    const c = replyErrorCopy(apiErr("STATUS_CHANGED", 409, "Someone on your team took this conversation over a moment ago, so it is still with them."));
    expect(c.detail).toMatch(/still with them/);
  });
  it("an unavailable WhatsApp keeps the api's reason", () => {
    expect(replyErrorCopy(apiErr("WHATSAPP_UNAVAILABLE", 409, "WhatsApp Business is disabled.")).detail).toMatch(/is disabled/);
  });
  it("a marketing refusal points at a utility template", () => {
    expect(replyErrorCopy(apiErr("MARKETING_NOT_ALLOWED", 409)).detail).toMatch(/utility template can/);
  });
  it("a marketing refusal allows for Meta's re-categorisation of a utility template", () => {
    expect(replyErrorCopy(apiErr("MARKETING_NOT_ALLOWED", 409)).detail).toMatch(/Meta re-categorised it/);
  });
  it("an OUTSIDE_24H refusal closes this window in the browser", () => {
    expect(replyErrorCopy(apiErr("OUTSIDE_24H", 409)).closesWindow).toBe(true);
  });
  it("only a closed window from the api closes this browser's window", () => {
    for (const code of ["REPLY_OUTCOME_UNKNOWN", "SEND_FAILED", "STATUS_CHANGED", "TEMPLATE_PARAMS", "VALIDATION_ERROR"]) {
      expect(replyErrorCopy(apiErr(code, 409)).closesWindow, code).toBe(false);
    }
  });
  it("a template validation error names the values, not the text length", () => {
    const c = replyErrorCopy(apiErr("VALIDATION_ERROR", 400), "template");
    expect(c.detail).toMatch(/template value/);
    expect(c.detail).not.toMatch(/4,096/);
  });
  it("a text validation error names the text length", () => {
    expect(replyErrorCopy(apiErr("VALIDATION_ERROR", 400), "text").detail).toMatch(/4,096 characters/);
  });
  it("a stale template list is re-read on not approved", () => {
    expect(replyErrorCopy(apiErr("TEMPLATE_NOT_APPROVED", 409)).refetchTemplates).toBe(true);
  });
  it("a stale template list is re-read on not found", () => {
    expect(replyErrorCopy(apiErr("TEMPLATE_NOT_FOUND", 404)).refetchTemplates).toBe(true);
  });
  it("a viewer is told the role it needs", () => {
    expect(replyErrorCopy(apiErr("FORBIDDEN", 403)).detail).toMatch(/Editor access/);
  });
  it("every documented code has its own sentence", () => {
    const fallback = replyErrorCopy(apiErr("SOMETHING_ELSE", 400)).title;
    for (const [code, status] of [
      ["OUTSIDE_24H", 409], ["REPLY_IN_PROGRESS", 409], ["REPLY_OUTCOME_UNKNOWN", 409], ["STATUS_CHANGED", 409],
      ["WHATSAPP_UNAVAILABLE", 409], ["TEMPLATE_NOT_APPROVED", 409], ["MARKETING_NOT_ALLOWED", 409],
      ["NOT_FOUND", 404], ["TEMPLATE_NOT_FOUND", 404], ["TEMPLATE_UNSUPPORTED", 400], ["TEMPLATE_PARAMS", 400],
      ["VALIDATION_ERROR", 400], ["SEND_FAILED", 502], ["FORBIDDEN", 403],
    ] as const) {
      expect(replyErrorCopy(apiErr(code, status)).title, code).not.toBe(fallback);
    }
  });
  it("a refusal with no documented code does not claim nothing was sent", () => {
    const c = replyErrorCopy(apiErr("UNAUTHORIZED", 401, "Session expired"));
    expect(c.title).toBe("We couldn't confirm this reply");
    expect(c.detail).toMatch(/^Session expired /);
    expect(c.detail).toMatch(/will not go out twice/);
    expect(c.detail).not.toMatch(/Nothing was sent/);
    expect(c.attempt).toBe("keep");
  });
});

describe("replySuccessNote", () => {
  it("a repeat says it was not sent again", () => {
    expect(replySuccessNote({ threadId: "t", duplicate: true, sentAt: null })).toMatch(/not sent again/);
  });
  it("a send the thread did not record says it reached the shopper and may not show here, never that it is slow", () => {
    const note = replySuccessNote({
      threadId: "t", duplicate: false, status: "escalated", escalated: false, sentAt: "x", recorded: false,
      message: { role: "merchant", source: "inbox", content: "hi", timestamp: "x" },
    });
    expect(note).toMatch(/^Sent to the shopper, but we could not save it in this conversation/);
    expect(note).toMatch(/may not show here/);
    expect(note).toMatch(/Don’t send it again/);
    expect(note).not.toMatch(/moment|soon|appear/i);
  });
  it("a website chat has no carrier: its reply is saved, never sent", () => {
    const plain = { threadId: "t", duplicate: false as const, status: "escalated" as const, escalated: false, sentAt: "x", message: { role: "merchant" as const, source: "inbox" as const, content: "hi", timestamp: "x" } };
    expect(replySuccessNote({ threadId: "t", duplicate: true, sentAt: null }, "storefront")).toBe("This reply was already saved to the chat, so it was not added again.");
    expect(replySuccessNote({ ...plain, recorded: false }, "storefront")).not.toMatch(/sent/i);
    expect(replySuccessNote({ ...plain, recorded: true }, "storefront")).toBeNull();
  });
  it("a plain send needs no note", () => {
    expect(
      replySuccessNote({
        threadId: "t", duplicate: false, status: "escalated", escalated: false, sentAt: "x", recorded: true,
        message: { role: "merchant", source: "inbox", content: "hi", timestamp: "x" },
      }),
    ).toBeNull();
  });
});

const tpl = (over: Partial<StudioTemplate> & { components?: StudioTemplate["components"] }): StudioTemplate => ({
  _id: "abcdef0123456789abcdef01",
  name: "order_update",
  language: "en",
  category: "UTILITY",
  status: "approved",
  components: { body: { text: "Hi {{1}}, order {{2}} is on its way." } },
  ...over,
});

describe("templates", () => {
  it("counts positional values in the body", () => {
    expect(inboxTemplatePlan(tpl({}))).toEqual({ ok: true, headerCount: 0, bodyCount: 2 });
  });
  it("counts positional values in a text header", () => {
    expect(inboxTemplatePlan(tpl({ components: { header: { format: "TEXT", text: "Hi {{1}}" }, body: { text: "Thanks" } } }))).toEqual({
      ok: true,
      headerCount: 1,
      bodyCount: 0,
    });
  });
  it("refuses a verification-code template", () => {
    expect(inboxTemplatePlan(tpl({ category: "AUTHENTICATION" })).ok).toBe(false);
  });
  it("refuses a media header", () => {
    expect(inboxTemplatePlan(tpl({ components: { header: { format: "IMAGE" }, body: { text: "x" } } })).ok).toBe(false);
  });
  it("refuses a personalised link button", () => {
    expect(inboxTemplatePlan(tpl({ components: { body: { text: "x" }, buttons: [{ type: "URL", url: "https://x.test/{{1}}" }] } })).ok).toBe(false);
  });
  it("accepts a static link button", () => {
    expect(inboxTemplatePlan(tpl({ components: { body: { text: "x" }, buttons: [{ type: "URL", url: "https://x.test/a" }] } })).ok).toBe(true);
  });
  it("refuses a named value", () => {
    expect(inboxTemplatePlan(tpl({ components: { body: { text: "Hi {{name}}" } } })).ok).toBe(false);
  });
  it("refuses a gapped value", () => {
    expect(inboxTemplatePlan(tpl({ components: { body: { text: "Hi {{1}} and {{3}}" } } })).ok).toBe(false);
  });
  it("refuses a template with no body", () => {
    expect(inboxTemplatePlan(tpl({ components: {} as StudioTemplate["components"] })).ok).toBe(false);
  });
  it("refuses more header values than the api takes", () => {
    const h = Array.from({ length: 11 }, (_, i) => `{{${i + 1}}}`).join(" ");
    expect(inboxTemplatePlan(tpl({ components: { header: { format: "TEXT", text: h }, body: { text: "x" } } })).ok).toBe(false);
  });
  it("refuses more body values than the api takes", () => {
    const b = Array.from({ length: 21 }, (_, i) => `{{${i + 1}}}`).join(" ");
    expect(inboxTemplatePlan(tpl({ components: { body: { text: b } } })).ok).toBe(false);
  });
  it("accepts the most body values the api takes", () => {
    const b = Array.from({ length: 20 }, (_, i) => `{{${i + 1}}}`).join(" ");
    expect(inboxTemplatePlan(tpl({ components: { body: { text: b } } }))).toEqual({ ok: true, headerCount: 0, bodyCount: 20 });
  });
  it("accepts the most header values the api takes", () => {
    const h = Array.from({ length: 10 }, (_, i) => `{{${i + 1}}}`).join(" ");
    expect(inboxTemplatePlan(tpl({ components: { header: { format: "TEXT", text: h }, body: { text: "x" } } })).ok).toBe(true);
  });
  it("a list at the api's cap may be missing older templates", () => {
    expect(templateListTruncated(Array.from({ length: 200 }, () => tpl({})))).toBe(true);
  });
  it("a list under the api's cap is complete", () => {
    expect(templateListTruncated(Array.from({ length: 199 }, () => tpl({})))).toBe(false);
  });
  it("a template with no values has no params", () => {
    expect(templatePayload("a".repeat(24), [], [])).toEqual({ kind: "template", templateId: "a".repeat(24) });
  });
  it("lists only approved templates and counts the approved ones it cannot send", () => {
    const r = pickableTemplates([
      tpl({ _id: "a".repeat(24) }),
      tpl({ _id: "b".repeat(24), status: "submitted" }),
      tpl({ _id: "c".repeat(24), category: "AUTHENTICATION" }),
      tpl({ _id: "d".repeat(24), status: "rejected", category: "AUTHENTICATION" }),
    ]);
    expect(r.sendable.map((s) => s.template._id)).toEqual(["a".repeat(24)]);
    expect(r.unsendable).toBe(1);
  });
  it("previews the copy with values filled and the footer", () => {
    const t = tpl({ components: { header: { format: "TEXT", text: "Order {{1}}" }, body: { text: "Hi {{1}}" }, footer: { text: "Shop" } } });
    expect(templatePreview(t, ["42"], ["Asha"])).toBe("Order 42\n\nHi Asha\n\nShop");
  });
  it("previews an unfilled value as its placeholder", () => {
    expect(templatePreview(tpl({}), [], ["Asha"])).toBe("Hi Asha, order {{2}} is on its way.");
  });
  it("a filled template at the api's length is sendable", () => expect(templateContentProblem("x".repeat(4096))).toBeNull());
  it("a filled template over the api's length is not sendable", () => {
    expect(templateContentProblem("x".repeat(4097))).toMatch(/4,097 characters; the most is 4,096/);
  });
  it("a blank value is not sendable", () => expect(templateValueProblem(" ")).toBe("Fill this in."));
  it("a value with a tab is not sendable", () => expect(templateValueProblem("a\tb")).toMatch(/tab/));
  it("a value with a line break is not sendable", () => expect(templateValueProblem("a\nb")).toMatch(/line break/));
  it("a value at the limit is sendable", () => expect(templateValueProblem("x".repeat(1024))).toBeNull());
  it("a value with five spaces in a row is not sendable", () => expect(templateValueProblem("Order     1")).toMatch(/four spaces/));
  it("a value with four spaces in a row is sendable", () => expect(templateValueProblem("Order    1")).toBeNull());
  it("a value over the limit is not sendable", () => expect(templateValueProblem("x".repeat(1025))).toMatch(/At most/));
});

describe("textProblem", () => {
  it("blank text cannot be sent", () => expect(textProblem("  \n ")).toBe("Write a reply first."));
  it("text at the limit can be sent", () => expect(textProblem("x".repeat(4096))).toBeNull());
  it("text over the limit cannot be sent", () => expect(textProblem("x".repeat(4097))).toMatch(/At most/));
  it("edge whitespace does not count toward the limit", () => expect(textProblem(` ${"x".repeat(4096)} `)).toBeNull());
});

describe("polling and resume", () => {
  it("an escalated thread is polled every five seconds", () => expect(threadPollInterval("escalated")).toBe(5000));
  it("an active open thread is re-read at the list's thirty seconds", () => expect(threadPollInterval("active")).toBe(30000));
  it("a resolved open thread is re-read at the list's thirty seconds", () => expect(threadPollInterval("resolved")).toBe(30000));
  it("an unloaded thread is not polled here", () => expect(threadPollInterval(undefined)).toBe(false));
  it("resume carries the rendered status version when the read has one", () => {
    expect(resumeBody({ statusVersion: 7 })).toEqual({ statusVersion: 7 });
  });
  it("resume carries a status version of zero", () => {
    expect(resumeBody({ statusVersion: 0 })).toEqual({ statusVersion: 0 });
  });
  it("resume sends no body when the read has no status version", () => {
    expect(resumeBody({})).toBeUndefined();
  });
  it("resume sends no body for a status version that is not a whole number", () => {
    expect(resumeBody({ statusVersion: "7" })).toBeUndefined();
  });
  it("[SF10] a stale resume shows the api's own sentence", () => {
    // The api's stale-view sentence, verbatim (api#1530 conflictMessageFor).
    const msg =
      "This conversation was taken over after you last loaded it, so it is still with a team member. Refresh it to see the latest.";
    expect(statusErrorMessage(apiErr("STATUS_CHANGED", 409, msg, { status: "escalated", statusVersion: 4 }), "hand back")).toBe(msg);
  });
  it("[SF11] a stale resume with no sentence says the conversation changed", () => {
    expect(statusErrorMessage(apiErr("STATUS_CHANGED", 409), "hand back")).toBe(
      "This conversation changed after you last loaded it, so it was left as it is. Check where it stands before trying again.",
    );
  });
  it("[SF12] any other resume refusal shows its own message", () => {
    expect(statusErrorMessage(apiErr("FORBIDDEN", 403, "Editor access needed"), "hand back")).toBe("Editor access needed");
  });
  it("[SF20] a refusal with the api client's placeholder names the action that failed", () => {
    expect(statusErrorMessage(apiErr("NOT_FOUND", 404), "hand back")).toBe("Couldn't hand back");
    expect(statusErrorMessage(apiErr("NOT_FOUND", 404), "take over")).toBe("Couldn't take over");
  });
  it("[SF13] a resume with no readable answer says it could not confirm the hand-back", () => {
    const said = "We couldn't confirm whether the hand-back went through. Check this conversation's status before trying again.";
    expect(statusErrorMessage(new TypeError("Failed to fetch"), "hand back")).toBe(said);
    expect(statusErrorMessage(apiErr("PARSE_ERROR", 502), "hand back")).toBe(said);
    expect(statusErrorMessage("nope", "hand back")).toBe(said);
  });
  it("[SF22] a take over with no readable answer says it could not confirm the take-over", () => {
    expect(statusErrorMessage(new TypeError("Failed to fetch"), "take over")).toBe(
      "We couldn't confirm whether the take-over went through. Check this conversation's status before trying again.",
    );
  });
});

describe("the composer's memory", () => {
  it("a write with nothing subscribed is kept for the next reader", () => {
    const store = createComposerStore();
    store.update("t1", { text: "draft", pending: true });
    store.update("t1", (cur) => ({ pending: false, note: cur.text }));
    expect(store.get("t1")).toMatchObject({ text: "draft", pending: false, note: "draft" });
  });
  it("a subscriber hears each write", () => {
    const store = createComposerStore();
    let heard = 0;
    store.subscribe(() => heard++);
    store.update("t1", { text: "a" });
    store.update("t2", { text: "b" });
    expect(heard).toBe(2);
  });
  it("an unsubscribed listener hears nothing", () => {
    const store = createComposerStore();
    let heard = 0;
    const off = store.subscribe(() => heard++);
    off();
    store.update("t1", { text: "a" });
    expect(heard).toBe(0);
  });
  it("threads are kept apart", () => {
    const store = createComposerStore();
    store.update("t1", { text: "for Asha" });
    expect(store.get("t2").text).toBe("");
  });
  it("an untouched thread reads the same empty memory each time", () => {
    const store = createComposerStore();
    expect(store.get("t9")).toBe(store.get("t9"));
  });
  it("a success clears the box that still holds the sent words", () => {
    const sig = replySignature({ kind: "text", text: "Ships today" });
    expect(clearAfterSend({ ...EMPTY_MEMORY, text: "Ships today " }, sig)).toEqual({ text: "" });
  });
  it("a follow-up typed during the send is kept", () => {
    const sig = replySignature({ kind: "text", text: "Ships today" });
    expect(clearAfterSend({ ...EMPTY_MEMORY, text: "Ships today. Also" }, sig)).toEqual({});
  });
  it("a sent template clears its picker", () => {
    const id = "a".repeat(24);
    const sig = replySignature(templatePayload(id, [], ["Asha"]));
    expect(clearAfterSend({ ...EMPTY_MEMORY, templateId: id, body: ["Asha"] }, sig)).toEqual({ templateId: null, header: [], body: [] });
  });
  it("a template changed during the send is kept", () => {
    const id = "a".repeat(24);
    const sig = replySignature(templatePayload(id, [], ["Asha"]));
    expect(clearAfterSend({ ...EMPTY_MEMORY, templateId: id, body: ["Ravi"] }, sig)).toEqual({});
  });
});

describe("handOverNoteText", () => {
  const note = (text: string) => ({ text, at: "2026-12-15T10:00:00.000Z" });
  it("is the note while the chat is with the team", () => {
    expect(handOverNoteText({ status: "escalated", handOverNote: note("Wants a refund for order 1042.") })).toBe("Wants a refund for order 1042.");
  });
  it("is null when the assistant has the chat, when it is done, and when there is no note", () => {
    expect(handOverNoteText({ status: "active", handOverNote: note("x") })).toBeNull();
    expect(handOverNoteText({ status: "resolved", handOverNote: note("x") })).toBeNull();
    expect(handOverNoteText({ status: "escalated", handOverNote: null })).toBeNull();
    expect(handOverNoteText({ status: "escalated" })).toBeNull();
    expect(handOverNoteText({ status: "escalated", handOverNote: note("  ") })).toBeNull();
    expect(handOverNoteText(undefined)).toBeNull();
  });
  it("is never cut: the api's longest note keeps its end", () => {
    const long = `${"a".repeat(480)} order 1042`;
    expect(handOverNoteText({ status: "escalated", handOverNote: note(long) })).toBe(long);
  });
});
