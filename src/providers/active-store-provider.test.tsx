// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const STORES = [
  { merchantId: "aaaaaaaaaaaaaaaaaaaaaaaa", primary: true, name: "One" },
  { merchantId: "bbbbbbbbbbbbbbbbbbbbbbbb", primary: false, name: "Two" },
];
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz1" } }) }));
vi.mock("@/hooks/use-commerce-stores", () => ({ useCommerceStores: () => ({ data: STORES, isSuccess: true, isError: false }) }));
vi.mock("@/components/molecules/loading-screen", () => ({ LoadingScreen: () => null }));

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() });

let root: Root | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; localStorage.clear(); window.history.replaceState(null, "", "/"); });

async function seen(url: string, saved?: string): Promise<string | undefined> {
  window.history.replaceState(null, "", url);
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
});
