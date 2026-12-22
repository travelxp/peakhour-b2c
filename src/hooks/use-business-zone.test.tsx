// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ get: vi.fn(), biz: "b1" as string | undefined }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => h.get(...a) }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.biz ? { _id: h.biz } : undefined }) }));

const { useBusinessZoneOrUnknown } = await import("./use-business-zone");

/** Mounts the hook and records what it returned on each render. */
async function mount() {
  // The app's own client keeps the default retry of 3: the hook does not change the shared query's retry (Inbox and Create keep theirs), it decides locally.
  const client = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 20 } } });
  const seen: Array<string | undefined> = [];
  function Probe() {
    seen.push(useBusinessZoneOrUnknown());
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  return { seen, root };
}
const settle = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe("useBusinessZoneOrUnknown", () => {
  it("★no business yet is NOT final: unknown (never India time), then the business's own zone when it loads - no flip", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => ({ hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" }));
    h.biz = undefined;
    const client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
    const seen: Array<string | undefined> = [];
    function Probe() { seen.push(useBusinessZoneOrUnknown()); return null; }
    const root = createRoot(document.createElement("div"));
    const view = () => <QueryClientProvider client={client}><Probe /></QueryClientProvider>;
    await act(async () => { root.render(view()); });
    await settle(30);
    expect(seen.every((z) => z === undefined)).toBe(true);
    h.biz = "b1";
    await act(async () => { root.render(view()); });
    await settle(60);
    expect(seen.at(-1)).toBe("Asia/Tokyo");
    expect(seen.filter((z) => typeof z === "string").every((z) => z === "Asia/Tokyo")).toBe(true);
    root.unmount();
  });
  it("★switching business with no remount asks again: unknown until the other business's zone is in, never the first one's", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 30)); return h.biz === "b2" ? { hoursTimeZone: "Europe/London", businessTimeZone: "Europe/London" } : { hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" }; });
    h.biz = "b1";
    const client = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
    const seen: Array<string | undefined> = [];
    function Probe() { seen.push(useBusinessZoneOrUnknown()); return null; }
    const root = createRoot(document.createElement("div"));
    const view = () => <QueryClientProvider client={client}><Probe /></QueryClientProvider>;
    await act(async () => { root.render(view()); });
    await settle(80);
    expect(seen.at(-1)).toBe("Asia/Tokyo");
    const n = seen.length;
    h.biz = "b2";
    await act(async () => { root.render(view()); });
    expect(seen.at(-1)).toBeUndefined();
    await settle(80);
    expect(seen.at(-1)).toBe("Europe/London");
    expect(seen.slice(n).includes("Asia/Tokyo")).toBe(false);
    root.unmount();
    h.biz = "b1";
  });
  it("★is unknown while the first try is on its way, then the zone", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return { hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" };
    });
    const { seen, root } = await mount();
    expect(seen[0]).toBeUndefined();
    await settle(120);
    expect(seen.at(-1)).toBe("Asia/Tokyo");
    root.unmount();
  });
  it("★a failed first try that will be retried is still unknown (no guess, then flip); the held zone only once the failure is final", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => { throw new Error("503"); });
    const { seen, root } = await mount();
    await settle(30);
    expect(h.get.mock.calls.length).toBeGreaterThan(0);
    expect(seen.every((z) => z === undefined)).toBe(true);
    await settle(600);
    expect(typeof seen.at(-1)).toBe("string");
    // Unknown, then the held zone: never the other way round.
    expect(seen.slice(seen.findIndex((z) => typeof z === "string")).every((z) => typeof z === "string")).toBe(true);
    // The client's own retry (3) is still the query's: the hook did not shorten it.
    expect(h.get.mock.calls.length).toBe(4);
    root.unmount();
  });
  it("★once settled, a refetch never puts the page back to unknown", async () => {
    h.get.mockReset();
    h.get.mockResolvedValue({ hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" });
    const client = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 20 } } });
    const seen: Array<string | undefined> = [];
    function Probe() { seen.push(useBusinessZoneOrUnknown()); return null; }
    const root = createRoot(document.createElement("div"));
    await act(async () => { root.render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>); });
    await settle(60);
    const first = seen.findIndex((z) => typeof z === "string");
    expect(first).toBeGreaterThan(-1);
    h.get.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 30)); throw new Error("503"); });
    await act(async () => { await client.invalidateQueries(); });
    await settle(300);
    expect(seen.slice(first).every((z) => typeof z === "string")).toBe(true);
    root.unmount();
  });
  it("★a page that settled offline (held zone) never goes back to unknown when the device comes back and the read starts", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 30)); return { hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" }; });
    onlineManager.setOnline(false);
    try {
      const { seen, root } = await mount();
      await settle(30);
      expect(typeof seen.at(-1)).toBe("string");
      const n = seen.length;
      await act(async () => { onlineManager.setOnline(true); });
      await settle(150);
      expect(seen.slice(n - 1).every((z) => typeof z === "string")).toBe(true);
      expect(seen.at(-1)).toBe("Asia/Tokyo");
      root.unmount();
    } finally {
      onlineManager.setOnline(true);
    }
  });
  it("★offline (the read is paused, no try running) the held zone is used at once, not unknown for ever", async () => {
    h.get.mockReset();
    h.get.mockResolvedValue({ hoursTimeZone: "Asia/Tokyo", businessTimeZone: "Asia/Tokyo" });
    onlineManager.setOnline(false);
    try {
      const { seen, root } = await mount();
      await settle(50);
      expect(typeof seen.at(-1)).toBe("string");
      expect(seen.every((z) => typeof z === "string")).toBe(true);
      expect(h.get).not.toHaveBeenCalled();
      root.unmount();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
