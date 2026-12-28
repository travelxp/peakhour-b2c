/** MERGE BEFORE api#2747 (2026-12-25): the screens draw every value the api's cartButton status can hold. */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { WaOverview } from "@/lib/wa-marketing";
import type { CartStatusExtras } from "@/lib/carts-ac";

const mutate = vi.fn();
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, orgs: [{ _id: "o", role: "owner" }] }), useOptionalAuth: () => undefined }));
// the card's blocked state (carts-button-block.test.tsx drives it for real)
vi.mock("@/hooks/use-inbox-desk", () => ({ useSetAiPause: () => ({}), useSetWhatsappOrderOnly: () => ({}) }));
vi.mock("@/hooks/use-wa-channel", () => ({ useWaConnection: () => ({ isPending: false, isError: false, data: { connected: false } }) }));
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => ({ mutate, isPending: false, isError: false, error: null }),
  useSendCartTest: () => ({ mutate: () => {}, isPending: false, isError: false, isSuccess: false, error: null }),
  useCartDryRun: () => ({ isPending: true }),
  useCartPreview: () => ({ isPending: true }),
  useCartOptions: () => ({ isPending: true }),
  useWaOverview: () => ({}),
  recheckDryRun: vi.fn(),
}));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { name: "Table Story", currency: "INR" } }) }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: String, formatDateTime: String, formatDate: String, formatRelativeTime: () => "now" }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { FunnelCard } = await import("./carts-ac-parts");
const { SetupView } = await import("./carts-setup");
const { ButtonView } = await import("./carts-button");

const clean = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const SHARED = "This WhatsApp number is shared with another business, so shoppers' messages cannot be matched to this store";
const data = (extras: CartStatusExtras): WaOverview => ({
  supported: true,
  stopped: false,
  settings: { cartRecovery: { enabled: true, delayMinutes: 60, secondReminder: true }, broadcasts: { enabled: false }, frequencyCap: { max: 1, perDays: 3 } },
  recovery: { ready: "ready" as never, counts: { watching: 0, reminded: 0, recovered: 0 }, recoveredRevenue: [], windowDays: 28, ...extras },
  ratesAsOf: "2026-12-23",
  currency: "INR",
});
const button = (over: object) => clean(renderToStaticMarkup(<ButtonView data={data({ cartButton: { enabled: true, whatsappReady: true, embedSeen: null, counts: null, ...over } as never })} onRetry={() => {}} />));
const BTN = "/dashboard/commerce/carts/button";

describe("the cart button page, for every value of the api's cartButton status", () => {
  it("hiddenReason: only that sentence, never 'not connected'", () => {
    for (const hiddenReason of ["assistant_paused", "quiet_number"] as const) {
      const out = button({ whatsappReady: false, hiddenReason, notReadyReason: "api words" });
      expect(out).toContain(`data-button-blocked="${hiddenReason}"`);
      expect(out).not.toContain("to use this");
      expect(out).not.toContain("api words");
    }
    expect(button({ whatsappReady: false, hiddenReason: "assistant_paused" })).toContain("Your assistant is paused, so the button is hidden.");
  });
  it("hiddenReason null and not ready: not connected, with the button that connects", () => {
    const out = button({ whatsappReady: false, hiddenReason: null, notReadyReason: null });
    expect(out).toContain("Connect WhatsApp to use this.");
  });
  it("a long notReadyReason is shown whole, in place of 'not connected', with Raise a ticket", () => {
    const out = button({ whatsappReady: false, hiddenReason: null, notReadyReason: SHARED });
    expect(out).toContain(`${SHARED}.`);
    expect(out).toContain("Raise a ticket");
    expect(out).not.toContain("to use this");
  });
  it("blocked and not added: no switch at all; added: the switch stays so it can be turned off, without claiming it is on the cart page", () => {
    const blocked: object[] = [{ hiddenReason: "quiet_number" }, { hiddenReason: "assistant_paused" }, { whatsappReady: false }, { whatsappReady: false, notReadyReason: SHARED }];
    for (const over of blocked) {
      expect(button({ ...over, enabled: false }), JSON.stringify(over)).not.toContain('role="switch"');
      const on = button({ ...over, enabled: true });
      expect(on, JSON.stringify(over)).toContain('role="switch"');
      expect(on).not.toMatch(/<button[^>]*disabled[^>]*role="switch"|<button[^>]*role="switch"[^>]*disabled=""/);
      expect(on).not.toContain("On, in the cart page");
    }
    expect(button({ enabled: false })).toContain('role="switch"');
    expect(button({})).toContain("On, in the cart page");
  });
  it("whatsappReady null: couldn't check with Try again, no not-ready line; enabled null: couldn't read with Try again", () => {
    const out = button({ whatsappReady: null, notReadyReason: null });
    expect(out).toContain("data-button-wa-unread");
    expect(out).not.toContain("data-button-blocked");
    expect(button({ enabled: null })).toContain("data-button-unread");
  });
  it("ready: not blocked", () => {
    expect(button({})).not.toContain("data-button-blocked");
  });
});

describe("lines that point at the cart button", () => {
  const f = { windowDays: 30, abandoned: 10, reminded: 2, orderedAfterReminder: 0, orderedWithoutReminder: 0, excluded: { not_opted_in: 5 }, valueLeft: [] };
  const card = (cartButton?: CartStatusExtras["cartButton"]) => renderToStaticMarkup(<FunnelCard extras={{ funnel: f, cartButton }} remindersOn onRetry={() => {}} />);
  const setup = (cartButton: CartStatusExtras["cartButton"]) => renderToStaticMarkup(<SetupView data={data({ test: null, cartButton })} onRecheck={() => {}} />);
  const ok = { enabled: true, whatsappReady: true, embedSeen: null, counts: null };
  it("point at it only when WhatsApp is ready and nothing hides it", () => {
    expect(card(ok)).toContain(BTN);
    expect(setup(ok)).toContain(BTN);
    const closed: Array<Partial<NonNullable<CartStatusExtras["cartButton"]>>> = [{ whatsappReady: false }, { whatsappReady: null }, { hiddenReason: "assistant_paused" }, { hiddenReason: "quiet_number" }, { whatsappReady: false, notReadyReason: SHARED }];
    for (const over of closed) {
      expect(card({ ...ok, ...over }), JSON.stringify(over)).not.toContain(BTN);
      expect(setup({ ...ok, ...over }), JSON.stringify(over)).not.toContain(BTN);
    }
    expect(card(undefined)).not.toContain(BTN);
    expect(setup(undefined as never)).not.toContain(BTN);
  });
});
