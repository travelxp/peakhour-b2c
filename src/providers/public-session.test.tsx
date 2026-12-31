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
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));
vi.mock("@/lib/auth-session", async (orig) => ({
  ...(await orig<typeof import("@/lib/auth-session")>()),
  meRetryDelay: () => 1,
}));

import { ME_KEY, broadcastScopeChange, fetchMe, resetEarlyMe, SCOPE_CHANNEL } from "@/lib/auth-session";
import { getSession, resetSessionStore } from "@/lib/session-store";
import { HeaderNav } from "@/components/shared/header-nav";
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
const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = new URL(String(input), "http://api.test").pathname;
  calls.push(`${init?.method ?? "GET"} ${path}`);
  if (session === "down") return reply(500, { ok: false, error: { code: "X", message: "x" } });
  if (path === "/v1/auth/logout") return reply(200, { ok: true, data: {} });
  if (path === "/v1/auth/me" && session === "in") return reply(200, { ok: true, data: ME });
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
  push.mockReset();
  vi.stubGlobal("fetch", fakeFetch);
  resetEarlyMe();
  resetSessionStore();
  resetQueryClient();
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
    // another tab's message: a foreign tab id on the real channel
    await act(async () => {
      const ch = new BroadcastChannel(SCOPE_CHANNEL);
      ch.postMessage(JSON.stringify({ tab: "another-tab", at: Date.now() }));
      ch.close();
    });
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
