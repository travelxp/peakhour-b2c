// @vitest-environment jsdom
/**
 * The WhatsApp connect choice as drawn: "Which number should customers message?", the wrong-business card with its Switch, and the two store states
 * (not linked to this account, could not check) that say nothing changed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_META_APP_ID = "1";
  process.env.NEXT_PUBLIC_META_ES_CONFIG_ID = "2";
  return { get: vi.fn(), sw: vi.fn(), swOrg: vi.fn() };
});
vi.mock("@/lib/api", () => ({
  api: { get: h.get, post: vi.fn() },
  ApiError: class ApiError extends Error {
    code?: string;
    constructor(code?: string) {
      super(code);
      this.code = code;
    }
  },
}));
vi.mock("@/hooks/use-facebook-sdk", () => ({ useFacebookSdk: () => "ready" }));
vi.mock("@/providers/auth-provider", () => ({
  useOptionalAuth: () => ({ business: { _id: "b1", name: "Table Story · Delhi" }, org: { _id: "o1", name: "Table Story" }, switchBusiness: h.sw, switchOrg: h.swOrg }),
}));

const { WhatsAppEmbeddedSignup } = await import("./whatsapp-embedded-signup");
const { ApiError } = await import("@/lib/api");

let root: Root;
let host: HTMLDivElement;
const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};
const mount = async (shop?: string) => {
  await act(async () => root.render(<WhatsAppEmbeddedSignup {...(shop ? { shop, source: "shopify" as const } : {})} />));
  await flush();
  await flush();
};
const text = () => host.textContent ?? "";
const buttons = () => [...host.querySelectorAll("button")];
const byText = (re: RegExp) => buttons().find((b) => re.test(b.textContent ?? ""));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  h.get.mockReset();
  h.sw.mockReset().mockResolvedValue(undefined);
  h.swOrg.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the connect choice", () => {
  it("asks which number, names both, and says what the button costs and does", async () => {
    h.get.mockResolvedValue({ connected: false });
    await mount();
    expect(text()).toContain("Which number should customers message?");
    expect(text()).toContain("The one in my WhatsApp Business app");
    expect(text()).toContain("Recommended");
    expect(text()).toContain("A new number just for this");
    expect(text()).toContain("Connect WhatsApp · free");
    expect(text()).toContain("Opens Meta's window. Keep this page open.");
    expect(text()).toContain("Switch business");
  });
});

describe("a store under another business", () => {
  const other = { shop: "tablestory.in", businessId: "b9", businessName: "Table Story · Kochi", matchesActive: false };
  it("says so, names where the store is, offers the switch, and keeps Connect off until it is made", async () => {
    h.get.mockImplementation(async (path: string) => (path.includes("target-business") ? other : { connected: false }));
    await mount("tablestory.in");
    expect(text()).toContain("This store belongs to another business. tablestory.in is under Table Story · Kochi, and you have a different one open. Customers would reach the wrong team.");
    const connect = byText(/Connect WhatsApp/);
    expect(connect?.disabled).toBe(true);
    await act(async () => byText(/Switch to Table Story · Kochi/)!.click());
    expect(h.sw).toHaveBeenCalledWith("b9", { announce: true });
  });
  it("a business in the same org switches the business only", async () => {
    h.get.mockImplementation(async (path: string) => (path.includes("target-business") ? { ...other, orgId: "o1" } : { connected: false }));
    await mount("tablestory.in");
    await act(async () => byText(/Switch to Table Story · Kochi/)!.click());
    expect(h.swOrg).not.toHaveBeenCalled();
    expect(h.sw).toHaveBeenCalledWith("b9", { announce: true });
  });
  it("a business in another org switches the org first, then the business, and asks the api again", async () => {
    h.get.mockImplementation(async (path: string) => (path.includes("target-business") ? { ...other, orgId: "o2" } : { connected: false }));
    await mount("tablestory.in");
    const targetReads = () => h.get.mock.calls.filter((c) => String(c[0]).includes("target-business")).length;
    const before = targetReads();
    await act(async () => byText(/Switch to Table Story · Kochi/)!.click());
    await flush();
    expect(h.swOrg).toHaveBeenCalledWith("o2");
    expect(h.sw).toHaveBeenCalledWith("b9", { announce: true });
    expect(h.swOrg.mock.invocationCallOrder[0]!).toBeLessThan(h.sw.mock.invocationCallOrder[0]!);
    expect(targetReads()).toBeGreaterThan(before);
  });
  it("a store that belongs to the open business shows no warning and Connect is on", async () => {
    h.get.mockImplementation(async (path: string) => (path.includes("target-business") ? { ...other, matchesActive: true } : { connected: false }));
    await mount("tablestory.in");
    expect(host.querySelector('[data-testid="wrong-business"]')).toBeNull();
    expect(text()).toContain("Connects to Table Story · Kochi");
    expect(byText(/Connect WhatsApp/)?.disabled).toBe(false);
  });
});

describe("a store that cannot be used", () => {
  it("not linked to this account: one sentence on what to do, no retry", async () => {
    h.get.mockImplementation(async (path: string) => {
      if (path.includes("target-business")) throw new ApiError("STORE_NOT_LINKED", "x", 403);
      return { connected: false };
    });
    await mount("tablestory.in");
    expect(text()).toContain("This store isn't linked to your account");
    expect(text()).toContain("Sign in with the account that owns the store, or ask its owner to add you.");
    expect(byText(/Try again/)).toBeUndefined();
  });
  it("could not check: says nothing changed and Try again asks the api again", async () => {
    let n = 0;
    h.get.mockImplementation(async (path: string) => {
      if (path.includes("target-business")) {
        n += 1;
        if (n === 1) throw new ApiError("BOOM", "x", 500);
        return { shop: "tablestory.in", businessId: "b1", businessName: "Table Story · Delhi", matchesActive: true };
      }
      return { connected: false };
    });
    await mount("tablestory.in");
    expect(text()).toContain("We couldn't check which store this is");
    expect(text()).toContain("Nothing changed. Wait a moment, then try again.");
    await act(async () => byText(/Try again/)!.click());
    await flush();
    await flush();
    expect(n).toBe(2);
    expect(text()).toContain("Connects to Table Story · Delhi");
  });
});
