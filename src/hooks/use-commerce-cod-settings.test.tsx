// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() }, answer: null as null | { resolve: (v: unknown) => void; reject: (e: Error) => void }, store: "Table Story" }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/api", () => ({ api: { patch: () => new Promise((resolve, reject) => { h.answer = { resolve, reject }; }) } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, business: { _id: "b1" }, isAuthenticated: true }) }));
vi.mock("@/providers/active-store-provider", () => ({ useActiveStore: () => ({ store: { merchantId: "m1", platform: "shopify", name: h.store }, merchantId: "m1", path: (p: string) => p }) }));

const { useSaveCodSettings } = await import("./use-commerce-cod-orders");

describe("saving the cash-on-delivery settings", () => {
  async function press() {
    function Form() {
      const { mutate } = useSaveCodSettings();
      return <button onClick={() => mutate({ askToConfirm: true })}>Save</button>;
    }
    const node = document.createElement("div");
    const root = createRoot(node);
    const client = new QueryClient();
    await act(async () => root.render(<QueryClientProvider client={client}><Form /></QueryClientProvider>));
    await act(async () => { node.querySelector("button")!.click(); });
    // the person has moved to another store: the form that pressed Save is gone
    await act(async () => root.unmount());
  }

  it("says it was saved, naming the store it was saved for, after the form is gone", async () => {
    await press();
    await act(async () => { h.answer!.resolve({}); });
    expect(h.toast.success).toHaveBeenCalledWith("Cash-on-delivery settings saved for Table Story.");
  });

  it("says a failure too, naming the store", async () => {
    await press();
    await act(async () => { h.answer!.reject(new Error("Nothing was changed.")); });
    expect(h.toast.error).toHaveBeenCalledWith("Couldn't save the cash-on-delivery settings for Table Story. Nothing was changed.");
  });
});
