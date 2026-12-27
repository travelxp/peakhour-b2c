// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act, type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * UA5: every page in Studio, Presence, Website and Drive is opened for real, with its real default export and the real providers a page
 * supplies itself (the Studio price provider, the query client). Only the network, next/navigation, next/dynamic and the identity the dashboard
 * layout supplies are stubbed. A page that throws on a visit is a bug; this is the net for it (see content/channel-pages-render.test.tsx).
 * Each page is opened twice: while its reads are still loading, and after every read has failed.
 */
class Redirected extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}
vi.mock("next/dynamic", () => ({ default: () => function DynamicStub() { return null; } }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/dashboard/test",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  redirect: (to: string) => {
    throw new Redirected(to);
  },
}));
const FEATURES = ["studio.nav", "presence.nav", "studio.final", "studio.pro_tools"];
vi.mock("@/providers/auth-provider", () => {
  const value = {
    user: { _id: "u1", name: "Tara", email: "tara@example.com" },
    org: { _id: "o1", name: "Org" },
    orgs: [{ _id: "o1", name: "Org", role: "owner" }],
    business: { _id: "b1", name: "Table Story" },
    businesses: [{ _id: "b1", name: "Table Story" }],
    entitlements: { features: FEATURES, plan: "growth", currency: "INR" },
    isLoading: false,
    isAuthenticated: true,
    isUnreachable: false,
    retry: () => {},
    logout: async () => {},
    refreshUser: async () => {},
    switchOrg: async () => {},
    switchBusiness: async () => {},
  };
  return { useAuth: () => value, useOptionalAuth: () => value, AuthProvider: ({ children }: { children: React.ReactNode }) => children };
});

const { AskContextProvider } = await import("@/providers/ask-context-provider");
const { StudioNoPlanProvider } = await import("@/components/studio/studio-quote");
const pages = {
  studio: (await import("./page")).default,
  shortlist: (await import("./shortlist/page")).default,
  learned: (await import("./learned/page")).default,
  new: (await import("./new/page")).default,
  batch: (await import("./batches/[id]/page")).default,
  creative: (await import("./c/[id]/page")).default,
  presence: (await import("../presence/page")).default,
  listing: (await import("../presence/listing/page")).default,
  reviews: (await import("../presence/reviews/page")).default,
  requests: (await import("../presence/requests/page")).default,
  traffic: (await import("../website/traffic/page")).default,
  search: (await import("../website/search/page")).default,
  webPages: (await import("../website/pages/page")).default,
  drive: (await import("../drive/page")).default,
};
const redirects = {
  library: (await import("./library/page")).default,
  poster: (await import("../presence/review-poster/page")).default,
  pagesIndex: (await import("../pages/page")).default,
  pagesOne: (await import("../pages/[id]/page")).default,
  insights: (await import("../insights/page")).default,
  analytics: (await import("../insights/analytics/page")).default,
  searchConsole: (await import("../insights/search-console/page")).default,
  media: (await import("../media/page")).default,
};
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Page = (props: never) => ReactElement | Promise<ReactElement> | null;
const props = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }) as never;

let host: HTMLDivElement;
let root: Root;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

async function open(Page: Page, id = "abc123") {
  const element = await Page(props(id));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <AskContextProvider>
          <StudioNoPlanProvider>{element}</StudioNoPlanProvider>
        </AskContextProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

beforeEach(() => {
  // jsdom has no matchMedia; the layout never runs here, the pages ask it through useIsMobile.
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe.each([
  { mode: "while reads are loading", fetchImpl: () => new Promise(() => {}) },
  { mode: "after every read failed", fetchImpl: () => Promise.reject(new TypeError("network down")) },
])("every page opens $mode", ({ fetchImpl }) => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(fetchImpl));
  });
  it.each(Object.entries(pages))("%s shows its h1 and does not throw", async (_name, Page) => {
    await open(Page as unknown as Page);
    expect(host.querySelector("h1")).not.toBeNull();
  });
});

describe("retired addresses still send people to the new page", () => {
  it.each([
    ["library", "/dashboard/drive?filter=studio"],
    ["pagesIndex", "/dashboard/website/pages"],
    ["insights", "/dashboard/website/traffic"],
    ["analytics", "/dashboard/website/traffic"],
    ["searchConsole", "/dashboard/website/search"],
    ["media", "/dashboard/drive"],
  ] as const)("%s goes to %s", async (name, to) => {
    await expect((async () => (redirects[name] as unknown as Page)(props("x")))()).rejects.toMatchObject({ to });
  });
  it("a draft page link keeps its id as ?item=", async () => {
    await expect((async () => (redirects.pagesOne as unknown as Page)(props("p9")))()).rejects.toMatchObject({ to: "/dashboard/website/pages?item=p9" });
  });
  it("the old QR poster address keeps its location and network", async () => {
    const page = redirects.poster as unknown as (p: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    await expect(page({ searchParams: Promise.resolve({ location: "L1", network: "google" }) })).rejects.toMatchObject({ to: "/dashboard/presence/reviews?poster=1&location=L1&network=google" });
  });
});
