// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/**
 * The TikTok page keeps finishing a saved post: `?post=<id>` (the Needs your OK links) and "Finish" on a row open the post sheet, until Create reads the item.
 * "New post" goes to Create with TikTok ticked.
 */
let query = "";
const h = vi.hoisted(() => ({ sheetItem: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@tanstack/react-query", async (orig) => ({ ...(await orig<typeof import("@tanstack/react-query")>()), useQuery: () => ({ data: { integrations: [{ provider: "tiktok", connected: true, status: "active" }] } }) }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("@/hooks/use-tiktok-content", () => ({
  useTikTokAvailable: () => ({ available: true, loading: false, error: false, refetch: vi.fn() }),
  useTikTokItems: () => ({
    isError: false,
    isLoading: false,
    refetch: vi.fn(),
    data: {
      items: [
        { _id: "a1", status: "needs_action", createdAt: "2026-11-20T10:00:00Z", payload: { text: "Waiting post" }, attempts: [{ errorCode: "tiktok_privacy_required" }] },
        { _id: "b2", status: "published", createdAt: "2026-11-10T10:00:00Z", externalUrl: "https://t.example/1", payload: { text: "Done post" } },
      ],
    },
  }),
}));
vi.mock("next/dynamic", () => ({
  default: () =>
    function Sheet({ item }: { item: { _id: string } | null }) {
      h.sheetItem(item?._id ?? null);
      return item ? <div data-testid="sheet">{item._id}</div> : null;
    },
}));

const { default: TikTokPage } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  h.sheetItem.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const mount = async () => {
  await act(async () => root.render(<TikTokPage />));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
};

describe("the TikTok page", () => {
  it("?post=<id> of a post with something to do opens its sheet", async () => {
    query = "post=a1";
    await mount();
    expect(host.querySelector('[data-testid="sheet"]')?.textContent).toBe("a1");
  });

  it("Finish on a row, and the waiting line, open the sheet; New post goes to Create with TikTok ticked", async () => {
    await mount();
    expect(host.querySelector('[data-testid="sheet"]')).toBeNull();
    const finish = [...host.querySelectorAll("button")].find((b) => b.textContent === "Finish")!;
    await act(async () => finish.click());
    expect(host.querySelector('[data-testid="sheet"]')?.textContent).toBe("a1");
    expect([...host.querySelectorAll("a")].find((a) => /New post/.test(a.textContent ?? ""))?.getAttribute("href")).toBe("/dashboard/content/create?channel=tiktok");
  });

  it("the waiting line opens the first waiting post", async () => {
    await mount();
    const line = [...host.querySelectorAll("button")].find((b) => /waiting for your choices/.test(b.textContent ?? ""))!;
    await act(async () => line.click());
    expect(host.querySelector('[data-testid="sheet"]')?.textContent).toBe("a1");
  });
});
