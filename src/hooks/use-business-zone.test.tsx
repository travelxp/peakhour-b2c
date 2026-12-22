// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: (...a: unknown[]) => h.get(...a) }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" } }) }));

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
  it("★a read that fails does not keep the page waiting: after its first failed try the held zone is used, with the shared retry left alone", async () => {
    h.get.mockReset();
    h.get.mockImplementation(async () => {
      throw new Error("503");
    });
    const { seen, root } = await mount();
    expect(seen[0]).toBeUndefined();
    await settle(400);
    expect(typeof seen.at(-1)).toBe("string");
    // From the first failed try on, never unknown again while it retries.
    expect(seen.slice(seen.findIndex((z) => typeof z === "string")).every((z) => typeof z === "string")).toBe(true);
    // The client's own retry (3) is still the query's: the hook did not shorten it.
    expect(h.get.mock.calls.length).toBeGreaterThan(2);
    root.unmount();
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
