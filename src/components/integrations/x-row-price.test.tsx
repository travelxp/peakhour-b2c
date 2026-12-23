// @vitest-environment jsdom
/** The X row's price under the connected row: the api's price, nothing when it has none or could not be read (never a 0). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ get: vi.fn() }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/lib/api", () => ({ api: { get: h.get } }));

const { XRowPrice } = await import("./x-posting-card");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.get.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const show = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={qc}><XRowPrice /></QueryClientProvider>));
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};

describe("XRowPrice", () => {
  it("shows the api's price per post", async () => {
    h.get.mockResolvedValue({ connected: true, connectionId: "c", prices: { plain: 20, link: 240 }, linksEnabled: false });
    await show();
    expect(container.textContent).toBe("X posts · 20 Peaks each");
  });
  it("shows nothing when the price is not set: never a 0 or an invented price", async () => {
    h.get.mockResolvedValue({ connected: true, connectionId: "c", prices: { plain: null, link: null }, linksEnabled: false });
    await show();
    expect(container.textContent).toBe("");
  });
  it("shows nothing when the read failed: never a 0", async () => {
    h.get.mockRejectedValue(new Error("down"));
    await show();
    expect(container.textContent).toBe("");
    expect(container.textContent).not.toContain("0 Peaks");
  });
});
