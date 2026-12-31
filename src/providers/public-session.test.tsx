// @vitest-environment jsdom
/**
 * The header's session on a public page, and its hand-over to the app (audit 2026-12-31). The api is a fake `fetch` at the
 * real mounted paths (/v1/auth/me, /v1/auth/refresh, /v1/auth/logout).
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeaderLabels } from "@/components/shared/header-nav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.hoisted(() => { process.env.NEXT_PUBLIC_API_URL = "http://api.test"; });
const push = vi.fn();
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));
const wait = vi.hoisted(() => ({ reconnectMs: 60_000 }));
vi.mock("@/lib/auth-session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth-session")>()),
  meRetryDelay: () => 1,
  reconnectDelay: () => wait.reconnectMs,
}));

import { ME_KEY, broadcastScopeChange, fetchMe, primeMe, resetEarlyMe, SCOPE_CHANNEL } from "@/lib/auth-session";
import { getSession, resetSessionStore, writeSession, SIGNED_IN_MARK } from "@/lib/session-store";
import { HeaderNav } from "@/components/shared/header-nav";
import { resetSupportLook } from "@/lib/support-look";
import { endSession } from "@/lib/session-read";
import { QueryProvider, getQueryClient, resetQueryClient } from "./query-provider";

const ME = {
  user: { _id: "u1", email: "t@example.com", name: "Test Person" },
  org: { _id: "o1", name: "Org" },
  orgs: [],
  business: { _id: "b1", name: "Shop" },
  businesses: [],
  entitlements: null,
};

let session: "in" | "out" | "down" = "in";
let calls: string[] = [];
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
/** While set, the next /me waits for it. */
let held: Promise<void> | null = null;
function hold(): () => void {
  let release = () => {};
  held = new Promise<void>((r) => (release = r));
  return release;
}
let logoutStatus = 200;
/** A person with one business and none pinned, until the switch route is called. */
let unpinned = false;
const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = new URL(String(input), "http://api.test").pathname;
  if (path === "/v1/auth/csrf/token") return reply(200, { ok: true, data: { token: "t" } });
  calls.push(`${init?.method ?? "GET"} ${path}`);
  if (path === "/v1/auth/businesses/switch") {
    unpinned = false;
    return reply(200, { ok: true, data: ME.business });
  }
  if (path === "/v1/auth/me" && unpinned) {
    const answer = { ...ME, business: null, businesses: [ME.business] }; // as it was when the request left
    const gate = held;
    held = null;
    await gate;
    return reply(200, { ok: true, data: answer });
  }
  const gate = path === "/v1/auth/me" ? held : null;
  if (gate) {
    held = null;
    await gate;
  }
  if (session === "down") return reply(500, { ok: false, error: { code: "X", message: "x" } });
  if (path === "/v1/auth/logout" && logoutStatus !== 200) return reply(logoutStatus, { ok: false, error: { code: logoutStatus === 401 ? "UNAUTHORIZED" : "X", message: "x" } });
  if (path === "/v1/auth/logout") return reply(200, { ok: true, data: {} });
  if (path === "/v1/auth/me" && session === "in") return reply(200, { ok: true, data: ME });
  if (path === "/v1/auth/refresh") return reply(401, { ok: false, error: { code: "NO_REFRESH_TOKEN", message: "no" } });
  return reply(401, { ok: false, error: { code: "UNAUTHORIZED", message: "no" } });
});

const labels = {
  navLinks: {}, signIn: "Sign in", signOut: "Sign out", dashboard: "Dashboard", userMenu: "User menu", openMenu: "Open menu",
} as unknown as HeaderLabels;

let root: Root;
let host: HTMLElement;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const show = async (el: React.ReactElement) => {
  await act(async () => root.render(el));
  await settle();
};
const header = (minimal = false) => <HeaderNav minimal={minimal} cta={{ label: "Join", href: "/auth" }} labels={labels} />;
const userMenu = () => host.querySelector<HTMLButtonElement>('[aria-label="User menu"]');

beforeEach(() => {
  session = "in";
  calls = [];
  held = null;
  unpinned = false;
  logoutStatus = 200;
  toastError.mockReset();
  wait.reconnectMs = 60_000;
  push.mockReset();
  vi.stubGlobal("fetch", fakeFetch);
  const stored = new Map<string, string>(); // Node's own localStorage global hides jsdom's
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  });
  resetEarlyMe();
  resetSessionStore();
  resetQueryClient();
  window.history.replaceState(null, "", "/");
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("the public header", () => {
  it("shows a signed-in person their account with one /me", async () => {
    await show(header());
    expect(userMenu()?.textContent).toBe("TP");
    expect(calls).toEqual(["GET /v1/auth/me"]);
  });

  it("asks /me then one refresh for a visitor, and offers Sign in", async () => {
    session = "out";
    await show(header());
    expect(userMenu()).toBeNull();
    expect(host.textContent).toContain("Sign in");
    expect(calls).toEqual(["GET /v1/auth/me", "POST /v1/auth/refresh"]);
  });

  it("asks nothing on a legal page", async () => {
    await show(header(true));
    expect(calls).toEqual([]);
  });

  it("asks again for nothing when the next page mounts another header", async () => {
    await show(header());
    await act(async () => root.unmount());
    root = createRoot(host);
    await show(header());
    expect(calls).toEqual(["GET /v1/auth/me"]);
    expect(userMenu()).not.toBeNull();
  });

  it("retries a failed read twice and never calls it signed out", async () => {
    session = "down";
    await show(header());
    expect(calls).toEqual(Array(3).fill("GET /v1/auth/me"));
    expect(getSession()).toMatchObject({ data: undefined, failed: true });
  });

  it("signs out through the api and goes to /auth", async () => {
    await show(header());
    await act(async () => userMenu()!.click());
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Sign out")!.click());
    await settle();
    expect(calls).toContain("POST /v1/auth/logout");
    expect(push).toHaveBeenCalledWith("/auth");
    expect(userMenu()).toBeNull();
    expect(getSession().data).toBeNull();
  });
});

/** Another tab's message: a foreign tab id on the real channel. */
const otherTabSwitched = () =>
  act(async () => {
    const ch = new BroadcastChannel(SCOPE_CHANNEL);
    ch.postMessage(JSON.stringify({ tab: "another-tab", at: Date.now() }));
    ch.close();
  });
const tabComesBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
const longSettle = () => act(async () => void (await new Promise((r) => setTimeout(r, 150))));

// The legal pages' header is the same component: it subscribes to the store and must never cause a read.
describe("a legal page asks nothing, whatever happens", () => {
  // as for someone signed in: without it a visitor is not asked about anyway, and these would not test the legal page
  beforeEach(() => localStorage.setItem(SIGNED_IN_MARK, "1"));

  it("when the tab comes back", async () => {
    await show(header(true));
    await tabComesBack();
    await settle();
    expect(calls).toEqual([]);
  });

  it("when another tab switches business", async () => {
    await show(header(true));
    await otherTabSwitched();
    await settle();
    expect(calls).toEqual([]);
  });

  it("when the api is down: a read left behind starts no reconnect", async () => {
    session = "down";
    wait.reconnectMs = 20;
    const release = hold();
    await act(async () => root.render(header())); // the read is on its way
    await act(async () => root.render(header(true))); // and the visitor is now on a legal page
    release();
    await longSettle();
    expect(calls).toEqual(Array(3).fill("GET /v1/auth/me")); // the read's own retries, then nothing
  });

  it("while a page that shows the person still does all three", async () => {
    session = "down";
    wait.reconnectMs = 20;
    await show(header());
    await longSettle();
    expect(calls.length).toBeGreaterThan(3); // reconnecting
    wait.reconnectMs = 60_000;
    session = "in";
    await tabComesBack();
    await settle();
    expect(userMenu()).not.toBeNull();
    const before = calls.length;
    await otherTabSwitched();
    await settle();
    expect(calls).toHaveLength(before + 1);
  });
});

const visitor = () => <HeaderNav cta={{ label: "Join", href: "/auth" }} labels={labels} askSession={false} />;

// Step 2: a signed-out visitor made a failing /me and refresh on every public page.
describe("a visitor the server saw no session cookie for", () => {
  it("is offered Sign in and asks nothing, then or when the tab comes back or another tab switches", async () => {
    session = "out";
    await show(visitor());
    await tabComesBack();
    await otherTabSwitched();
    await settle();
    expect(calls).toEqual([]);
    expect(host.textContent).toContain("Sign in");
  });

  it("asks once the person signs in in another tab of this site", async () => {
    await show(visitor());
    localStorage.setItem(SIGNED_IN_MARK, "1"); // what that tab's session store leaves
    await tabComesBack();
    await settle();
    expect(calls).toEqual(["GET /v1/auth/me"]);
    expect(userMenu()).not.toBeNull();
  });

  it("asks when a later page request carries the cookie", async () => {
    await show(visitor());
    await show(header());
    expect(calls).toEqual(["GET /v1/auth/me"]);
  });

  it("leaves the mark when the app names a person, and drops it on sign-out", async () => {
    await show(app());
    expect(localStorage.getItem(SIGNED_IN_MARK)).toBe("1");
    await show(visitor());
    expect(userMenu()).not.toBeNull(); // held from the app, whatever the server saw
    await act(async () => userMenu()!.click());
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Sign out")!.click());
    await settle();
    expect(localStorage.getItem(SIGNED_IN_MARK)).toBeNull();
    const before = calls.length;
    await tabComesBack();
    await settle();
    expect(calls).toHaveLength(before);
  });

  it("still asks in a tab where support is looking at a merchant (no cookie of its own)", async () => {
    resetSupportLook({ phase: "on", info: null });
    try {
      await show(visitor());
      expect(calls).toEqual(["GET /v1/auth/me"]);
    } finally {
      resetSupportLook();
    }
  });

  // Review of #1223: the other tab's event emptied the store before asking whether there may be a session.
  describe("who signed in since the page was served, with no mark kept", () => {
    const signInThenDropMark = async () => {
      session = "out";
      await show(visitor());
      session = "in";
      await show(app());
      localStorage.removeItem(SIGNED_IN_MARK); // private mode, or storage cleared
    };

    it("is still shown after another tab switches business", async () => {
      await signInThenDropMark();
      await show(visitor());
      expect(userMenu()).not.toBeNull();
      const before = calls.length;
      await otherTabSwitched();
      await settle();
      expect(calls.slice(before)).toEqual(["GET /v1/auth/me"]);
      expect(userMenu()).not.toBeNull();
    });

    it("is still shown when the switch came while a legal page was up", async () => {
      await signInThenDropMark();
      await show(header(true));
      const before = calls.length;
      await otherTabSwitched();
      await settle();
      expect(calls).toHaveLength(before);
      await show(visitor());
      expect(calls.slice(before)).toEqual(["GET /v1/auth/me"]);
      expect(userMenu()).not.toBeNull();
    });
  });

  it("drops a mark the api no longer honours after one try", async () => {
    session = "out";
    localStorage.setItem(SIGNED_IN_MARK, "1");
    await show(visitor());
    expect(calls).toEqual(["GET /v1/auth/me", "POST /v1/auth/refresh"]);
    expect(localStorage.getItem(SIGNED_IN_MARK)).toBeNull();
  });
});

function AppPage() {
  const me = useQuery({ queryKey: ME_KEY, queryFn: fetchMe, staleTime: 60_000 });
  const scoped = useQuery({ queryKey: ["jobs"], queryFn: async () => "old business jobs", staleTime: 60_000 });
  return <p>{`${me.data?.user.name ?? "-"} ${scoped.data ?? ""}`}</p>;
}
const app = () => (
  <QueryProvider>
    <AppPage />
  </QueryProvider>
);

describe("one session between public pages and the app", () => {
  it("does not read /me again going from a public page into the app, or back", async () => {
    await show(header());
    await show(app());
    expect(host.textContent).toContain("Test Person");
    await show(header());
    expect(userMenu()).not.toBeNull();
    expect(calls).toEqual(["GET /v1/auth/me"]);
  });

  it("keeps the app's cache across two providers", async () => {
    await show(app());
    const client = getQueryClient();
    await show(header());
    await show(app());
    expect(getQueryClient()).toBe(client);
    expect(client.getQueryData(["jobs"])).toBe("old business jobs");
  });

  it("hands the app's /me answer to the public header", async () => {
    await show(app());
    await show(header());
    expect(userMenu()).not.toBeNull();
    expect(calls).toEqual(["GET /v1/auth/me"]);
  });

  it("drops the app's cache when another tab switches business while this one is on a public page", async () => {
    await show(app());
    await show(header());
    await otherTabSwitched();
    await settle();
    expect(getQueryClient().getQueryData(["jobs"])).toBeUndefined();
    expect(calls).toEqual(["GET /v1/auth/me", "GET /v1/auth/me"]);
    broadcastScopeChange(); // this tab's own message is not a foreign one
    await settle();
    expect(calls).toHaveLength(2);
  });

  it("drops the app's cache on a sign-out from a public page", async () => {
    await show(app());
    await show(header());
    await act(async () => userMenu()!.click());
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Sign out")!.click());
    await settle();
    expect(getQueryClient().getQueryData(["jobs"])).toBeUndefined();
    expect(getQueryClient().getQueryData(ME_KEY)).toBeNull();
  });
});

const signOut = async () => {
  await act(async () => userMenu()!.click());
  await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "Sign out")!.click());
  await settle();
};

// Review of #1223: the cookie is live until the api says otherwise.
describe("a sign-out the api did not do", () => {
  it("keeps the person shown and the hints, says so, and asks again at the next check", async () => {
    await show(app());
    await show(header());
    logoutStatus = 500;
    await signOut();
    expect(push).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("Couldn't sign out. Please try again.");
    expect(userMenu()).not.toBeNull();
    expect(localStorage.getItem(SIGNED_IN_MARK)).toBe("1");
    expect(getQueryClient().getQueryData(["jobs"])).toBe("old business jobs");
    const before = calls.length;
    await tabComesBack();
    await settle();
    expect(calls.slice(before)).toEqual(["GET /v1/auth/me"]);
  });

  it("two presses are one request", async () => {
    await show(header());
    logoutStatus = 500;
    const before = calls.length;
    await act(async () => {
      const first = endSession();
      expect(endSession()).toBe(first);
      await first;
    });
    expect(calls.slice(before)).toEqual(["POST /v1/auth/logout", "GET /v1/auth/me"]);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("is signed out, with no error, when the answer was lost but /me says so", async () => {
    await show(header());
    logoutStatus = 502;
    session = "out";
    await signOut();
    expect(push).toHaveBeenCalledWith("/auth");
    expect(userMenu()).toBeNull();
    expect(localStorage.getItem(SIGNED_IN_MARK)).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("is signed out all the same when the api says the session is already over", async () => {
    await show(header());
    logoutStatus = 401;
    session = "out";
    await signOut();
    expect(push).toHaveBeenCalledWith("/auth");
    expect(userMenu()).toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });
});

// Review of #1223: with no usable storage the mark cannot say that another tab signed in.
describe.each([
  ["cannot be read", { getItem: true, setItem: true }],
  ["cannot be written", { getItem: false, setItem: true }],
])("storage that %s", (_name, broken) => {
  it("asks when the tab comes back, as before, and not on load", async () => {
    const fail = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: broken.getItem ? fail : () => null, setItem: fail, removeItem: fail });
    session = "out";
    await show(visitor());
    expect(calls).toEqual([]);
    session = "in"; // signed in from another tab
    await tabComesBack();
    await settle();
    expect(calls).toEqual(["GET /v1/auth/me"]);
    expect(userMenu()).not.toBeNull();
  });
});

// Review of #1222: a request primed while the public header's /me was on its way was never consumed (the dashboard is seeded and
// does not fetch), so the re-read after pinning a business was answered with the state from before the pin.
describe("entering the dashboard while the header is still reading", () => {
  it("primes no second /me, and the re-read after the pin gets the pinned answer", async () => {
    unpinned = true;
    const release = hold();
    await act(async () => root.render(header()));
    window.history.replaceState(null, "", "/dashboard");
    // the dashboard's chunk arrives now; importing it for the first time runs its module-level early read
    const { AuthProvider, useAuth } = await import("./auth-provider");
    await settle();
    expect(calls).toEqual(["GET /v1/auth/me"]);
    release();
    await settle();

    function Business() {
      return <p>{useAuth().business?.name ?? "no business"}</p>;
    }
    await show(
      <QueryProvider>
        <AuthProvider>
          <Business />
        </AuthProvider>
      </QueryProvider>,
    );
    await settle();
    expect(calls).toEqual(["GET /v1/auth/me", "POST /v1/auth/businesses/switch", "GET /v1/auth/me"]);
    expect(host.textContent).toContain("Shop");
  });

  it("drops an early request when the app's cache is seeded instead", async () => {
    primeMe(); // parked, never consumed
    await settle();
    writeSession(ME as never, Date.now()); // the public header's answer
    getQueryClient();
    await fetchMe();
    expect(calls).toEqual(["GET /v1/auth/me", "GET /v1/auth/me"]);
  });
});

// Last in the file: it resets the module registry.
describe("the dashboard's chunk, prefetched by a link on a public page", () => {
  it("asks nothing", async () => {
    vi.resetModules();
    await import("./auth-provider");
    await settle();
    expect(calls).toEqual([]);
  });
});

describe("the dashboard's chunk, loaded on a page of the app", () => {
  it("reads /me at once", async () => {
    window.history.replaceState(null, "", "/dashboard");
    vi.resetModules();
    await import("./auth-provider");
    await settle();
    expect(calls).toEqual(["GET /v1/auth/me"]);
  });
});
