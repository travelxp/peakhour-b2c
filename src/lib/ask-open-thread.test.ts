import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { askPageUrl, canReopen, forgetOpenThread, hasContent, isThreadGone, recallOpenThread, rememberOpenThread, restorableMessages, threadFromSearch, type ThreadStorage } from "./ask-open-thread";

const store = (): ThreadStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};
const ID = "ask-0a1b2c3d-1111-2222-3333-444455556666";

describe("the open thread is remembered per user and business", () => {
  it("recalls what was remembered for the same user and business", () => {
    const s = store();
    rememberOpenThread(s, "u1", "b1", ID);
    expect(recallOpenThread(s, "u1", "b1")).toBe(ID);
  });
  it("never recalls a thread remembered for another business or another user", () => {
    const s = store();
    rememberOpenThread(s, "u1", "b1", ID);
    expect(recallOpenThread(s, "u1", "b2")).toBeNull();
    expect(recallOpenThread(s, "u2", "b1")).toBeNull();
  });
  it("forgets, and ignores a stored value that is not a thread id", () => {
    const s = store();
    rememberOpenThread(s, "u1", "b1", ID);
    forgetOpenThread(s, "u1", "b1");
    expect(recallOpenThread(s, "u1", "b1")).toBeNull();
    s.setItem("ask-open-thread:u1:b1", "<script>");
    expect(recallOpenThread(s, "u1", "b1")).toBeNull();
  });
  it("does nothing without storage, a user or a business", () => {
    expect(recallOpenThread(null, "u1", "b1")).toBeNull();
    const s = store();
    rememberOpenThread(s, undefined, "b1", ID);
    rememberOpenThread(s, "u1", undefined, ID);
    expect(s.data.size).toBe(0);
  });
});

describe("the full page keeps the thread in the address", () => {
  it("reads a thread id from the query and ignores anything else", () => {
    expect(threadFromSearch(`thread=${ID}`)).toBe(ID);
    expect(threadFromSearch(new URLSearchParams({ thread: ID }))).toBe(ID);
    expect(threadFromSearch("thread=../../x")).toBeNull();
    expect(threadFromSearch("")).toBeNull();
  });
  it("builds the address", () => {
    expect(askPageUrl(ID)).toBe(`/dashboard/ask?thread=${ID}`);
    expect(askPageUrl(null)).toBe("/dashboard/ask");
  });
});

describe("a saved thread is reopened only when it may be", () => {
  it("only for the business that is open now", () => {
    expect(canReopen({ businessId: "b1" }, "b1")).toBe(true);
    expect(canReopen({ businessId: "b2" }, "b1")).toBe(false);
    expect(canReopen({ businessId: "b1" }, undefined)).toBe(false);
    expect(canReopen(undefined, "b1")).toBe(false);
  });
  it("a 404 is a gone thread, other errors are not", () => {
    expect(isThreadGone({ status: 404 })).toBe(true);
    expect(isThreadGone({ status: 500 })).toBe(false);
    expect(isThreadGone(new Error("x"))).toBe(false);
  });
  it("drops a trailing assistant reply that has nothing to show, so the question stays last", () => {
    const q = { id: "1", role: "user", parts: [{ type: "text", text: "hi" }] } as UIMessage;
    const empty = { id: "2", role: "assistant", parts: [{ type: "step-start" }] } as UIMessage;
    const none = { id: "3", role: "assistant", parts: [] } as unknown as UIMessage;
    const answer = { id: "4", role: "assistant", parts: [{ type: "text", text: "yes" }] } as UIMessage;
    expect(restorableMessages([q, empty])).toEqual([q]);
    expect(restorableMessages([q, none])).toEqual([q]);
    expect(restorableMessages([q, answer])).toEqual([q, answer]);
    expect(restorableMessages(undefined)).toEqual([]);
    expect(hasContent(q)).toBe(true);
    expect(hasContent(empty)).toBe(false);
    expect(hasContent({ id: "5", role: "assistant", parts: [{ type: "text", text: "  " }, { type: "reasoning", text: "" }] } as UIMessage)).toBe(false);
    expect(hasContent({ id: "6", role: "assistant", parts: [{ type: "reasoning", text: "thinking" }] } as UIMessage)).toBe(true);
  });
});
