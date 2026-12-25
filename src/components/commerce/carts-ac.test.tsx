import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WaOverview } from "@/lib/wa-marketing";
import type { CartStatusExtras } from "@/lib/carts-ac";
import { STEP3_PATH, STEP3_MISSING } from "@/lib/carts-ac";

// Pure views: the hook module is replaced so nothing here reaches the api. ★ Every field has three outcomes (absent / null / value); these tests pin each.
const mutate = vi.fn();
const send = vi.hoisted(() => ({ value: { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null } as Record<string, unknown> }));
const dry = vi.hoisted(() => ({ value: { isPending: true } as Record<string, unknown> }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => ({ mutate, isPending: false, isError: false, error: null }),
  useSendCartTest: () => send.value,
  useCartDryRun: () => dry.value,
  useCartPreview: () => ({ isPending: true }),
  useCartOptions: () => ({ isPending: true }),
  useWaOverview: () => ({}),
}));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" } }) }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n), formatDateTime: (d: string | Date) => String(d), formatDate: (d: string) => `D(${d})`, formatRelativeTime: () => "2 minutes ago" }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { FunnelCard, DryRunTable } = await import("./carts-ac-parts");
const { SetupView } = await import("./carts-setup");
const { ButtonView } = await import("./carts-button");

const funnel = { windowDays: 28, abandoned: 1140, reminded: 386, orderedAfterReminder: 29, orderedWithoutReminder: 162, excluded: { not_opted_in: 402, no_phone: 151, send_failed: 3 }, valueLeft: [{ currency: "INR", minor: 41000000 }] };
const data = (extras: CartStatusExtras, ready = "ready"): WaOverview => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: ready as never, counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 28, ...extras },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});

describe("FunnelCard", () => {
  it("draws the bars in order with plain failure labels and the value left", () => {
    const out = renderToStaticMarkup(<FunnelCard extras={{ funnel }} remindersOn onRetry={() => {}} />);
    expect(out).toContain("Where your 1,140 checkouts went");
    expect(out.indexOf("Reminded")).toBeLessThan(out.indexOf("Ordered before a reminder"));
    expect(out.indexOf("No WhatsApp consent")).toBeLessThan(out.indexOf("No phone number"));
    expect(out).toContain("WhatsApp couldn&#x27;t deliver");
    expect(out).not.toContain("Shopper sent STOP"); // no count, no bar
    expect(out).toContain("is still in carts that got no reminder");
  });
  it("older api (absent): no card at all", () => {
    expect(renderToStaticMarkup(<FunnelCard extras={{}} remindersOn onRetry={() => {}} />)).toBe("");
  });
  it("null: says it could not be read with Try again, and shows no counts or zeros", () => {
    const out = renderToStaticMarkup(<FunnelCard extras={{ funnel: null }} remindersOn onRetry={() => {}} />);
    expect(out).toContain("Try again");
    expect(out).not.toMatch(/>0</);
  });
  it("reminders off: counts start when reminders are on, no bars", () => {
    const out = renderToStaticMarkup(<FunnelCard extras={{ funnel }} remindersOn={false} onRetry={() => {}} />);
    expect(out).toContain("Counts start when reminders are on");
    expect(out).not.toContain("Reminded");
  });
});

describe("coordinator decisions 2026-12-23", () => {
  it("the funnel saved-carts line shows only when carts were saved with the button", () => {
    const b = (saved: number | null) => ({ enabled: true, whatsappReady: true, embedSeen: true, counts: saved === null ? null : { saved, ordered: 0, newContacts: 0, windowDays: 28 } });
    expect(renderToStaticMarkup(<FunnelCard extras={{ funnel, cartButton: b(12) }} remindersOn onRetry={() => {}} />)).toContain("Also 12 carts saved on WhatsApp with the button.");
    expect(renderToStaticMarkup(<FunnelCard extras={{ funnel, cartButton: b(0) }} remindersOn onRetry={() => {}} />)).not.toContain("saved on WhatsApp");
    expect(renderToStaticMarkup(<FunnelCard extras={{ funnel, cartButton: b(null) }} remindersOn onRetry={() => {}} />)).not.toContain("saved on WhatsApp");
  });
  it("setup shows the connected number, Approved with no date, and the check time as relative words", () => {
    const out = renderToStaticMarkup(<SetupView data={data({ whatsappNumber: "+91 98470 12345" })} checkedAt={1} onRecheck={() => {}} />);
    expect(out).toContain("Reminders go from your own number: +91 98470 12345.");
    expect(out).toContain("Approved. Peakhour wrote it");
    expect(out).toContain("Steps checked 2 minutes ago");
  });
});

describe("SetupView", () => {
  const optIn = (v: CartStatusExtras["shopifyOptIn"]) => renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: v, shopHandle: "table-story", test: null })} onRecheck={() => {}} />);
  it("step 3: Not seen yet for false, Done when seen, Could not check for null (never Done, never Not seen)", () => {
    expect(optIn({ seen: false, lastAt: null })).toContain("Not seen yet");
    expect(optIn({ seen: true, lastAt: "2026-12-20T00:00:00Z" })).not.toContain("Not seen yet");
    const nul = optIn(null);
    expect(nul).toContain("Could not check");
    expect(nul).not.toContain("Not seen yet");
    expect(nul).toMatch(/data-step="3" data-state="unknown"/);
  });
  it("links into the store's Shopify admin from the handle, and shows only the click path when the handle is null", () => {
    expect(optIn({ seen: false, lastAt: null })).toContain("https://admin.shopify.com/store/table-story/settings/checkout");
    const out = renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: false, lastAt: null }, shopHandle: null })} onRecheck={() => {}} />);
    expect(out).not.toContain("admin.shopify.com");
    expect(out).toContain("Marketing opt-in");
  });
  it("warns when Shopify refuses to share the consent field", () => {
    expect(renderToStaticMarkup(<SetupView data={data({ shopifyConsentField: "refused" })} onRecheck={() => {}} />)).toContain("data-consent-refused");
    expect(renderToStaticMarkup(<SetupView data={data({ shopifyConsentField: "ok" })} onRecheck={() => {}} />)).not.toContain("data-consent-refused");
    expect(renderToStaticMarkup(<SetupView data={data({ shopifyConsentField: null })} onRecheck={() => {}} />)).not.toContain("data-consent-refused");
    const na = renderToStaticMarkup(<SetupView data={data({ shopifyConsentField: "no_access" })} onRecheck={() => {}} />);
    expect(na).toContain("only shoppers who agreed with Peakhour directly");
    expect(na).toContain("data-consent-field=\"no_access\"");
  });
  it("older api: the steps it cannot answer are not drawn", () => {
    const out = renderToStaticMarkup(<SetupView data={data({})} onRecheck={() => {}} />);
    expect(out).not.toContain('data-step="3"');
    expect(out).not.toContain('data-step="4"');
  });
});

describe("DryRunTable", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ leftAt: `2026-12-2${i}T10:00:00Z`, totalMinor: 590000, currency: "INR", phoneMask: i === 1 ? null : "•••4821", verdict: "no_consent" as const, at: null, firstTime: true }));
  it("shows the first 6 of the rows, a masked phone or none, and the drawn closing line", () => {
    const out = renderToStaticMarkup(<DryRunTable rows={rows} all={false} onAll={() => {}} formatNumber={(n, o) => new Intl.NumberFormat("en-US", o).format(n)} fmt={(s) => s} />);
    expect(out).toContain("Showing 6 of 8. Same rules as the real reminders, read from Shopify now.");
    expect(out).toContain("none");
    expect(out).toContain("first-time shopper, no WhatsApp consent");
  });
});

describe("ButtonView", () => {
  const btn = (b: CartStatusExtras["cartButton"]) => renderToStaticMarkup(<ButtonView data={data({ cartButton: b, shopHandle: "table-story" })} onRetry={() => {}} />);
  it("older api: says it is not available, no switch", () => {
    const out = btn(undefined);
    expect(out).toContain("not available from this version");
    expect(out).not.toContain("cb-enabled");
  });
  it("draws the preview from the store's name and sample items, tiles from the counts, and the theme editor link", () => {
    const out = btn({ enabled: true, whatsappReady: true, embedSeen: true, counts: { saved: 64, ordered: 23, newContacts: 58, windowDays: 28, alreadyOptedIn: 6 } });
    expect(out).toContain("Hi Table Story, please send my cart here.");
    expect(out).toContain("(cart TS-8K2Q)");
    expect(out).toContain("last 28 days");
    expect(out).toContain(">64<");
    expect(out).toContain("themes/current/editor");
    expect(out).not.toContain("Seen on your store");
    expect(out).toContain("had agreed before");
  });
  it("enabled null: says it could not read the setting with Try again, the switch is disabled and is never drawn as off", () => {
    const out = btn({ enabled: null, whatsappReady: true, embedSeen: null, counts: null });
    expect(out).toContain("data-button-unread");
    expect(out).toContain("Try again");
    expect(out).not.toContain("Off until you turn it on.");
    expect(out).toMatch(/id="cb-enabled"[^>]*>/);
    expect(out).toMatch(/role="switch" aria-checked="false"[^>]*disabled=""/);
  });
  it("null counts: could not be read with Try again, never 0 tiles", () => {
    const out = btn({ enabled: false, whatsappReady: true, embedSeen: null, counts: null });
    expect(out).toContain("Try again");
    expect(out).not.toContain("Carts saved on WhatsApp");
  });
});

describe("money follows the currency's own decimals (never /100)", () => {
  const fmtNum = (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n);
  const row = (currency: string, totalMinor: number) => ({ leftAt: "2026-12-20T10:00:00Z", totalMinor, currency, phoneMask: null, verdict: "no_phone" as const, at: null, firstTime: null });
  it("dry-run totals: JPY has no decimals, KWD has three", () => {
    const out = renderToStaticMarkup(<DryRunTable rows={[row("JPY", 5900), row("KWD", 5900)]} all onAll={() => {}} formatNumber={fmtNum} fmt={(s) => s} />);
    expect(out).toContain("¥5,900");
    expect(out).not.toContain("¥59");
    expect(out).toMatch(/KWD\s?5\.900/);
  });
  it("funnel value left: JPY and KWD", () => {
    const f = (currency: string, minor: number) => renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...funnel, valueLeft: [{ currency, minor }] } }} remindersOn onRetry={() => {}} />);
    expect(f("JPY", 410000)).toContain("¥410,000 is still in carts");
    expect(f("KWD", 410000)).toMatch(/KWD\s?410\.000 is still in carts/);
  });
});

describe("review round 1", () => {
  it("dry run: a 404 or NOT_FOUND is absent and draws nothing; another failure draws the error with Try again; a 200 draws rows", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    dry.value = { isPending: false, isError: true, error: { status: 404, code: "NOT_FOUND", message: "Route not found" }, data: undefined, refetch: vi.fn() };
    expect(renderToStaticMarkup(<DryRunCard />)).toBe("");
    dry.value = { isPending: false, isError: true, error: { status: 404, code: "NOT_FOUND", message: "Business not found" }, data: undefined, refetch: vi.fn() };
    expect(renderToStaticMarkup(<DryRunCard />)).toContain("Try again");
    dry.value = { isPending: false, isError: true, error: { status: 500, code: "INTERNAL" }, data: undefined, refetch: vi.fn() };
    expect(renderToStaticMarkup(<DryRunCard />)).toContain("Try again");
    dry.value = { isPending: true };
  });
  it("the button hint says On, in the cart page and cart drawer when it is on", () => {
    const on = renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: true, embedSeen: null, counts: null } })} onRetry={() => {}} />);
    expect(on).toContain("On, in the cart page and cart drawer.");
    expect(on).not.toContain("Off until you turn it on.");
  });
  it("setup rows are numbered by position: with no consent step, the test is step 3", () => {
    const out = renderToStaticMarkup(<SetupView data={data({ test: null })} onRecheck={() => {}} />);
    expect(out).toContain('data-step="3"');
    expect(out).not.toContain('data-step="4"');
  });
});

describe("review round 2", () => {
  it("a button status with no counts at all (undefined) hides the tiles instead of crashing", () => {
    const out = renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: true, embedSeen: null } as never })} onRetry={() => {}} />);
    expect(out).not.toContain("Carts saved on WhatsApp");
    expect(out).toContain("Try again");
  });
});

describe("cart button: WhatsApp unread and a quiet number", () => {
  const b = (over: Record<string, unknown>) => renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: true, embedSeen: null, counts: null, ...over } as never })} onRetry={() => {}} />);
  it("whatsappReady null says Couldn't check WhatsApp with Try again, never the not-connected note", () => {
    const out = b({ whatsappReady: null });
    expect(out).toContain("Couldn&#x27;t check WhatsApp");
    expect(out).toContain("data-button-wa-unread");
    expect(out).not.toContain("data-button-not-ready");
  });
  it("whatsappReady false still says WhatsApp is not connected", () => {
    expect(b({ whatsappReady: false })).toContain("data-button-not-ready");
  });
  it("a quiet number shows the inbox-only line", () => {
    expect(b({ hiddenReason: "quiet_number" })).toContain("Your WhatsApp number is set to inbox-only, so the button is hidden.");
    expect(b({ hiddenReason: null })).not.toContain("inbox-only");
    expect(b({})).not.toContain("inbox-only");
  });
});

// Step 3 wording (2026-12-24): a merchant followed the old step and still saw only "Email me with news and offers". The step must carry the conditions Shopify documents.
describe("step 3 wording", () => {
  const html = () => renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: false, lastAt: null }, shopHandle: "x", test: null })} onRecheck={() => {}} />).replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
  it("names the region setting and every documented condition", () => {
    const out = html();
    for (const p of STEP3_PATH) expect(out).toContain(p);
    expect(out).toContain("Show WhatsApp instead of SMS checkbox based on region");
    expect(out).toContain("Regions you choose");
    expect(out).toContain("does not get the WhatsApp box");
    expect(out).toContain("The SMS checkout option is on");
    expect(out).toContain("terms of service and a privacy policy");
    expect(out).toContain("Require customers to sign in to their account before checkout");
    expect(out).toContain("forces email");
    expect(out).toContain("wait a minute after saving");
    expect(out).toContain("private window");
    expect(out).toContain("not an email");
    expect(STEP3_MISSING).toHaveLength(5);
  });
  it("never promises the box and never names a country", () => {
    const out = html();
    expect(out).not.toMatch(/always (appear|show)|will appear|India/i);
    expect(out).toContain("your countries");
  });
});

describe("review 2026-12-24 (Shopify app review findings)", () => {
  const clean = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&ldquo;|&rdquo;/g, '"');
  const rows = [{ leftAt: "2026-12-24T08:00:00Z", totalMinor: 1000, currency: "INR", phoneMask: "•••123", verdict: "remind_at", at: "2026-12-24T10:00:00Z", firstTime: false, reminded: false }, { leftAt: "2026-12-24T07:00:00Z", totalMinor: 1000, currency: "INR", phoneMask: null, verdict: "not_due", at: null, firstTime: null, reminded: true }];
  it("dry run: reminders off or stopped shows the notice and no green promise; not_due + reminded is Already reminded", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    dry.value = { isPending: false, isError: false, data: { checkouts: rows, remindersOn: false, stopped: false }, refetch: vi.fn() };
    const off = clean(renderToStaticMarkup(<DryRunCard />));
    expect(off).toContain("Reminders are off, so nothing will be sent.");
    expect(off).toContain("Would remind at");
    expect(off).not.toContain(">Remind at");
    expect(off).toContain("Already reminded");
    dry.value = { isPending: false, isError: false, data: { checkouts: rows, remindersOn: true, stopped: true }, refetch: vi.fn() };
    expect(clean(renderToStaticMarkup(<DryRunCard />))).toContain("emergency stop");
    dry.value = { isPending: false, isError: false, data: { checkouts: rows, remindersOn: true, stopped: false }, refetch: vi.fn() };
    const on = clean(renderToStaticMarkup(<DryRunCard />));
    expect(on).not.toContain("nothing will be sent.");
    expect(on).toContain(">Remind at");
    dry.value = { isPending: true };
  });
  it("dry run: a blocker shows above the table and the rows read as 'Would'", async () => {
    const { DryRunCard } = await import("./carts-ac-parts");
    dry.value = { isPending: false, isError: false, data: { checkouts: [...rows, { ...rows[0], verdict: "send_failed", at: null }, { ...rows[0], verdict: "from_the_future", at: null }], remindersOn: true, stopped: false, blocker: "template_not_approved" }, refetch: vi.fn() };
    const out = clean(renderToStaticMarkup(<DryRunCard />));
    expect(out).toContain("not approved yet, so nothing will be sent");
    expect(out).toContain("Would remind at");
    dry.value = { isPending: true };
  });
  it("test send: a 5xx with no code is outcome-unknown; a 200 with status failed is not a success", async () => {
    const { TestSender } = await import("./carts-ac-parts");
    const { ApiError } = await import("@/lib/api");
    send.value = { mutate: () => {}, isPending: false, isError: true, isSuccess: false, error: new ApiError("INTERNAL", "boom", 503) };
    const five = clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: "•••1" }} />));
    expect(five).toContain("could not confirm whether the test was sent");
    expect(five).not.toMatch(/nothing was (sent|charged)/i);
    send.value = { mutate: () => {}, isPending: false, isError: true, isSuccess: false, error: new ApiError("OWNER_ONLY", "x", 403) };
    expect(clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: "•••1" }} />))).toContain("Only the store owner can send a test.");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "failed" }, error: null };
    const failed = clean(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: "•••1" }} />));
    expect(failed).toContain("WhatsApp couldn't deliver the last test");
    expect(failed).not.toContain("Sent at");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
  });
  it("first-time-shopper lines point at the cart button only when it can work", async () => {
    const { FunnelCard } = await import("./carts-ac-parts");
    const f = { windowDays: 30, abandoned: 10, reminded: 2, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: { not_opted_in: 5 }, valueLeft: [] };
    const card = (cartButton?: CartStatusExtras["cartButton"]) => renderToStaticMarkup(<FunnelCard extras={{ funnel: f, cartButton }} remindersOn onRetry={() => {}} />);
    const ok = { enabled: true, whatsappReady: true, embedSeen: null, counts: null };
    expect(card(ok)).toContain("/dashboard/commerce/carts/button");
    expect(card({ ...ok, whatsappReady: false })).not.toContain("/dashboard/commerce/carts/button");
    expect(card({ ...ok, hiddenReason: "assistant_paused" })).not.toContain("/dashboard/commerce/carts/button");
    expect(card(undefined)).not.toContain("/dashboard/commerce/carts/button");
    const setup = (cartButton: CartStatusExtras["cartButton"]) => renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: false, lastAt: null }, test: null, cartButton })} onRecheck={() => {}} />);
    expect(setup(ok)).toContain("/dashboard/commerce/carts/button");
    expect(setup({ ...ok, hiddenReason: "quiet_number" })).not.toContain("/dashboard/commerce/carts/button");
  });
  it("with a hiddenReason the button page shows only that line, never 'WhatsApp is not connected yet'", () => {
    for (const hiddenReason of ["assistant_paused", "quiet_number"] as const) {
      const out = clean(renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: false, hiddenReason, embedSeen: null, counts: null } })} onRetry={() => {}} />));
      expect(out).toContain("data-button-hidden");
      expect(out).not.toContain("Connect or reconnect WhatsApp");
    }
    const plain = clean(renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: false, embedSeen: null, counts: null } })} onRetry={() => {}} />));
    expect(plain).toContain("Connect or reconnect WhatsApp");
  });
  it("a recorded failed last test reads as not delivered, never 'check your phone' (review 2026-12-25)", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ test: { lastAt: "2026-12-24T10:00:00Z", status: "failed", phoneMask: "•••1" } })} onRecheck={() => {}} />));
    expect(out).toContain("WhatsApp couldn't deliver the last test.");
    expect(out).not.toMatch(/check your phone|may not have arrived/i);
  });
  it("funnel notCounting: the reason shows above the figures and zeros are not drawn as figures", async () => {
    const { FunnelCard, FunnelTiles } = await import("./carts-ac-parts");
    const zero = { windowDays: 30, abandoned: 0, reminded: 0, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: {}, valueLeft: [], notCounting: "no_whatsapp" };
    const card = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: zero }} remindersOn onRetry={() => {}} />));
    expect(card).toContain("Not counting: WhatsApp is not connected.");
    expect(card).not.toContain("No checkout was left");
    const tiles = clean(renderToStaticMarkup(<FunnelTiles funnel={zero} remindersOn compare={false} formatNumber={String} />));
    expect(tiles).toContain("Not counting yet");
    const counting = clean(renderToStaticMarkup(<FunnelCard extras={{ funnel: { ...zero, notCounting: null } }} remindersOn onRetry={() => {}} />));
    expect(counting).toContain("No checkout was left");
  });
  it("step 3 shows Checkout only before the region path", () => {
    const out = clean(renderToStaticMarkup(<SetupView data={data({ shopifyOptIn: { seen: false, lastAt: null }, shopHandle: "x", test: null })} onRecheck={() => {}} />));
    const on = out.indexOf("Checkout only");
    expect(on).toBeGreaterThan(-1);
    expect(on).toBeLessThan(out.indexOf("Show WhatsApp instead of SMS checkbox based on region"));
    expect(out).toContain("Turn on the SMS checkout option too");
  });
});

describe("review 2026-12-24 round 4 (views)", () => {
  const clean2 = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
  it("the cart button not-ready note speaks only of connecting WhatsApp, never the template", () => {
    const out = clean2(renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: false, embedSeen: null, counts: null } })} onRetry={() => {}} />));
    expect(out).toContain("Connect or reconnect WhatsApp.");
    const note = out.slice(out.indexOf("data-button-not-ready"), out.indexOf("data-button-not-ready") + 220);
    expect(note).toContain("Connect or reconnect");
    expect(note).not.toMatch(/template|approved|Meta/i);
  });
  it("the Set up page keeps the consent warnings and the two-store note", () => {
    const out = clean2(renderToStaticMarkup(<SetupView data={data({ shopifyConsentField: "no_access", shopifyOptIn: { seen: false, lastAt: null, cantTell: true }, test: null })} onRecheck={() => {}} />));
    expect(out).toContain("data-consent-field=\"no_access\"");
    expect(out).toContain("data-cant-tell");
    expect(out).toContain("Can't tell for this store");
  });
  it("a completed checkout (leftAt null) shows a dash for Left and no invented duration", () => {
    const html = clean2(renderToStaticMarkup(<DryRunTable rows={[{ leftAt: null, totalMinor: 1000, currency: "INR", phoneMask: null, verdict: "ordered", at: "2026-12-24T10:00:00Z", firstTime: null }]} all onAll={() => {}} formatNumber={String} fmt={(i) => "T" + i} />));
    expect(html).toContain("ordered T2026-12-24T10:00:00Z");
    expect(html).not.toMatch(/later|within a minute/i);
  });
  it("funnel notCounting off: the tiles and card say counts start when reminders are on, and show no zeros; earlier counts stay", async () => {
    const { FunnelCard, FunnelTiles } = await import("./carts-ac-parts");
    const zero = { windowDays: 30, abandoned: 0, reminded: 0, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: {}, valueLeft: [], notCounting: "off" };
    const tiles = clean2(renderToStaticMarkup(<FunnelTiles funnel={zero} remindersOn compare={false} formatNumber={String} />));
    expect(tiles).toContain("Counts start when reminders are on");
    expect(tiles).not.toContain("Not counting");
    const card = clean2(renderToStaticMarkup(<FunnelCard extras={{ funnel: zero }} remindersOn onRetry={() => {}} />));
    expect(card).toContain("Counts start when reminders are on.");
    expect(card).not.toContain("something is stopping");
    const earlier = { ...zero, abandoned: 10, reminded: 4 };
    const kept = clean2(renderToStaticMarkup(<FunnelCard extras={{ funnel: earlier }} remindersOn onRetry={() => {}} />));
    expect(kept).toContain("Counts start when reminders are on.");
    expect(kept).toContain("Reminded");
  });
  it("a confirmed send (200, status sent) never shows could-not-confirm", async () => {
    const { TestSender } = await import("./carts-ac-parts");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: true, data: { sentAt: "2026-12-24T10:00:00Z", status: "sent" }, error: null };
    const out = clean2(renderToStaticMarkup(<TestSender extras={{ test: null, profilePhoneMask: "•••1" }} />));
    expect(out).toContain("Sent at");
    expect(out).not.toContain("could not confirm");
    send.value = { mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null };
  });
});
