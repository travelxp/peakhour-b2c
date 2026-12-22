// @vitest-environment jsdom
/** "Made …" is dated in the zone the business's own team-zone answer names, fetched when the line shows (not only when the Inbox was opened first). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" } }) }));
const { MadeLine } = await import("./file-actions");

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("MadeLine", () => {
  it("asks the api for the business's zone and dates the file in it", async () => {
    h.get.mockResolvedValue({ hoursTimeZone: null, businessTimeZone: "America/Los_Angeles" });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 05:00 UTC on 29 Nov: the 29th in Kolkata (the default), still the 28th in Los Angeles
    await act(async () => root.render(<QueryClientProvider client={qc}><MadeLine item={{ madeIn: "studio", createdAt: "2026-11-29T05:00:00.000Z" }} /></QueryClientProvider>));
    for (let i = 0; i < 10; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(h.get).toHaveBeenCalledWith("/v1/inbox-desk/team-zone");
    expect(host.textContent).toBe("Made Sat 28 Nov");
  });
  it("says nothing for a file Studio did not make", async () => {
    const qc = new QueryClient();
    await act(async () => root.render(<QueryClientProvider client={qc}><MadeLine item={{ madeIn: undefined, createdAt: "2026-11-29T05:00:00.000Z" }} /></QueryClientProvider>));
    expect(host.textContent).toBe("");
  });
});
