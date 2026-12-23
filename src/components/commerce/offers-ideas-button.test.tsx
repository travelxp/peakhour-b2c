// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  offers: {} as Record<string, unknown>,
  access: { known: true, canDecide: true, canAct: true },
  ideas: { mutate: vi.fn(), isPending: false },
  replace: vi.fn(),
  engine: { data: { offersEngine: "on" } } as Record<string, unknown>,
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({ useOffers: () => h.offers, useGetCampaignIdeas: () => h.ideas }));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => h.engine }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: undefined, store: null, path: (p: string) => p }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/offers", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/hooks/use-commerce-recommendations", () => ({ useCommerceRecommendations: () => ({ data: { items: [] }, isPending: false, isError: false }) }));

const { OffersHeaderActions } = await import("./offers-page");

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OffersHeaderActions />));
const btn = (label: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.offers = { data: { campaignIdeasPeaks: 5 }, isError: false, isPending: false };
  h.access = { known: true, canDecide: true, canAct: true };
  h.ideas = { mutate: vi.fn(), isPending: false };
  h.replace = vi.fn();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("the Offers header", () => {
  it("has Describe your own offer (opens the composer) beside Get campaign ideas, and no engine button", () => {
    show();
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Describe your own offer")!;
    expect(link.getAttribute("href")).toBe("?tab=describe");
    expect(btn("Get campaign ideas")!.textContent).toContain("· 5 Peaks");
    expect(container.textContent).not.toContain("Offers Engine");
  });
});

describe("Get campaign ideas", () => {
  it("shows the api's price on the button, asks first, then presses once", () => {
    show();
    expect(btn("Get campaign ideas")!.textContent).toContain("5 Peaks");
    act(() => btn("Get campaign ideas")!.click());
    expect(h.ideas.mutate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Cost:");
    act(() => [...document.body.querySelectorAll("button")].filter((b) => b.textContent === "Get campaign ideas").pop()!.click());
    expect(h.ideas.mutate).toHaveBeenCalledTimes(1);
  });

  it("no price row: the press is off and says so, never free", () => {
    h.offers = { data: { campaignIdeasPeaks: null }, isError: false, isPending: false };
    show();
    expect(btn("Get campaign ideas")!.disabled).toBe(true);
    expect(container.textContent).toContain("not available right now");
    expect(container.textContent).not.toMatch(/free/i);
  });

  it("while the offers load there is no price and no press", () => {
    h.offers = { data: undefined, isError: false, isPending: true };
    show();
    expect(btn("Get campaign ideas")!.disabled).toBe(true);
    expect(btn("Get campaign ideas")!.textContent).not.toContain("Peaks");
  });

  it("a failed read is off with its reason, not a made-up price", () => {
    h.offers = { data: undefined, isError: true, isPending: false };
    show();
    expect(btn("Get campaign ideas")!.disabled).toBe(true);
    expect(container.textContent).toContain("Couldn't read the price");
  });

  it("a viewer cannot press", () => {
    h.access = { known: true, canDecide: false, canAct: false };
    show();
    expect(btn("Get campaign ideas")!.disabled).toBe(true);
  });

  it("while it runs the button says so and cannot be pressed twice", () => {
    h.ideas = { mutate: vi.fn(), isPending: true };
    show();
    expect(btn("Writing")!.disabled).toBe(true);
  });

  it("a refusal shows its words and its one link; a set that comes back opens Campaign ideas", () => {
    show();
    act(() => btn("Get campaign ideas")!.click());
    act(() => [...document.body.querySelectorAll("button")].filter((b) => b.textContent === "Get campaign ideas").pop()!.click());
    const opts = h.ideas.mutate.mock.calls[0]![1] as { onError: (e: unknown) => void; onSuccess: (a: unknown) => void };
    act(() => opts.onError(new ApiError("PEAKS_LOW", "Peakhour paused this because your Peaks are low.", 402)));
    expect(container.textContent).toContain("your Peaks are low");
    expect(container.querySelector('a[href="/dashboard/peaks"]')).not.toBeNull();
    act(() => opts.onSuccess({ created: 2 }));
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/offers?tab=campaign", { scroll: false });
    expect(container.textContent).toContain("2 campaign ideas written");
  });

  it("the notice cannot set the header's width: capped, shrinkable, and breaks an unbroken token (the header's actions track is shrink-0)", () => {
    show();
    act(() => btn("Get campaign ideas")!.click());
    act(() => [...document.body.querySelectorAll("button")].filter((b) => b.textContent === "Get campaign ideas").pop()!.click());
    const opts = h.ideas.mutate.mock.calls[0]![1] as { onSuccess: (a: unknown) => void };
    act(() => opts.onSuccess({ created: 0, reason: "nothing_new", message: "Everything Peakhour found is already waiting for you or was answered recently. ".repeat(4) }));
    const cls = container.querySelector('[data-slot="ideas-notice"]')!.className;
    for (const c of ["max-w-sm", "min-w-0", "wrap-break-word"]) expect(cls).toContain(c);
  });

  it("nothing found does not move the tab and is not a problem", () => {
    show();
    act(() => btn("Get campaign ideas")!.click());
    act(() => [...document.body.querySelectorAll("button")].filter((b) => b.textContent === "Get campaign ideas").pop()!.click());
    const opts = h.ideas.mutate.mock.calls[0]![1] as { onSuccess: (a: unknown) => void };
    act(() => opts.onSuccess({ created: 0, reason: "nothing_new", message: "Everything Peakhour found is already waiting." }));
    expect(h.replace).not.toHaveBeenCalled();
    expect(container.querySelector('[data-slot="ideas-notice"]')!.getAttribute("data-tone")).toBe("info");
  });
});
