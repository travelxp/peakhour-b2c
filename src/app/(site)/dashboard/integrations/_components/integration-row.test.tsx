// @vitest-environment jsdom
/**
 * The Connected accounts row: one slim row per account, one main action, everything else under Manage (opened in place).
 * Panels with their own tests are stubbed; this file proves what the ROW shows, which actions it offers and what lives under Manage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const role = vi.hoisted(() => ({ canManage: undefined as boolean | undefined }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleAbilities: () => ({ canEdit: undefined, canManage: role.canManage }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => `D:${d}`, formatDateTime: (d: string) => `DT:${d}` }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "Asia/Kolkata" }));
vi.mock("@/components/integrations/x-posting-card", () => ({ XRowPrice: () => <p data-testid="x-row-price">X posts · 20 Peaks each</p> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("./meta-accounts-panel", () => ({ MetaAccountsPanel: () => <div data-testid="meta-panel" /> }));
vi.mock("./linkedin-panels", () => ({
  LinkedInAdsStatus: () => <div data-testid="li-ads-status" />,
  LinkedInContentPages: () => <div data-testid="li-pages" />,
}));
vi.mock("./linkedin-page-ad-account", () => ({ LinkedInPageAdAccount: () => <div data-testid="li-page-ad" /> }));
vi.mock("@/components/ads/ad-account-choice", () => ({ AdAccountChoice: ({ provider }: { provider: string }) => <div data-testid={`ad-choice-${provider}`} /> }));
vi.mock("@/components/ads/x-ad-account-choice", () => ({ XAdAccountChoice: () => <div data-testid="x-ad-choice" /> }));

const { IntegrationRow } = await import("./integration-row");
type Row = Parameters<typeof IntegrationRow>[0]["integration"];

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  role.canManage = undefined;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mk = (o: Partial<Row>): Row => ({ provider: "beehiiv", name: "Beehiiv", category: "newsletter", authType: "api_key", availability: "live", connected: false, ...o });
function mount(integration: Row, extra: Partial<Parameters<typeof IntegrationRow>[0]> = {}) {
  const fns = { onConnect: vi.fn(), onConnectConfirmed: vi.fn(), onDisconnect: vi.fn(), onRefresh: vi.fn(), onSync: vi.fn(), onRepairWebhook: vi.fn(async () => {}) };
  act(() =>
    root.render(
      <IntegrationRow integration={integration} {...fns} disconnecting={false} refreshing={false} syncing={false} backfilling={false} repairingWebhook={false} {...extra} />,
    ),
  );
  return fns;
}
const btn = (label: RegExp | string) => [...container.querySelectorAll("button, a")].find((b) => (typeof label === "string" ? (b.getAttribute("aria-label") ?? b.textContent) === label : label.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))) as HTMLElement | undefined;
const click = (el: Element | undefined) => act(() => (el as HTMLElement).click());

describe("the X row", () => {
  it("shows the price of a post under the connected row, and nothing on a row that is not X or not connected", () => {
    mount(mk({ provider: "x", name: "X", connected: true, status: "active", account: { externalId: "1", name: "x" } }));
    expect(container.querySelector('[data-testid="x-row-price"]')?.textContent).toBe("X posts · 20 Peaks each");
    act(() => root.unmount());
    root = createRoot(container);
    mount(mk({ provider: "x", name: "X", connected: false }));
    expect(container.querySelector('[data-testid="x-row-price"]')).toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" } }));
    expect(container.querySelector('[data-testid="x-row-price"]')).toBeNull();
  });
  it("a connected X row that needs the account connected again shows no price (it cannot post)", () => {
    for (const status of ["needs_reauth", "expired", "error"]) {
      mount(mk({ provider: "x", name: "X", connected: true, status, account: { externalId: "1", name: "x" } }));
      expect(container.querySelector('[data-testid="x-row-price"]')).toBeNull();
      act(() => root.unmount());
      root = createRoot(container);
    }
  });
});

describe("a row that is not connected", () => {
  it("is one line with one action: Connect, priced free, and no Manage", () => {
    const f = mount(mk({ description: "Newsletter", availability: "live" }));
    expect(container.textContent).toContain("Beehiiv");
    expect(container.textContent).toContain("Newsletter");
    expect(btn(/^Manage/)).toBeUndefined();
    const connect = btn("Connect Beehiiv")!;
    expect(connect.textContent).toContain("free");
    click(connect);
    expect(f.onConnect).toHaveBeenCalledTimes(1);
  });
  it("coming soon: a word, no Connect", () => {
    mount(mk({ availability: "coming_soon" }));
    expect(container.textContent).toContain("Coming soon");
    expect(btn(/^Connect/)).toBeUndefined();
  });
  it("a Meta row names what the connect asks for, and is called Facebook, not Meta", () => {
    mount(mk({ provider: "facebook_pages", name: "Facebook Pages", authType: "oauth2", grantNote: "Asks for Pages and messages only." }));
    expect(container.textContent).toContain("Facebook");
    expect(container.textContent).not.toContain("Facebook Pages");
    expect(container.textContent).toContain("Asks for Pages and messages only.");
  });
});

describe("a broken row", () => {
  it("shows the error, the word and Reconnect behind its own target confirm; nothing else", () => {
    const f = mount(mk({ status: "needs_reauth", lastError: "Token revoked", authType: "oauth2" }));
    expect(container.textContent).toContain("Needs reconnecting");
    expect(container.textContent).toContain("Token revoked");
    expect(btn(/^Manage/)).toBeUndefined();
    click(btn("Reconnect Beehiiv"));
    expect(f.onConnect).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("fresh sign-in");
  });
  it("a gated broken provider has no button that cannot work", () => {
    mount(mk({ status: "error", availability: "coming_soon" }));
    expect(btn(/^Reconnect/)).toBeUndefined();
    expect(container.textContent).toContain("Contact support");
  });
  it("a broken row with cards of its own (TikTok) opens them under Manage but offers no Disconnect", () => {
    mount(mk({ provider: "tiktok_ads", name: "TikTok Ads", status: "needs_reauth", authType: "oauth2" }), { manageExtras: <div data-testid="tt-card" /> });
    click(btn("Manage TikTok Ads"));
    expect(container.querySelector('[data-testid="tt-card"]')).not.toBeNull();
    expect(btn(/^Disconnect/)).toBeUndefined();
  });
});

describe("a connected row", () => {
  it("shows the account line and Manage; nothing is open until asked", () => {
    mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "Spice Letter" } }));
    expect(container.textContent).toContain("Spice Letter");
    expect(container.textContent).toContain("Connected");
    const manage = btn("Manage Beehiiv")!;
    expect(manage.getAttribute("aria-expanded")).toBe("false");
    expect(btn(/^Disconnect/)).toBeUndefined();
    click(manage);
    expect(manage.getAttribute("aria-expanded")).toBe("true");
    expect(btn(/^Disconnect/)).toBeDefined();
  });
  it("Beehiiv: Sync and Import all live under Manage", () => {
    const onBackfillSync = vi.fn(async () => {});
    const f = mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" } }), { onBackfillSync });
    click(btn("Manage Beehiiv"));
    click(btn("Sync"));
    expect(f.onSync).toHaveBeenCalledTimes(1);
    click(btn("Import all"));
    expect(onBackfillSync).toHaveBeenCalledTimes(1);
  });
  it("Disconnect keeps its confirm and fires only after it", () => {
    const f = mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" } }));
    click(btn("Manage Beehiiv"));
    click(btn("Disconnect Beehiiv"));
    expect(f.onDisconnect).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Are you sure you want to disconnect Beehiiv?");
    click([...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent === "Disconnect"));
    expect(f.onDisconnect).toHaveBeenCalledTimes(1);
  });
  it("a member who may not disconnect is told, and the button is off", () => {
    role.canManage = false;
    mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" } }));
    click(btn("Manage Beehiiv"));
    expect(container.textContent).toMatch(/owner or admin/);
    expect((btn("Disconnect Beehiiv") as HTMLButtonElement).disabled).toBe(true);
  });
  it("a red webhook shows Re-register on the row", () => {
    const f = mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" }, webhookHealth: { band: "red", computedAt: "", postsLast30dViaCron: 3, postsLast30dViaWebhook: 0, registeredOnProvider: false } }));
    expect(container.textContent).toContain("Webhook issue");
    click(btn("Re-register"));
    expect(f.onRepairWebhook).toHaveBeenCalledTimes(1);
  });
  it("a grey or yellow webhook is explained as plain text under Manage (a tooltip does not open on touch)", () => {
    mount(mk({ connected: true, status: "active", account: { externalId: "1", name: "x" }, webhookHealth: { band: "yellow", computedAt: "", postsLast30dViaCron: 5, postsLast30dViaWebhook: 3, registeredOnProvider: true, lastWebhookAt: "2026-12-01" } }));
    expect(container.querySelector('[data-testid="webhook-explanation"]')).toBeNull();
    click(btn("Manage Beehiiv"));
    expect(container.querySelector('[data-testid="webhook-explanation"]')!.textContent).toMatch(/2 of your last 5 posts missed the webhook.*Last webhook: DT:2026-12-01/);
  });
  it("other connected accounts, the error and the cards of the provider are under Manage", () => {
    mount(
      mk({
        provider: "shopify", name: "Shopify", connected: true, status: "active", lastError: "Orders are late",
        account: { externalId: "1", name: "main" },
        accounts: [{ connectionId: "a", name: "main", status: "active", primary: true }, { connectionId: "b", name: "Second shop", status: "needs_reauth", primary: false }],
      }),
      { manageExtras: <div data-testid="extra" /> },
    );
    expect(container.textContent).not.toContain("Second shop");
    click(btn("Manage Shopify"));
    expect(container.textContent).toContain("Second shop");
    expect(container.textContent).toContain("Needs reconnect");
    expect(container.textContent).toContain("Orders are late");
    expect(container.querySelector('[data-testid="extra"]')).not.toBeNull();
  });
});

describe("Manage per provider", () => {
  const conn = (provider: string, name: string, extra: Record<string, unknown> = { x: 1 }) => mk({ provider, name, connected: true, status: "active", authType: "oauth2", account: { externalId: "1", name: "acct", extra } });
  const opened = (r: Row) => {
    mount(r);
    click(btn(/^Manage/));
  };
  it("Facebook: the Pages and messages panel", () => {
    opened(conn("facebook_pages", "Facebook Pages"));
    expect(container.querySelector('[data-testid="meta-panel"]')).not.toBeNull();
  });
  it("Instagram: Disconnect only (its messages are switched on the Facebook row)", () => {
    opened(conn("instagram", "Instagram"));
    expect(container.querySelector('[data-testid="meta-panel"]')).toBeNull();
    expect(btn(/^Disconnect/)).toBeDefined();
  });
  it("Instagram and Facebook ads: the ad account choice", () => {
    opened(conn("meta_ads", "Meta Ads"));
    expect(container.querySelector('[data-testid="ad-choice-facebook"]')).not.toBeNull();
  });
  it("Google Ads, X ads: their ad account choice", () => {
    opened(conn("google_ads", "Google Ads"));
    expect(container.querySelector('[data-testid="ad-choice-google_ads"]')).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(container);
    opened(conn("x_ads", "X Ads"));
    expect(container.querySelector('[data-testid="x-ad-choice"]')).not.toBeNull();
  });
  it("LinkedIn ads: status, ad accounts and the Page's own account", () => {
    opened(conn("linkedin_ads", "LinkedIn Ads"));
    expect(container.querySelector('[data-testid="li-ads-status"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="ad-choice-linkedin_ads"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="li-page-ad"]')).not.toBeNull();
  });
  it("LinkedIn: the Pages list, an Open channel link beside Manage", () => {
    mount(conn("linkedin_content", "LinkedIn"));
    expect((btn(/Open channel/) as HTMLAnchorElement).getAttribute("href")).toBe("/dashboard/content/linkedin");
    click(btn(/^Manage/));
    expect(container.querySelector('[data-testid="li-pages"]')).not.toBeNull();
  });
  it("an ads row links to Campaigns", () => {
    mount(conn("google_ads", "Google Ads"));
    expect((btn(/Open Campaigns/) as HTMLAnchorElement).getAttribute("href")).toBe("/dashboard/growth/campaigns");
  });
  it("WhatsApp and Meta rows: Disconnect names what stays connected", () => {
    opened(conn("whatsapp", "WhatsApp Business"));
    click(btn("Disconnect WhatsApp"));
    expect(document.body.textContent).toContain("only WhatsApp Business");
  });
});

describe("a row that needs a choice before it works", () => {
  const pages = [{ pageId: "1", pageName: "A" }, { pageId: "2", pageName: "B" }];
  it("says so on the row and opens by default", () => {
    mount(mk({ provider: "facebook_pages", name: "Facebook Pages", connected: true, status: "active", account: { externalId: "1", name: "2 pages", extra: { pages } } }));
    expect(container.textContent).toContain("Choose the Page this business uses");
    expect(container.textContent).toContain("Choose a Page");
    expect(btn("Manage Facebook")!.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-testid="meta-panel"]')).not.toBeNull();
  });
  it("opens when the choice shows up after the list reloads", () => {
    const ok = mk({ provider: "facebook_pages", name: "Facebook Pages", connected: true, status: "active", account: { externalId: "1", name: "A", extra: { pages: [pages[0]] } } });
    mount(ok);
    expect(btn("Manage Facebook")!.getAttribute("aria-expanded")).toBe("false");
    mount({ ...ok, account: { externalId: "1", name: "2 pages", extra: { pages } } });
    expect(btn("Manage Facebook")!.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("a Google account row (Connected accounts, Website and Google)", () => {
  const google = (o: Partial<Row>) => mk({ provider: "google_analytics", name: "Google Analytics", category: "analytics", authType: "oauth2", connected: true, status: "active", ...o });
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-23T04:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); });

  it("a check that answered: Connected, and 'Last checked 08:15 today' in the business zone", () => {
    mount(google({ lastCheckedAt: "2026-12-23T02:45:00Z", lastCheckOk: true }));
    expect(container.textContent).toContain("Last checked 08:15 today");
    expect(container.textContent).toContain("Connected");
    expect(container.textContent).not.toContain("Status unknown");
  });
  it("a check made on another day shows the date and the time", () => {
    mount(google({ lastCheckedAt: "2026-12-21T02:45:00Z", lastCheckOk: true }));
    expect(container.textContent).toContain("Last checked 21 Dec, 08:15");
  });
  it("a check that failed says 'Status unknown', keeps its last-checked time and is not called Connected", () => {
    mount(google({ lastCheckedAt: "2026-12-23T02:45:00Z", lastCheckOk: false }));
    expect(container.textContent).toContain("Status unknown");
    expect(container.textContent).toContain("Last checked 08:15 today");
    expect(container.textContent).not.toContain("Connected");
  });
  it("no check has run: 'Status unknown' and no invented time", () => {
    mount(google({}));
    expect(container.textContent).toContain("Status unknown");
    expect(container.textContent).not.toContain("ast checked");
  });
  it.each(["google_analytics", "google_search_console", "google_business_profile"])("%s that has never been stamped says 'Status unknown' and shows no time (the api stamps only a provider it really called Google for)", (provider) => {
    mount(google({ provider, name: "Google" }));
    expect(container.textContent).toContain("Status unknown");
    expect(container.textContent).not.toContain("ast checked");
  });
  it("after another part of the line, it reads lower case: 'name · last checked ...'", () => {
    mount(google({ provider: "google_business_profile", name: "Business Profile", account: { externalId: "1", name: "Table Story Foods, Panampilly Nagar" }, lastCheckedAt: "2026-12-23T02:45:00Z", lastCheckOk: true }));
    expect(container.textContent).toContain("Table Story Foods, Panampilly Nagar · last checked 08:15 today");
  });
  it("a row that is not a Google account never shows the pill or the line", () => {
    mount(mk({ connected: true, status: "active", lastCheckedAt: "2026-12-23T02:45:00Z", lastCheckOk: false }));
    expect(container.textContent).toContain("Connected");
    expect(container.textContent).not.toContain("Status unknown");
    expect(container.textContent).not.toContain("ast checked");
  });
});
