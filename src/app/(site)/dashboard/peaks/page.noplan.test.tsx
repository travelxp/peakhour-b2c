import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * A1: the Peaks page for a business with no active plan, rendered through the real page: one sentence and the plan link, no cap, no reset date,
 * and the pack cards present but switched off with the reason (Peaks bought now could not be spent).
 */
const h = vi.hoisted(() => ({ balance: undefined as unknown, loading: false }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-query")>()), useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/upgrade/payment-modal-lazy", () => ({ PaymentModal: () => null }));
vi.mock("@/components/media/storage-peaks-card", () => ({ StoragePeaksCard: () => null }));
vi.mock("@/components/dashboard/shopper-cap-card", () => ({ ShopperCapCard: () => null }));
vi.mock("@/components/peaks/peaks-overview", () => ({ PeaksOverview: () => null }));
vi.mock("@/hooks/use-inbox-desk", () => ({ useTeamTimeZone: () => ({ kind: "zone", zone: "Asia/Kolkata" }) }));
vi.mock("@/components/console/window-picker", () => ({ WindowPicker: () => null }));
vi.mock("@/components/peaks/shopper-charges-card", () => ({ ShopperChargesCard: () => null }));
vi.mock("@/components/peaks/record-links-card", () => ({ RecordLinksCard: () => null }));
vi.mock("@/components/peaks/record-parts", () => ({ PeaksTabs: () => null }));
vi.mock("@/hooks/use-peaks-packs", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-peaks-packs")>()),
  usePeaksPacks: () => ({
    isLoading: false,
    isError: false,
    data: { countryStatus: "live", packs: [{ key: "p1", name: "Small", credits: 1000, amount: "5.00", currency: "USD", purchasable: true, blockedReason: null }] },
  }),
}));
vi.mock("@/hooks/use-credits", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-credits")>()),
  useCreditsBalance: () => ({ data: h.loading ? undefined : h.balance, isLoading: h.loading }),
  useCreditsRateCard: () => ({ data: { useCases: [] }, isLoading: false }),
  useCreditsWindowLimits: () => ({}),
}));

const { default: PeaksPage } = await import("./page");

const base = { unlimited: false, plan: "suite", metric: "ai.credits.consumed", hardCap: 5000, softCap: 4500, used: 100, chargedUsed: 100, blocked: false, remaining: 4900, boostAddonKey: null, topUpBalance: 0, topUpDrawn: 0, topUpUsable: true, resetAt: "2026-09-12T06:19:00Z", windowStartAt: "2026-08-12T00:00:00Z" };
const noPlan = { ...base, state: "no_plan", plan: "none", hardCap: 0, softCap: 0, used: 0, chargedUsed: 0, blocked: true, remaining: 0, topUpBalance: 400, topUpUsable: false, resetAt: undefined, windowStartAt: undefined };

describe("the Peaks page with no active plan (A1)", () => {
  it("says no active plan with the plan link, with no cap, reset date or 'reset on your billing date' header", () => {
    h.balance = noPlan;
    const html = renderToStaticMarkup(<PeaksPage />);
    expect(html).toContain("No active subscription. Choose a subscription to resume.");
    expect(html).toContain('href="/dashboard/settings/billing"');
    expect(html).not.toMatch(/Resets on|remaining|% used|reset on your billing date/);
  });

  it("switches buying off with the reason and does not sell packs that cannot be spent", () => {
    h.balance = noPlan;
    const html = renderToStaticMarkup(<PeaksPage />);
    expect(html).toContain("Peaks can&#x27;t be spent without an active subscription, so buying is switched off.");
    expect(html.match(/buying is switched off/g)).toHaveLength(1); // the description says it once
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Buy · [^<]*<\/button>/);
  });

  it("buying waits for the balance: while it loads, Buy is disabled (never live and then off)", () => {
    h.loading = true;
    h.balance = base;
    const html = renderToStaticMarkup(<PeaksPage />);
    h.loading = false;
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Buy · [^<]*<\/button>/);
  });

  it("an ordinary balance is unchanged: no warning banner, its reset line and a live Buy", () => {
    h.balance = base;
    const html = renderToStaticMarkup(<PeaksPage />);
    expect(html).toContain("Your subscription adds 5,000 each month.");
    expect(html).not.toContain("is not answering shoppers");
    expect(html).not.toContain("No active subscription");
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Buy · [^<]*<\/button>/);
  });
});
