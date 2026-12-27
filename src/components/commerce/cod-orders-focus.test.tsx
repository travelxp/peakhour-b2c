// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { CodOrderRow } from "@/lib/api/commerce-cod-orders";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  search: "order=aaaaaaaaaaaaaaaaaaaaaaaa&window=30",
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/orders" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ canDecide: true, canAct: true }) }));
vi.mock("@/hooks/use-commerce-cod-orders", () => {
  const act = () => ({ mutate: vi.fn(), isPending: false });
  return { useCodOrderAction: act, useMakePayOnlineLink: act, useCodStore: () => ({ merchantId: undefined }) };
});

const row = (id: string, label = "#1"): CodOrderRow => ({ id, label, adminUrl: null, total: null, placedAt: null, status: { kind: "confirmed", how: "whatsapp" } as never, actions: { releaseHold: false, cancel: false, sendPayOnlineLink: false }, payOnlineQuote: null, payOnlineQuoteWhy: null, holdNote: null, customerName: null } as CodOrderRow);
const A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbbbbbbbbbb";

// The page takes seconds to load on a busy machine: loaded here, so it is not counted against the first test.
beforeAll(async () => { await import("./cod-orders-page"); }, 60_000);

let root: Root | null = null;
const scrolled: string[] = [];
beforeEach(() => {
  scrolled.length = 0;
  h.replace.mockReset();
  h.search = `order=${A}&window=30`;
  Element.prototype.scrollIntoView = function (this: HTMLElement) { scrolled.push(this.getAttribute("data-order-id") ?? "?"); };
});
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });

let redraw: ((answered: boolean) => Promise<void>) | null = null;
async function mount(rows: CodOrderRow[], answered = true) {
  const { FocusOrderProvider, HeldItemForTest, useLandOnOrder } = await import("./cod-orders-page");
  function Lands({ done }: { done: boolean }) {
    useLandOnOrder(A, done);
    return null;
  }
  const el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  const draw = (done: boolean) => act(async () => root!.render(
    <FocusOrderProvider id={A}>
      <Lands done={done} />
      <ul>{rows.map((r) => <HeldItemForTest key={r.id} row={r} />)}</ul>
    </FocusOrderProvider>,
  ));
  redraw = draw;
  await draw(answered);
  return el;
}

describe("Orders opens the order its link names (?order=)", () => {
  it("marks and scrolls to the matching row only, once, then drops `order` from the address", async () => {
    const el = await mount([row(A, "#1007"), row(B, "#1008")]);
    await redraw!(true);
    expect(scrolled).toEqual([A]);
    const rows = [...el.querySelectorAll("[data-order-id]")];
    expect(rows.find((r) => r.getAttribute("data-order-id") === A)?.getAttribute("aria-current")).toBe("true");
    expect(rows.find((r) => r.getAttribute("data-order-id") === A)?.className).toContain("ring-2");
    expect(rows.find((r) => r.getAttribute("data-order-id") === B)?.getAttribute("aria-current")).toBeNull();
    expect(h.replace).toHaveBeenCalledTimes(1);
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?window=30", { scroll: false });
  });
  it("waits until the order is answered for before it scrolls or touches the address", async () => {
    await mount([row(A)], false);
    expect(scrolled).toEqual([]);
    expect(h.replace).not.toHaveBeenCalled();
    await redraw!(true);
    expect(scrolled).toEqual([A]);
  });
  it("drops the link's `store` with `order` once answered", async () => {
    h.search = `order=${A}&store=${B}&window=30`;
    await mount([row(A)]);
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?window=30", { scroll: false });
  });
});
