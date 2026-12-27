// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/**
 * The TikTok page no longer holds the posting sheet: "Finish" on a row, the waiting line and an old `?post=` link all go to Create at the post's choices.
 * "New post" goes to Create on TikTok.
 */
let query = "";
const h = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "org-1" }, business: { _id: "biz-1" }, isAuthenticated: true }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query), useRouter: () => ({ push: vi.fn(), replace: h.replace }) }));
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
        { _id: "b2", status: "published", createdAt: "not a date", externalUrl: "https://t.example/1", payload: { text: "Done post" } },
      ],
    },
  }),
}));
const { default: TikTokPage } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  h.replace.mockReset();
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
  it("an old ?post=<id> link to a post with choices to make is sent on to Create at that post", async () => {
    query = "post=a1";
    await mount();
    expect(h.replace).toHaveBeenCalledWith("/dashboard/content/create?item=a1");
  });

  it("an old ?post=<id> link to a post that is only waiting stays here and is outlined", async () => {
    query = "post=b2";
    await mount();
    expect(h.replace).not.toHaveBeenCalled();
    expect(host.querySelector("#tiktok-item-b2")?.getAttribute("data-highlighted")).toBe("true");
  });

  it("Finish on a row and the waiting line link to Create at the post; New post links to Create on TikTok; no sheet is mounted", async () => {
    await mount();
    const links = [...host.querySelectorAll("a")];
    expect(links.find((a) => a.textContent === "Finish")?.getAttribute("href")).toBe("/dashboard/content/create?item=a1");
    expect(links.find((a) => /waiting for your choices/.test(a.textContent ?? ""))?.getAttribute("href")).toBe("/dashboard/content/create?item=a1");
    expect(links.find((a) => /New post/.test(a.textContent ?? ""))?.getAttribute("href")).toBe("/dashboard/content/create?channel=tiktok");
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it("a post with a bad date still lists, without a date", async () => {
    await mount();
    expect(host.textContent).not.toContain("Invalid Date");
  });
});
