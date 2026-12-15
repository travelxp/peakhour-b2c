// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { WaitingOfferIdea } from "@/lib/api/commerce-offers";

const h = vi.hoisted(() => ({
  access: { known: true, canDecide: true, canAct: true },
  approve: { mutate: vi.fn(), isPending: false },
  dismiss: { mutate: vi.fn(), isPending: false, variables: undefined },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useApproveOffer: () => h.approve, useDismissOfferIdea: () => h.dismiss }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { shopDomain: "shop.example" }, path: (p: string) => p }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number) => String(n), formatRelativeTime: () => "yesterday", formatDateTime: () => "8 Dec" }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/commerce/offers" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const { WaitingIdeas, NO_IDEAS_TITLE, ideaFacts } = await import("./offers-ideas");

const idea = (o: Partial<WaitingOfferIdea> = {}): WaitingOfferIdea => ({
  id: "r1", title: "15% off pepper", subtitle: null, archetype: "bundle", depthPercent: 15, durationHours: 168, reason: "Selling slowly", criticLine: null, withdrawn: null,
  productCount: 1, canCode: true, peaksCharged: 10, peaksUnits: 1, createdAt: "2026-12-08T06:10:00Z", ...o,
});

let container: HTMLDivElement;
let root: Root;
const show = (ideas: WaitingOfferIdea[], codeWriting: "on" | "stage" = "on", canDecide = true) => act(() => root.render(<WaitingIdeas ideas={ideas} codeWriting={codeWriting} canDecide={canDecide} />));
const btn = (label: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label)) as HTMLButtonElement | undefined;
const radio = (v: string) => container.querySelector(`button[role="radio"][value="${v}"]`) as HTMLButtonElement;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.approve = { mutate: vi.fn(), isPending: false };
  h.dismiss = { mutate: vi.fn(), isPending: false, variables: undefined };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("waiting offer ideas", () => {
  it("empty list says so", () => {
    show([]);
    expect(container.textContent).toContain(NO_IDEAS_TITLE);
  });

  it("shows what the idea cost; an unrecorded cost is never free", () => {
    show([idea({ peaksCharged: null, peaksUnits: null })]);
    expect(container.textContent).toContain("Cost not recorded");
    expect(container.textContent).not.toMatch(/\b0 Peaks\b|No Peaks charged/);
  });

  it("approve asks first, then sends Automatic", () => {
    show([idea()]);
    act(() => btn("Approve")!.click());
    expect(h.approve.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Start this offer?");
    expect(document.body.textContent).toContain("shop.example");
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).toEqual({ id: "r1", reach: "automatic", codeChannels: undefined });
  });

  it("With a code sends the picked places", () => {
    show([idea()]);
    act(() => radio("code").click());
    expect(container.textContent).toContain("Where each code is used");
    act(() => btn("Approve")!.click());
    expect(document.body.textContent).toContain("Start this offer with 2 codes?");
    act(() => btn("Start offer")!.click());
    expect(h.approve.mutate.mock.calls[0]![0]).toEqual({ id: "r1", reach: "code", codeChannels: ["whatsapp", "email"] });
  });

  it("With a code is greyed with its reason while code writing is off", () => {
    show([idea()], "stage");
    expect(radio("code").disabled).toBe(true);
    expect(container.textContent).toContain("not switched on yet");
  });

  it("a store that cannot code says so", () => {
    show([idea({ canCode: false })]);
    expect(radio("code").disabled).toBe(true);
    expect(container.textContent).toContain("can't take discount codes");
  });

  it("a withdrawn idea cannot be approved", () => {
    show([idea({ withdrawn: "A reviewer found a loss." })]);
    expect(btn("Approve")).toBeUndefined();
    expect(container.textContent).toContain("can't be approved");
  });

  it("a viewer reads only: Approve is off with the role line", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show([idea()], "on", false);
    expect(btn("Approve")!.disabled).toBe(true);
    expect(btn("Not now")!.disabled).toBe(true);
    expect(container.textContent).toContain("Only an owner or admin");
  });

  it("Not now dismisses the idea", () => {
    show([idea()]);
    act(() => btn("Not now")!.click());
    expect(h.dismiss.mutate.mock.calls[0]![0]).toEqual({ id: "r1" });
  });

  it("facts leave out what is not known", () => {
    expect(ideaFacts({ depthPercent: null, durationHours: null, productCount: 0 })).toBe("Discount not set");
    expect(ideaFacts({ depthPercent: 10, durationHours: 24, productCount: 2 })).toBe("10% off for 1 day on 2 products");
  });
});
