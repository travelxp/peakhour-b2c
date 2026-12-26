// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { RunningOffer } from "@/lib/api/commerce-offers";

const h = vi.hoisted(() => ({ add: { mutate: vi.fn(), isPending: false }, stop: { mutate: vi.fn(), isPending: false } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({ useAddOfferCode: () => h.add, useStopOffer: () => h.stop }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${m / 100}` }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatDate: () => "14 Dec", formatDateOrNull: () => "14 Dec" }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { shopDomain: "shop.example" }, path: (p: string) => p }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { OfferList } = await import("./offers-running");

const offer = (o: Partial<RunningOffer> = {}): RunningOffer => ({
  campaignId: "c1", actionId: "a1", title: "10% off Plum cake spice mix", archetype: "bundle", state: "live", startsAt: null, endsAt: "2026-12-14T00:00:00Z", depthPercent: 10, can: { ship: false, stop: true },
  codes: { reach: "code", codes: [{ id: "k1", channel: "whatsapp", code: "WA10", state: "live", usageLimit: 20, used: 12 }], pool: 40, unallocated: 20, sentences: [], suggestion: { channel: "instagram", code: "IG10", upToOrders: 40 } },
  orders: 15, discountGivenMinor: 124000, spendLimitMinor: 400000, currency: "INR", ...o,
});
let container: HTMLDivElement;
let root: Root;
const show = (o: RunningOffer, codeWriting: "on" | "stage" = "on", canDecide = true) => act(() => root.render(<OfferList offers={[o]} ended={false} canDecide={canDecide} codeWriting={codeWriting} timezone={null} />));
const btn = (label: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
beforeEach(() => { h.add = { mutate: vi.fn(), isPending: false }; container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("Add a code for the next place", () => {
  it("offers the next place with its plain code, the orders it could take and the room it comes from, free", () => {
    show(offer());
    expect(container.textContent).toContain("Add a code for Instagram");
    expect(container.textContent).toContain("IG10 · up to 40 orders from the room left in this offer's INR 4000");
    expect(btn("Add code")!.textContent).toContain("free");
  });
  it("asks first, then adds that place with no code typed and no limit (the api picks the code and the even share)", () => {
    show(offer());
    act(() => btn("Add code")!.click());
    expect(h.add.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Add a code for Instagram?");
    const confirm = [...document.body.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Add code").at(-1)!;
    act(() => confirm.click());
    expect(h.add.mutate.mock.calls[0]![0]).toEqual({ campaignId: "c1", channel: "instagram" });
  });
  it("is not offered when the offer has no suggestion, writes no codes yet, is automatic, or the viewer cannot decide", () => {
    show(offer({ codes: { ...offer().codes, suggestion: null } }));
    expect(container.textContent).not.toContain("Add a code for Instagram");
    show(offer(), "stage");
    expect(container.textContent).not.toContain("Add a code for Instagram");
    show(offer({ codes: { reach: "automatic", codes: [], pool: null, unallocated: null, sentences: [], suggestion: null } }));
    expect(container.textContent).not.toContain("Add a code for Instagram");
    show(offer(), "on", false);
    expect(container.textContent).not.toContain("Add a code for Instagram");
  });
});
