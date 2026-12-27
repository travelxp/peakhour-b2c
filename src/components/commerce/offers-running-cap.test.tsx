// @vitest-environment jsdom
// A capped offer says its real discount (2026-12-24): "5% off" alone was not true of a GBP 18,099.00 product with a GBP 453.92 limit per order.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { discountWords, type OfferCap, type RunningOffer } from "@/lib/api/commerce-offers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({ useAddOfferCode: () => ({ mutate: vi.fn(), isPending: false }), useStopOffer: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: () => "31 Dec", formatDateOrNull: () => "31 Dec" }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: null, path: (p: string) => p }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { OfferList } = await import("./offers-running");

const money = (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}`;
const cap: OfferCap = { perOrderMinor: 45392, currency: "GBP", depthPercent: 5, real: { percentLow: 2.5, percentHigh: 2.5, orderLowMinor: 1809900, orderHighMinor: 1809900 } };
const offer = (o: Partial<RunningOffer> = {}): RunningOffer => ({
  campaignId: "c1", actionId: "a1", title: "5% off", archetype: "volume_tier", state: "live", startsAt: null, endsAt: "2026-12-31T00:00:00Z", depthPercent: 5, can: { ship: false, stop: true },
  codes: { reach: "automatic", codes: [], pool: null, unallocated: null, sentences: [], suggestion: null },
  orders: 0, discountGivenMinor: 0, spendLimitMinor: null, currency: "GBP", ...o,
} as RunningOffer);
let container: HTMLDivElement;
let root: Root;
const show = (o: RunningOffer) => act(() => root.render(<OfferList offers={[o]} ended={false} canDecide codeWriting="on" timezone={null} />));
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("the discount line of a capped offer", () => {
  it("says the limit and what it leaves, on the card", () => {
    show(offer({ cap }));
    expect(container.textContent).toContain("5% off, up to GBP 453.92 an order (about 2.5% on an order of GBP 18099.00) · Ends 31 Dec");
  });
  it("an offer with no limit, or from an older api, is unchanged", () => {
    show(offer());
    expect(container.textContent).toContain("5% off · Ends 31 Dec");
    expect(container.textContent).not.toContain("up to");
  });
  it("claims no percentage when the api sends none", () => {
    expect(discountWords({ depthPercent: 5, cap: { ...cap, real: undefined } }, money)).toBe("5% off, up to GBP 453.92 an order");
  });
  it("gives a range for several prices, says 'at most' when the live limit may be lower, and names a gift", () => {
    const range = { percentLow: 2.5, percentHigh: 5, orderLowMinor: 500000, orderHighMinor: 1809900 };
    expect(discountWords({ depthPercent: 5, cap: { ...cap, real: range } }, money)).toBe("5% off, up to GBP 453.92 an order (about 2.5% to 5% on orders of GBP 5000.00 to GBP 18099.00)");
    expect(discountWords({ depthPercent: 5, cap: { ...cap, mayBeLower: true } }, money)).toContain("(at most about 2.5% on an order of");
    expect(discountWords({ depthPercent: 5, cap: { ...cap, gift: true } }, money)).toContain("on a gift of GBP 18099.00");
  });
});
