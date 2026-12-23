// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const STORES = [
  { merchantId: "aaaaaaaaaaaaaaaaaaaaaaaa", primary: true, name: "One" },
  { merchantId: "bbbbbbbbbbbbbbbbbbbbbbbb", primary: false, name: "Two" },
];
// the router's own params: a client-side navigation changes them with no page load
const nav = vi.hoisted(() => ({ search: "", replace: vi.fn(), listeners: new Set<() => void>() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/dashboard/commerce/offers",
}));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({ data: STORES, isSuccess: true, isError: false }) }));
vi.mock("@/components/molecules/loading-screen", () => ({ LoadingScreen: () => null }));

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() });

let root: Root | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); window.history.replaceState(null, "", "/"); nav.replace.mockReset(); nav.search = ""; });

async function seen(url: string, saved?: string): Promise<string | undefined> {
  window.history.replaceState(null, "", url);
  nav.search = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
  if (saved) localStorage.setItem("commerce:store:biz1", saved);
  const { ActiveStoreProvider, useActiveStore } = await import("./active-store-provider");
  function Probe() { return <i data-store={useActiveStore().merchantId ?? ""} />; }
  const el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root!.render(<ActiveStoreProvider><Probe /></ActiveStoreProvider>));
  return el.querySelector("i")!.getAttribute("data-store") || undefined;
}

describe("the store a link names (?store=)", () => {
  it("is the active store when it is one of the business's stores, over the saved pick", async () => {
    expect(await seen("/dashboard/commerce/offers?store=bbbbbbbbbbbbbbbbbbbbbbbb", "aaaaaaaaaaaaaaaaaaaaaaaa")).toBe("bbbbbbbbbbbbbbbbbbbbbbbb");
  });
  it("is ignored when it names a store the business does not have", async () => {
    expect(await seen("/dashboard/commerce/offers?store=cccccccccccccccccccccccc")).toBe("aaaaaaaaaaaaaaaaaaaaaaaa");
  });
  it("with no store in the link the saved pick still rules", async () => {
    expect(await seen("/dashboard/commerce/offers", "bbbbbbbbbbbbbbbbbbbbbbbb")).toBe("bbbbbbbbbbbbbbbbbbbbbbbb");
  });
  it("is applied when the router's params CHANGE (a client-side navigation, no page load)", async () => {
    nav.search = "";
    const { ActiveStoreProvider, useActiveStore } = await import("./active-store-provider");
    function Probe() { return <i data-store={useActiveStore().merchantId ?? ""} />; }
    const el = document.createElement("div");
    document.body.appendChild(el);
    root = createRoot(el);
    const show = () => act(async () => root!.render(<ActiveStoreProvider><Probe /></ActiveStoreProvider>));
    await show();
    expect(el.querySelector("i")!.getAttribute("data-store")).toBe("aaaaaaaaaaaaaaaaaaaaaaaa");
    window.history.replaceState(null, "", "/dashboard/commerce/offers?store=bbbbbbbbbbbbbbbbbbbbbbbb");
    nav.search = "store=bbbbbbbbbbbbbbbbbbbbbbbb";
    await show();
    expect(el.querySelector("i")!.getAttribute("data-store")).toBe("bbbbbbbbbbbbbbbbbbbbbbbb");
  });
  it("takes `store` off the address once applied, keeping the rest; a link that still carries order or item keeps it for them", async () => {
    await seen("/dashboard/commerce/offers?tab=waiting&store=bbbbbbbbbbbbbbbbbbbbbbbb");
    expect(nav.replace).toHaveBeenCalledWith("/dashboard/commerce/offers?tab=waiting", { scroll: false });
    nav.replace.mockReset();
    await act(async () => root!.unmount()); root = null;
    await seen("/dashboard/commerce/offers?tab=waiting&item=x1&store=bbbbbbbbbbbbbbbbbbbbbbbb");
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
