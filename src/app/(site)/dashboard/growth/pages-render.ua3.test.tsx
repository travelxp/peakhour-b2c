// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * UA3: every Growth route's REAL page.tsx default export is opened, with the real components under it and only the network, the router and the
 * dashboard layout's own auth provider stubbed. A page that throws here throws on every visit. Each page must show an h1 (also while loading).
 * The redirect-only routes are checked to redirect, and to where.
 */
const redirects: string[] = [];
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/growth",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  redirect: (to: string) => {
    redirects.push(to);
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
const authValue = {
  business: { _id: "b1", name: "Table Story" },
  org: { _id: "o1", currency: "INR", role: "owner" },
  orgs: [{ _id: "o1", role: "owner" }],
  user: { _id: "u1" },
  loading: false,
};
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => authValue, useOptionalAuth: () => authValue }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sp = (o: Record<string, string> = {}) => Promise.resolve(o);
const id = Promise.resolve({ id: "p1" });

type Entry = { name: string; load: () => Promise<{ default: unknown }>; props?: Record<string, unknown> };
const routes: Entry[] = [
  { name: "/growth", load: () => import("./page") },
  { name: "/growth/start", load: () => import("./start/page"), props: { searchParams: sp() } },
  { name: "/growth/decisions", load: () => import("./decisions/page") },
  { name: "/growth/goals", load: () => import("./goals/page") },
  { name: "/growth/working", load: () => import("./working/page") },
  { name: "/growth/campaigns", load: () => import("./campaigns/page") },
  { name: "/growth/campaigns/new", load: () => import("./campaigns/new/page") },
  { name: "/growth/campaigns/new/plan", load: () => import("./campaigns/new/plan/page") },
  { name: "/growth/campaigns/[id]", load: () => import("./campaigns/[id]/page"), props: { params: id } },
  { name: "/growth/campaigns/[id]/started", load: () => import("./campaigns/[id]/started/page"), props: { params: id } },
  { name: "/growth/campaigns/audiences", load: () => import("./campaigns/audiences/page") },
  { name: "/growth/campaigns/audiences/business", load: () => import("./campaigns/audiences/business/page") },
  { name: "/growth/campaigns/audiences/[id]", load: () => import("./campaigns/audiences/[id]/page"), props: { params: id } },
  { name: "/growth/campaigns/creatives", load: () => import("./campaigns/creatives/page") },
  { name: "/growth/campaigns/reports", load: () => import("./campaigns/reports/page") },
  { name: "/growth/campaigns/tracking", load: () => import("./campaigns/tracking/page"), props: { searchParams: sp() } },
];

const redirectRoutes: Array<{ name: string; load: () => Promise<{ default: unknown }>; props: Record<string, unknown>; to: RegExp }> = [
  { name: "/ads", load: () => import("../ads/page"), props: { searchParams: sp() }, to: /^\/dashboard\/growth\/campaigns/ },
  { name: "/growth/channels", load: () => import("./channels/page"), props: { searchParams: sp() }, to: /^\/dashboard\/growth\/campaigns/ },
  { name: "/growth/learning", load: () => import("./learning/page"), props: { searchParams: sp() }, to: /^\/dashboard\/growth\/working/ },
  { name: "/growth/learning/creatives", load: () => import("./learning/creatives/page"), props: { searchParams: sp() }, to: /\/campaigns\/creatives/ },
  { name: "/growth/learning/signals", load: () => import("./learning/signals/page"), props: { searchParams: sp() }, to: /\/campaigns\/tracking/ },
  { name: "/growth/rules", load: () => import("./rules/page"), props: { searchParams: sp() }, to: /^\/dashboard\/settings\/autonomy/ },
  { name: "/growth/rules/audiences", load: () => import("./rules/audiences/page"), props: { searchParams: sp() }, to: /\/campaigns\/audiences/ },
  { name: "/growth/rules/audiences/[id]", load: () => import("./rules/audiences/[id]/page"), props: { params: id, searchParams: sp() }, to: /\/campaigns\/audiences\/p1/ },
  { name: "/growth/rules/business", load: () => import("./rules/business/page"), props: { searchParams: sp() }, to: /\/campaigns\/audiences\/business/ },
];

let host: HTMLDivElement;
let root: Root;
beforeAll(() => {
  HTMLElement.prototype.showPopover ??= function () {};
  HTMLElement.prototype.hidePopover ??= function () {};
  Element.prototype.getAnimations ??= () => [];
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
beforeEach(() => {
  redirects.length = 0;
  // The network never answers: every page must still open, on its loading state.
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

/** A page's default export may be an async server component: await it to its element, as Next does. */
async function element(Page: unknown, props: Record<string, unknown>): Promise<React.ReactElement> {
  const P = Page as (p: Record<string, unknown>) => React.ReactNode | Promise<React.ReactNode>;
  const out = P.constructor.name === "AsyncFunction" ? await P(props) : null;
  return (out ?? React.createElement(Page as React.ComponentType<Record<string, unknown>>, props)) as React.ReactElement;
}

describe("every Growth page opens", () => {
  it.each(routes)("$name", { timeout: 60_000 }, async ({ load, props }) => {
    const { default: Page } = await load();
    const el = await element(Page, props ?? {});
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => root.render(<QueryClientProvider client={client}>{el}</QueryClientProvider>));
    expect(host.querySelector("h1")).not.toBeNull();
  });
});

describe("the retired Growth routes redirect", () => {
  it.each(redirectRoutes)("$name", async ({ load, props, to }) => {
    const { default: Page } = await load();
    await expect((Page as (p: unknown) => Promise<unknown>)(props)).rejects.toThrow("NEXT_REDIRECT");
    expect(redirects[0]).toMatch(to);
  });
});
