// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** RV-960: the ads that have run from the Facebook Page (carried over from the old Facebook Page card) are on the Facebook channel page. */
const h = vi.hoisted(() => ({ listPageAdsPosts: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useOptionalAuth: () => ({ business: { _id: "B1" } }) }));
vi.mock("@/lib/api/meta-ads", async (orig) => ({ ...(await orig<typeof import("@/lib/api/meta-ads")>()), metaAdsApi: { listPageAdsPosts: h.listPageAdsPosts } }));

const { PageAdsPosts } = await import("./page-ads-posts");

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  h.listPageAdsPosts.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount(enabled = true) {
  await act(async () => { root.render(<QueryClientProvider client={client}><PageAdsPosts pageId="P1" enabled={enabled} /></QueryClientProvider>); });
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("PageAdsPosts", () => {
  it("★lists the posts that ran as ads, with date and a View on Facebook link only for an https permalink", async () => {
    h.listPageAdsPosts.mockResolvedValue({ truncated: true, posts: [
      { id: "1", message: "Spring sale", createdTime: "2026-11-02T10:00:00Z", permalinkUrl: "https://facebook.com/p/1" },
      { id: "2", message: "", permalinkUrl: "javascript:alert(1)" },
    ] });
    await mount();
    expect(h.listPageAdsPosts).toHaveBeenCalledWith("P1");
    expect(container.textContent).toContain("Ads from this Page");
    expect(container.textContent).toContain("Spring sale");
    expect(container.textContent).toContain("A post with no text.");
    expect(container.textContent).toContain("Showing the most recent ads only.");
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["https://facebook.com/p/1"]);
    expect(client.getQueryCache().getAll().map((q) => q.queryKey)).toContainEqual(["meta-ads-page-ads-posts", "B1", "P1"]);
  });

  it("says so when no ads have run, and says why plus a retry when the read fails", async () => {
    h.listPageAdsPosts.mockResolvedValueOnce({ posts: [], truncated: false });
    await mount();
    expect(container.textContent).toContain("No ads have run from this Page yet.");
    act(() => root.unmount());
    container.replaceChildren();
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    h.listPageAdsPosts.mockRejectedValueOnce(new Error("down")).mockResolvedValue({ posts: [{ id: "3", message: "Back" }], truncated: false });
    await mount();
    expect(container.textContent).toContain("Couldn't read the ads from this Page just now.");
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
    for (let i = 0; i < 3; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).toContain("Back");
  });

  it("★a Page that is not the one posts go to is not read, and nothing is shown for it", async () => {
    await mount(false);
    expect(h.listPageAdsPosts).not.toHaveBeenCalled();
    expect(container.textContent).toBe("");
  });
});

describe("the Facebook page mounts it", () => {
  it("★on the Facebook channel page only, for the Page the business uses", () => {
    const page = readFileSync(join(__dirname, "../facebook/page.tsx"), "utf8");
    expect(page).toMatch(/<PageAdsPosts pageId=\{pageId\} enabled \/>/);
    // no other channel page mounts it
    for (const other of ["instagram", "linkedin", "threads", "x", "tiktok"]) {
      expect(readFileSync(join(__dirname, `../${other}/page.tsx`), "utf8")).not.toContain("PageAdsPosts");
    }
  });
});
