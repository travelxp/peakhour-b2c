// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  auth: {} as Record<string, unknown>,
}));
vi.mock("@/lib/api", () => ({ api: { get: h.get, post: h.post }, API_BASE_URL: "https://api.example" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => h.auth }));

const { WordPressBusinessCard } = await import("./wordpress-business-card");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  h.get.mockReset();
  h.post.mockReset();
});

async function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <WordPressBusinessCard />
      </QueryClientProvider>,
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

const auth = (role: string, n: number) => ({
  org: { _id: "o1" },
  orgs: [{ _id: "o1", role }],
  businesses: Array.from({ length: n }, (_, i) => ({ _id: `b${i}`, name: `Biz ${i}` })),
});

describe("WordPressBusinessCard", () => {
  it("shows an unbound site to an admin in a multi-business account and links the chosen business", async () => {
    h.auth = auth("admin", 2);
    h.get.mockResolvedValue([{ connectionId: "c1", site: "blog.example" }]);
    h.post.mockResolvedValue({});
    await mount();
    expect(host.querySelector('[data-testid="wp-business-card"]')).not.toBeNull();
    const sel = host.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      sel.value = "b1";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      (host.querySelector("button") as HTMLButtonElement).click();
    });
    expect(h.post).toHaveBeenCalledWith("/v1/auth/businesses/bind-connection-business", { connectionId: "c1", businessId: "b1" });
  });

  it("renders nothing for an editor, for a single-business account, or when no site is unbound", async () => {
    h.get.mockResolvedValue([{ connectionId: "c1", site: "blog.example" }]);
    h.auth = auth("editor", 2);
    await mount();
    expect(host.innerHTML).toBe("");
    act(() => root.unmount());
    host.remove();
    h.auth = auth("admin", 1);
    await mount();
    expect(host.innerHTML).toBe("");
    act(() => root.unmount());
    host.remove();
    h.auth = auth("admin", 2);
    h.get.mockResolvedValue([]);
    await mount();
    expect(host.innerHTML).toBe("");
  });

  it("shows an error line when the unbound-sites query fails", async () => {
    h.auth = auth("admin", 2);
    h.get.mockRejectedValue(new Error("boom"));
    await mount();
    expect(host.querySelector('[data-testid="wp-business-card-error"]')).not.toBeNull();
    expect(host.textContent).toContain("Could not check");
  });
});
