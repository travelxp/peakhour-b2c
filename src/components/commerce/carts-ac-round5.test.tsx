import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WaOverview } from "@/lib/wa-marketing";
import type { CartStatusExtras } from "@/lib/carts-ac";
import { readFileSync } from "node:fs";

// Pure views: the hook module is replaced so nothing here reaches the api. ★ Every field has three outcomes (absent / null / value); these tests pin each.
const mutate = vi.fn();
const send = vi.hoisted(() => ({ value: { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null } as Record<string, unknown> }));
const dry = vi.hoisted(() => ({ value: { isPending: true } as Record<string, unknown> }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => ({ mutate, isPending: false, isError: false, error: null }),
  useSendCartTest: () => send.value,
  useCartDryRun: () => dry.value,
  useCartPreview: () => ({ isPending: true }),
  useCartOptions: () => ({ isPending: true }),
  useWaOverview: () => ({}),
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" } }) }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n), formatDateTime: (d: string | Date) => String(d), formatDate: (d: string) => `D(${d})`, formatRelativeTime: () => "2 minutes ago" }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { FunnelCard, DryRunTable } = await import("./carts-ac-parts");
const { SetupView } = await import("./carts-setup");
const { ButtonView } = await import("./carts-button");

const data = (extras: CartStatusExtras, ready = "ready"): WaOverview => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: ready as never, counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 28, ...extras },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});


const clean = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const zero = { windowDays: 30, abandoned: 0, reminded: 0, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: {}, valueLeft: [] };
const done = { lastAt: "2026-12-24T10:00:00Z", status: "delivered" as const, phoneMask: "•••1" };

describe("round 5 views", () => {
  it("a store that is not counting, with a total of 0, has the plain heading and no days label", () => {
    const out = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: "no_store_connection" } }} remindersOn onRetry={() => {}} />));
    expect(out).toContain("Where your checkouts went");
    expect(out).not.toMatch(/Where your 0 /);
    expect(out).not.toContain("last 30 days");
    expect(out).toContain("Peakhour can't read this store's checkouts. Reconnect Shopify.");
  });
  it("counting with a real total keeps the number and the days label", () => {
    const out = renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, abandoned: 12, reminded: 3 } }} remindersOn onRetry={() => {}} />);
    expect(out).toContain("Where your 12 checkouts went");
    expect(out).toContain("last 30 days");
  });
  it("every notCounting code draws a line in the card, never a figure of zero", () => {
    for (const c of ["stopped", "no_template", "no_whatsapp", "unknown", "template_not_approved", "no_store_name", "no_store_connection", "no_plan", "plan_unknown"] as const) {
      const out = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: c } }} remindersOn onRetry={() => {}} />));
      expect(out, c).toContain("data-not-counting");
      expect(out, c).not.toMatch(/Where your 0/);
    }
  });
  it("two-store: the consent step is not counted, the pill is med, Last seen is hidden, the note is neutral", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: true, lastAt: "2026-12-20T10:00:00Z", cantTell: true }, test: done })} onRecheck={() => {}} />));
    expect(out).toContain("All 3 done.");
    expect(out).toContain("Can't tell for this store");
    expect(out).not.toContain("Last seen");
    expect(out).toMatch(/data-tone="med"[^>]*>Can't tell for this store/);
    expect(out).not.toMatch(/data-cant-tell[^>]*destructive/);
    expect(out).toContain("data-cant-tell");
  });
  it("a store that agreed shows Last seen and an ok pill; not seen is high", () => {
    const seen = clean(renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: true, lastAt: "2026-12-20T10:00:00Z" }, test: done })} onRecheck={() => {}} />));
    expect(seen).toContain("Last seen 2026-12-20T10:00:00Z");
    expect(seen).toMatch(/data-tone="ok"[^>]*>Done/);
    const todo = clean(renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: false, lastAt: null }, test: done })} onRecheck={() => {}} />));
    expect(todo).toMatch(/data-tone="high"[^>]*>Not seen yet/);
    const unknown = clean(renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: null, test: done })} onRecheck={() => {}} />));
    expect(unknown).toMatch(/data-tone="med"[^>]*>Could not check/);
  });
  it("once the status holds THIS send, the sender does not add 'Sent at' beside the status line", async () => {
    const { TestSender } = await import("./carts-ac-parts");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" }, error: null };
    const failed = clean(renderToStaticMarkup(<TestSender extras={{ test: { ...done, status: "failed" }, profilePhoneMask: "•••1" }} />));
    expect(failed).not.toContain("Sent at");
    // an OLDER test in the status is not this send: its own confirmation still shows
    const older = clean(renderToStaticMarkup(<TestSender extras={{ test: { ...done, lastAt: "2026-12-23T10:00:00Z" }, profilePhoneMask: "•••1" }} />));
    expect(older).toContain("Sent at");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
  });
  it("KEY_UNREADABLE is shown as unreadable with Try again, like STORE_READ_FAILED", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    for (const error of ["STORE_READ_FAILED", "KEY_UNREADABLE"] as const) {
      dry.value = { isPending: false, isError: false, data: { checkouts: null, error }, refetch: vi.fn() };
      const out = clean(renderToStaticMarkup(<DryRunCard />));
      expect(out, error).toContain("Try again");
      expect(out, error).not.toContain("No checkout was left");
    }
    dry.value = { isPending: true };
  });
  it("the dry run notice for no_store_connection is the shared sentence", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    dry.value = { isPending: false, isError: false, data: { checkouts: [{ leftAt: "2026-12-24T09:00:00Z", totalMinor: 1000, currency: "INR", phoneMask: null, verdict: "remind_at", at: "2026-12-24T11:00:00Z", firstTime: null }], blocker: "no_store_connection" }, refetch: vi.fn() };
    const out = clean(renderToStaticMarkup(<DryRunCard />));
    expect(out).toContain("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    expect(out).not.toMatch(/first.time/i);
    dry.value = { isPending: true };
  });
});

describe("the Settings time-zone line", () => {
  it("says cart reminders follow the shopper's local time (api#2768)", () => {
    const f = readFileSync("src/app/(site)/dashboard/settings/_components/general-form.tsx", "utf8");
    expect(f).toContain("Posts, reports and quiet hours follow this time. Cart reminders follow the shopper&apos;s local time.");
  });
});

describe("round 10: a part that could not be read", () => {
  it("failed.test on the setup page says couldn't check with Try again, not 'no test yet' or a date", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ test: null, failed: { test: { reason: "unavailable" } }, profilePhoneMask: "•••1" })} onRecheck={() => {}} />));
    expect(out).toContain("We couldn't check just now.");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Sends the reminder to the number in your own profile");
    expect(out).toMatch(/data-step="3"[^>]*data-state="unknown"/);
  });
  it("without failed.test, test: null is 'no test yet'", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ test: null, profilePhoneMask: "•••1" })} onRecheck={() => {}} />));
    expect(out).toContain("Sends the reminder to the number in your own profile");
    expect(out).not.toContain("couldn't check just now");
  });
  it("failed.profilePhoneMask says couldn't check your number, never 'no number', and shows no mask", async () => {
    const { TestSender } = await import("./carts-ac-parts");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" }, error: null };
    const out = clean(renderToStaticMarkup(<TestSender extras={{ test: { ...done, lastAt: "2026-12-01T10:00:00Z" }, profilePhoneMask: null, failed: { profilePhoneMask: { reason: "unavailable" } } }} onRetry={() => {}} />));
    expect(out).toContain("We couldn't check your number just now.");
    expect(out).toContain("Try again");
    expect(out).not.toMatch(/no number|no phone|•••1/i);
    const plain = clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: null }} />));
    expect(plain).not.toContain("couldn't check your number");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
  });
});

describe("round 6: Try again is a button", () => {
  const row = { leftAt: "2026-12-24T09:00:00Z", totalMinor: 1000, currency: "INR", phoneMask: null, verdict: "remind_at", at: "2026-12-24T11:00:00Z", firstTime: false };
  it("a dry run that could not check (unknown, plan_unknown) has a Try again button wired to the refetch", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    for (const blocker of ["unknown", "plan_unknown"]) {
      dry.value = { isPending: false, isError: false, data: { checkouts: [row], blocker }, refetch: vi.fn() };
      const out = clean(renderToStaticMarkup(<DryRunCard />));
      expect(out, blocker).toMatch(/<button[^>]*data-dry-run-retry[^>]*>Try again<\/button>/);
      expect(out, blocker).toContain("We could not check whether reminders can go");
    }
    // a blocker that is known has no retry
    dry.value = { isPending: false, isError: false, data: { checkouts: [row], blocker: "no_plan" }, refetch: vi.fn() };
    expect(renderToStaticMarkup(<DryRunCard />)).not.toContain("data-dry-run-retry");
    dry.value = { isPending: true };
  });
  it("the funnel's could-not-check line has a Try again button; a known reason has none", () => {
    for (const c of ["unknown", "plan_unknown"] as const) {
      const out = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: c } }} remindersOn onRetry={() => {}} />));
      expect(out, c).toMatch(/<button[^>]*data-not-counting-retry[^>]*>Try again<\/button>/);
    }
    const known = renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: "no_plan" } }} remindersOn onRetry={() => {}} />);
    expect(known).not.toContain("data-not-counting-retry");
  });
  it("the stale banner says so and has the button", async () => {
    const { StaleBanner } = await import("./carts-ac-parts");
    const out = clean(renderToStaticMarkup(<StaleBanner onRetry={() => {}} />));
    expect(out).toContain("Couldn't refresh. Showing the last answer.");
    expect(out).toContain("Try again</button>");
  });
});

describe("round 6: the phone codes link to where a number is verified", () => {
  it("the link goes to Settings > WhatsApp (VerifiedNumbers), and says so", async () => {
    const { TestSender } = await import("./carts-ac-parts");
    const { ApiError } = await import("@/lib/api");
    send.value = { mutate: () => {}, isPending: false, isError: true, isSuccess: false, error: new ApiError("PROFILE_PHONE_NO_COUNTRY", "x", 409) };
    const out = clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: null }} />));
    expect(out).toContain('href="/dashboard/settings/whatsapp?tab=settings"');
    expect(out).toContain("Verify your number in Settings › WhatsApp");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
  });
});

describe("round 7: an empty checkout list still shows why", () => {
  it("stopped, blocker and could-not-check notices are drawn above an empty list, and an unread store is never 'no checkout'", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    const draw = (data: object) => { dry.value = { isPending: false, isError: false, data, refetch: vi.fn() }; return clean(renderToStaticMarkup(<DryRunCard />)); };
    const stopped = draw({ checkouts: [], stopped: true });
    expect(stopped).toContain("data-dry-run-notice");
    expect(stopped).toContain("Sending is stopped");
    const noStore = draw({ checkouts: [], blocker: "no_store_connection" });
    expect(noStore).toContain("Peakhour can't read this store's checkouts. Reconnect Shopify.");
    expect(noStore).not.toContain("No checkout was left recently");
    for (const blocker of ["unknown", "plan_unknown"]) {
      const out = draw({ checkouts: [], blocker });
      expect(out, blocker).toContain("data-dry-run-retry");
      // the checkouts WERE read: only a store Peakhour cannot read hides the empty line (review 2026-12-25)
      expect(out, blocker).toContain("No checkout was left recently");
    }
    // a known blocker explains itself and the empty line may stay
    expect(draw({ checkouts: [], blocker: "no_plan" })).toContain("data-dry-run-notice");
    // nothing wrong and nothing to show: the plain empty line
    const plain = draw({ checkouts: [] });
    expect(plain).toContain("No checkout was left recently");
    expect(plain).not.toContain("data-dry-run-notice");
    dry.value = { isPending: true };
  });
});
