// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Opens every Content page (plus Calendar and Strategist) the way a visit does: the route's real default export, the real
 * providers a page supplies for itself (the compose sheet, the query client), and only the network, next/navigation, next/dynamic and the
 * providers the root and dashboard layouts supply stubbed. A page that throws, or draws no h1, fails here. Redirect routes must redirect.
 */
class Redirected extends Error {
  constructor(public to: string) {
    super(`redirect ${to}`);
  }
}
let query = "";
let routeParams: Record<string, string> = {};
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query),
  usePathname: () => "/dashboard/content",
  useParams: () => routeParams,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));
// supplied by the root layout
vi.mock("@/providers/auth-provider", () => {
  const value = () => ({
    user: { id: "u1", name: "Test", email: "t@example.com", preferences: null },
    business: { id: "b1", name: "Table Story", timeZone: "Asia/Kolkata" },
    org: { id: "o1" },
    isLoading: false,
    role: "owner",
    orgs: [{ id: "o1", role: "owner" }],
    refreshUser: vi.fn(),
  });
  return { useAuth: value, useOptionalAuth: value, AuthProvider: ({ children }: { children: React.ReactNode }) => children };
});

// pages take different props (a server page gets searchParams, a redirect returns nothing); each table row says how to call its own
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PageModule = { default: (props: any) => unknown };
const loaders: Array<{ route: string; load: () => Promise<PageModule>; params?: Record<string, string>; server?: boolean; loadingHasNoH1?: boolean }> = [
  { route: "/dashboard/content", load: () => import("./page") },
  { route: "/dashboard/content/plan", load: () => import("./plan/page") },
  { route: "/dashboard/content/plan/holidays", load: () => import("./plan/holidays/page"), loadingHasNoH1: true },
  { route: "/dashboard/content/plan/news", load: () => import("./plan/news/page") },
  { route: "/dashboard/content/plan/pipeline", load: () => import("./plan/pipeline/page") },
  { route: "/dashboard/content/plan/sources", load: () => import("./plan/sources/page") },
  { route: "/dashboard/content/create", load: () => import("./create/page") },
  { route: "/dashboard/content/needs-ok", load: () => import("./needs-ok/page") },
  { route: "/dashboard/content/comments", load: () => import("./comments/page") },
  { route: "/dashboard/content/results", load: () => import("./results/page") },
  { route: "/dashboard/content/linkedin", load: () => import("./linkedin/page") },
  { route: "/dashboard/content/x", load: () => import("./x/page") },
  { route: "/dashboard/content/facebook", load: () => import("./facebook/page") },
  { route: "/dashboard/content/instagram", load: () => import("./instagram/page") },
  { route: "/dashboard/content/threads", load: () => import("./threads/page") },
  { route: "/dashboard/content/tiktok", load: () => import("./tiktok/page") },
  { route: "/dashboard/content/beehiiv", load: () => import("./beehiiv/page") },
  { route: "/dashboard/content/beehiiv/[id]", load: () => import("./beehiiv/[id]/page"), params: { id: "a1" }, loadingHasNoH1: true },
  { route: "/dashboard/content/whatsapp", load: () => import("./whatsapp/page"), server: true },
  { route: "/dashboard/content/whatsapp/templates", load: () => import("./whatsapp/templates/page") },
  { route: "/dashboard/calendar", load: () => import("../calendar/page") },
  { route: "/dashboard/strategist/[id]", load: () => import("../strategist/[id]/page"), params: { id: "i1" }, loadingHasNoH1: true },
];
const redirects: Array<{ route: string; load: () => Promise<PageModule>; props: unknown; to: string }> = [
  { route: "/dashboard/content/ledger", load: () => import("./ledger/page"), props: { searchParams: Promise.resolve({}) }, to: "/dashboard/content/results" },
  { route: "/dashboard/content/news", load: () => import("./news/page"), props: { searchParams: Promise.resolve({}) }, to: "/dashboard/content/plan/news" },
  { route: "/dashboard/content/seasonal-events", load: () => import("./seasonal-events/page"), props: { searchParams: Promise.resolve({}) }, to: "/dashboard/content/plan/holidays" },
  { route: "/dashboard/content/sources", load: () => import("./sources/page"), props: { searchParams: Promise.resolve({}) }, to: "/dashboard/content/plan/sources" },
  { route: "/dashboard/content/facebook/comments", load: () => import("./facebook/comments/page"), props: {}, to: "/dashboard/content/comments?channel=facebook" },
  { route: "/dashboard/content/instagram/comments", load: () => import("./instagram/comments/page"), props: {}, to: "/dashboard/content/comments?channel=instagram" },
  { route: "/dashboard/content/repurposed/[id]", load: () => import("./repurposed/[id]/page"), props: { params: Promise.resolve({ id: "r1" }) }, to: "/dashboard/content/needs-ok?item=repurposed%3Ar1" },
  { route: "/dashboard/strategist", load: () => import("../strategist/page"), props: { searchParams: Promise.resolve({}) }, to: "/dashboard/content/plan" },
];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  query = "";
  routeParams = {};
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("every Content, Calendar and Strategist page opens", () => {
  it.each(loaders)("$route draws an h1", async ({ load, params, server, loadingHasNoH1 }) => {
    routeParams = params ?? {};
    const { default: Page } = await load();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // a server page (WhatsApp) is an async function returning its tree: resolve it the way Next does
    const tree = server ? await (Page as unknown as (p: unknown) => unknown)({ searchParams: Promise.resolve({}) }) : React.createElement(Page as React.ComponentType);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <React.Suspense fallback={null}>{tree as React.ReactNode}</React.Suspense>
        </QueryClientProvider>,
      ),
    );
    // not-drawn pages (restyle deferred by the owner): their loading state has no title yet, so only "does not throw" is asserted
    if (!loadingHasNoH1) expect(host.querySelector("h1")).not.toBeNull();
    else expect(host.innerHTML.length).toBeGreaterThan(0);
  }, 30_000);

  it.each(redirects)("$route redirects to $to", async ({ load, props, to }) => {
    const { default: Page } = await load();
    await expect((async () => (Page as unknown as (p: unknown) => unknown)(props))()).rejects.toMatchObject({ to });
  });
});
