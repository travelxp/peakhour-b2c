// @vitest-environment jsdom
/** Website › Google search: Done on a worklist row posts that search term and property, and the list is read again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ role: "editor", post: vi.fn(async (_p: string, _b: unknown) => ({})), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/lib/api", () => ({ api: { get: async () => { throw new Error("no network in this test"); }, put: async () => undefined, post: h.post } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: () => undefined }), usePathname: () => "/dashboard/website/search" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Shop" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }), useOptionalAuth: () => ({ business: { _id: "b1", name: "Shop" }, org: { _id: "o1" }, orgs: h.role === "loading" ? [] : [{ _id: "o1", role: h.role }] }) }));
vi.mock("@/providers/ask-context-provider", () => ({ useSetAskEntityIds: () => undefined }));

const { SearchView } = await import("@/components/website/search-view");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.role = "editor";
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

  it("sends the site captured at Done time again on undo, and says what it could not read when doneCount is null", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
    qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites: [] } }, properties: [] });
    for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: true, pending: false, siteUrl: "https://x.com", actions: [action("hamper")], locked: 0, doneCount: null });
    await act(async () => root.render(<QueryClientProvider client={qc}><SearchView /></QueryClientProvider>));
    expect(container.textContent).toContain("Couldn't read what you marked done");
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Done")!.click());
    const undo = (h.toast.success.mock.calls[0]![1] as { action: { onClick: () => void } }).action.onClick;
    await act(async () => undo());
    expect(h.post).toHaveBeenLastCalledWith("/v1/content/search-insights/undo-done", { query: "hamper", siteUrl: "https://x.com" });
  });

  it("with doneCount above 0 shows 'N marked done' and a way to see them", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
    qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites: [] } }, properties: [] });
    for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: true, pending: false, siteUrl: "https://x.com", actions: [action("hamper")], locked: 0, doneCount: 2 });
    qc.setQueryData(["search-insights-done", "default"], { items: [{ query: "boots", headline: "Fix boots", doneAt: "2026-12-01T00:00:00Z" }] });
    await act(async () => root.render(<QueryClientProvider client={qc}><SearchView /></QueryClientProvider>));
    expect(container.textContent).toContain("2 marked done");
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Show them")!.click());
    expect(container.textContent).toContain("Fix boots");
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Put back")!.click());
    expect(h.post).toHaveBeenLastCalledWith("/v1/content/search-insights/undo-done", { query: "boots", siteUrl: "https://x.com" });
  });

  it("a viewer sees no Done and no Put back (the api refuses a viewer's writes)", async () => {
    h.role = "viewer";
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
    qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites: [] } }, properties: [] });
    for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: true, pending: false, siteUrl: "https://x.com", actions: [action("hamper")], locked: 0, doneCount: 1 });
    qc.setQueryData(["search-insights-done", "default"], { items: [{ query: "boots", headline: "Fix boots", doneAt: "2026-12-01T00:00:00Z" }] });
    await act(async () => root.render(<QueryClientProvider client={qc}><SearchView /></QueryClientProvider>));
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Show them")!.click());
    const labels = [...container.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).not.toContain("Done");
    expect(labels).not.toContain("Put back");
    expect(container.textContent).toContain("Fix boots");
  });

  it("while the organisations load the role is unknown: Done and Put back are not hidden", async () => {
    h.role = "loading";
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(["integration-status", "google_search_console"], { status: "active" });
    qc.setQueryData(["integration-cap", "google_search_console"], { account: { extra: { sites: [] } }, properties: [] });
    for (const days of [7, 14, 28, 56, 90]) qc.setQueryData(["search-insights", "default", days], { connected: true, configured: true, pending: false, siteUrl: "https://x.com", actions: [action("hamper")], locked: 0, doneCount: 1 });
    qc.setQueryData(["search-insights-done", "default"], { items: [{ query: "boots", headline: "Fix boots", doneAt: "2026-12-01T00:00:00Z" }] });
    await act(async () => root.render(<QueryClientProvider client={qc}><SearchView /></QueryClientProvider>));
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Show them")!.click());
    const labels = [...container.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toContain("Done");
    expect(labels).toContain("Put back");
    expect(container.textContent).toContain("Fix boots");
  });
});
