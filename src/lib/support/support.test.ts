import { describe, expect, it, beforeEach, vi } from "vitest";
import { cleanRaiseRequest } from "@/lib/dashboard-events";
import { clearFailedRequests, lastFailedRequest, recordFailedRequest } from "@/lib/last-error";
import { contextFromPath } from "@/hooks/use-feedback-context";
import { applyRemoved, checkFile, clearDraft, draftScope, loadDraft, maskEmail, resolveLastError, saveDraft, browserLabel, lastErrorLine, type ContextRow } from "./raise";
import { staffRedirect, ticketsRedirect } from "./redirects";
import { doneBlocker, dueLine, safePageUrl, staffThread, waitCell } from "./staff-view";
import { hasRaisedByMe, parseMerchantTab, parseStaffTab, reopenWindow, replyLine, visibleThread, waitingBannerText } from "./view";
import { doneWords, kindAndArea, statusWords, ticketLabel, titleOf, urgencyWords, waitingWords } from "./words";

describe("words", () => {
  it("the four statuses read the same on both sides, except Waiting", () => {
    expect(statusWords("new").label).toBe("New");
    expect(statusWords("working").label).toBe("Working on it");
    expect(statusWords("waiting").label).toBe("Waiting on you");
    expect(statusWords("waiting", "staff").label).toBe("Waiting on customer");
    expect(doneWords("not_planned")).toBe("Done · Not planned");
    expect(doneWords("duplicate")).toBe("Done · Same as another ticket");
  });
  it("an unknown status shows its own words, never a blank pill", () => {
    expect(statusWords("on_hold").label).toBe("on hold");
  });
  it("kind and area are one line of text", () => {
    expect(kindAndArea("bug", "Commerce › Stock")).toBe("Problem · Commerce › Stock");
    expect(kindAndArea("feature")).toBe("Improvement");
  });
  it("a title falls back to the first line of what they wrote", () => {
    expect(titleOf({ description: "\n  Grey boxes on Stock\nmore" })).toBe("Grey boxes on Stock");
    expect(titleOf({ title: "Own title", description: "x" })).toBe("Own title");
  });
  it("labels", () => {
    expect(ticketLabel("0412")).toBe("#0412");
    expect(ticketLabel("#0412")).toBe("#0412");
    expect(urgencyWords("urgent")).toEqual({ label: "Urgent", tone: "crit" });
    expect(waitingWords(35 * 60_000)).toBe("35 min");
    expect(waitingWords(3 * 3_600_000)).toBe("3 h");
    expect(waitingWords(3 * 86_400_000)).toBe("3 days");
  });
});

describe("files", () => {
  const png = { name: "a.png", type: "image/png", size: 240_000 };
  it("takes pictures and videos within the limits", () => {
    expect(checkFile(png, 0).ok).toBe(true);
    expect(checkFile({ name: "v.mp4", type: "video/mp4", size: 50 * 1024 * 1024 }, 0, 90).ok).toBe(true);
  });
  it("refuses a sixth file, a wrong type, a big picture, a big video and a long video, each with its reason", () => {
    expect(checkFile(png, 5).reason).toMatch(/up to 5/);
    expect(checkFile({ name: "a.pdf", type: "application/pdf", size: 10 }, 0).reason).toMatch(/PNG, JPEG or WebP/);
    expect(checkFile({ ...png, size: 11 * 1024 * 1024 }, 0).reason).toMatch(/10 MB/);
    expect(checkFile({ name: "v.mp4", type: "video/mp4", size: 101 * 1024 * 1024 }, 0).reason).toMatch(/100 MB/);
    expect(checkFile({ name: "v.mp4", type: "video/mp4", size: 1000 }, 0, 121).reason).toMatch(/2 minutes/);
  });
});

describe("what is sent with a ticket", () => {
  const rows: ContextRow[] = [
    { id: "page", label: "Page", value: "x", keys: ["url", "pageLabel"] },
    { id: "device", label: "Device", value: "x", keys: ["userAgent", "viewport", "timeZone"] },
    { id: "business", label: "Business", value: "x", keys: [] },
  ];
  it("a removed row takes its fields out and nothing else", () => {
    const ctx = { url: "u", pageLabel: "P", module: "commerce", userAgent: "ua", viewport: "1x1", timeZone: "Asia/Kolkata" };
    const out = applyRemoved(ctx, new Set(["page", "device"]), rows);
    expect(out).toEqual({ module: "commerce" });
  });
  it("the business row cannot be removed (it has no fields to take out)", () => {
    expect(applyRemoved({ module: "x" }, new Set(["business"]), rows)).toEqual({ module: "x" });
  });
  it("masks the email and names the browser", () => {
    expect(maskEmail("tara@tablestory.in")).toBe("t•••@tablestory.in");
    expect(maskEmail("nope")).toBeNull();
    expect(browserLabel("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36")).toBe("Chrome 131");
  });
  it("a pressed error never borrows another call's request number; the ring joins only when it is the same path and fresh", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    const fresh = { message: "Shopify did not answer", requestId: "7f3a", path: "/v1/x", at: "2026-12-19T09:59:00Z" };
    const stale = { ...fresh, at: "2026-12-19T09:00:00Z" };
    // an unrelated newer failure is not this error's
    const none = resolveLastError({ message: "Couldn't save your products." }, fresh, now);
    expect(none?.requestId).toBeUndefined();
    expect(none?.path).toBeUndefined();
    expect(resolveLastError({ message: "m", path: "/v1/x" }, fresh, now)).toMatchObject({ requestId: "7f3a", path: "/v1/x" });
    expect(resolveLastError({ message: "m", path: "/v1/x" }, stale, now)?.requestId).toBeUndefined();
    expect(resolveLastError({ message: "m", path: "/v1/other" }, fresh, now)?.requestId).toBeUndefined();
    expect(resolveLastError({ message: "m", requestId: "own", path: "/v1/other" }, fresh, now)).toMatchObject({ requestId: "own", path: "/v1/other" });
    expect(resolveLastError({ message: "render failed", digest: "d-9" }, fresh, now)).toMatchObject({ digest: "d-9" });
    expect(resolveLastError({ message: "render failed", digest: "d-9" }, fresh, now)?.requestId).toBeUndefined();
    expect(lastErrorLine({ message: "x", digest: "d-9" })).toContain("ref d-9");
    expect(resolveLastError(undefined, null, now)).toBeUndefined();
    expect(lastErrorLine({ message: "Boom", requestId: "r1", at: "2026-12-19T10:00:00Z" })).toContain("request r1");
  });
});

const S = draftScope("u1", "b1");
describe("the draft", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  });
  it("survives until it is cleared, and an empty text is not a draft", () => {
    saveDraft({ kind: "bug", text: "Grey boxes", blocking: "partly" }, S);
    expect(loadDraft("bug", S)).toMatchObject({ kind: "bug", text: "Grey boxes", blocking: "partly" });
    saveDraft({ kind: "bug", text: "  ", blocking: "no" }, S);
    expect(loadDraft(undefined, S)).toBeNull();
    saveDraft({ kind: "question", text: "Can I?", blocking: "no" }, S);
    clearDraft(undefined, S);
    expect(loadDraft(undefined, S)).toBeNull();
  });
  it("a draft belongs to one person in one business: another user or business sees none", () => {
    saveDraft({ kind: "bug", text: "Grey boxes", blocking: "no" }, S);
    expect(loadDraft("bug", draftScope("u2", "b1"))).toBeNull();
    expect(loadDraft("bug", draftScope("u1", "b2"))).toBeNull();
    expect(loadDraft(undefined, draftScope("u2", "b1"))).toBeNull();
    expect(loadDraft("bug", S)?.text).toBe("Grey boxes");
  });
  it("keeps one draft per kind: saving, emptying or clearing one kind leaves the others", () => {
    saveDraft({ kind: "question", text: "Can I?", blocking: "no" }, S);
    saveDraft({ kind: "bug", text: "Grey boxes", blocking: "no" }, S);
    expect(loadDraft("question", S)?.text).toBe("Can I?");
    expect(loadDraft("bug", S)?.text).toBe("Grey boxes");
    expect(loadDraft("idea", S)).toBeNull();
    saveDraft({ kind: "bug", text: "", blocking: "no" }, S);
    expect(loadDraft("question", S)?.text).toBe("Can I?");
    clearDraft("question", S);
    expect(loadDraft(undefined, S)).toBeNull();
  });
});

describe("the last-failure ring", () => {
  beforeEach(() => clearFailedRequests());
  it("keeps the newest failure with its request number, and drops the query string", () => {
    recordFailedRequest({ path: "/v1/commerce/stock?token=abc", status: 502, message: "Shopify did not answer", requestId: "7f3a-21c9" });
    expect(lastFailedRequest()).toMatchObject({ path: "/v1/commerce/stock", requestId: "7f3a-21c9", status: 502 });
  });
  it("ignores sign-in plumbing, Support's own calls and an expired session", () => {
    recordFailedRequest({ path: "/v1/auth/refresh", status: 500, message: "x" });
    recordFailedRequest({ path: "/v1/feedback", status: 500, message: "x" });
    recordFailedRequest({ path: "/v1/cms/support/tickets", status: 500, message: "x" });
    recordFailedRequest({ path: "/v1/commerce/stock", status: 401, message: "x" });
    expect(lastFailedRequest()).toBeNull();
  });
  it("offers nothing older than half an hour", () => {
    recordFailedRequest({ path: "/v1/a", status: 500, message: "x" });
    expect(lastFailedRequest(30 * 60_000, Date.now() + 31 * 60_000)).toBeNull();
  });
});

describe("the dialog request", () => {
  it("keeps the kind and the error, and a click event opens it plain", () => {
    expect(cleanRaiseRequest({ kind: "bug", error: { message: "Boom", requestId: "r" }, extra: 1 })).toEqual({ kind: "bug", error: { message: "Boom", requestId: "r" } });
    expect(cleanRaiseRequest({ type: "click", nativeEvent: {}, kind: "bug" })).toEqual({});
    expect(cleanRaiseRequest({ kind: "nonsense" })).toEqual({});
    expect(cleanRaiseRequest(undefined)).toEqual({});
  });
});

describe("what the page tells a ticket", () => {
  it("maps the dashboard path to the Console area, the page's name and the open item", () => {
    const id = "65a1b2c3d4e5f60718293a4b";
    expect(contextFromPath(`/dashboard/commerce/stock/${id}`)).toMatchObject({ module: "commerce", entityType: "item", entityId: id, pageLabel: "Commerce › Stock" });
    expect(contextFromPath("/dashboard/settings/billing")).toMatchObject({ module: "billing" });
    expect(contextFromPath("/dashboard/integrations").module).toBe("accounts");
    expect(contextFromPath("/dashboard/overview").module).toBe("home");
    expect(contextFromPath("/somewhere").module).toBe("other");
  });
});

describe("merchant view rules", () => {
  it("owners and admins start on Open; everyone else starts on Raised by me and has that chip", () => {
    expect(parseMerchantTab(null, "owner")).toBe("open");
    expect(parseMerchantTab(null, "admin")).toBe("open");
    expect(parseMerchantTab(null, "editor")).toBe("mine");
    expect(parseMerchantTab(null, "viewer")).toBe("mine");
    expect(parseMerchantTab("mine", "owner")).toBe("open");
    expect(parseMerchantTab("done", "editor")).toBe("done");
    expect(hasRaisedByMe("viewer")).toBe(true);
    expect(hasRaisedByMe("owner")).toBe(false);
    expect(hasRaisedByMe(null)).toBe(false);
  });
  it("a staff tab it does not know is Open", () => {
    expect(parseStaffTab("waiting")).toBe("waiting");
    expect(parseStaffTab("zzz")).toBe("open");
  });
  it("the reply line says who is on it and when, or that we are waiting for the customer", () => {
    expect(replyLine({ status: "working", assignedFirstName: "Meera", replyTimeLabel: "within 1 working day" })).toBe("Meera from Peakhour is on it · usually answered within 1 working day");
    expect(replyLine({ status: "new", replyTimeLabel: "within 3 working days" })).toBe("We usually answer within 3 working days");
    expect(replyLine({ status: "waiting" })).toBe("Waiting for your answer");
    expect(replyLine({ status: "done" })).toBeNull();
  });
  it("the thread never shows a team note, whatever the api sent", () => {
    const at = (m: number) => `2026-12-19T10:0${m}:00Z`;
    const out = visibleThread([
      { _id: "3", type: "reply", body: "r", createdAt: at(3) },
      { _id: "1", type: "note", body: "secret", createdAt: at(1), internal: true },
      { _id: "2", type: "line", body: "picked up", createdAt: at(2) },
      { _id: "4", type: "ai_analysis", body: "ai", createdAt: at(4) },
      { _id: "5", type: "reply", body: "marked internal", createdAt: at(5), internal: true },
    ]);
    expect(out.map((c) => c._id)).toEqual(["2", "3"]);
  });
  it("Still a problem is offered for 14 days only", () => {
    const now = Date.parse("2026-12-19T00:00:00Z");
    expect(reopenWindow("2026-12-30T00:00:00Z", now).open).toBe(true);
    expect(reopenWindow("2026-12-01T00:00:00Z", now).open).toBe(false);
    expect(reopenWindow(undefined, now).open).toBe(false);
  });
  it("the banner names the question when it can", () => {
    expect(waitingBannerText(1, "Which phone?")).toBe("Which phone?");
    expect(waitingBannerText(2, null)).toBe("2 tickets are waiting for your answer.");
  });
});

describe("staff view rules", () => {
  it("only a ticket past its reply time is drawn red", () => {
    expect(waitCell({ waitingFor: 3 * 86_400_000, overdue: false, status: "working" }).late).toBe(false);
    expect(waitCell({ waitingFor: 60_000, overdue: true, status: "new" }).late).toBe(true);
    expect(waitCell({ waitingFor: 60_000, overdue: true, status: "done" }).late).toBe(false);
  });
  it("due line", () => {
    const now = Date.parse("2026-12-19T10:00:00Z");
    expect(dueLine({ status: "new", replyDueAt: "2026-12-19T12:00:00Z", firstReplyAt: null }, now)).toBe("Reply due in 2 h");
    expect(dueLine({ status: "new", replyDueAt: "2026-12-19T09:25:00Z", firstReplyAt: null }, now)).toBe("Reply overdue by 35 min");
    expect(dueLine({ status: "working", replyDueAt: "2026-12-19T09:25:00Z", firstReplyAt: "2026-12-19T09:00:00Z" }, now)).toBeNull();
  });
  it("the staff thread keeps team notes and drops the analysis row", () => {
    const out = staffThread([
      { _id: "1", type: "note", body: "n", createdAt: "2026-12-19T10:01:00Z", internal: true },
      { _id: "2", type: "ai_analysis", body: "a", createdAt: "2026-12-19T10:02:00Z" },
    ]);
    expect(out.map((c) => c._id)).toEqual(["1"]);
  });
  it("only a web address opens as 'the page they were on'", () => {
    expect(safePageUrl("https://app.peakhour.ai/dashboard")).toBe("https://app.peakhour.ai/dashboard");
    expect(safePageUrl("javascript:alert(1)")).toBeNull();
    expect(safePageUrl(undefined)).toBeNull();
  });
  it("a duplicate needs the ticket it is the same as", () => {
    expect(doneBlocker("duplicate", undefined)).toMatch(/Choose the ticket/);
    expect(doneBlocker("duplicate", "t1")).toBeNull();
    expect(doneBlocker("fixed", undefined)).toBeNull();
  });
});

describe("old addresses", () => {
  it("Settings tickets goes to Support, with the ticket and the filter", () => {
    expect(ticketsRedirect({})).toBe("/dashboard/support");
    expect(ticketsRedirect({ item: "abc", status: "done" })).toBe("/dashboard/support?ticket=abc&tab=done");
    expect(ticketsRedirect({ status: "all" })).toBe("/dashboard/support");
  });
  it("the staff pages go to /cms/support", () => {
    expect(staffRedirect()).toBe("/cms/support");
    expect(staffRedirect("t 1")).toBe("/cms/support?ticket=t%201");
  });
});
