// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ApiError } from "@/lib/api";
import type { CodOrderRow } from "@/lib/api/commerce-cod-orders";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  search: "order=aaaaaaaaaaaaaaaaaaaaaaaa&window=30",
  replace: vi.fn(),
  held: { isPending: false, isError: false, data: { rows: [] as unknown[], atLeast: false } } as Record<string, unknown>,
  table: { isPending: false, isError: false, data: { pages: [{ rows: [] as unknown[] }] } } as Record<string, unknown>,
  one: { isPending: false, isError: false, isSuccess: true, data: undefined as unknown, error: null as unknown, refetch: vi.fn() } as Record<string, unknown>,
  oneEnabled: [] as boolean[],
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), useRouter: () => ({ replace: h.replace }), usePathname: () => "/dashboard/commerce/orders" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-can-decide-prices", () => ({ useCommerceAccess: () => ({ canDecide: true, canAct: true }) }));
// the business zone is known here (SETGEN round 14: the Orders page reads no window, and no orders, until it is)
vi.mock("@/hooks/use-when-zone", () => ({ useWhenZoneState: () => ({ zone: "Asia/Kolkata", status: "ready", unset: false, retry: () => {} }) }));
vi.mock("@/hooks/use-commerce-cod-orders", () => {
  const act = () => ({ mutate: vi.fn(), isPending: false });
  return {
    useCodOnHold: () => h.held,
    useCodOrdersTable: () => h.table,
    useCodOrder: (_id: string | null, enabled: boolean) => { h.oneEnabled.push(enabled); return h.one; },
    useCodOrderAction: act, useMakePayOnlineLink: act, useSaveCodSettings: act, useCodWritesStatus: () => ({ data: undefined }), useCodOrdersPage: () => ({ data: undefined }),
    useCodStore: () => ({ merchantId: undefined }),
  };
});

const row = (id: string, label = "#1"): CodOrderRow => ({ id, label, adminUrl: null, total: null, placedAt: null, status: { kind: "confirmed", how: "whatsapp" } as never, actions: { releaseHold: false, cancel: false, sendPayOnlineLink: false }, payOnlineQuote: null, payOnlineQuoteWhy: null, holdNote: null, customerName: null } as CodOrderRow);
const A = "aaaaaaaaaaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbbbbbbbbbb";

let root: Root | null = null;
const scrolled: string[] = [];
beforeEach(() => {
  scrolled.length = 0;
  h.replace.mockReset();
  cleared.mockReset();
  h.oneEnabled.length = 0;
  h.search = `order=${A}&window=30`;
  h.held = { isPending: false, isError: false, data: { rows: [], atLeast: false } };
  h.table = { isPending: false, isError: false, data: { pages: [{ rows: [] }] } };
  h.one = { isPending: false, isError: false, isSuccess: true, data: undefined, error: null, refetch: vi.fn() };
  Element.prototype.scrollIntoView = function (this: HTMLElement) { scrolled.push(this.getAttribute("data-order-id") ?? "?"); };
});
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; });

const cleared = vi.fn();
let redraw: (() => Promise<void>) | null = null;
async function mount() {
  const { FocusOrderProvider, LinkedOrder, HeldItemForTest, RecentOrderRowForTest } = await import("./cod-orders-page");
  const heldRows = (h.held.data as { rows: CodOrderRow[] }).rows;
  const recentRows = ((h.table.data ?? { pages: [] }) as { pages: Array<{ rows: CodOrderRow[] }> }).pages.flatMap((p) => p.rows);
  const el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  const draw = () => act(async () => root!.render(
    <FocusOrderProvider id={A}>
      <LinkedOrder id={A} recent={"cod" as never} showHeld onClear={cleared} />
      <ul>{heldRows.map((r) => <HeldItemForTest key={r.id} row={r} />)}</ul>
      <table><tbody>{recentRows.map((r) => <RecentOrderRowForTest key={r.id} r={r} />)}</tbody></table>
    </FocusOrderProvider>,
  ));
  redraw = draw;
  await draw();
  return el;
}

describe("Orders opens the order its link names (?order=)", () => {
  it("marks and scrolls to the matching row only, once, then drops `order` from the address", async () => {
    h.held.data = { rows: [row(A, "#1007"), row(B, "#1008")], atLeast: false };
    const el = await mount();
    expect(scrolled).toEqual([A]);
    const rows = [...el.querySelectorAll("[data-order-id]")];
    expect(rows.find((r) => r.getAttribute("data-order-id") === A)?.getAttribute("aria-current")).toBe("true");
    expect(rows.find((r) => r.getAttribute("data-order-id") === A)?.className).toContain("ring-2");
    expect(rows.find((r) => r.getAttribute("data-order-id") === B)?.getAttribute("aria-current")).toBeNull();
    expect(h.replace).toHaveBeenCalledTimes(1);
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?window=30", { scroll: false });
    expect(h.oneEnabled.every((e) => e === false)).toBe(true); // it was in a list: no one-order read
  });
  it("waits until BOTH sections have settled before it scrolls", async () => {
    h.held = { isPending: false, isError: false, data: { rows: [row(A)], atLeast: false } };
    h.table = { isPending: true, isError: false, data: undefined };
    await mount();
    expect(scrolled).toEqual([]);
    expect(h.replace).not.toHaveBeenCalled();
  });
  it("an order no list holds is read by id and shown marked at the top", async () => {
    h.one = { isPending: false, isError: false, isSuccess: true, data: { connected: true, row: row(A, "#900 prepaid") }, error: null, refetch: vi.fn() };
    const el = await mount();
    expect(h.oneEnabled.at(-1)).toBe(true);
    expect(el.textContent).toContain("#900 prepaid");
    expect(el.querySelector(`[data-order-id="${A}"]`)?.getAttribute("aria-current")).toBe("true");
    expect(scrolled).toEqual([A]);
  });
  it("an order that is gone or not this store's says so, in ItemGone", async () => {
    h.one = { isPending: false, isError: true, isSuccess: false, data: undefined, error: new ApiError("NOT_FOUND", "no", 404), refetch: vi.fn() };
    const el = await mount();
    expect(el.textContent).toContain("This order is gone or not this store's");
    // a 404 is an answer: `order` leaves the address, and "Back to Orders" clears the page's own mark (the address keeps window=)
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?window=30", { scroll: false });
    const back = [...el.querySelectorAll("button")].find((b) => b.textContent === "Back to Orders")!;
    h.replace.mockReset();
    await act(async () => back.click());
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(h.replace).not.toHaveBeenCalled();
  });
  it("drops the link's `store` with `order` once answered", async () => {
    h.search = `order=${A}&store=${B}&window=30`;
    h.held.data = { rows: [row(A)], atLeast: false };
    await mount();
    expect(h.replace).toHaveBeenCalledWith("/dashboard/commerce/orders?window=30", { scroll: false });
  });
  it("an order that cannot be read says so with a retry, never 'gone'", async () => {
    const refetch = vi.fn();
    h.one = { isPending: false, isError: true, isSuccess: false, data: undefined, error: new ApiError("X", "boom", 503), refetch };
    const el = await mount();
    expect(el.textContent).not.toContain("gone or not");
    const retry = [...el.querySelectorAll("button")].find((b) => /try again|retry/i.test(b.textContent ?? ""));
    expect(retry).toBeTruthy();
    await act(async () => retry!.click());
    expect(refetch).toHaveBeenCalled();
    // a failed read is not an answer: `order` stays in the address and nothing scrolls ...
    expect(h.replace).not.toHaveBeenCalled();
    expect(scrolled).toEqual([]);
    // ... until a retry succeeds: then it scrolls once and `order` leaves
    h.one = { isPending: false, isError: false, isSuccess: true, data: { connected: true, row: row(A, "#900 prepaid") }, error: null, refetch };
    await redraw!();
    expect(scrolled).toEqual([A]);
    expect(h.replace).toHaveBeenCalledTimes(1);
  });
});
