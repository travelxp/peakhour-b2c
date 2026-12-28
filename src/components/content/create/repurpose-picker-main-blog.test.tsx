// @vitest-environment jsdom
/** The Create picker and the main blog (L-6): listed first, never ticked for the merchant; a disconnected one is said. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "./use-create-session";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get }, API_BASE_URL: "https://api.example", newActionKey: () => ({}) }));
vi.mock("@/providers/auth-provider", () => ({ useOptionalAuth: () => ({ business: { _id: "biz-1" } }) }));
vi.mock("@/hooks/use-repurpose-quote", () => ({ useRepurposeQuote: () => ({ quote: undefined, loading: false, unavailable: false, tokens: {}, retry: () => {} }) }));
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

const { RepurposePicker } = await import("./repurpose-picker");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const session = { all: [], fit: { rows: [], pending: false, failed: false }, blogConnected: ["wordpress", "shopify"], busy: "idle", viewerNote: null, text: "Some words" } as unknown as Session;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  h.get.mockReset();
});
async function mount(mainBlog: { channel: string; connected: boolean } | null) {
  h.get.mockResolvedValue({ blogs: [], mainBlog: mainBlog && { connectionId: "c", name: "J", ...mainBlog }, canChoose: true });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><RepurposePicker s={session} preset={[]} onDone={() => {}} /></QueryClientProvider>));
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const order = () => [...host.querySelectorAll("li label")].map((l) => l.getAttribute("for"));
const ticked = () => host.querySelectorAll('[role="checkbox"][aria-checked="true"]').length;

describe("the Create picker and the main blog", () => {
  it("lists the main blog first and ticks neither", async () => {
    await mount({ channel: "shopify", connected: true });
    expect(order()).toEqual(["rp-shopify", "rp-wordpress"]);
    expect(ticked()).toBe(0);
  });

  it("no choice keeps the old order and says nothing", async () => {
    await mount(null);
    expect(order()).toEqual(["rp-wordpress", "rp-shopify"]);
    expect(host.textContent).not.toContain("main blog");
  });

  it("says when the main blog is disconnected", async () => {
    await mount({ channel: "wordpress", connected: false });
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("Peakhour cannot publish to your main blog right now.");
  });
});
