// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

const request = vi.fn();
vi.mock("@/lib/api", () => ({ api: { request: (...a: unknown[]) => request(...a) } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
let query = "site=0123456789abcdef01234567&t=claimtoken123";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query) }));
const switchOrg = vi.fn(async () => {});
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ isAuthenticated: true, isLoading: false, user: { _id: "u1" }, org: { _id: "a".repeat(24) }, switchOrg }),
}));
let dialog: { open: boolean; nextFor: (id: string) => string; onPaymentOpened: (id: string) => void };
vi.mock("@/components/upgrade/add-business-dialog", () => ({
  AddBusinessDialog: (p: typeof dialog) => {
    dialog = p;
    return null;
  },
}));

const { WordpressClaim } = await import("./wordpress-claim");

/**
 * The approved "Which business is this site for?" screen, against the api's shapes (claim/candidates `businesses`,
 * claim with `businessId` or `newBusiness`). The older api's shape keeps the old page: wordpress-claim.test.tsx.
 */
const ORG_A = "a".repeat(24);
const ORG_B = "b".repeat(24);
const account = (orgId: string, name: string, canAddBusiness = true) => ({ orgId, name, role: "owner", canAddBusiness, addBusinessReason: null as string | null, addBusinessCode: null as string | null });
const business = (id: string, name: string, attach: "allow" | "confirm" | "block", more: Record<string, unknown> = {}) => ({
  orgId: ORG_A,
  orgName: "Priya's account",
  businessId: id,
  name,
  attach,
  attachReason: attach === "allow" ? null : "could not identify this integration's brand",
  reasonCode: attach === "allow" ? null : attach === "confirm" ? "similar_name" : "different_brand",
  sameAddress: attach === "allow",
  linksStore: false,
  match: attach === "allow" ? "same" : "unsure",
  ...more,
});
const HOME = business("1".repeat(24), "Marigold Home", "allow");
const KIDS = business("2".repeat(24), "Marigold Kids", "confirm");
const CEDAR = business("3".repeat(24), "Cedar and Clay", "block");

const refusal = (code: string, message: string, details?: unknown, status = 409) => Object.assign(new Error(message), { code, details, status });

let choices: Record<string, unknown>;
let read: () => Promise<unknown>;
let claim: (body: Record<string, unknown>) => Promise<unknown>;
let bodies: Record<string, unknown>[] = [];
let host: HTMLDivElement;
let root: Root;

const given = (businesses: unknown[], orgs = [account(ORG_A, "Priya's account")], suggested: string | null = (businesses[0] as { businessId: string })?.businessId ?? null) => {
  choices = { site: { host: "journal.marigold.com", siteUrl: "", adminEmail: null }, signedInEmail: "meera@example.test", orgs, businesses, suggestedBusinessId: suggested };
};

/** Node's own `localStorage` shadows jsdom's and is unavailable without a file, so the page gets this one. */
const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() };
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  query = "site=0123456789abcdef01234567&t=claimtoken123";
  sessionStorage.clear();
  vi.stubGlobal("localStorage", memory());
  bodies = [];
  switchOrg.mockClear();
  claim = async (b) => ({ claimed: true, businessId: (b.businessId as string) ?? "f".repeat(24) });
  read = async () => choices;
  given([HOME, KIDS, CEDAR]);
  request.mockReset();
  request.mockImplementation(async (path: string, opts: { body: string }) => {
    if (path === "/v1/integrations/wordpress/claim/candidates") return read();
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

describe("Which business is this site for?", () => {
  it("picks the best match and joins that business, with no yes it did not ask for", async () => {
    await open();
    expect(host.querySelector("h1")!.textContent).toBe("Which business is this site for?");
    expect(button("Marigold HomeBest match")!.getAttribute("aria-pressed")).toBe("true");
    expect(button("Cedar and ClayCan't join")!.disabled).toBe(true);
    expect(text()).toContain("A different brand: name, address and products don't match this site.");
    expect(text()).not.toContain("could not identify");
    expect(text()).toContain("Joining a business you already pay for adds no charge.");
    // No move control exists, so nothing promises one.
    expect(text()).not.toContain("move the site");
    await press("Connect this site");
    expect(bodies[0]).toEqual({ site: "0123456789abcdef01234567", token: "claimtoken123", orgId: ORG_A, businessId: HOME.businessId });
    expect(text()).toContain("journal.marigold.com is now linked to Marigold Home.");
  });

  it("an unsure business is joined only through the button that says yes", async () => {
    await open();
    await press("Marigold Kids");
    expect(text()).toContain("Is it the same business?");
    expect(button("Connect this site")).toBeUndefined();
    await press("It's the same business, connect it");
    expect(bodies[0]).toMatchObject({ businessId: KIDS.businessId, confirmed: true });
  });

  it("a new business is asked for by name, never by a business id", async () => {
    await open();
    await press("A new business for this site");
    expect(text()).not.toContain("adds no charge");
    await press("Create the business and connect");
    expect(bodies[0]).toEqual({ site: "0123456789abcdef01234567", token: "claimtoken123", orgId: ORG_A, newBusiness: true });
  });

  it("a plan that doesn't cover another business: says so, offers the plan, and sends nothing", async () => {
    given([HOME], [account(ORG_B, "Cafe account", false)]);
    await open();
    await press("A new business for this site");
    expect(button("Create the business and connect")!.disabled).toBe(true);
    expect(text()).toContain("journal.marigold.com needs its own Peakhour Suite plan as a new business.");
    await press("See the plan");
    expect(switchOrg).toHaveBeenCalledWith(ORG_B);
    expect(dialog.open).toBe(true);
    expect(dialog.nextFor("x1")).toBe("/claim/wordpress?site=0123456789abcdef01234567&t=claimtoken123&into=x1");
    expect(bodies).toEqual([]);
  });

  it("back from buying, the business bought here is picked; a typed `into` is not", async () => {
    query += `&into=${KIDS.businessId}`;
    await open();
    expect(button("Marigold Kids")!.getAttribute("aria-pressed")).toBe("false");
    act(() => root.unmount());
    sessionStorage.setItem("addBusiness:boughtForStore", JSON.stringify({ businessId: KIDS.businessId, store: "0123456789abcdef01234567", at: Date.now() }));
    root = createRoot(host);
    await open();
    expect(button("Marigold Kids")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("one business: asks to connect this site", async () => {
    given([HOME]);
    await open();
    expect(host.querySelector("h1")!.textContent).toBe("Connect this site?");
    expect(button("Marigold HomeSame web address")).toBeDefined();
    expect(text()).toContain("Choose this if it is a different brand.");
  });

  it("when none can take it, nothing is picked and a new business is the way on", async () => {
    given([CEDAR], [account(ORG_A, "Priya's account")], null);
    await open();
    expect(text()).toContain("This site can't join your businesses");
    expect(button("Connect this site")!.disabled).toBe(true);
    expect(host.querySelector('a[href="/dashboard"]')).not.toBeNull();
    await press("A new business for this site");
    await press("Create the business and connect");
    expect(bodies[0]).toMatchObject({ newBusiness: true });
  });

  it("names the account on each choice only when there is more than one", async () => {
    await open();
    expect(text()).not.toContain("Priya's account");
    act(() => root.unmount());
    given([HOME], [account(ORG_A, "Priya's account"), account(ORG_B, "Cafe account")]);
    root = createRoot(host);
    await open();
    expect(text()).toContain("Priya's account");
    expect(text()).toContain("Cafe account");
  });

  it("the api's yes-needed answer turns into the question, and the yes is then sent", async () => {
    claim = async (b) => {
      if (!b.confirmed) throw refusal("INTEGRATION_NEEDS_CONFIRMATION", "m", { reason: "Now unsure.", reasonCode: "similar_name" });
      return { claimed: true, businessId: b.businessId };
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("Similar name, different web address.");
    expect(text()).not.toContain("Now unsure.");
    await press("It's the same business, connect it");
    expect(bodies[1]).toMatchObject({ confirmed: true });
  });

  it("a refused business stays listed with its reason and cannot be sent again", async () => {
    claim = async () => {
      throw refusal("INTEGRATION_MISMATCH", "m", { reason: "Different things sold.", reasonCode: "different_brand" });
    };
    await open();
    await press("Connect this site");
    expect(button("Marigold HomeCan't join")!.disabled).toBe(true);
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("Marigold Home: Can't joinA different brand: name, address and products don't match this site.");
    expect(text()).not.toContain("Different things sold.");
    expect(button("Connect this site")!.disabled).toBe(true);
  });

  it("a claim with no answer keeps the choice, so the button is the retry", async () => {
    claim = async () => {
      throw Object.assign(new Error("Network error"), { code: "", status: 0 });
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("Network error.");
    expect(button("Connect this site")!.disabled).toBe(false);
  });

  it("a used link ends the page", async () => {
    claim = async () => {
      throw refusal("CLAIM_ALREADY_CLAIMED", "m");
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("This site is already linked to a Peakhour account.");
    expect(button("Connect this site")).toBeUndefined();
  });

  it("a failed read says so and reads again", async () => {
    let fails = true;
    read = async () => {
      if (fails) throw Object.assign(new Error("Service unavailable"), { code: "X", status: 503 });
      return choices;
    };
    await open();
    expect(text()).toContain("Service unavailable.");
    fails = false;
    await press("Try again");
    expect(button("Marigold HomeBest match")).toBeDefined();
  });

  // A person with no account yet has nothing to choose between: that state is not this screen's.
  it("with no account at all, the page stays as before", async () => {
    given([], [], null);
    await open();
    expect(host.querySelector("h1")!.textContent).toBe("Connect your WordPress site");
    expect(text()).toContain("No account found.");
  });

  it("the only business is picked even when the api suggests none", async () => {
    given([KIDS], [account(ORG_A, "Priya's account")], null);
    await open();
    expect(button("Marigold Kids")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("a refusal a plan cannot fix is said in the api's words, with no plan offered", async () => {
    given([HOME], [{ ...account(ORG_A, "Priya's account", false), addBusinessReason: "The store has orders.", addBusinessCode: "store_orders" }]);
    await open();
    await press("A new business for this site");
    expect(text()).toContain("The store has orders.");
    expect(text()).not.toContain("needs its own Peakhour Suite plan");
    expect(button("See the plan")).toBeUndefined();
    expect(button("Create the business and connect")!.disabled).toBe(true);
  });

  it("a store that is still importing says so, and the button stays as the retry", async () => {
    claim = async () => {
      throw refusal("CLAIM_STORE_SYNCING", "Your store is still importing. Try again in a few minutes.");
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("Your store is still importing. Try again in a few minutes.");
    expect(text()).not.toContain("Something went wrong");
    expect(button("Connect this site")!.disabled).toBe(false);
  });

  it("a site that could not prove the link says what to do, and the button stays as the retry", async () => {
    claim = async () => {
      throw refusal("CLAIM_SITE_UNPROVEN", "We couldn't check with your site that this link is yours.");
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("We couldn't check with your site that this link is yours.");
    expect(text()).not.toContain("Something went wrong");
    expect(button("Connect this site")!.disabled).toBe(false);
  });

  it("after buying, the same page reads again and picks the bought business", async () => {
    given([HOME], [account(ORG_A, "Priya's account", false)]);
    await open();
    await press("A new business for this site");
    await press("See the plan");
    const bought = business("9".repeat(24), "Marigold Journal", "allow");
    sessionStorage.setItem("addBusiness:boughtForStore", JSON.stringify({ businessId: bought.businessId, store: "0123456789abcdef01234567", at: Date.now() }));
    given([HOME, bought], [account(ORG_A, "Priya's account", false)]);
    query += `&into=${bought.businessId}`;
    await open(); // the same mounted page, as a client-side return leaves it
    expect(button("Marigold Journal")!.getAttribute("aria-pressed")).toBe("true");
    expect(text()).not.toContain("needs its own Peakhour Suite plan");
    expect(dialog.open).toBe(false);
  });

  it.each([
    ["no business", {}],
    ["another business", { businessId: "8".repeat(24) }],
  ])("an answer that names %s: the site is connected, and no business is named", async (_n, answer) => {
    claim = async () => ({ claimed: true, ...answer });
    await open();
    await press("Connect this site");
    expect(text()).toContain("Site connected");
    expect(text()).not.toContain("is now linked to");
  });

  it("a choice that is gone is said, and nothing is picked", async () => {
    claim = async () => {
      given([KIDS, CEDAR]);
      throw refusal("CLAIM_BUSINESS_NOT_FOUND", "That business isn't in this account.", undefined, 404);
    };
    await open();
    await press("Connect this site");
    expect(text()).toContain("That business isn't in this account.");
    expect(host.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(button("Connect this site")!.disabled).toBe(true);
  });

  it("the button stays while connecting, and a second press sends nothing", async () => {
    let finish!: (v: unknown) => void;
    claim = () => new Promise((r) => (finish = r));
    await open();
    await press("Connect this site");
    const b = button("Connect this site")!;
    expect([b.disabled, b.getAttribute("aria-disabled")]).toEqual([false, "true"]);
    expect(text()).toContain("Connecting…");
    await press("Connect this site");
    expect(bodies).toHaveLength(1);
    await act(async () => finish({ claimed: true, businessId: HOME.businessId }));
  });

  it("a person who can only view is not told to create a business", async () => {
    given([{ ...CEDAR, reasonCode: "view_only" }], [{ orgId: ORG_A, name: "Priya's account", role: "viewer" } as ReturnType<typeof account>], null);
    await open();
    expect(text()).toContain("This site can't join your businesses");
    expect(text()).not.toContain("Create a business for it");
    expect(text()).not.toContain("different brand");
  });

  it("says a different brand only when that is why every business refused", async () => {
    given([CEDAR], [account(ORG_A, "Priya's account")], null);
    await open();
    expect(text()).toContain("Its name, address and links are for a different brand.");
    act(() => root.unmount());
    given([CEDAR, { ...KIDS, attach: "block", reasonCode: "address_taken" }], [account(ORG_A, "Priya's account")], null);
    root = createRoot(host);
    await open();
    expect(text()).not.toContain("Its name, address and links are for a different brand.");
  });

  it("the site's own name, and the drawn line only when the address matches and the site links to the store", async () => {
    given([{ ...HOME, linksStore: true }]);
    (choices.site as { name?: string }).name = "Marigold Journal";
    await open();
    expect(text()).toContain("Site: Marigold Journal");
    expect(text()).toContain("Same main web address, and the site links to this store.");
    act(() => root.unmount());
    given([HOME]);
    root = createRoot(host);
    await open();
    expect(text()).not.toContain("links to this store");
  });

  it("a viewer's business does not hide that the others refused for a different brand", async () => {
    given([CEDAR, { ...KIDS, attach: "block", reasonCode: "view_only" }], [account(ORG_A, "Priya's account")], null);
    await open();
    expect(text()).toContain("Its name, address and links are for a different brand.");
  });

  it("a reason the api has no code for still says where the person stands, blocked or unsure", async () => {
    given([HOME, { ...KIDS, reasonCode: "other" }, { ...CEDAR, reasonCode: "other" }]);
    await open();
    expect(button("Marigold Kids")!.textContent).toContain("We couldn't tell if this is the same business.");
    expect(button("Cedar and Clay")!.textContent).toContain("This site can't join this business.");
    expect(text()).not.toContain("could not identify");
  });

  it("a refusal at connect with that code announces the blocked line", async () => {
    claim = async () => {
      throw refusal("INTEGRATION_MISMATCH", "m", { reason: "Model text.", reasonCode: "other" });
    };
    await open();
    await press("Connect this site");
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("Marigold Home: Can't joinThis site can't join this business.");
  });

  it("a business that cannot join is muted, not faded, so its reason reads at full strength", async () => {
    given([HOME, CEDAR]);
    await open();
    const classes = button("Cedar and Clay")!.className.split(" ");
    expect(classes).toContain("bg-muted");
    expect(classes).toContain("opacity-100");
  });
});

describe("the business chosen in the Console (Add your WordPress site)", () => {
  const remember = (over: Record<string, unknown> = {}) =>
    localStorage.setItem("wordpress:add-site", JSON.stringify({ userId: "u1", orgId: ORG_A, businessId: KIDS.businessId, site: "journal.marigold.com", at: Date.now(), ...over }));
  const picked = () => host.querySelector('button[aria-pressed="true"]')?.textContent ?? "";
  const show = async () => {
    given([HOME, KIDS, CEDAR]);
    (choices.site as { siteUrl: string }).siteUrl = "https://www.journal.marigold.com/";
    await open();
  };

  it("★preselects it, and claims nothing by itself", async () => {
    remember();
    await show();
    expect(picked()).toContain("Marigold Kids");
    expect(bodies).toEqual([]);
  });

  it.each([
    ["another person", { userId: "u2" }],
    ["another account", { orgId: ORG_B }],
    ["another site", { site: "other.example.com" }],
    ["more than 7 days ago", { at: Date.now() - 8 * 86_400_000 }],
    ["a business that is refused", { businessId: CEDAR.businessId }],
    ["a business this person does not have", { businessId: "9".repeat(24) }],
  ])("★is ignored for %s", async (_name, over) => {
    remember(over);
    await show();
    expect(picked()).toContain("Marigold Home");
  });
});
