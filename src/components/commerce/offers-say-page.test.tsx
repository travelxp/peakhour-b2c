// @vitest-environment jsdom
// RC2-PREFILL: the page reads ?say=, hands it to the composer and takes it out of the address.
// (the original header follows) A link that names an idea (`?item=`) lands on it: Waiting and Campaign ideas both read it. An idea outside the lists is read by id and shown at the top;
// a failed read says so with a retry (never "gone"); an idea that is not there is ItemGone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({
  search: "tab=describe&say=An%20offer%20on%20Silk%20Saree%20%26%20Co",
  replace: vi.fn(),
  offers: {} as Record<string, unknown>,
  recs: {} as Record<string, unknown>,
  oneWaiting: {} as Record<string, unknown>,
  oneRec: {} as Record<string, unknown>,
  waitingAsked: [] as unknown[],
  recAsked: [] as unknown[],
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-commerce-offers", () => ({
  useOffers: () => h.offers,
  useGetCampaignIdeas: () => ({ mutate: vi.fn(), isPending: false }),
  useDismissOfferIdea: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
  useWaitingIdea: (id: string | null, enabled: boolean) => { h.waitingAsked.push([id, enabled]); return enabled ? h.oneWaiting : { data: undefined, isPending: false, isError: false }; },
}));
vi.mock("@/hooks/use-commerce-recommendations", () => ({
  useCommerceRecommendations: () => h.recs,
  useRecommendation: (id: string | null, enabled: boolean) => { h.recAsked.push([id, enabled]); return enabled ? h.oneRec : { data: undefined, isPending: false, isError: false }; },
}));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => ({ data: { offersEngine: "on" } }) }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ known: true, canDecide: true, canAct: true }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ merchantId: "s1", store: null, path: (p: string) => p }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/offers", useSearchParams: () => new URLSearchParams(h.search) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/commerce/commerce-states", () => ({ CommerceGate: ({ children }: { children: React.ReactNode }) => <>{children}</>, ConnectStore: () => null, isNoStore: () => false }));
vi.mock("@/components/commerce/store-required", () => ({ StoreRequired: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/commerce/offers-engine-card", () => ({ OffersEngineCard: () => null }));
vi.mock("@/components/commerce/offers-composer", () => ({ OfferComposer: ({ initialText }: { initialText?: string }) => <textarea data-testid="box" defaultValue={initialText} /> }));
vi.mock("@/components/commerce/offers-running", () => ({ OfferList: () => null }));
vi.mock("@/components/commerce/offers-ideas", () => ({ WaitingIdeas: ({ ideas }: { ideas: { id: string }[] }) => <p data-testid="waiting">{ideas.map((i) => i.id).join(",")}</p> }));


const { OffersPage } = await import("./offers-page");

let container: HTMLDivElement;
let root: Root;
const show = () => act(() => root.render(<OffersPage />));
beforeEach(() => {
  h.search = "tab=describe&say=An%20offer%20on%20Silk%20Saree%20%26%20Co";
  h.replace = vi.fn();
  h.offers = { data: { waiting: [], offers: [], canDecide: true, timezone: "UTC", codeWriting: false, engineSkip: null }, isPending: false, isError: false };
  h.recs = { data: { items: [] }, isPending: false, isError: false, refetch: vi.fn() };
  h.oneWaiting = { data: undefined, isPending: false, isError: false };
  h.oneRec = { data: undefined, isPending: false, isError: false };
  h.waitingAsked = [];
  h.recAsked = [];
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); document.body.innerHTML = ""; });

describe("RC2-PREFILL: ?say= on the offers page", () => {
  it("hands the sentence to the composer, decoded", () => {
    show();
    expect((container.querySelector("[data-testid=box]") as HTMLTextAreaElement).value).toBe("An offer on Silk Saree & Co");
  });
  it("takes say out of the address after the first render, keeping tab, without scrolling", () => {
    show();
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/offers?tab=describe", { scroll: false });
  });
  it("keeps the sentence in the box after say is gone from the address", () => {
    show();
    h.search = "tab=describe";
    show();
    expect((container.querySelector("[data-testid=box]") as HTMLTextAreaElement).value).toBe("An offer on Silk Saree & Co");
  });
  it("no say: nothing is replaced and the box is empty", () => {
    h.search = "tab=describe";
    show();
    expect(h.replace).not.toHaveBeenCalled();
    expect((container.querySelector("[data-testid=box]") as HTMLTextAreaElement).value).toBe("");
  });
});
