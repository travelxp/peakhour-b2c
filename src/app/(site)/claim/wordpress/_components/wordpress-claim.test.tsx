// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const request = vi.fn();
vi.mock("@/lib/api", () => ({ api: { request: (...a: unknown[]) => request(...a) } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const params = new URLSearchParams("site=0123456789abcdef01234567&t=claimtoken123");
const push = vi.fn();
const logout = vi.fn(async () => {});
vi.mock("next/navigation", () => ({ useSearchParams: () => params, useRouter: () => ({ push }) }));
let signedIn = true;
const switchOrg = vi.fn(async () => {});
const switchBusiness = vi.fn(async () => {});
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ isAuthenticated: signedIn, isLoading: false, switchOrg, switchBusiness, logout }) }));

const { WordpressClaim } = await import("./wordpress-claim");
const { safeReturnTo } = await import("@/lib/safe-return-to");

/**
 * The page against the api's own answers (wp-bridge claim/candidates + claim):
 * a brand it is unsure of is asked about and sent back `confirmed`; a refusal
 * says why and what to do next.
 */
const ORG_A = { orgId: "a".repeat(24), name: "Silk Co", role: "owner" };
const ORG_B = { orgId: "b".repeat(24), name: "Quests", role: "owner" };

const ORG_C = { orgId: "c".repeat(24), name: "Looking On", role: "viewer" };

const refusal = (code: string, message: string, details?: unknown, status = 409) =>
  Object.assign(new Error(message), { code, details, status });

let orgs = [ORG_A];
// What an api that lists businesses adds to the candidates answer.
let listed: { businesses?: unknown[]; store?: string } = {};
let claim: (body: Record<string, unknown>) => Promise<unknown>;
let bodies: Record<string, unknown>[] = [];
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  orgs = [ORG_A];
  listed = {};
  signedIn = true;
  bodies = [];
  request.mockReset();
  switchOrg.mockClear();
  switchBusiness.mockClear();
  push.mockClear();
  logout.mockClear();
  request.mockImplementation(async (path: string, opts: { body: string }) => {
    if (path === "/v1/integrations/wordpress/claim/candidates") {
      return { site: { host: "silk.shop", siteUrl: "https://silk.shop", adminEmail: null }, signedInEmail: null, orgs, ...listed };
    }
    const body = JSON.parse(opts.body) as Record<string, unknown>;
    bodies.push(body);
    return claim(body);
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const open = () => act(async () => root.render(<WordpressClaim />));
const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith(label));
const press = (label: string) =>
  act(async () => {
    const b = button(label);
    if (!b) throw new Error(`no button "${label}" in: ${host.textContent}`);
    b.click();
  });
const text = () => host.textContent ?? "";

const unsure = () => refusal("INTEGRATION_NEEDS_CONFIRMATION", "This wordpress looks related to silk.in.", { anchor: "silk.in" });

describe("the WordPress claim page", () => {
  it("a person with no account is handed the site's own: no account is sent, and they land in it", async () => {
    orgs = [];
    // Today's api lists businesses for everybody: none here, and the business chooser must not take over.
    listed = { businesses: [], store: "none" };
    claim = async () => ({ claimed: true, orgId: ORG_A.orgId, businessId: "d".repeat(24) });
    await open();
    expect(text()).toContain("Create your Peakhour account from silk.shop.");
    expect(button("Connect this site")).toBeUndefined();
    expect(text()).not.toContain("Pick the Peakhour account");
    await press("Create my account with this site");
    expect(bodies).toEqual([{ site: "0123456789abcdef01234567", token: "claimtoken123" }]);
    expect(switchOrg).toHaveBeenCalledWith(ORG_A.orgId);
    expect(switchBusiness).toHaveBeenCalledWith("d".repeat(24));
    expect(text()).toContain("Site connected");
  });

  const storeFirst = () => refusal("CLAIM_STORE_FIRST", "words from the api");
  const WORDS =
    "This website may belong to a Shopify store that already uses Peakhour. To keep both in one account, open Peakhour in your Shopify admin first, or sign in with the email you use there.";

  it("a Shopify store may be theirs: the approved words, two ways on, and nothing sent by itself", async () => {
    orgs = [];
    claim = async () => {
      throw storeFirst();
    };
    await open();
    await press("Create my account with this site");
    expect(text()).toContain(WORDS);
    expect(text()).not.toContain("words from the api");
    expect(button("Sign in with another email")).toBeDefined();
    expect(button("Create a separate account")).toBeDefined();
    expect(text()).toContain("A separate account may not include a free trial.");
    expect(button("Create my account with this site")).toBeUndefined();
    expect(bodies).toEqual([{ site: "0123456789abcdef01234567", token: "claimtoken123" }]);
  });

  it("Create a separate account sends confirmed and lands them in it", async () => {
    orgs = [];
    claim = async (body) => {
      if (!body.confirmed) throw storeFirst();
      return { claimed: true, orgId: ORG_A.orgId, businessId: "d".repeat(24) };
    };
    await open();
    await press("Create my account with this site");
    await press("Create a separate account");
    expect(bodies.at(-1)).toEqual({ site: "0123456789abcdef01234567", token: "claimtoken123", confirmed: true });
    expect(switchOrg).toHaveBeenCalledWith(ORG_A.orgId);
    expect(text()).toContain("Site connected");
  });

  it("Sign in with another email signs out straight to sign-in carrying the claim link", async () => {
    orgs = [];
    claim = async () => {
      throw storeFirst();
    };
    await open();
    await press("Create my account with this site");
    await press("Sign in with another email");
    expect(logout).toHaveBeenCalledTimes(1);
    // One step, made by sign-out itself: a second push would leave a bare /auth for Back to land on.
    expect(push).not.toHaveBeenCalled();
    const to = new URL((logout.mock.calls[0] as unknown[])[0] as string, "https://peakhour.ai");
    expect(to.pathname).toBe("/auth");
    expect(safeReturnTo(to.searchParams.get("next"))).toBe("/claim/wordpress?site=0123456789abcdef01234567&t=claimtoken123");
    expect(bodies).toHaveLength(1);
  });

  it.each([
    ["CLAIM_BUSY", "This site is being connected right now. Try again in a moment."],
    ["CLAIM_SITE_UNPROVEN", "We couldn't check with your site that this link is yours. Make sure the plugin is active, then try again."],
  ])("%s on the first account: Try again reads again and the press can be repeated", async (code, words) => {
    orgs = [];
    let refused = true;
    claim = async () => {
      if (refused) throw refusal(code, words);
      return { claimed: true, orgId: ORG_A.orgId };
    };
    await open();
    await press("Create my account with this site");
    expect(text()).toContain(words);
    expect(text()).not.toContain("select “Claim” again");
    refused = false;
    await press("Try again");
    // Nothing is sent by Try again itself.
    expect(bodies).toHaveLength(1);
    await press("Create my account with this site");
    expect(text()).toContain("Site connected");
  });

  it("a refusal that will not pass offers no Try again", async () => {
    claim = async () => {
      throw refusal("CLAIM_ALREADY_CLAIMED", "no");
    };
    await open();
    await press("Connect this site");
    expect(button("Try again")).toBeUndefined();
  });

  it("a site that could not be checked says what to do, once", async () => {
    const words = "We couldn't check with your site that this link is yours. Make sure the Peakhour.ai plugin is active and your site is online, then try again.";
    claim = async () => {
      throw refusal("CLAIM_SITE_UNPROVEN", words);
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain(words);
    expect(text()).not.toContain("select “Claim” again");
  });

  it("asks when the api is unsure, and sends confirmed only after the merchant says yes", async () => {
    claim = async (b) => {
      if (!b.confirmed) throw unsure();
      return { claimed: true };
    };
    await open();
    await press("Connect this site");
    expect(bodies[0]).not.toHaveProperty("confirmed");
    expect(text()).toContain("We couldn't confirm silk.shop belongs to the business in Silk Co (silk.in). Is it the same business?");
    expect(button("Connect this site")).toBeUndefined();

    await press("It's the same business, connect it");
    expect(bodies[1]).toMatchObject({ orgId: ORG_A.orgId, confirmed: true });
    expect(text()).toContain("Site connected");
  });

  it("drops the question when another account is picked, so a yes is never carried over", async () => {
    orgs = [ORG_A, ORG_B];
    claim = async () => {
      throw unsure();
    };
    await open();
    await press("Silk Co");
    await press("Connect this site");
    expect(button("It's the same business")).toBeDefined();
    await press("Quests");
    expect(button("It's the same business")).toBeUndefined();
    await press("Connect this site");
    expect(bodies[1]).not.toHaveProperty("confirmed");
  });

  it("a different business with one account: says why and who to ask, with no confirm", async () => {
    claim = async () => {
      throw refusal("INTEGRATION_MISMATCH", "This wordpress is a different brand.", { anchor: "quests.travel" });
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("silk.shop looks like a different business from quests.travel, so it can't be added to Silk Co. Raise a ticket and we'll set it up for you.");
    expect(button("It's the same business")).toBeUndefined();
    expect(host.querySelector('a[href="/dashboard"]')).not.toBeNull();
  });

  it("a refusal about one account keeps the choice open for another", async () => {
    orgs = [ORG_A, ORG_B];
    claim = async (b) => {
      if (b.orgId === ORG_A.orgId) throw refusal("INTEGRATION_MISMATCH", "no", { anchor: "quests.travel" });
      return { claimed: true };
    };
    await open();
    await press("Silk Co");
    await press("Connect this site");
    expect(text()).toContain("Choose another account, or raise a ticket");
    expect(button("Connect this site")!.disabled).toBe(true);
    expect(host.querySelector('a[href="/dashboard"]')).not.toBeNull();
    await press("Quests");
    expect(text()).not.toContain("different business");
    // Back to the one that said no: still blocked, still saying why.
    await press("Silk Co");
    expect(text()).toContain("different business");
    expect(button("Connect this site")!.disabled).toBe(true);
    await press("Quests");
    await press("Connect this site");
    expect(text()).toContain("Site connected");
  });

  it("ends when every account has refused, without sending the merchant round again", async () => {
    orgs = [ORG_A, ORG_B];
    claim = async () => {
      throw refusal("INTEGRATION_MISMATCH", "no", { anchor: "quests.travel" });
    };
    await open();
    await press("Silk Co");
    await press("Connect this site");
    await press("Quests");
    await press("Connect this site");
    expect(text()).toContain("so it can't be added to Quests. Raise a ticket");
    expect(text()).not.toContain("Choose another account");
    expect(button("Connect this site")).toBeUndefined();
    expect(button("Silk Co")).toBeUndefined();
    expect(host.querySelector('a[href="/dashboard"]')).not.toBeNull();
  });

  it("remembers each account that refused, not only the last", async () => {
    orgs = [ORG_A, ORG_B, { orgId: "d".repeat(24), name: "Third", role: "admin" }];
    claim = async () => {
      throw refusal("CLAIM_NO_BUSINESS", "no");
    };
    await open();
    await press("Silk Co");
    await press("Connect this site");
    await press("Quests");
    await press("Connect this site");
    await press("Silk Co");
    expect(text()).toContain("Silk Co has no business yet.");
    expect(button("Connect this site")!.disabled).toBe(true);
  });

  it("does not offer an account the merchant only views", async () => {
    orgs = [ORG_A, ORG_C];
    claim = async () => {
      throw refusal("INTEGRATION_MISMATCH", "no", { anchor: "quests.travel" });
    };
    await open();
    await press("Silk Co");
    await press("Connect this site");
    expect(text()).not.toContain("Choose another account");
    expect(button("Connect this site")).toBeUndefined();
  });

  it("the viewer rule's FORBIDDEN says to switch account, not to reload", async () => {
    claim = async () => {
      throw refusal("FORBIDDEN", "Viewers can't make changes.", undefined, 403);
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("Switch to an account you own or administer, then open the claim link again.");
    expect(text()).not.toContain("Reload");
  });

  it.each([
    ["no answer", undefined, true],
    ["throttled", 429, true],
    ["a server fault", 500, true],
    ["a refused request", 400, false],
  ])("%s: a reload is suggested only when it can help", async (_name, status, reload) => {
    claim = async () => {
      throw Object.assign(new Error("The server said no"), { code: "X", status });
    };
    await open();
    await press("Connect this site");
    expect(text().includes("Reload this page")).toBe(reload);
    expect(text().includes("select “Claim” again")).toBe(!reload);
  });

  it("signed out: Sign in carries the claim link so the merchant comes back to it", async () => {
    signedIn = false;
    await open();
    const href = [...host.querySelectorAll("a")].find((a) => a.textContent === "Sign in")!.getAttribute("href")!;
    const next = new URL(href, "http://x").searchParams.get("next");
    expect(next).toBe("/claim/wordpress?site=0123456789abcdef01234567&t=claimtoken123");
    // The form and verify page forward only what passes this.
    expect(safeReturnTo(next)).toBe(next);
  });

  it.each([
    ["CLAIM_FORBIDDEN_ORG", "Ask the owner of this account to connect it."],
    ["CLAIM_NO_BUSINESS", "Add a business to it, then open the claim link again."],
    ["CLAIM_ORG_HAS_SITE", "Open the dashboard to see it."],
    ["CLAIM_ALREADY_CLAIMED", "Sign in to that account to see it."],
    ["CLAIM_EXPIRED", "select the new “Claim” link."],
    ["CLAIM_INVALID", "select “Claim”."],
    ["CLAIM_SITE_NOT_FOUND", "select “Claim” again."],
    ["INTERNAL", "The server said no. Open Peakhour in your WordPress admin and select “Claim” again."],
  ])("%s says what to do next", async (code, next) => {
    claim = async () => {
      throw refusal(code, "The server said no");
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain(next);
  });
});
