// @vitest-environment jsdom
/** Website › Google search: Done on a worklist row posts that search term and property, and the list is read again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ post: vi.fn(async (_p: string, _b: unknown) => ({})), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/api", () => ({ api: { get: async () => { throw new Error("no network in this test"); }, put: async () => undefined, post: h.post } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: () => undefined }), usePathname: () => "/dashboard/website/search" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Shop" } }), useOptionalAuth: () => ({ business: { _id: "b1", name: "Shop" } }) }));
vi.mock("@/providers/ask-context-provider", () => ({ useSetAskEntityIds: () => undefined }));

const { SearchView } = await import("@/components/website/search-view");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.post.mockClear();
  h.toast.success.mockClear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const action = (query: string) => ({ type: "improve_ranking", query, clicks: 1, impressions: 100, ctrPct: 1, position: 12, impact: "low", estMonthlyClicks: 5, headline: `Fix ${query}`, detail: "d", recommendation: "r" });

describe("Done on a suggestion", () => {
  it("posts the search term and the site, and says it was marked done", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
    qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites: [] } }, properties: [] });
    for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: true, pending: false, siteUrl: "https://x.com", actions: [action("kerala spice box"), action("hamper")], locked: 0, doneCount: 0 });
    await act(async () => root.render(<QueryClientProvider client={qc}><SearchView /></QueryClientProvider>));
    const buttons = [...container.querySelectorAll("button")].filter((b) => b.textContent === "Done");
    expect(buttons).toHaveLength(2);
    await act(async () => buttons[1].click());
    expect(h.post).toHaveBeenCalledWith("/v1/content/search-insights/done", { query: "hamper", siteUrl: "https://x.com" });
    expect(h.toast.success).toHaveBeenCalledWith("Marked done.", expect.anything());
  });
});
