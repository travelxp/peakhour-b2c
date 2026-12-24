// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: true, org: { _id: "o1" }, business: { _id: "b1" } }) }));
vi.mock("@/hooks/use-commerce-cod-orders", () => ({ COD_ORDERS_KEY: "commerce-cod-orders" }));

const { useOrdersSummary, isMissingRoute } = await import("./use-commerce-orders");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("the all-orders reads", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  afterEach(() => act(() => root.unmount()));

  it("never shows the last channel's totals under the next one", async () => {
    h.get.mockImplementation((path: string) => (path.includes("channel=all") ? Promise.resolve({ available: true, tag: "all" }) : new Promise(() => {})));
    const record = vi.fn();
    const Probe = ({ channel }: { channel: "all" | "shopify" }) => {
      record(useOrdersSummary({ from: "2026-11-25", to: "2026-12-24" }, channel).data);
      return null;
    };
    const client = new QueryClient();
    const draw = (channel: "all" | "shopify") => act(async () => root.render(<QueryClientProvider client={client}><Probe channel={channel} /></QueryClientProvider>));
    await draw("all");
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(record.mock.lastCall![0]).toMatchObject({ tag: "all" });
    await draw("shopify");
    expect(record.mock.lastCall![0]).toBeUndefined();
  });

  it("only an absent route is an older api; any other 404 is a failed read", () => {
    expect(isMissingRoute({ status: 404, code: "NOT_FOUND", message: "Route not found" })).toBe(true);
    for (const message of ["Store not found", "Business not found"]) expect(isMissingRoute({ status: 404, code: "NOT_FOUND", message })).toBe(false);
    expect(isMissingRoute({ status: 500, message: "Route not found" })).toBe(false);
  });
});
