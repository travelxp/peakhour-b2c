/**
 * MERGE BEFORE api#2755 (2026-12-25): the dry-run card and the test sender against BOTH api shapes (today's, with none of the new values, and the new one).
 * On master a `send_failed` row threw inside the table (the error page replaced Set up), `blocker` was ignored, and an unconfirmed test said "Nothing was charged".
 */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError } from "@/lib/api";

const send = vi.hoisted(() => ({ value: { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null } as Record<string, unknown> }));
const dry = vi.hoisted(() => ({ value: { isPending: true } as Record<string, unknown> }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSendCartTest: () => send.value,
  useCartDryRun: () => dry.value,
}));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number) => String(n), formatDateTime: (d: string | Date) => String(d), formatDate: (d: string) => `D(${d})`, formatRelativeTime: () => "now" }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { DryRunCard, TestSender } = await import("./carts-ac-parts");

const clean = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const row = (over: Record<string, unknown> = {}) => ({ leftAt: "2026-12-24T09:00:00Z", totalMinor: 1000, currency: "INR", phoneMask: "•••1", verdict: "remind_at", at: "2026-12-24T11:00:00Z", firstTime: false, ...over });
const draw = (data: object) => { dry.value = { isPending: false, isError: false, data, refetch: vi.fn() }; const out = clean(renderToStaticMarkup(<DryRunCard />)); dry.value = { isPending: true }; return out; };

describe("DryRunCard with today's api (no remindersOn, stopped or blocker)", () => {
  it("draws the rows and no notice", () => {
    const out = draw({ checkouts: [row(), row({ verdict: "no_consent", firstTime: true })] });
    expect(out).toContain("Remind at");
    expect(out).toContain("first-time shopper, no WhatsApp consent");
    expect(out).not.toContain("data-dry-run-notice");
  });
  it("an empty list says no checkout was left", () => {
    const out = draw({ checkouts: [] });
    expect(out).toContain("No checkout was left recently");
    expect(out).not.toContain("data-dry-run-notice");
  });
  it("a failed read is an error with Try again", () => {
    expect(draw({ checkouts: null, error: "STORE_READ_FAILED" })).toContain("Try again");
  });
});

describe("DryRunCard with the new api", () => {
  it("a send_failed row does not crash the table", () => {
    const out = draw({ checkouts: [row({ verdict: "send_failed", at: null }), row()], remindersOn: true, stopped: false, blocker: null });
    expect(out).toContain("Not delivered");
    expect(out).toContain("WhatsApp couldn&#x27;t deliver it".replace("&#x27;", "'"));
  });
  it("an unknown verdict does not crash the table either", () => {
    expect(draw({ checkouts: [row({ verdict: "never_seen_before" })] })).toContain("Not checked");
  });
  it("a completed checkout (leftAt null) shows a dash and firstTime null shows no label", () => {
    const out = draw({ checkouts: [row({ verdict: "ordered", leftAt: null, firstTime: null })] });
    expect(out).toContain("—");
    expect(out).not.toMatch(/first.time/i);
  });
  it("KEY_UNREADABLE reads like STORE_READ_FAILED: unreadable with Try again", () => {
    const out = draw({ checkouts: null, error: "KEY_UNREADABLE" });
    expect(out).toContain("Try again");
    expect(out).not.toContain("No checkout was left");
  });
  it("stopped, a blocker and reminders off show a notice, with rows below", () => {
    expect(draw({ checkouts: [row()], stopped: true })).toContain("Sending is stopped");
    expect(draw({ checkouts: [row()], blocker: "no_plan" })).toContain("no active plan");
    const off = draw({ checkouts: [row()], remindersOn: false });
    expect(off).toContain("Reminders are off");
    expect(off).toContain("Would remind at");
  });
  it("the notice is also drawn above an EMPTY list", () => {
    expect(draw({ checkouts: [], stopped: true })).toContain("Sending is stopped");
    expect(draw({ checkouts: [], blocker: "no_plan" })).toContain("data-dry-run-notice");
    expect(draw({ checkouts: [], remindersOn: false })).toContain("Reminders are off");
  });
  it("a store with no Shopify connection is never 'no checkout was left'", () => {
    const out = draw({ checkouts: [], blocker: "no_store_connection" });
    expect(out).toContain("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    expect(out).not.toContain("No checkout was left recently");
  });
  it("could not check (unknown, plan_unknown) has a Try again button and no 'no checkout' line", () => {
    for (const blocker of ["unknown", "plan_unknown"]) {
      const out = draw({ checkouts: [], blocker });
      expect(out, blocker).toMatch(/<button[^>]*data-dry-run-retry[^>]*>Try again<\/button>/);
      expect(out, blocker).not.toContain("No checkout was left recently");
    }
  });
});

describe("TestSender", () => {
  const drawSend = (state: Record<string, unknown>, extras = { test: null, profilePhoneMask: "•••1" } as never) => { send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null, ...state }; const out = clean(renderToStaticMarkup(<TestSender extras={extras} />)); send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null }; return out; };
  it("an unconfirmed send (SEND_FAILED, a 5xx, a lost connection) never says Nothing was charged", () => {
    for (const error of [new ApiError("SEND_FAILED", "x", 502), new ApiError("INTERNAL", "x", 503), new Error("network")]) {
      const out = drawSend({ isError: true, error });
      expect(out).not.toContain("Nothing was charged");
      expect(out).toMatch(/confirm/);
    }
  });
  it("PHONE_OPTED_OUT and SEND_REJECTED have their own words", () => {
    expect(drawSend({ isError: true, error: new ApiError("PHONE_OPTED_OUT", "x", 409) })).toContain("This number has asked Peakhour to stop sending messages");
    expect(drawSend({ isError: true, error: new ApiError("SEND_REJECTED", "x", 502) })).toContain("WhatsApp refused the test");
  });
  it("the phone codes link to Settings > WhatsApp", () => {
    const out = drawSend({ isError: true, error: new ApiError("NO_PROFILE_PHONE", "x", 409) });
    expect(out).toContain('href="/dashboard/settings/whatsapp"');
    expect(out).toContain("Verify your number in Settings › WhatsApp");
  });
  it("a 200 whose test is 'failed' says it may not have arrived, never Sent at", () => {
    const out = drawSend({ isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "failed" } });
    expect(out).toContain("may not have arrived");
    expect(out).not.toContain("Sent at");
  });
  it("a confirmed send shows Sent at (today's api: the status has no test of this send yet)", () => {
    expect(drawSend({ isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" } })).toContain("Sent at");
  });
});
