// @vitest-environment jsdom
// OF-5: "See results" on every Running row and every Ended row (a Scheduled offer opens the same screen). Not on an offer that never reached the store.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { RunningOffer } from "@/lib/api/commerce-offers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({ useAddOfferCode: () => ({ mutate: vi.fn(), isPending: false }), useStopOffer: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${m / 100}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: () => "14 Dec", formatDateOrNull: () => "14 Dec" }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: null, path: (p: string) => p }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { OfferList } = await import("./offers-running");

const offer = (o: Partial<RunningOffer> = {}): RunningOffer => ({
  campaignId: "c1", actionId: "a1", title: "10% off Plum cake spice mix", archetype: "bundle", state: "live", startsAt: null, endsAt: "2026-12-14T00:00:00Z", depthPercent: 10, can: { ship: false, stop: true },
  codes: { reach: "automatic", codes: [], pool: null, unallocated: null, sentences: [], suggestion: null },
  orders: 15, discountGivenMinor: 124000, spendLimitMinor: 400000, currency: "INR", ...o,
} as RunningOffer);
let container: HTMLDivElement;
let root: Root;
const show = (o: RunningOffer, ended = false) => act(() => root.render(<OfferList offers={[o]} ended={ended} canDecide codeWriting="on" timezone={null} />));
const link = () => container.querySelector("a[href^='/dashboard/commerce/offers/']");
beforeEach(() => { container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe("See results", () => {
  it("is on a Running offer, opening that offer's results", () => {
    show(offer({ campaignId: "abc123" }));
    expect(link()?.textContent).toBe("See results");
    expect(link()?.getAttribute("href")).toBe("/dashboard/commerce/offers/abc123");
  });
  it("is on an Ended and a Stopped offer, and on a Scheduled one", () => {
    for (const state of ["ended", "stopped", "scheduled"] as const) {
      show(offer({ state }), state !== "scheduled");
      expect(link()?.textContent).toBe("See results");
    }
  });
  it("is not on an offer that never reached the store (failed, held, pending)", () => {
    for (const state of ["failed", "held", "pending"] as const) {
      show(offer({ state }));
      expect(link()).toBeNull();
    }
  });
});
