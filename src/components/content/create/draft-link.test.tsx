// @vitest-environment jsdom
/**
 * `…/create?draft=<id>`: the one link form for a draft with no Create batch. Whatever the api says it is, the page goes there or says plainly why it cannot: never a blank Create page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

const h = vi.hoisted(() => ({ opens: vi.fn(), business: { _id: "biz-1" } as { _id: string } | null, loading: false }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: h.business, isLoading: h.loading }) }));
vi.mock("@/lib/api/content-create", () => ({ contentCreate: { opens: h.opens } }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const { DraftLink } = await import("./draft-link");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLDivElement;
const go = { batch: vi.fn(), seed: vi.fn(), go: vi.fn() };
async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={qc}><DraftLink id="d1" onBatch={go.batch} onSeed={go.seed} onGo={go.go} /></QueryClientProvider>));
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  for (const m of [h.opens, go.batch, go.seed, go.go]) m.mockReset();
  h.business = { _id: "biz-1" };
  h.loading = false;
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("DraftLink", () => {
  it("★a draft that belongs to a Create batch opens that batch", async () => {
    h.opens.mockResolvedValue({ open: "batch", batchId: "b9" });
    await mount();
    expect(go.batch).toHaveBeenCalledWith("b9");
    expect(go.seed).not.toHaveBeenCalled();
  });

  it("a composer's saved post starts Create from its words on its channel, once", async () => {
    h.opens.mockResolvedValue({ open: "seed", text: "Hello", channel: "x", title: "Hello" });
    await mount();
    expect(go.seed).toHaveBeenCalledTimes(1);
    expect(go.seed).toHaveBeenCalledWith({ text: "Hello", channel: "x", title: "Hello" });
  });

  it("★an article waiting for an OK goes to Needs your OK, not to an empty Create", async () => {
    h.opens.mockResolvedValue({ open: "needs_ok", href: "/dashboard/content/needs-ok?item=draft:d1", message: "x" });
    await mount();
    expect(go.go).toHaveBeenCalledWith("/dashboard/content/needs-ok?item=draft:d1");
  });

  it("★a draft that is gone says so, with the way on; nothing is opened", async () => {
    h.opens.mockRejectedValue(new ApiError("DRAFT_NOT_FOUND", "That draft was not found for this business.", 404));
    await mount();
    expect(host.textContent).toContain("That draft is gone");
    expect(host.querySelector('a[href="/dashboard/content/create?drafts=1"]')).toBeTruthy();
    expect(go.batch).not.toHaveBeenCalled();
    expect(go.seed).not.toHaveBeenCalled();
  });

  it("★'gone' is only the api's DRAFT_NOT_FOUND: any other 404 is an error with Try again", async () => {
    h.opens.mockRejectedValue(new ApiError("NOT_FOUND", "Route not found", 404));
    await mount();
    expect(host.textContent).not.toContain("That draft is gone");
    expect(host.querySelector('[role="alert"]')).toBeTruthy();
    expect([...host.querySelectorAll("button")].some((b) => /try again|retry/i.test(b.textContent ?? ""))).toBe(true);
  });

  it("★while the account is still loading it loads; 'Choose a business' only once it is known there is none", async () => {
    h.business = null;
    h.loading = true;
    await mount();
    expect(host.textContent).not.toContain("Choose a business");
    expect(host.textContent).toContain("Opening your draft");
  });

  it("a bad id (400) is 'gone' like a missing draft", async () => {
    h.opens.mockRejectedValue(new ApiError("BAD_REQUEST", "Invalid draft id", 400));
    await mount();
    expect(host.textContent).toContain("That draft is gone");
  });

  it("★with no business chosen it says so (the workspace's own words) and reads nothing", async () => {
    h.business = null;
    await mount();
    expect(host.textContent).toContain("Choose a business");
    expect(h.opens).not.toHaveBeenCalled();
  });

  it("a draft that lives somewhere else says where; a failed read is an error with Try again, not 'gone'", async () => {
    h.opens.mockResolvedValue({ open: "elsewhere", message: "This draft is a newsletter issue, so it is edited in Newsletter." });
    await mount();
    expect(host.textContent).toContain("edited in Newsletter");
    act(() => root.unmount());
    root = createRoot(host);
    h.opens.mockRejectedValue(new ApiError("SERVER", "The server is down.", 500));
    await mount();
    expect(host.textContent).not.toContain("That draft is gone");
    expect(host.querySelector('[role="alert"]')?.textContent ?? "").toContain("The server is down.");
  });
});
