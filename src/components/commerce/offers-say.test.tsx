// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({
  noZone: false,
  access: { known: true, canDecide: true, canAct: true },
  blockers: {} as Record<string, unknown>,
  turn: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  refine: { mutate: vi.fn(), isPending: false },
  approve: { mutate: vi.fn(), isPending: false },
  abandon: { mutate: vi.fn() },
  requote: { mutate: vi.fn(), isPending: false },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => h.access }));
vi.mock("@/hooks/use-commerce-money", () => ({ useCommerceMoney: () => (m: number, c: string) => `${c} ${(m / 100).toFixed(2)}` }));
vi.mock("@/hooks/use-commerce-offers", () => ({ useComposeBlockers: () => h.blockers, useComposeGroups: () => ({ data: undefined, isError: false, refetch: vi.fn() }), useComposeTurn: () => h.turn, useComposeRefine: () => h.refine, useComposeApprove: () => h.approve, useComposeAbandon: () => h.abandon, useComposeRequote: () => h.requote, useOffers: () => ({ data: { timezone: "Asia/Kolkata", offers: [] } }), useCurrentBusinessId: () => () => "b1", useOffersWhileSettingUp: () => ({ data: undefined, refetch: () => undefined, dataUpdatedAt: 9e15 }), useDismissOfferIdea: () => ({ mutate: () => undefined, isPending: false }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (iso: string) => `d:${iso.slice(0, 10)}`, formatDateOrNull: (iso: string) => (h.noZone ? null : `d:${iso.slice(0, 10)}`), formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-offers-engine", () => ({ useOffersEngine: () => ({ data: { offersEngine: "on" } }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ path: (p: string) => p }) }));
// SO6: the composer is keyed by the business it is on (a switch drops the old card)
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const { OfferComposer } = await import("./offers-composer");
const { cleanSay } = await import("@/lib/offer-say");
const { toast } = await import("sonner");


let container: HTMLDivElement;
let root: Root;
const SAY = "An offer on Silk Saree & Co #1 100%";
const show = async (initialText?: string) => { await act(async () => { root.render(<OfferComposer initialText={initialText} />); }); };
const box = () => container.querySelector("textarea") as HTMLTextAreaElement;
const btn = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined;

beforeEach(() => {
  h.access = { known: true, canDecide: true, canAct: true };
  h.blockers = { data: { canDescribe: true, blockers: [] }, isPending: false };
  h.turn = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };
  h.abandon = { mutate: vi.fn() };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("RC2-PREFILL: the composer starts from a sentence in the address", () => {
  it("fills the box and sends nothing", async () => {
    await show(SAY);
    expect(box().value).toBe(SAY);
    expect(h.turn.mutateAsync).not.toHaveBeenCalled();
    expect(h.turn.mutate).not.toHaveBeenCalled();
    expect(btn("Show me the offer")!.disabled).toBe(false);
  });
  it("no sentence leaves the box empty, as before", async () => {
    await show();
    expect(box().value).toBe("");
    expect(btn("Show me the offer")!.disabled).toBe(true);
  });
  it("a hostile sentence is text, capped at 600", async () => {
    const hostile = `<script>alert(1)</script>${"x".repeat(700)}`;
    await show(hostile);
    expect(box().value.length).toBe(600);
    expect(box().value.startsWith("<script>alert(1)</script>")).toBe(true);
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("<script>");
  });
  it("cleanSay: trims, caps, drops a non-string", () => {
    expect(cleanSay("  hi  ")).toBe("hi");
    expect(cleanSay("a".repeat(601)).length).toBe(600);
    expect(cleanSay(["a"])).toBe("");
    expect(cleanSay(undefined)).toBe("");
    expect(cleanSay(7)).toBe("");
  });
  it("Start again clears it", async () => {
    h.turn.mutateAsync = vi.fn().mockResolvedValue({ kind: "ask", sessionId: "s1", ask: "How much?" });
    await show(SAY);
    await act(() => btn("Show me the offer")!.click());
    expect(h.turn.mutateAsync).toHaveBeenCalledTimes(1);
    await act(() => btn("Start again")!.click());
    expect(box().value).toBe("");
  });
});
