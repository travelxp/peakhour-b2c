/**
 * MERGE BEFORE api#2755 (2026-12-25): the dry-run card and the test sender against BOTH api shapes (today's, with none of the new values, and the new one).
 * On master a `send_failed` row threw inside the table (the error page replaced Set up), `blocker` was ignored, and an unconfirmed test said "Nothing was charged".
 */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError } from "@/lib/api";

const send = vi.hoisted(() => ({ value: { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null } as Record<string, unknown> }));
const auth = vi.hoisted(() => ({ role: "owner" }));
const dry = vi.hoisted(() => ({ value: { isPending: true } as Record<string, unknown> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: auth.role }] }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" } }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useCartPreview: () => ({ isPending: true }),
  useCartOptions: () => ({ isPending: true }),
  useWaOverview: () => ({}),
  useSendCartTest: () => send.value,
  useCartDryRun: () => dry.value,
  recheckDryRun: vi.fn(),
}));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number) => String(n), formatDateTime: (d: string | Date) => String(d), formatDate: (d: string) => `D(${d})`, formatRelativeTime: () => "now" }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const { DryRunCard, TestSender, FunnelCard, FunnelTiles } = await import("./carts-ac-parts");
const { SetupView } = await import("./carts-setup");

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
  it("stopped AND a store that could not be checked: both sentences, Try again after the second", () => {
    const out = draw({ checkouts: [row()], stopped: true, blocker: "unknown" });
    expect(out.indexOf("Sending is stopped")).toBeGreaterThan(-1);
    expect(out.indexOf("We could not check")).toBeGreaterThan(out.indexOf("Sending is stopped"));
    expect(out.indexOf("data-dry-run-retry")).toBeGreaterThan(out.indexOf("We could not check"));
    const gone = draw({ checkouts: [row()], stopped: true, blocker: "no_store_connection" });
    expect(gone).toContain("Reconnect Shopify");
    expect(gone).not.toContain("data-dry-run-retry");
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
  it("could not check on an EMPTY list: the checkouts WERE read, so 'No checkout was left recently' shows, and the notice has no 'these rows'", () => {
    for (const blocker of ["unknown", "plan_unknown"]) {
      const out = draw({ checkouts: [], blocker });
      expect(out, blocker).toMatch(/<button[^>]*data-dry-run-retry[^>]*>Try again<\/button>/);
      expect(out, blocker).toContain("We could not check whether reminders can go.");
      expect(out, blocker).not.toContain("these rows");
      expect(out, blocker).toContain("No checkout was left recently");
    }
    expect(draw({ checkouts: [], blocker: "no_store_connection" })).not.toContain("No checkout was left recently");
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
  it("profilePhoneReason: a known code shows its words without Nothing was sent; the link for the first two only", () => {
    const ex = (r: unknown) => ({ test: null, profilePhoneMask: null, profilePhoneReason: r }) as never;
    const none = drawSend({}, ex("NO_PROFILE_PHONE"));
    expect(none).toContain("There is no verified phone number for you");
    expect(none).not.toContain("Nothing was sent");
    expect(none).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
    const noCountry = drawSend({}, ex("PROFILE_PHONE_NO_COUNTRY"));
    expect(noCountry).toContain("Your number has no country code");
    expect(noCountry).not.toContain("Nothing was sent");
    expect(noCountry).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
    const out = drawSend({}, ex("PHONE_OPTED_OUT"));
    expect(out).toContain("This number has asked Peakhour to stop sending messages, so the test can't go to it.");
    expect(out).not.toContain("Nothing was sent");
    expect(out).not.toContain("settings/whatsapp");
  });
  it("a viewer or editor with no number is told to ask an owner or admin and to enter the code themselves, with the link (the send error and the page line)", () => {
    auth.role = "editor";
    try {
      const err = drawSend({ isError: true, error: new ApiError("NO_PROFILE_PHONE", "x", 409) });
      expect(err).toContain("Ask an owner or admin to add your number in Settings › WhatsApp, then enter the code there yourself.");
      expect(err).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
      const page = drawSend({}, { test: null, profilePhoneMask: null, profilePhoneReason: "PROFILE_PHONE_NO_COUNTRY" } as never);
      expect(page).toContain("then enter the code there yourself.");
      expect(page).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
      expect(drawSend({}, { test: null, profilePhoneMask: null, profilePhoneReason: "PHONE_OPTED_OUT" } as never)).toContain("asked Peakhour to stop");
    } finally { auth.role = "owner"; }
    auth.role = "admin";
    try { expect(drawSend({ isError: true, error: new ApiError("NO_PROFILE_PHONE", "x", 409) })).toContain("settings/whatsapp"); } finally { auth.role = "owner"; }
  });
  it("profilePhoneReason absent, null or unknown keeps today's page, and an unread number says so", () => {
    const base = drawSend({}, { test: null, profilePhoneMask: null } as never);
    for (const r of [null, "SOMETHING_NEW", "NOT_READY"]) expect(drawSend({}, { test: null, profilePhoneMask: null, profilePhoneReason: r } as never)).toBe(base);
    expect(base).not.toContain("no verified phone");
    const unread = drawSend({}, { test: null, profilePhoneMask: null, profilePhoneReason: "NO_PROFILE_PHONE", failed: { profilePhoneMask: { reason: "unavailable" } } } as never);
    expect(unread).toContain("couldn't check your number");
    expect(unread).not.toContain("no verified phone");
  });
  it("PHONE_OPTED_OUT and SEND_REJECTED have their own words", () => {
    expect(drawSend({ isError: true, error: new ApiError("PHONE_OPTED_OUT", "x", 409) })).toContain("This number has asked Peakhour to stop sending messages");
    expect(drawSend({ isError: true, error: new ApiError("SEND_REJECTED", "x", 502) })).toContain("WhatsApp refused the test");
  });
  it("the phone codes link to Settings > WhatsApp", () => {
    const out = drawSend({ isError: true, error: new ApiError("NO_PROFILE_PHONE", "x", 409) });
    expect(out).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
    expect(out).toContain("Verify your number in Settings › WhatsApp");
  });
  it("a 200 whose test is 'failed' says it was not delivered, never Sent at or check your phone", () => {
    const out = drawSend({ isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "failed" } });
    expect(out).toContain("WhatsApp couldn't deliver the last test");
    expect(out).not.toMatch(/phone|may not/);
    expect(out).not.toContain("Sent at");
  });
  it("a confirmed send shows Sent at (today's api: the status has no test of this send yet)", () => {
    expect(drawSend({ isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" } })).toContain("Sent at");
  });
});

const zero = { windowDays: 30, abandoned: 0, reminded: 0, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: {}, valueLeft: [] };
const CODES = ["stopped", "off", "no_template", "no_whatsapp", "unknown", "template_not_approved", "no_store_name", "no_store_connection", "no_plan", "plan_unknown"] as const;

describe("funnel.notCounting (every code), against today's api (absent) and the new one", () => {
  it("today's api (no notCounting): a funnel of zeros says no checkout was left", () => {
    const out = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: zero }} remindersOn onRetry={() => {}} />));
    expect(out).toContain("No checkout was left in the last 30 days");
    expect(out).not.toContain("data-not-counting");
  });
  for (const c of CODES) {
    it(`${c}: a line says why, never a figure of zero and never 'no checkout'`, () => {
      const card = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: c } }} remindersOn onRetry={() => {}} />));
      expect(card).toContain("data-not-counting");
      expect(card).not.toMatch(/Where your 0/);
      expect(card).not.toContain("No checkout was left");
      expect(card).not.toContain("last 30 days");
      const tiles = clean(renderToStaticMarkup(<FunnelTiles funnel={{ ...zero, notCounting: c }} remindersOn compare={false} formatNumber={String} />));
      expect(tiles, c).not.toMatch(/>0</);
    });
  }
  it("no_store_connection is the shared sentence; unknown and plan_unknown have a Try again button; a known reason has none", () => {
    expect(clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: "no_store_connection" } }} remindersOn onRetry={() => {}} />))).toContain("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    for (const c of ["unknown", "plan_unknown"] as const) expect(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: c } }} remindersOn onRetry={() => {}} />)).toMatch(/data-not-counting-retry[^>]*>Try again<\/button>/);
    expect(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: "no_plan" } }} remindersOn onRetry={() => {}} />)).not.toContain("data-not-counting-retry");
  });
  it("rows already counted stay beside the line, and a real total keeps its heading", () => {
    const out = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, abandoned: 10, reminded: 4, notCounting: "stopped" } }} remindersOn onRetry={() => {}} />));
    expect(out).toContain("Where your 10 checkouts went");
    expect(out).toContain("data-not-counting");
  });
});

describe("failed.test and failed.profilePhoneMask (couldn't check, never 'none yet' or 'no phone')", () => {
  const data = (extras: object) => ({ supported: true, stopped: false, settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } }, recovery: { ready: "ready", counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 28, ...extras }, ratesAsOf: "2026-12-23", currency: "INR" }) as never;
  it("today's api (no failed): test null is 'no test yet'", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ test: null, profilePhoneMask: "•••1" })} onRecheck={() => {}} />));
    expect(out).toContain("Sends the reminder to the number in your own profile");
    expect(out).not.toContain("couldn't check just now");
  });
  it("failed.test says couldn't check with Try again, and the step is 'could not check'", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ test: null, failed: { test: { reason: "unavailable" } }, profilePhoneMask: "•••1" })} onRecheck={() => {}} />));
    expect(out).toContain("We couldn't check just now.");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Sends the reminder to the number in your own profile");
    expect(out).toMatch(/data-state="unknown"/);
  });
  it("a send while the number could not be read confirms the time without naming an old number", () => {
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" }, error: null };
    const out = clean(renderToStaticMarkup(<TestSender extras={{ test: { lastAt: "2026-12-01T10:00:00Z", status: "delivered", phoneMask: "•••1" }, profilePhoneMask: null, failed: { profilePhoneMask: { reason: "unavailable" } } }} />));
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
    expect(out).toContain("Sent at 2026-12-24T10:00:00Z.");
    expect(out).not.toContain("•••1");
  });
  it("failed.profilePhoneMask says couldn't check your number, shows no mask, never 'no number'", () => {
    const out = clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: null, failed: { profilePhoneMask: { reason: "unavailable" } } }} onRetry={() => {}} />));
    expect(out).toContain("We couldn't check your number just now.");
    expect(out).toContain("Try again");
    expect(out).not.toMatch(/no number|no phone/i);
    expect(clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: null }} />))).not.toContain("couldn't check your number");
  });
});
