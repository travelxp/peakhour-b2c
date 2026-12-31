// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const push = vi.fn();
let path = "/dashboard";
const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastDismiss = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m), error: (m: string) => (toastError(m), "told"), dismiss: (id: string) => toastDismiss(id) } }));
const router = { push }; // one object, as the app router's useRouter() returns
const pathReads = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => { pathReads(); return path; } }));
vi.mock("@/lib/auth", () => ({
  getMe: vi.fn(() => new Promise(() => {})), // module-eval primeMe() calls it once; never settles
  logout: vi.fn(),
  switchOrg: vi.fn(),
  switchBusiness: vi.fn(),
}));

// Same behaviour, millisecond delays: the real 1s/2s/5s+ waits are covered in auth-session.test.ts.
vi.mock("@/lib/auth-session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth-session")>()),
  meRetryDelay: () => 1,
}));

import { getMe, logout as logoutApi, switchBusiness, switchOrg } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { resetEarlyMe } from "@/lib/auth-session";
import { scopeEpoch } from "@/lib/plan-stash";
import { AuthProvider, useAuth } from "./auth-provider";

const getMeMock = vi.mocked(getMe);
const switchMock = vi.mocked(switchBusiness);

const BIZ = { _id: "b1", name: "Shop", slug: "shop" };
const meOf = (business: typeof BIZ | null, businesses = [BIZ]) =>
  ({
    user: { _id: "u1", email: "a@b.c", name: "A" },
    org: { _id: "o1", name: "Org", slug: "org" },
    orgs: [{ _id: "o1", name: "Org", slug: "org", role: "owner" }],
    business,
    businesses,
    entitlements: null,
  }) as never;

type Auth = ReturnType<typeof useAuth>;
const latest: { current: Auth | null } = { current: null };
// Reads the most recent useAuth() value the Probe saw.
const seen = new Proxy({} as Auth, { get: (_t, key) => latest.current![key as keyof Auth] });
function Probe() {
  const auth = useAuth();
  useEffect(() => {
    latest.current = auth;
  });
  return <span data-testid="probe">{auth.isLoading ? "loading" : auth.isAuthenticated ? "in" : "out"}</span>;
}

let root: Root;
let host: HTMLElement;
let qc: QueryClient;

function tree() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>
  );
}

async function mount(seed?: (qc: QueryClient) => void) {
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  seed?.(qc); // before the first render, so seeded data cannot land after the provider has already acted
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(tree());
  });
}
// Settle on the state transition, never on a fixed sleep. This used to be a 30ms real-timer sleep, which
// is a race against the retry chain (3 fetches for the 500 case): under CPU load the chain outlasted it
// and the assertion ran mid-retry. react-query keeps a query non-idle ("fetching", or "paused" while it waits out a retry
// delay) for the whole retry chain, so "every query idle" is the real settled state; the ticks around it let the mocked promises and the
// provider's effects (auto-resolve a lone business, refreshUser) run to completion.
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const flush = () =>
  act(async () => {
    await tick();
    const deadline = Date.now() + 10_000;
    while (!qc.getQueryCache().getAll().every((q) => q.state.fetchStatus === "idle")) {
      if (Date.now() > deadline) throw new Error("flush: queries still fetching after 10s");
      await tick();
    }
    await tick();
  });

beforeEach(() => {
  getMeMock.mockReset();
  switchMock.mockReset();
  push.mockReset();
  resetEarlyMe();
  path = "/dashboard";
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("AuthProvider", () => {
  it("keeps the useAuth() shape consumers rely on", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    expect(Object.keys(latest.current!).sort()).toEqual(
      [
        "user", "org", "orgs", "business", "businesses", "entitlements",
        "isLoading", "isAuthenticated", "isUnreachable", "isSessionUnknown", "retry",
        "logout", "refreshUser", "switchOrg", "switchBusiness",
      ].sort()
    );
    expect(seen.isAuthenticated).toBe(true);
    expect(seen.isLoading).toBe(false);
    expect(seen.user?._id).toBe("u1");
    expect(seen.business?._id).toBe("b1");
  });

  it("a 401 means signed out, with no unreachable state and no retry", async () => {
    getMeMock.mockRejectedValue(new ApiError("UNAUTHORIZED", "no", 401));
    await mount();
    await flush();
    expect(seen.isAuthenticated).toBe(false);
    expect(seen.isUnreachable).toBe(false);
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });

  // The header keeps the account button while the session is unknown, so a signed-out answer must stay an answer.
  it("signed out stays known when a later re-check fails; an outage from the start is unknown", async () => {
    path = "/pricing";
    getMeMock.mockRejectedValue(new ApiError("UNAUTHORIZED", "no", 401));
    await mount();
    await flush();
    expect(seen.isSessionUnknown).toBe(false);
    getMeMock.mockRejectedValue(new ApiError("INTERNAL", "boom", 503));
    await act(async () => {
      await seen.refreshUser();
    });
    await flush();
    expect(seen.isUnreachable).toBe(true);
    expect(seen.isSessionUnknown).toBe(false);
  });

  it("a 500 is retryable: not signed out, retried, and recovers", async () => {
    getMeMock
      .mockRejectedValueOnce(new ApiError("INTERNAL", "boom", 500))
      .mockRejectedValueOnce(new ApiError("INTERNAL", "boom", 500))
      .mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    expect(getMeMock.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(seen.isAuthenticated).toBe(true);
    expect(seen.isUnreachable).toBe(false);
  });

  it("a persistent outage on a dashboard route shows the retry screen, and Retry recovers", async () => {
    getMeMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await mount();
    await flush();
    await flush();
    expect(host.textContent).toContain("We could not reach Peakhour");
    expect(host.querySelector("[data-testid=probe]")).toBeNull();

    getMeMock.mockResolvedValue(meOf(BIZ));
    await act(async () => {
      host.querySelector("button")!.click();
    });
    await flush();
    expect(host.textContent).not.toContain("We could not reach Peakhour");
    expect(seen.isAuthenticated).toBe(true);
  });

  it("an outage on a public route does not block the page", async () => {
    path = "/pricing";
    getMeMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await mount();
    await flush();
    await flush();
    expect(seen.isUnreachable).toBe(true);
    expect(seen.isSessionUnknown).toBe(true);
    expect(host.querySelector("[data-testid=probe]")).not.toBeNull();
  });

  it("keeps the last identity when a refresh fails", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    getMeMock.mockRejectedValue(new ApiError("INTERNAL", "boom", 503));
    await act(async () => {
      await seen.refreshUser();
    });
    await flush();
    expect(seen.isUnreachable).toBe(true);
    expect(seen.isAuthenticated).toBe(true);
    expect(seen.user?._id).toBe("u1");
    expect(host.querySelector("[data-testid=probe]")).not.toBeNull();
    expect(host.textContent).toContain("Reconnecting to Peakhour");
  });

  it("a remount reuses the cached me instead of refetching", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    expect(getMeMock).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(tree());
    });
    await flush();
    expect(seen.isAuthenticated).toBe(true);
    expect(getMeMock).toHaveBeenCalledTimes(1);
  });

  describe("workspace switch toast (CX-1)", () => {
    const B2 = { ...BIZ, _id: "b2", name: "Other" };
    async function ready() {
      getMeMock.mockResolvedValue(meOf(BIZ, [BIZ, B2]));
      switchMock.mockResolvedValue(undefined as never);
      toastSuccess.mockReset();
      await mount();
      await flush();
    }
    it("an opted-in business switch says 'Now working in <Business> (<Organization>)' after the confirmed refresh", async () => {
      await ready();
      getMeMock.mockResolvedValue(meOf(B2, [BIZ, B2]));
      await act(async () => {
        await seen.switchBusiness("b2", { announce: true });
      });
      expect(toastSuccess).toHaveBeenCalledWith("Now working in Other (Org)");
    });
    it("is silent unless the caller opts in", async () => {
      await ready();
      getMeMock.mockResolvedValue(meOf(B2, [BIZ, B2]));
      await act(async () => {
        await seen.switchBusiness("b2");
      });
      expect(toastSuccess).not.toHaveBeenCalled();
    });
    it("never names the old workspace when the refresh did not land on the requested one", async () => {
      await ready();
      // /me still answers with the OLD business (a failed or stale refetch)
      await act(async () => {
        await seen.switchBusiness("b2", { announce: true });
      });
      expect(toastSuccess).not.toHaveBeenCalled();
    });
  });

  describe("single-business auto-resolve", () => {
    it("pins the lone business, drops scoped caches, and refetches me", async () => {
      getMeMock.mockResolvedValueOnce(meOf(null)).mockResolvedValue(meOf(BIZ));
      switchMock.mockResolvedValue(undefined as never);
      // Seeded BEFORE the first render. It used to be set after mount() returned, but mount()'s act can run
      // the whole pin-and-drop chain first (under CPU load it did), so the "stale" entry was written after
      // the drop and survived: the test raced its own subject.
      await mount((c) => c.setQueryData(["jobs"], ["stale-empty"]));
      await flush();
      await flush();
      expect(switchMock).toHaveBeenCalledWith("b1");
      expect(switchMock).toHaveBeenCalledTimes(1);
      expect(getMeMock).toHaveBeenCalledTimes(2);
      expect(qc.getQueryData(["jobs"])).toBeUndefined();
      expect(seen.business?._id).toBe("b1");
    });

    it("does not fire for a multi-business org", async () => {
      getMeMock.mockResolvedValue(meOf(null, [BIZ, { ...BIZ, _id: "b2" }]));
      await mount();
      await flush();
      expect(switchMock).not.toHaveBeenCalled();
    });

    it("latches after a failed attempt instead of storming the api", async () => {
      getMeMock.mockResolvedValue(meOf(null));
      switchMock.mockRejectedValue(new ApiError("GONE", "deleted", 404));
      await mount();
      await flush();
      await flush();
      expect(switchMock).toHaveBeenCalledTimes(1);
    });
  });
  it("logout goes to the path it is given, and to /auth for none or a click event", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    vi.mocked(logoutApi).mockResolvedValue(undefined as never);
    await mount();
    await flush();
    for (const [given, went] of [["/auth?next=%2Fclaim", "/auth?next=%2Fclaim"], [undefined, "/auth"], [{ type: "click" }, "/auth"]] as const) {
      push.mockReset();
      await act(async () => seen.logout(given as never));
      expect(push.mock.calls).toEqual([[went]]);
    }
  });

  it("a sign-out the api did not do keeps the person, their data and their page, and says so", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    vi.mocked(logoutApi).mockRejectedValue(new ApiError("INTERNAL", "down", 500));
    await mount();
    await flush();
    sessionStorage.clear();
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#v", "{}");
    qc.setQueryData(["jobs"], "theirs");
    const before = scopeEpoch();
    push.mockReset();
    await act(async () => { await seen.logout(); });
    expect(toastError.mock.calls).toEqual([["Couldn't sign out. Please try again."]]);
    expect(push).not.toHaveBeenCalled();
    expect(seen.isAuthenticated).toBe(true);
    expect(qc.getQueryData(["jobs"])).toBe("theirs");
    expect(sessionStorage.getItem("plan-unsaved:u1:o1:b1:p1#v")).toBe("{}");
    expect(scopeEpoch()).toBe(before); // an open plan page still saves
  });

  // Review of #1224: the scope is not left until the api confirms, and two presses are one request.
  it("two presses are one sign-out, and the scope is left only once the api has confirmed it", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    const before = scopeEpoch();
    let answer!: (ok: boolean) => void;
    vi.mocked(logoutApi).mockReset().mockImplementation(() => new Promise<void>((done, fail) => { answer = (ok) => (ok ? done() : fail(new Error("no"))); }));
    toastError.mockReset();
    push.mockReset();
    let both!: Promise<unknown>;
    await act(async () => { both = Promise.all([seen.logout(), seen.logout()]); });
    expect(logoutApi).toHaveBeenCalledTimes(1);
    expect(scopeEpoch()).toBe(before);
    await act(async () => { answer(false); await both; });
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(scopeEpoch()).toBe(before);
    await act(async () => { const next = seen.logout(); await Promise.resolve(); answer(true); await next; }); // the next press asks again
    expect(logoutApi).toHaveBeenCalledTimes(2);
    expect(scopeEpoch()).not.toBe(before);
    expect(push.mock.calls).toEqual([["/auth"]]);
  });

  it("a failed sign-out reads /me again", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    vi.mocked(logoutApi).mockReset().mockRejectedValue(new Error("no"));
    const before = getMeMock.mock.calls.length;
    await act(async () => { await seen.logout(); });
    await flush();
    expect(getMeMock.mock.calls.length).toBe(before + 1);
  });

  it("★a failed sign-out that /me then answers as signed out is finished like a confirmed one, to where it was going", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    sessionStorage.clear();
    sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#v", "{}");
    qc.setQueryData(["jobs"], "theirs");
    const before = scopeEpoch();
    push.mockReset();
    toastDismiss.mockReset();
    vi.mocked(logoutApi).mockReset().mockRejectedValue(new Error("no"));
    getMeMock.mockRejectedValue(new ApiError("UNAUTHORIZED", "no", 401));
    await act(async () => { await seen.logout("/auth?next=claim"); });
    await flush();
    expect(push.mock.calls).toEqual([["/auth?next=claim"]]);
    expect(seen.isAuthenticated).toBe(false);
    expect(qc.getQueryData(["jobs"])).toBeUndefined();
    expect(sessionStorage.getItem("plan-unsaved:u1:o1:b1:p1#v")).toBeNull();
    expect(scopeEpoch()).not.toBe(before);
    expect(toastDismiss.mock.calls).toEqual([["told"]]);
  });

  it("the latest destination asked for wins, a bare press leaves it, and it does not outlast its sign-out", async () => {
    getMeMock.mockResolvedValue(meOf(BIZ));
    await mount();
    await flush();
    let answer!: (ok: boolean) => void;
    vi.mocked(logoutApi).mockReset().mockImplementation(() => new Promise<void>((done, fail) => { answer = (ok) => (ok ? done() : fail(new Error("no"))); }));
    const press = async (ok: boolean, ...targets: unknown[]) => {
      push.mockReset();
      let all!: Promise<unknown>;
      await act(async () => { all = Promise.all(targets.map((to) => seen.logout(to as never))); });
      await act(async () => { answer(ok); await all; });
      return push.mock.calls;
    };
    expect(await press(false, "/auth?next=a")).toEqual([]);
    expect(await press(true, undefined)).toEqual([["/auth"]]); // the failed one's destination is gone
    expect(await press(true, { type: "click" }, "/auth?next=claim")).toEqual([["/auth?next=claim"]]);
    expect(await press(true, "/auth?next=claim", { type: "click" })).toEqual([["/auth?next=claim"]]);
    expect(await press(true, "/auth?next=a", "/auth?next=b")).toEqual([["/auth?next=b"]]);
  });

  describe("unsaved plan edits do not outlive the person or the workspace (FUP)", () => {
    it("the epoch is bumped before the switch goes out, a stash written by a page's late cleanup is cleared after the refresh, and a failed switch gives the epoch back", async () => {
      getMeMock.mockResolvedValue(meOf(BIZ));
      await mount();
      await flush();
      sessionStorage.clear();
      const before = scopeEpoch();
      let during: object | null = null;
      switchMock.mockImplementationOnce((async () => { during = scopeEpoch(); }) as never);
      getMeMock.mockImplementationOnce(async () => { sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#late", "{}"); return meOf(BIZ); }); // the open page's cleanup, after the clear
      await act(async () => { await seen.switchBusiness("b2"); });
      expect(during).not.toBe(before);
      expect(sessionStorage.getItem("plan-unsaved:u1:o1:b1:p1#late")).toBeNull();
      const mid = scopeEpoch();
      switchMock.mockRejectedValueOnce(new Error("refused"));
      await act(async () => { await seen.switchBusiness("b3").catch(() => undefined); });
      expect(scopeEpoch()).toBe(mid); // still where they were: their page keeps its edits
    });
    it("a failed load (503, an outage) keeps every plan-unsaved key", async () => {
      sessionStorage.clear();
      sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#v", "{}");
      getMeMock.mockRejectedValue(new ApiError("INTERNAL", "down", 503));
      await mount();
      for (let i = 0; i < 20 && !host.textContent?.includes("We could not reach Peakhour"); i++) await flush(); // the retries run out
      expect(host.textContent).toContain("We could not reach Peakhour"); // the load failed, it did not answer "signed out"
      expect(sessionStorage.getItem("plan-unsaved:u1:o1:b1:p1#v")).toBe("{}");
    });
    it("no session (a 401) drops every plan-unsaved key", async () => {
      sessionStorage.clear();
      sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#v", "{}");
      getMeMock.mockRejectedValue(new ApiError("UNAUTHORIZED", "no", 401));
      await mount();
      await flush();
      expect(sessionStorage.getItem("plan-unsaved:u1:o1:b1:p1#v")).toBeNull();
    });
    const seed = () => { sessionStorage.clear(); sessionStorage.setItem("plan-unsaved:u1:o1:b1:p1#v", "{}"); sessionStorage.setItem("other-key", "keep"); };
    it("logout, an org switch and a business switch each drop every plan-unsaved key and nothing else", async () => {
      getMeMock.mockResolvedValue(meOf(BIZ));
      switchMock.mockResolvedValue(undefined as never);
      vi.mocked(switchOrg).mockResolvedValue(undefined as never);
      vi.mocked(logoutApi).mockResolvedValue(undefined as never);
      await mount();
      await flush();
      for (const act_ of [() => seen.logout(), () => seen.switchOrg("o2"), () => seen.switchBusiness("b2")]) {
        seed();
        await act(async () => { await act_(); });
        expect(Object.keys(sessionStorage).filter((k) => k.startsWith("plan-unsaved:"))).toEqual([]);
        expect(sessionStorage.getItem("other-key")).toBe("keep");
      }
    });
  });

  describe("the context value is stable between renders (audit 2026-12-31)", () => {
    let renders = 0;
    let value: Auth;
    function Counter() {
      const auth = useAuth();
      useEffect(() => {
        renders++;
        value = auth;
      });
      return null;
    }
    // ★The SAME element every time: a new one would re-render for its own sake and the count would prove nothing.
    const counter = <Counter />;
    const counted = () => (
      <QueryClientProvider client={qc}>
        <AuthProvider>{counter}</AuthProvider>
      </QueryClientProvider>
    );
    const B2 = { ...BIZ, _id: "b2", name: "Other" };
    const O2 = { _id: "o2", name: "Second", slug: "second" };

    async function start() {
      renders = 0;
      qc = new QueryClient();
      host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => {
        root.render(counted());
      });
    }
    async function ready() {
      getMeMock.mockResolvedValue(meOf(BIZ, [BIZ, B2]));
      switchMock.mockResolvedValue(undefined as never);
      vi.mocked(switchOrg).mockResolvedValue(undefined as never);
      vi.mocked(logoutApi).mockResolvedValue(undefined as never);
      await start();
      await flush();
    }
    const navigate = async (to: string) => {
      path = to;
      await act(async () => {
        root.render(counted());
      });
    };
    const functions = (a: Auth) => [a.retry, a.logout, a.refreshUser, a.switchOrg, a.switchBusiness];

    it("a navigation does not re-render a consumer", async () => {
      await ready();
      const before = renders;
      const seenValue = value;
      pathReads.mockClear();
      await navigate("/dashboard/drive");
      await navigate("/pricing");
      expect(pathReads).toHaveBeenCalled(); // the provider did render
      expect(renders).toBe(before);
      expect(value).toBe(seenValue);
    });

    it("loading, user, business and org changes each reach the consumer, with the same functions", async () => {
      let answer: (me: never) => void = () => {};
      getMeMock.mockReturnValue(new Promise((r) => { answer = r; }) as never);
      await start();
      expect(value.isLoading).toBe(true);
      const first = functions(value);
      await act(async () => {
        answer(meOf(BIZ, [BIZ, B2]));
      });
      await flush();
      expect(value.isLoading).toBe(false);
      expect(value.user?.name).toBe("A");

      const renamed = { ...(meOf(BIZ, [BIZ, B2]) as object), user: { _id: "u1", email: "a@b.c", name: "Renamed" } };
      getMeMock.mockResolvedValue(renamed as never);
      let before = renders;
      await act(async () => value.refreshUser());
      await flush();
      expect(renders).toBeGreaterThan(before);
      expect(value.user?.name).toBe("Renamed");

      switchMock.mockResolvedValue(undefined as never);
      getMeMock.mockResolvedValue(meOf(B2, [BIZ, B2]));
      before = renders;
      await act(async () => value.switchBusiness("b2"));
      await flush();
      expect(renders).toBeGreaterThan(before);
      expect(value.business?._id).toBe("b2");

      vi.mocked(switchOrg).mockResolvedValue(undefined as never);
      getMeMock.mockResolvedValue({ ...(meOf(B2, [B2]) as object), org: O2 } as never);
      before = renders;
      await act(async () => value.switchOrg("o2"));
      await flush();
      expect(renders).toBeGreaterThan(before);
      expect(value.org?._id).toBe("o2");
      functions(value).forEach((fn, i) => expect(fn).toBe(first[i]));
    });

    it("an outage and sign-out reach the consumer", async () => {
      await ready();
      getMeMock.mockRejectedValue(new ApiError("INTERNAL", "boom", 503));
      await act(async () => value.refreshUser());
      await flush();
      expect(value.isUnreachable).toBe(true);
      await act(async () => value.logout());
      await flush();
      expect(value.isAuthenticated).toBe(false);
      expect(value.user).toBeNull();
      expect(push).toHaveBeenCalledWith("/auth");
    });
  });
});
