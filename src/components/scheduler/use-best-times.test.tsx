// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn(), biz: { v: "biz-a" } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: h.biz.v } }) }));
vi.mock("@/lib/scheduler/best-times", () => ({ bestTimes: { get: h.get } }));
const { useBestTimesState } = await import("./use-best-times");

let host: HTMLDivElement;
let root: Root;
const box: { v: ReturnType<typeof useBestTimesState> | null } = { v: null };
function Probe() {
  const out = useBestTimesState(["x"]);
  useEffect(() => {
    box.v = out;
  });
  return null;
}
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.biz.v = "biz-a";
  h.get.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useBestTimesState is the BUSINESS's own (TZONE review)", () => {
  it("another business never reads this one's cached slots, and starts not settled", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    h.get.mockResolvedValueOnce({ channels: [{ channel: "x", source: "own" }] });
    const page = () => root.render(<QueryClientProvider client={client}><Probe /></QueryClientProvider>);
    await act(async () => page());
    await flush();
    expect(Object.keys(box.v!.views)).toEqual(["x"]);
    expect(box.v!.settled).toBe(true);
    // a switch: the answer for the other business has not come back yet
    let release!: (v: unknown) => void;
    h.get.mockReturnValueOnce(new Promise((r) => (release = r)));
    h.biz.v = "biz-b";
    await act(async () => page());
    expect(box.v!.views).toEqual({});
    expect(box.v!.settled).toBe(false);
    await act(async () => release({ channels: [] }));
    await flush();
    expect(box.v!.settled).toBe(true);
  });
});
