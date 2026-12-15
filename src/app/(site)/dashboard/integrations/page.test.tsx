// @vitest-environment jsdom
/**
 * Connected accounts, the page: one card per group with one slim row per account, the provider cards under their own row's Manage,
 * and every state (loading, failed read, search with no match). The row itself is covered by integration-row.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const state = vi.hoisted(() => ({
  fetch: null as null | (() => Promise<{ integrations: unknown[] }>),
  businessId: "b1",
}));
const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, business: { _id: state.businessId } }), useOptionalAuth: () => null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/dashboard/integrations" }));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="tiktok-card" /> }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn(), getQueryData: () => undefined, fetchQuery }) }));
vi.mock("@/lib/nav-queries", () => ({ integrationsListQuery: () => ({ queryKey: ["integrations"] }) }));
vi.mock("@/lib/linkedin-cache", () => ({ invalidateLinkedInContentQueries: vi.fn() }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("@/components/growth/measurement-health-panel", () => ({ MeasurementHealthPanel: ({ compact }: { compact?: boolean }) => <div data-testid="health" data-compact={String(!!compact)} /> }));
vi.mock("@/components/integrations/x-posting-card", () => ({ XPostingCard: () => <div data-testid="x-posting" /> }));
vi.mock("@/components/integrations/x-dm-connect", () => ({ XDmConnect: () => <div data-testid="x-dm" /> }));
vi.mock("@/components/integrations/wordpress-images-card", () => ({ WordPressImagesCard: () => <div data-testid="wp-images" /> }));
vi.mock("@/components/integrations/wordpress-business-card", () => ({ WordPressBusinessCard: () => <div data-testid="wp-business" /> }));
vi.mock("@/components/integrations/wordpress-connect-modal", () => ({ WordPressConnectModal: () => null }));
vi.mock("@/components/integrations/connect-target-dialog", () => ({ ConnectTargetDialog: () => null }));
vi.mock("@/components/integrations/overseas-ack-dialog", () => ({ OverseasAckDialog: () => null }));
vi.mock("./_components/connect-modals", () => ({
  AppStoreConnectConnectModal: () => null, AppsFlyerConnectModal: () => null, BeehiivConnectModal: () => null, PlayConsoleConnectModal: () => null, WhatsAppConnectModal: () => null,
}));
vi.mock("./_components/meta-accounts-panel", () => ({ MetaAccountsPanel: () => <div data-testid="meta-panel" /> }));
vi.mock("./_components/linkedin-panels", () => ({ LinkedInAdsStatus: () => null, LinkedInContentPages: () => null }));
vi.mock("./_components/linkedin-page-ad-account", () => ({ LinkedInPageAdAccount: () => null }));
vi.mock("@/components/ads/ad-account-choice", () => ({ AdAccountChoice: () => null }));
vi.mock("@/components/ads/x-ad-account-choice", () => ({ XAdAccountChoice: () => null }));

const { default: Page } = await import("./page");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  state.businessId = "b1";
  fetchQuery.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const row = (o: Record<string, unknown>) => ({ category: "social", authType: "oauth2", availability: "live", connected: false, ...o });
async function mount(rows: unknown[] | Error) {
  fetchQuery.mockImplementation(() => (rows instanceof Error ? Promise.reject(rows) : Promise.resolve({ integrations: rows })));
  await act(async () => {
    root.render(<Page />);
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const group = (k: string) => container.querySelector(`[data-testid="account-group-${k}"]`);
const manage = (label: string) => [...container.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === `Manage ${label}`) as HTMLElement;

describe("the page", () => {
  it("a card per group in order, a slim row per account, counts on the heading", async () => {
    await mount([
      row({ provider: "shopify", name: "Shopify", category: "ecommerce", connected: true, status: "active", account: { externalId: "s", name: "shop.myshopify.com" } }),
      row({ provider: "linkedin_content", name: "LinkedIn", connected: true, status: "active", account: { externalId: "l", name: "Page" } }),
      row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter" }),
      row({ provider: "google_ads", name: "Google Ads", category: "advertising", status: "needs_reauth", lastError: "Token revoked" }),
    ]);
    const keys = [...container.querySelectorAll("[data-testid^=account-group-]")].map((e) => e.getAttribute("data-testid"));
    expect(keys).toEqual(["account-group-fix", "account-group-store", "account-group-social", "account-group-none"]);
    expect(group("fix")!.textContent).toContain("Token revoked");
    expect(group("fix")!.textContent).toContain("1 account");
    expect(group("social")!.textContent).toContain("1 connected");
    expect(group("none")!.textContent).toContain("1 available");
    expect(container.querySelectorAll("h2")).toHaveLength(4);
    // A row, not a box: no grid of cards.
    expect(container.querySelector(".grid")).toBeNull();
    expect(container.querySelector('[data-testid="health"]')!.getAttribute("data-compact")).toBe("true");
  });

  it("the shared Facebook account note shows once for the group, not on each row", async () => {
    await mount([
      row({ provider: "facebook_pages", name: "Facebook Pages" }),
      row({ provider: "instagram", name: "Instagram" }),
    ]);
    const hits = (container.textContent ?? "").split("You can connect the same Facebook account in more than one Peakhour business").length - 1;
    expect(hits).toBe(1);
  });

  it("X posting and messages are under the X row; WordPress cards under WordPress; TikTok card under TikTok Ads", async () => {
    await mount([
      row({ provider: "x", name: "X", connected: true, status: "active", account: { externalId: "x", name: "@t" } }),
      row({ provider: "wordpress", name: "WordPress", category: "cms", connected: true, status: "active", account: { externalId: "w", name: "site" } }),
      row({ provider: "tiktok_ads", name: "TikTok Ads", category: "advertising", connected: true, status: "active", account: { externalId: "t", name: "adv" } }),
    ]);
    expect(container.querySelector('[data-testid="x-posting"]')).toBeNull();
    expect(container.querySelector('[data-testid="wp-images"]')).toBeNull();
    expect(container.querySelector('[data-testid="tiktok-card"]')).toBeNull();
    act(() => manage("X").click());
    expect(container.querySelector('[data-testid="account-row-x"] [data-testid="x-posting"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="account-row-x"] [data-testid="x-dm"]')).not.toBeNull();
    act(() => manage("WordPress").click());
    expect(container.querySelector('[data-testid="account-row-wordpress"] [data-testid="wp-images"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="account-row-wordpress"] [data-testid="wp-business"]')).not.toBeNull();
    act(() => manage("TikTok Ads").click());
    expect(container.querySelector('[data-testid="account-row-tiktok_ads"] [data-testid="tiktok-card"]')).not.toBeNull();
  });

  it("the cards of a provider that is not connected are not shown (no WordPress cards, no TikTok card)", async () => {
    await mount([row({ provider: "wordpress", name: "WordPress", category: "cms" }), row({ provider: "tiktok_ads", name: "TikTok Ads", category: "advertising" })]);
    expect(container.querySelector('[data-testid="wp-images"]')).toBeNull();
    expect(container.querySelector('[data-testid="tiktok-card"]')).toBeNull();
  });

  it("a failed read says so with Try again, never an empty list", async () => {
    await mount(new Error("down"));
    expect(container.textContent).toContain("Couldn't load");
    expect(container.textContent).not.toContain("No account matches");
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    expect(retry).toBeDefined();
    fetchQuery.mockImplementation(() => Promise.resolve({ integrations: [row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter" })] }));
    await act(async () => retry.click());
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(container.textContent).toContain("Beehiiv");
  });

  it("search with no match says so and how to clear it", async () => {
    await mount([row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter" })]);
    const input = container.querySelector('input[aria-label="Search accounts"]') as HTMLInputElement;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "zzz");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.textContent).toContain("No account matches");
  });

  it("a business switch remounts the rows: an open Manage does not carry over", async () => {
    await mount([row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter", connected: true, status: "active", account: { externalId: "b", name: "n" } })]);
    act(() => manage("Beehiiv").click());
    expect(manage("Beehiiv").getAttribute("aria-expanded")).toBe("true");
    state.businessId = "b2";
    await mount([row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter", connected: true, status: "active", account: { externalId: "b", name: "n" } })]);
    expect(manage("Beehiiv").getAttribute("aria-expanded")).toBe("false");
  });
});
