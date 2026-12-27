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
  query: "",
}));
const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, business: { _id: state.businessId } }), useOptionalAuth: () => null }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.query), useRouter: () => ({ replace, push }), usePathname: () => "/dashboard/integrations" }));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="tiktok-card" /> }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn(), getQueryData: () => undefined, fetchQuery }) }));
vi.mock("@/lib/nav-queries", () => ({ integrationsListQuery: () => ({ queryKey: ["integrations"] }) }));
vi.mock("@/lib/linkedin-cache", () => ({ invalidateLinkedInContentQueries: vi.fn() }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("@/components/growth/measurement-health-panel", () => ({ MeasurementHealthPanel: ({ compact }: { compact?: boolean }) => <div data-testid="health" data-compact={String(!!compact)} /> }));
vi.mock("@/components/integrations/x-posting-card", () => ({ XPostingCard: () => <div data-testid="x-posting" />, XRowPrice: () => null }));
vi.mock("@/components/integrations/x-dm-connect", () => ({ XDmConnect: () => <div data-testid="x-dm" /> }));
vi.mock("@/components/integrations/wordpress-images-card", () => ({ WordPressImagesCard: () => <div data-testid="wp-images" /> }));
vi.mock("@/components/integrations/wordpress-business-card", () => ({ WordPressBusinessCard: () => <div data-testid="wp-business" /> }));
vi.mock("@/components/integrations/wordpress-connect-modal", () => ({ WordPressConnectModal: ({ open, onClose }: { open: boolean; onClose: () => void }) => (open ? <div data-testid="wp-key"><button onClick={onClose}>Close key</button></div> : null) }));
vi.mock("@/components/integrations/connect-target-dialog", () => ({
  ConnectTargetDialog: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) => (open ? <button data-testid="confirm-target" onClick={onConfirm} /> : null),
}));
vi.mock("@/components/integrations/overseas-ack-dialog", () => ({ OverseasAckDialog: () => null }));
vi.mock("./_components/connect-modals", () => ({
  AppStoreConnectConnectModal: () => null, AppsFlyerConnectModal: () => null, BeehiivConnectModal: () => null, PlayConsoleConnectModal: () => null, WhatsAppConnectModal: () => null,
}));
vi.mock("./_components/meta-accounts-panel", () => ({ MetaAccountsPanel: () => <div data-testid="meta-panel" /> }));
// Like the real panel: the Pages dialog opens from the URL in a lazy useState on MOUNT, and polls for names while mounted.
vi.mock("./_components/linkedin-panels", async () => {
  const React = await import("react");
  const { useSearchParams } = await import("next/navigation");
  return {
    LinkedInAdsStatus: () => null,
    LinkedInContentPages: () => {
      const sp = useSearchParams();
      const [open, setOpen] = React.useState(() => sp?.get("manage_pages") === "1");
      return (
        <div data-testid="li-pages">
          {open ? <div role="dialog" data-testid="pages-dialog"><button onClick={() => setOpen(false)}>Close pages</button></div> : null}
        </div>
      );
    },
  };
});
vi.mock("@/components/growth/use-measurement-health-query", () => ({ useMeasurementHealthQuery: () => ({ dataUpdatedAt: 0, isError: false }) }));
vi.mock("./_components/google-status-notice", async () => ({ GoogleStatusNotice: () => <div data-testid="google-notice" />, GOOGLE_STATUS_PROVIDERS: new Set(["google_analytics", "google_search_console", "google_business_profile"]) }));
vi.mock("./_components/linkedin-page-ad-account", () => ({ LinkedInPageAdAccount: () => null }));
vi.mock("@/components/ads/ad-account-choice", () => ({ AdAccountChoice: () => null }));
vi.mock("@/components/ads/x-ad-account-choice", () => ({ XAdAccountChoice: () => null }));

const { default: Page } = await import("./page");

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  state.businessId = "b1";
  state.query = "";
  fetchQuery.mockReset();
  push.mockReset();
  replace.mockReset();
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

  const linkedIn = row({ provider: "linkedin_content", name: "LinkedIn", connected: true, status: "active", account: { externalId: "l", name: "2 pages", extra: { pages: [{ organizationId: "1" }] } } });
  it("?manage_pages=1 opens the LinkedIn row's Manage and its Pages dialog, and closing the dialog does not reopen it", async () => {
    state.query = "manage_pages=1";
    await mount([linkedIn]);
    expect(manage("LinkedIn").getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-testid="pages-dialog"]')).not.toBeNull();
    act(() => ([...container.querySelectorAll("button")].find((b) => b.textContent === "Close pages") as HTMLElement).click());
    expect(container.querySelector('[data-testid="pages-dialog"]')).toBeNull();
    // Collapsing and opening Manage again does not bring it back.
    act(() => manage("LinkedIn").click());
    act(() => manage("LinkedIn").click());
    expect(container.querySelector('[data-testid="pages-dialog"]')).toBeNull();
  });
  it("without the param the LinkedIn row starts closed", async () => {
    await mount([linkedIn]);
    expect(manage("LinkedIn").getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector('[data-testid="pages-dialog"]')).toBeNull();
  });
  it("LinkedIn's Pages panel stays mounted while Manage is closed (it polls for Page names), others mount on open", async () => {
    await mount([linkedIn, row({ provider: "beehiiv", name: "Beehiiv", category: "newsletter", connected: true, status: "active", account: { externalId: "b", name: "n" } })]);
    expect(container.querySelector('[data-testid="account-row-linkedin_content"] [data-testid="li-pages"]')).not.toBeNull();
    // Radix leaves forced content on screen when closed, so the class that hides it must be there.
    const kept = container.querySelector('[data-testid="account-row-linkedin_content"] [data-slot="collapsible-content"]')!;
    expect(kept.getAttribute("data-state")).toBe("closed");
    expect(kept.className).toContain("data-[state=closed]:hidden");
    expect(container.querySelector('[data-testid="account-row-beehiiv"] button[aria-label="Disconnect Beehiiv"]')).toBeNull();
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

describe("WordPress: add by address, the key dialog kept (L-5)", () => {
  const wp = (o: Record<string, unknown> = {}) => row({ provider: "wordpress", name: "WordPress", category: "cms", authType: "api_key", ...o });
  const press = (label: string) =>
    act(async () => {
      (container.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement).click();
    });
  const keyDialog = () => container.querySelector('[data-testid="wp-key"]');

  it("Connect opens the new screen, with no key dialog", async () => {
    await mount([wp()]);
    await press("Connect WordPress");
    expect(push).toHaveBeenCalledWith("/dashboard/integrations/wordpress/add");
    expect(keyDialog()).toBeNull();
  });

  it("★a connection that expired keeps its Reconnect and the key dialog", async () => {
    await mount([wp({ status: "expired", account: { externalId: "w", name: "site" } })]);
    await press("Reconnect WordPress");
    await act(async () => (container.querySelector('[data-testid="confirm-target"]') as HTMLButtonElement).click());
    expect(push).not.toHaveBeenCalled();
    expect(keyDialog()).not.toBeNull();
  });

  it("★the key dialog opens by its own address", async () => {
    state.query = "wordpress=key";
    await mount([wp()]);
    expect(keyDialog()).not.toBeNull();
  });

  it("closing it takes ?wordpress=key out of the address", async () => {
    state.query = "wordpress=key";
    await mount([wp()]);
    await act(async () => ([...container.querySelectorAll("button")].find((b) => b.textContent === "Close key") as HTMLButtonElement).click());
    expect(replace).toHaveBeenCalledWith("/dashboard/integrations", { scroll: false });
  });
});
